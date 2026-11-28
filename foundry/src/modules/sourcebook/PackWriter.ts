import { NAMESPACE } from '../../definitions.js';
import { BookIcons } from './BookIcons.js';
import { ItemData } from './Dnd5eItems.js';

export interface ItemSource {
  /** The book's title. */
  custom: string;
  rules: string;
}

/**
 * Writes items into one compendium, each identified by a stable key ("subclass:alchemist") kept
 * in its flags. Importing a book again updates its items in place, so characters that already
 * use them keep working; `prune` removes the items an earlier import wrote and this one did not.
 */
export class PackWriter {
  private keyToId = new Map<string, string>();
  private folders = new Map<string, string>();
  private written = new Set<string>();
  /** Set when something could not be written; pruning would then delete good items. */
  private incomplete = false;

  private constructor(
    private pack: any,
    private source: ItemSource,
    private icons?: BookIcons,
  ) {}

  /** `icons` gives the items written an icon when they have none of their own. */
  static async open(pack: any, source: ItemSource, icons?: BookIcons): Promise<PackWriter> {
    const writer = new PackWriter(pack, source, icons);
    const index = await pack.getIndex({ fields: [`flags.${NAMESPACE}.key`] });
    for (const entry of index) {
      const key = entry.flags?.[NAMESPACE]?.key;
      if (key) writer.keyToId.set(key, entry._id);
    }
    const pathOf = (folder: any): string =>
      folder.folder ? `${pathOf(folder.folder)}/${folder.name}` : folder.name;
    for (const folder of pack.folders ?? []) writer.folders.set(pathOf(folder), folder.id);
    return writer;
  }

  get collection(): string {
    return this.pack.collection;
  }

  /** Creates or updates the item with this key in the nested folder `folders`; returns its UUID. */
  async write(folders: string[], key: string, data: ItemData): Promise<string> {
    const full = (foundry.utils as any).mergeObject(
      data,
      {
        folder: await this.folder(folders),
        system: { source: { ...this.source } },
        flags: { [NAMESPACE]: { key } },
      },
      { inplace: false },
    ) as ItemData;
    this.icons?.apply(full, folders);

    this.written.add(key);
    let id = this.keyToId.get(key);
    if (id) {
      const doc = await this.pack.getDocument(id);
      // recursive: false — advancements are replaced as a whole, not merged with old ids
      await doc.update(full, { recursive: false, diff: false });
    } else {
      const doc = await (Item as any).create(full, { pack: this.pack.collection });
      id = doc.id as string;
      this.keyToId.set(key, id);
    }
    return `Compendium.${this.pack.collection}.Item.${id}`;
  }

  /** Something meant for this pack failed; keep what an earlier import wrote. */
  markIncomplete(): void {
    this.incomplete = true;
  }

  /** Delete the items an earlier import wrote that this one did not write again. */
  async prune(): Promise<void> {
    if (this.incomplete) return;
    const stale = [...this.keyToId].filter(([key]) => !this.written.has(key)).map(([, id]) => id);
    if (stale.length) await (Item as any).deleteDocuments(stale, { pack: this.pack.collection });
  }

  /** Id of the nested folder with these names; missing levels are created. */
  private async folder(names: string[]): Promise<string | null> {
    let parent: string | null = null;
    let path = '';
    for (const name of names) {
      path = path ? `${path}/${name}` : name;
      if (!this.folders.has(path)) {
        const folder = await (Folder as any).create(
          { name, type: 'Item', folder: parent, sorting: 'a' },
          { pack: this.pack.collection },
        );
        if (!folder?.id) return parent;
        this.folders.set(path, folder.id);
      }
      parent = this.folders.get(path)!;
    }
    return parent;
  }
}
