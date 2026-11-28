import { IconUsage, NO_USAGE } from './IconUsage.js';

/**
 * Every icon an item can get: Foundry's core icons, listed in vtt<N>-icons.json (built by
 * build-icon-index.mjs and shipped with the module), tagged with the names of the official items
 * that use them (icon-usage.json, see IconUsage).
 */
export interface IconEntry {
  /** What goes into an item's `img`: "icons/weapons/…". */
  src: string;
  /** "weapons/thrown" */
  folder: string;
  /** The file name without extension: "bottle-fire-rag-green". */
  name: string;
  /** Extra search words, if any. */
  tags: string;
}

/** Core icon index entries are paths below `icons/`; loose files at the top level are logos. */
export function coreEntries(paths: string[], tags: Record<string, string> = {}): IconEntry[] {
  return paths
    .filter((p) => p.includes('/'))
    .map((p) => {
      const cut = p.lastIndexOf('/');
      return {
        src: `icons/${p}`,
        folder: p.slice(0, cut),
        name: p.slice(cut + 1).replace(/\.[^.]+$/, ''),
        tags: '',
      };
    });
}

let loaded: Promise<{ entries: IconEntry[]; usage: IconUsage }> | null = null;

/** All icons and how official content uses them, loaded once from the module's icon indexes. */
export function loadIcons(moduleId: string): Promise<{ entries: IconEntry[]; usage: IconUsage }> {
  loaded ??= (async () => {
    const usage: IconUsage = (await fetchJson(`modules/${moduleId}/icon-usage.json`)) ?? NO_USAGE;
    const major = parseInt(((game as any).version as string)?.split('.')[0] ?? '0', 10);
    for (let v = major; v >= 13; v--) {
      const core = await fetchJson(`modules/${moduleId}/vtt${v}-icons.json`);
      if (core?.length) return { entries: coreEntries(core, usage.tags), usage };
    }
    return { entries: [], usage };
  })();
  return loaded;
}

async function fetchJson(url: string): Promise<any | null> {
  try {
    const resp = await fetch(url);
    return resp.ok ? await resp.json() : null;
  } catch {
    return null;
  }
}
