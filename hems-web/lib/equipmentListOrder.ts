import type { EquipmentListItem } from "./equipmentLists";

export const LIGHTING_LIST_SUBCATEGORY_ORDER = [
  "lighting-fixtures", "lighting-accessories", "lighting-controllers",
  "dmx-splitters-and-art-net", "dmx-cable", "atmospheric-effects-sfx", "led-strip",
] as const;

type FixtureIdentity = { unit_no?: unknown; metadata?: Record<string, unknown> | null };
const clean = (value: unknown) => typeof value === "string" ? value.trim() : "";
const normalize = (value: unknown) => clean(value).toLowerCase().replace(/&/g, " and ")
  .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const idText = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? String(value) : clean(value);

/** Fixture ID is unit_no, never the database UUID or the printed serial number. */
export function compareFixtureIds(left: unknown, right: unknown) {
  const a = idText(left), b = idText(right);
  if (!a || !b) return a ? -1 : b ? 1 : 0;
  const numericA = /^\d+$/.test(a), numericB = /^\d+$/.test(b);
  if (numericA !== numericB) return numericA ? -1 : 1;
  return a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });
}

/** A copied display array: no renumbering, list writes or stock mutations. */
export function sortByFixtureId<T extends FixtureIdentity>(items: readonly T[]): T[] {
  return [...items].sort((left, right) => compareFixtureIds(
    left.metadata?.unit_no ?? left.unit_no, right.metadata?.unit_no ?? right.unit_no,
  ));
}

const aliases: Record<string, string> = {
  "lighting-fixture": "lighting-fixtures",
  "lighting-accessory": "lighting-accessories",
  "lighting-controller": "lighting-controllers",
  "dmx-splitters-and-artnet": "dmx-splitters-and-art-net",
  "dmx-splitters-art-net": "dmx-splitters-and-art-net",
  "dmx-splitters-artnet": "dmx-splitters-and-art-net",
  "dmx-cables": "dmx-cable",
  "atmospheric-effect-sfx": "atmospheric-effects-sfx",
  "atmospheric-effects-and-sfx": "atmospheric-effects-sfx",
  "atmospheric-effects": "atmospheric-effects-sfx",
  "atmospheric-effect": "atmospheric-effects-sfx",
  "led-strips": "led-strip",
};

export function equipmentSubcategoryKey(value: unknown) {
  const key=normalize(value);return aliases[key]||key;
}

function lightingSubcategoryRank(item: EquipmentListItem | undefined) {
  if (!item) return null;
  const custom = item.metadata?.custom_item === true || item.metadata?.custom_item === "true";
  const category = custom && item.draft_category ? item.draft_category : item.metadata?.category;
  if (!normalize(category).includes("lighting")) return null;
  const key = equipmentSubcategoryKey(item.metadata?.subcategory);
  const rank = (LIGHTING_LIST_SUBCATEGORY_ORDER as readonly string[]).indexOf(key);
  // Unclassified/custom Lighting equipment stays after the seven known buckets.
  return rank < 0 ? LIGHTING_LIST_SUBCATEGORY_ORDER.length : rank;
}

/**
 * Normalize only Lighting slots; other categories keep their original positions.
 * Saved drag order is respected WITHIN a subcategory. Otherwise first-added
 * equipment stays first, so a new fixture lands after the last existing fixture.
 * During drag normalization, preserve the proposed within-bucket array order.
 */
export function orderLightingGroups<T extends { items: EquipmentListItem[] }>(groups: readonly T[], preserveWithinSubcategory = false): T[] {
  const lighting = groups.flatMap((group, position) => {
    const subcategory = lightingSubcategoryRank(group.items[0]);
    if (subcategory === null) return [];
    let saved = Infinity, created = Infinity;
    for (const item of group.items) {
      const rank = item.draft_sort_order;
      if (typeof rank === "number" && Number.isFinite(rank) && rank >= 0) saved = Math.min(saved, rank);
      const date = Date.parse(item.created_at);
      if (Number.isFinite(date)) created = Math.min(created, date);
    }
    return [{ group, position, subcategory, saved, created }];
  });
  lighting.sort((left, right) => left.subcategory - right.subcategory ||
    (!preserveWithinSubcategory && left.saved !== right.saved ? (left.saved < right.saved ? -1 : 1) : 0) ||
    (!preserveWithinSubcategory && left.created !== right.created ? (left.created < right.created ? -1 : 1) : 0) || left.position - right.position);
  let index = 0;
  return groups.map(group => lightingSubcategoryRank(group.items[0]) === null ? group : lighting[index++].group);
}
