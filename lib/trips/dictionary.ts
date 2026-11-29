/**
 * Words for the Wispr Flow personal Dictionary (CLAUDE.md section 9.1): customer, site, driver,
 * material and toll names (Roman and Devanagari) plus truck numbers in display form.
 * Adding them to Flow's Dictionary improves recognition of exactly the words that matter.
 */
import type { Catalog } from "../types";

export function dictionaryWords(catalog: Catalog): string[] {
  const words = [
    ...catalog.customers.flatMap((c) => [c.name, c.nameHi]),
    ...catalog.sites.flatMap((s) => [s.name, s.nameHi]),
    ...catalog.drivers.flatMap((d) => [d.name, d.nameHi]),
    ...catalog.materials.flatMap((m) => [m.name, m.nameHi]),
    ...catalog.routes.flatMap((r) => r.tollPoints.flatMap((t) => [t.name, t.nameHi])),
    ...catalog.trucks.map((t) => t.display),
  ];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const w of words) {
    const v = w.trim();
    const key = v.toLowerCase();
    if (!v || seen.has(key)) continue;
    seen.add(key);
    out.push(v);
  }
  return out;
}
