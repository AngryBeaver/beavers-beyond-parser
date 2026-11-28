/**
 * Which core icon official content gives which item: learned from the dnd5e SRD packs and the
 * official Player's Handbook, Dungeon Master's Guide and adventure modules by build-icon-usage.mjs,
 * shipped as icon-usage.json.
 *
 *   names: "<dnd5e item type>|<name key>" → the icon official items of that type and name use most
 *          ("weapon|claw", "feat|multiattack", "spell|fireball")
 *   tags:  icon → the names of the items using it, extra search words for the matcher
 */
export interface IconUsage {
  names: Record<string, string>;
  tags: Record<string, string>;
}

export const NO_USAGE: IconUsage = { names: {}, tags: {} };

/**
 * The name an item is looked up by; the same as nameKey in build-icon-usage.mjs.
 * "Claws (Hybrid Form Only)" → "claw", "Tinker’s Magic" → "tinker magic" (plurals dropped).
 */
export function nameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\([^)]*\)/g, ' ')
    .replace(/'s\b/g, 's')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w))
    .join(' ');
}

/** The item types whose official icons an item of `type` may take; a monster's attack is a weapon. */
export function usageTypes(type: string): string[] {
  return type === 'natural' ? ['weapon', 'feat'] : [type];
}

/** The icon official content uses for an item of this type and name, if any. */
export function officialIcon(usage: IconUsage, type: string, name: string): string | null {
  const key = nameKey(name);
  if (!key) return null;
  for (const t of usageTypes(type)) {
    const src = usage.names[`${t}|${key}`];
    if (src) return src;
  }
  return null;
}
