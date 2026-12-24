import type { AssistantMessage } from "@/lib/assistantTypes";

export type StockKind = "led_screen" | "cable" | "equipment" | "truss";
export type StockMetric = "available" | "total";
export type StockUnit = "pcs" | "sqm" | "m";
export type StockSearchOptions = { kind?: StockKind | null; size?: string | null; limit?: number };
export type StockAnswerOptions = { metric?: StockMetric; unit?: StockUnit | null; size?: string | null; all?: boolean };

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
  return digits(value).toLowerCase().replace(/\beuro\s+truss\b/g, "eurotruss")
    .replace(/\b(tt|hd44|td44|hd34|fd34)(?=\d+(?:\.\d+)?\s*(?:mm|cm|m)\b)/g, "$1 ")
    .replace(/\b(pl|fl|nt|ph|p)\s*(?=\d+(?:\.\d+)?\b)/g, "$1")
    .replace(/\b(\d+(?:\.\d+)?)\s+(mm|cm|m)\b/g, "$1$2")
    .replace(/(?<!\d)\.|\.(?!\d)/g, " ")
    .replace(/[^\p{L}\p{N}.]+/gu, " ").trim();
}
const genericWords = new Set([
  "led", "screen", "screens", "ecran", "écran", "شاشة", "شاشات", "الشاشة", "الشاشات", "ليد",
  "sqm", "m2", "m²", "متر", "مربع", "مترمربع", "pcs", "pc", "pieces", "cab", "cabinets", "cabinet", "quantity", "qty", "size", "sizes", "قياس", "قياسات",
  "m", "mt", "mtr", "mtrs", "meter", "meters", "metre", "metres", "metrage", "length", "lengths", "أمتار", "امتار", "مترات", "truss", "trusses", "ترس", "ترسات",
  "total", "totals", "available", "availability", "stock", "inventory", "count", "all", "every", "any", "model", "models", "both", "tous", "toutes", "deux", "les", "zouz", "zouzhom", "elkol", "lkoll", "الكل", "الزوز", "الاثنين",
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
  const pitches = [...new Set(words.map(word => /^(?:pl|fl|nt|ph|p)?(\d+\.\d+)[a-ln-z]?$/.exec(word)?.[1]).filter(Boolean))];
  const pitch = pitches.length === 1 ? pitches[0] : null;
  const cable = /\b(cables?|cabels?|dmx|cat[56]|ethercon|true1)\b|كوابل|كابلات|كابل/.test(normalized);
  const accessory = cable || /\b(power|signal|link|processor|accessor\w*|sender|receiver|sending|receiving)\b/.test(normalized);
  const led = /\b(led|screens?|ecran)\b|شاش|ليد/.test(normalized) || Boolean(pitch && !accessory);
  const truss = /\b(truss|trusses|eurotruss|tt|hd44|td44|hd34|fd34)\b|ترس|ترسات/.test(normalized);
  const kind: StockKind | null = cable ? "cable" : truss ? "truss" : led && !accessory ? "led_screen" : null;
  const metric: StockMetric | null = /\b(total|totals)\b|المجموع|اجمالي|إجمالي|جملة/.test(normalized) ? "total"
    : /\b(available|availability)\b|المتاح|متاح|متوفر/.test(normalized) ? "available" : null;
  const unit: StockUnit | null = /\b(sqm|m2)\b|m²|متر\s*مربع/.test(raw) ? "sqm"
    : /\b(pcs|pc|pieces|cab|cabinets)\b/.test(normalized) ? "pcs"
    : /\b(m|mt|mtr|mtrs|meters?|metres?|metrage)\b|أمتار|امتار|متر/.test(normalized) ? "m" : null;
  const terms = words.filter(word => !genericWords.has(word));
  return { query: terms.join(" "), terms, kind, pitch, size: sizes[0]?.size || null, metric, unit,
    all: /\b(all|every|kol|kolhom|both|tous|toutes|zouz|zouzhom|elkol|lkoll)\b/.test(normalized)
      || words.some(word => ["الكل", "الزوز", "الاثنين", "كل"].includes(word)),
    question: /\b(kadech|9adech|9adeh|kadeh|how|all|every|kolhom)\b|قداش|قدّاش|كم/.test(normalized) };
}

/** Only a length explicitly present in a straight section's label can add metres. */
export function trussSection(name: string): { family: string; meters: number | null } | undefined {
  const normalized = normalizeEquipment(name);
  if (/\b(corner|box|curve|curved|circle|circular|sleeve|base|plate|pin|spigot|clip|hinge|receiver|accessories)\b/.test(normalized)) return;
  const label = digits(name).replace(/\b(tt|hd44|td44|hd34|fd34)(?=\d+(?:\.\d+)?\s*(?:mm|cm|m)\b)/gi, "$1 ");
  const lengths = [...label.matchAll(/(?<![\p{L}\p{N}.])(\d+(?:\.\d+)?)\s*(mm|cm|m|metres?|meters?)\b/giu)];
  // Multiple dimensions describe a shape, not a verified straight length.
  const length = lengths.length === 1 && !dimensions(name).length ? lengths[0] : null;
  const unit = length?.[2].toLowerCase();
  const meters = length ? Number(length[1]) * (unit === "mm" ? .001 : unit === "cm" ? .01 : 1) : null;
  const family = length ? label.replace(length[0], "").replace(/[\s·–-]+$/g, "").trim() : name.trim();
  return { family, meters: meters && meters > 0 ? +meters.toFixed(6) : null };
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

/** Model names and units come from USER messages; a question only marks the next reply as a refinement. */
export function resolveStockQuestion(messages: AssistantMessage[], toolQuery: string, options: StockSearchOptions & StockAnswerOptions = {}) {
  let context: ReturnType<typeof analyze> | undefined;
  let awaiting = false;
  for (const message of messages) {
    if (message.role !== "user") {
      awaiting = /^(?:Which LED model:|Which LED brand\?|Cabinet size for |To9sed LED:|Anhi marque LED\?|Cabinet size mte3 |تقصد شاشة:|أنهي ماركة شاشة تقصد؟|قياس الكابينة لـ)/.test(message.content);
      continue;
    }
    const parsed = analyze(message.content);
    if (parsed.query) {
      const refinement = context && !parsed.question && (!parsed.kind || parsed.kind === context.kind)
        && (awaiting && (!parsed.pitch || parsed.pitch === context.pitch) || context.pitch && context.pitch === parsed.pitch);
      if (refinement) {
        const terms = [...new Set([...context!.terms.filter(term => !parsed.pitch || !/^(?:pl|fl|nt|ph|p)?\d+\.\d+[a-z]?$/.test(term)), ...parsed.terms])];
        context = { ...context!, ...parsed, query: terms.join(" "), terms, kind: parsed.kind || context!.kind,
          pitch: parsed.pitch || context!.pitch, metric: parsed.metric || context!.metric,
          unit: parsed.unit || context!.unit, size: parsed.size || context!.size, all: parsed.all || context!.all };
      } else context = parsed;
    } else if (context) {
      if (parsed.kind && context.kind && parsed.kind !== context.kind) context = parsed;
      else context = { ...context, kind: parsed.kind || context.kind, size: parsed.size || context.size,
        metric: parsed.metric || context.metric, unit: parsed.unit || context.unit, all: parsed.all || context.all };
    } else context = parsed;
    awaiting = false;
  }
  // Pin LED pitch and truss questions to the user's terms, even if a tool guessed an accessory or one length.
  const useContext = Boolean(context?.pitch || context?.kind === "truss");
  const parsed = equipmentSearchQuery(useContext ? context!.query : toolQuery, {
    kind: useContext ? context!.kind : options.kind,
    size: useContext ? context!.size : options.size,
  });
  return { query: parsed.query || toolQuery, kind: parsed.kind, size: parsed.size,
    metric: context?.metric || (parsed.kind === "truss" ? "total" : options.metric) || "available",
    unit: context?.unit || (parsed.kind === "truss" ? "m" : options.unit) || null, all: context?.all || false };
}
