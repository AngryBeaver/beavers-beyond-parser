import { BeyondFetcher } from './BeyondFetcher.js';

/** A book of the D&D Beyond library the account can open. */
export interface LibrarySource {
  id: number;
  name: string;
  /** "https://www.dndbeyond.com/sources/dnd/xgte" */
  url: string;
  type: 'sourcebook' | 'adventure';
  /** The cover, served by D&D Beyond. */
  cover: string;
  owned: boolean;
  shared: boolean;
  free: boolean;
}

const LIBRARY_URL = 'https://www.dndbeyond.com/sources';
const BASE = 'https://www.dndbeyond.com';

/**
 * The books listed on D&D Beyond's library page (`/sources`, "My Library"). The page is
 * rendered by Next.js and carries every source as JSON inside its script data, quotes escaped:
 *   {\"id\":27,\"image\":{\"src\":\"https://…jpeg\",…},\"name\":\"Xanathar's Guide…\",…,
 *    \"relativePath\":\"/sources/dnd/xgte\",…,\"type\":\"sourcebook\",\"isFree\":false,
 *    \"isReleased\":true,…,\"isOwned\":true,\"isSharedWithMe\":false,…}
 * Only released sourcebooks and adventures the account owns, is shared, or gets for free are kept.
 */
export function parseLibrary(html: string): LibrarySource[] {
  const text = html.replace(/\\"/g, '"');
  const found = new Map<number, LibrarySource>();
  const start = /\{"id":(\d+),"image":\{"src":"/g;
  let m: RegExpExecArray | null;
  while ((m = start.exec(text))) {
    const end = text.indexOf('}', text.indexOf('"isSharedWithMe"', m.index));
    if (end < 0) break;
    const record = text.slice(m.index, end);
    const str = (key: string): string | null => {
      const v = record.match(new RegExp(`"${key}":"((?:[^"\\\\]|\\\\.)*)"`));
      if (!v) return null;
      try {
        return JSON.parse(`"${v[1]}"`) as string;
      } catch {
        return v[1];
      }
    };
    const bool = (key: string): boolean => new RegExp(`"${key}":true`).test(record);

    const id = Number(m[1]);
    const type = str('type');
    const path = str('relativePath');
    const name = str('name');
    if (found.has(id) || !path || !name) continue;
    if (type !== 'sourcebook' && type !== 'adventure') continue;
    if (!bool('isReleased')) continue;
    const source: LibrarySource = {
      id,
      name,
      url: BASE + path,
      type,
      cover: str('src') ?? '',
      owned: bool('isOwned'),
      shared: bool('isSharedWithMe'),
      free: bool('isFree'),
    };
    if (source.owned || source.shared || source.free) found.set(id, source);
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

let cached: Promise<LibrarySource[]> | null = null;

/** The account's library, read once per session through the proxy. */
export function loadLibrary(): Promise<LibrarySource[]> {
  cached ??= BeyondFetcher.fetchPage(LIBRARY_URL)
    .then(parseLibrary)
    .catch((err) => {
      cached = null; // try again next time the window opens
      throw err;
    });
  return cached;
}
