export function groupProjectors<T extends { name: string; fixture_type?: string | null }>(items: T[], saved: string[]) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const block = item.fixture_type?.trim() || "Unassigned";
    const group = groups.get(block) || [];
    group.push(item);
    groups.set(block, group);
  }
  const compare = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });
  const rank = (name: string) => saved.includes(name) ? saved.indexOf(name) : saved.length;
  return [...groups].sort(([a], [b]) => rank(a) - rank(b) || compare(a, b))
    .map(([block, rows]) => ({ block, items: [...rows].sort((a, b) => compare(a.name, b.name)) }));
}

export function moveProjectorBlock(current: string[], source: string, target: string, position: "before" | "after") {
  const order = [...new Set(current)];
  if (source === target || !order.includes(source) || !order.includes(target)) return order;
  const next = order.filter(name => name !== source);
  next.splice(next.indexOf(target) + Number(position === "after"), 0, source);
  return next;
}
