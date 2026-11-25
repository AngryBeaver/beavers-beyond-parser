import { slugify } from '../ImageStore.js';

/** The compendiums of one book, named and labelled like those of the official modules. */
const PACK_KINDS = {
  content: { type: 'JournalEntry', label: '' /* the book's title */ },
  classes: { type: 'Item', label: 'Character Classes' },
  origins: { type: 'Item', label: 'Character Origins' },
  feats: { type: 'Item', label: 'Feats' },
  spells: { type: 'Item', label: 'Spells' },
  equipment: { type: 'Item', label: 'Equipment' },
  actors: { type: 'Actor', label: 'Actors' },
} as const;
export type PackKind = keyof typeof PACK_KINDS;

/**
 * The world compendiums of one imported book, grouped in a compendium folder named after it —
 * the same shape as an official book module:
 *
 *   Eberron: Forge of the Artificer/
 *     Eberron: Forge of the Artificer   the book's text as journals
 *     Character Classes                 Artificer/ → class, subclasses,
 *                                         Class Features/, Subclass Features/Alchemist/ …
 *     Character Origins                 Species/ (Traits/Changeling/ …), Backgrounds/
 *     Feats, Spells, Equipment, Actors
 *
 * A pack is created when something is first written to it, and every pack the import touched
 * is locked again at the end, so they read like the official ones and are not edited by accident.
 */
export class BookPacks {
  private packs = new Map<PackKind, any>();
  private folderId: string | null | undefined;

  private constructor(
    readonly title: string,
    readonly book: string,
  ) {}

  /** "https://www.dndbeyond.com/sources/dnd/efota" → packs "world.ddb-efota-…". */
  static forSource(title: string, url: string): BookPacks {
    const last = url.split(/[?#]/)[0].split('/').filter(Boolean).pop() ?? title;
    return new BookPacks(title, slugify(last));
  }

  collection(kind: PackKind): string {
    return `world.ddb-${this.book}-${kind}`;
  }

  /** Every collection id this book may use. */
  collections(): Set<string> {
    return new Set((Object.keys(PACK_KINDS) as PackKind[]).map((k) => this.collection(k)));
  }

  /** The pack, created and unlocked for writing. */
  async get(kind: PackKind): Promise<any> {
    const known = this.packs.get(kind);
    if (known) return known;

    let pack = (game.packs as any).get(this.collection(kind));
    if (!pack) {
      const { type, label } = PACK_KINDS[kind];
      const Collection = (foundry as any).documents.collections.CompendiumCollection;
      pack = await Collection.createCompendium({
        type,
        name: `ddb-${this.book}-${kind}`,
        label: label || this.title,
        package: 'world',
      });
    }
    if (pack.locked) await pack.configure({ locked: false });
    const folderId = await this.folder();
    if (folderId && pack.folder?.id !== folderId) await pack.setFolder(folderId);
    this.packs.set(kind, pack);
    return pack;
  }

  /** Lock every pack this import touched. */
  async lock(): Promise<void> {
    for (const pack of this.packs.values()) await pack.configure({ locked: true });
  }

  private async folder(): Promise<string | null> {
    if (this.folderId === undefined) {
      const existing = (game.folders as any).find(
        (f: any) => f.type === 'Compendium' && f.name === this.title && !f.folder,
      );
      const folder =
        existing ??
        (await (Folder as any).create({ name: this.title, type: 'Compendium', color: '#1e72cc' }));
      this.folderId = folder?.id ?? null;
    }
    return this.folderId ?? null;
  }
}
