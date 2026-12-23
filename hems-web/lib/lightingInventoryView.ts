type Fixture = { name: string; fixture_type?: string | null };
export function fixtureBrand(name: string) {
  return name.split(" - ")[0].trim() || "Other brands";
}
const compare = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });
export function lightingInventoryView<T extends Fixture>(items: T[], options: { brand: string; type: string; sort: "type" | "brand"; status?: "" | "available" | "maintenance" }, types: readonly string[], stock?: (item: T) => { available: number; maintenance: number }) {
  const brands = [...new Set(items.map(item => fixtureBrand(item.name)))].sort(compare);
  const matches = items.filter(item => (!options.status || (stock?.(item)[options.status] ?? 0) > 0) && (!options.brand || fixtureBrand(item.name) === options.brand) &&
    (!options.type || (options.type === "other" ? !types.includes(item.fixture_type || "") : item.fixture_type === options.type)));
  const sorted = [...matches].sort((a, b) => compare(fixtureBrand(a.name), fixtureBrand(b.name)) || compare(a.name, b.name));
  const groups = options.sort === "brand"
    ? brands.map(brand => ({ type: brand, items: sorted.filter(item => fixtureBrand(item.name) === brand) }))
    : types.map(type => ({ type, items: sorted.filter(item => item.fixture_type === type) }));
  return { brands, count: matches.length, groups: groups.filter(group => group.items.length > 0),
    other: options.sort === "type" ? sorted.filter(item => !types.includes(item.fixture_type || "")) : [] };
}
