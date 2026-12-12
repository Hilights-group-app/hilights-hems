/** DOM-only helpers. Call after mount; never read auth or request schedule data. */
export function scheduleScrollport(element: HTMLElement): HTMLElement | null {
  for (let parent = element.parentElement; parent && parent !== document.body && parent !== document.documentElement; parent = parent.parentElement) {
    if (/^(auto|scroll|overlay)$/.test(window.getComputedStyle(parent).overflowY)) return parent;
  }
  return null;
}

export function scheduleViewportTop(scrollport: HTMLElement | null, includePadding = true): number {
  const topbar = document.querySelector<HTMLElement>("[data-hems-topbar]");
  let top = 0;
  if (topbar) {
    const style = window.getComputedStyle(topbar);
    if (style.position === "sticky" || style.position === "fixed") {
      top = Math.max(0, parseFloat(style.top) || 0) + topbar.getBoundingClientRect().height;
    }
  }
  if (scrollport) {
    const padding = includePadding ? parseFloat(window.getComputedStyle(scrollport).paddingTop) || 0 : 0;
    top = Math.max(top, scrollport.getBoundingClientRect().top + scrollport.clientTop + padding);
  }
  return Math.max(0, top);
}

export function scrollScheduleRow(view: HTMLElement, row: HTMLElement, viewportTop: number) {
  const scrollport = scheduleScrollport(view);
  const distance = row.getBoundingClientRect().top - viewportTop;
  if (scrollport) scrollport.scrollTo({ top: scrollport.scrollTop + distance, behavior: "auto" });
  else window.scrollTo({ top: window.scrollY + distance, behavior: "auto" });
}
