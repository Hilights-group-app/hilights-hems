import type { AssistantMessage } from "@/lib/assistantTypes";

export type StockKind = "led_screen" | "cable" | "equipment";
export type StockMetric = "available" | "total";
export type StockUnit = "pcs" | "sqm";
export type StockSearchOptions = { kind?: StockKind | null; size?: string | null; limit?: number };
export type StockAnswerOptions = { metric?: StockMetric; unit?: StockUnit | null; size?: string | null };

const digits = (value: string) => value.replace(/[٠-٩۰-۹]/g, digit => {
  const index = "٠١٢٣٤٥٦٧٨٩".indexOf(digit);
  return String(index < 0 ? "۰۱۲۳۴۵۶۷۸۹".indexOf(digit) : index);
}).replace(/,/g, ".");
const dimensionPattern = /(\d+(?:\.\d+)?)\s*(mm|cm|m)?\s*[x×✕*]\s*(\d+(?:\.\d+)?)\s*(mm|cm|m)?\b/gi;
function dimensions(value: string) {
  return [...digits(value).toLowerCase().matchAll(dimensionPattern)].map(match => {
    const scale = (unit: string, value: number) => unit === "m" ? 1000 : unit === "cm" ? 10 : unit === "mm" ? 1 : value > 100 ? 1 : value > 2 ? 10 : 1000;
    const left = +(Number(match[1]) * scale(match[2] || match[4] || "", Number(match[1]))).toFixed(4);
    const right = +(Number(match[3]) * scale(match[4] || match[2] || "", Number(match[3]))).toFixed(4);
    return { text: match[0], size: [left, right].sort((a, b) => a - b).join("x") };
  });
}
export function cabinetSizeKey(value: string | null | undefined) {
  const match = dimensions(value || "")[0];
  return match?.size || null;
}
export function normalizeEquipment(value: string) {
  return digits(value).toLowerCase().replace(/\b(pl|fl|nt|ph|p)\s*(?=\d+(?:\.\d+)?\b)/g, "$1")
    .replace(/\b(\d+(?:\.\d+)?)\s+(mm|cm|m)\b/g, "$1$2")
    .replace(/(?<!\d)\.|\.(?!\d)/g, " ")
    .replace(/[^\p{L}\p{N}.]+/gu, " ").trim();
}
const genericWords = new Set([
  "led", "screen", "screens", "ecran", "écran", "شاشة", "شاشات", "الشاشة", "الشاشات", "ليد",
  "sqm", "m2", "m²", "متر", "مربع", "مترمربع", "pcs", "pc", "pieces", "cab", "cabinets", "cabinet", "quantity", "qty",
  "total", "totals", "available", "availability", "stock", "inventory", "count", "all", "every", "any", "model", "models",
  "cable", "cables", "cabel", "cabels", "كوابل", "كابلات", "كابل",
  "how", "much", "many", "do", "does", "we", "i", "have", "has", "is", "are", "the", "a", "an", "of", "in", "for", "and", "or", "what", "which", "about", "please", "me", "show", "tell", "our", "today", "tomorrow",
  "from", "to", "between", "on", "until", "through", "dates", "date", "next", "week", "weekend", "men", "lel", "ila", "nhar", "ghodwa",
  "kadech", "9adech", "9adeh", "kadeh", "3andi", "3andna", "andna", "nheb", "n7eb", "n7ib", "bech", "besh", "fi", "fel", "fee", "mte3", "mta3", "mte3na", "koli", "9oli", "kol", "kolhom", "ay", "mawjoud", "mawjouda", "elli", "eli", "w", "b", "bel", "wal", "ken", "taw",
  "قداش", "قدّاش", "عندي", "عندنا", "كم", "نحب", "نحبّ", "قلي", "قول", "لي", "كل", "اي", "أي", "في", "متاع", "الموجود", "موجود", "موجودة", "المجموع", "اجمالي", "إجمالي", "جملة", "المتاح", "متاح", "متوفر", "متوفرة",
  "uae", "dubai", "ksa", "saudi", "دبي", "الامارات", "الإمارات", "السعودية",
]);
function analyze(value: string) {
  const raw = digits(value).toLowerCase(), sizes = dimensions(raw);
  let name = raw;
  for (const size of sizes) name = name.replace(size.text, " ");
  // Dates are selected by the tool's date fields, never equipment keywords.
  name = name.replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ");
  const normalized = normalizeEquipment(name), words = normalized.split(/\s+/).filter(Boolean);
  const pitches = [...new Set(words.map(word => /^(?:pl|fl|nt|ph|p)?(\d+\.\d+)[a-z]?$/.exec(word)?.[1]).filter(Boolean))];
  const pitch = pitches.length === 1 ? pitches[0] : null;
  const cable = /\b(cables?|cabels?|dmx|cat[56]|ethercon|true1)\b|كوابل|كابلات|كابل/.test(normalized);
  const accessory = cable || /\b(power|signal|link|processor|accessor\w*|sender|receiver|sending|receiving)\b/.test(normalized);
  const led = /\b(led|screens?|ecran)\b|شاش|ليد/.test(normalized) || Boolean(pitch && !accessory);
  const kind: StockKind | null = cable ? "cable" : led && !accessory ? "led_screen" : null;
  const metric: StockMetric | null = /\b(total|totals)\b|المجموع|اجمالي|إجمالي|جملة/.test(normalized) ? "total"
    : /\b(available|availability)\b|المتاح|متاح|متوفر/.test(normalized) ? "available" : null;
  const unit: StockUnit | null = /\b(sqm|m2)\b|m²|متر\s*مربع/.test(raw) ? "sqm"
    : /\b(pcs|pc|pieces|cab|cabinets)\b/.test(normalized) ? "pcs" : null;
  const terms = words.filter(word => !genericWords.has(word));
  return { query: terms.join(" "), terms, kind, pitch, size: sizes[0]?.size || null, metric, unit,
    question: /\b(kadech|9adech|9adeh|kadeh|how|all|every|kolhom)\b|قداش|قدّاش|كم/.test(normalized) };
}

/** PL 2.9 is a model family; bare 2.9 matches every LED model with that pitch. */
export function equipmentSearchQuery(query: string, options: StockSearchOptions = {}) {
  const parsed = analyze(query);
  return { ...parsed, kind: options.kind || parsed.kind, size: cabinetSizeKey(options.size) || parsed.size };
}
export function equipmentTokenMatches(text: string, token: string) {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // A bare pitch also matches P2.9 / PL2.9, but never 12.9 or 2.95.
  const left = /^\d+(?:\.\d+)?$/.test(token) ? "(?:^|[^\\d.])" : "(?:^|[^\\p{L}\\p{N}.])";
  const right = /^(?:pl|fl|nt|ph|p)?\d+\.\d+$/.test(token) ? "(?=$|[^\\d.])" : "(?=$|[^\\p{L}\\p{N}.])";
  return new RegExp(left + escaped + right, "u").test(text);
}

/** Only USER messages can carry a model/size/metric into a short clarification. */
export function resolveStockQuestion(messages: AssistantMessage[], toolQuery: string, options: StockSearchOptions & StockAnswerOptions = {}) {
  let context: ReturnType<typeof analyze> | undefined;
  for (const message of messages) {
    if (message.role !== "user") continue;
    const parsed = analyze(message.content);
    if (parsed.query) {
      const refinement = context?.pitch && context.pitch === parsed.pitch && !parsed.question;
      context = refinement ? { ...context!, ...parsed, metric: parsed.metric || context!.metric,
        unit: parsed.unit || context!.unit, size: parsed.size || context!.size } : parsed;
    } else if (context) {
      if (parsed.kind && context.kind && parsed.kind !== context.kind) context = parsed;
      else context = { ...context, kind: parsed.kind || context.kind, size: parsed.size || context.size,
        metric: parsed.metric || context.metric, unit: parsed.unit || context.unit };
    } else context = parsed;
  }
  // Pin explicit pitch questions to the user's model/type, even if a tool call guessed a cable.
  const useContext = Boolean(context?.pitch);
  const parsed = equipmentSearchQuery(useContext ? context!.query : toolQuery, {
    kind: useContext ? context!.kind : options.kind,
    size: useContext ? context!.size : options.size,
  });
  return { query: parsed.query || toolQuery, kind: parsed.kind, size: parsed.size,
    metric: context?.metric || options.metric || "available", unit: context?.unit || options.unit || null };
}
