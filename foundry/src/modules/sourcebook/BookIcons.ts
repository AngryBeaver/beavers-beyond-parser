import { NAMESPACE } from '../../definitions.js';
import { IconMatcher, loadMatcher } from '../icons/IconMatcher.js';
import { looseName } from '../ItemBuilder.js';
import { ItemData } from './Dnd5eItems.js';

export type IconSource = 'compendium' | 'matched' | 'none';

/**
 * Icons for the items of a book, in this order:
 *   1. the icon an installed compendium (Player's Handbook, SRD …) gives an item of the same
 *      type and name — "Dagger", "Alert", "Spellcasting"
 *   2. the Foundry icon whose name fits the item best (IconMatcher); the folders the item is
 *      filed in ("Artificer/Subclass Features/
 *      Alchemist") tell what it belongs to
 * Items that already have their own picture keep it. Book artwork is not cropped into icons:
 * it is art, not made to be shown at icon size.
 */
export class BookIcons {
  readonly counts: Record<IconSource, number> = { compendium: 0, matched: 0, none: 0 };

  private constructor(
    /** `${type}:${loose name}` → icon of an installed compendium */
    private installed: Map<string, string>,
    private matcher: IconMatcher,
  ) {}

  static async load(installed: Map<string, string>): Promise<BookIcons> {
    return new BookIcons(installed, await loadMatcher(NAMESPACE));
  }

  static key(type: string, name: string): string {
    return `${type}:${looseName(name)}`;
  }

  /** Gives `data` an icon when it has none of its own. */
  apply(data: ItemData, folders: string[]): IconSource | null {
    if (!isDefaultIcon(data.img)) return null;
    const source = this.iconFor(data, folders);
    this.counts[source.source]++;
    if (source.img) data.img = source.img;
    return source.source;
  }

  private iconFor(data: ItemData, folders: string[]): { img?: string; source: IconSource } {
    const installed = this.installed.get(BookIcons.key(data.type, data.name ?? ''));
    if (installed) return { img: installed, source: 'compendium' };
    const match = this.matcher.match({
      name: data.name ?? '',
      type: data.type,
      hints: [...folders.filter((f) => !GENERIC_FOLDERS.test(f)), ...hintsOf(data)],
      description: plainText(data.system?.description?.value ?? ''),
    });
    return match ? { img: match.src, source: 'matched' } : { source: 'none' };
  }
}

/** Folder names that say nothing about the item. */
const GENERIC_FOLDERS =
  /^(class features|subclass features|species|traits|backgrounds|feats|.* feats|weapons|armor|equipment|consumables|tools|containers|treasure|other|cantrips|\d\w* level)$/i;

const SCHOOLS: Record<string, string> = {
  abj: 'abjuration shield barrier',
  con: 'conjuration portal summon',
  div: 'divination eye perception',
  enc: 'enchantment charm control',
  evo: 'evocation energy blast',
  ill: 'illusion mask shadow',
  nec: 'necromancy death skull',
  trs: 'transmutation transformation',
};

function hintsOf(data: ItemData): string[] {
  const system = data.system ?? {};
  return [
    system.classIdentifier,
    system.type?.baseItem,
    data.type === 'spell' ? SCHOOLS[system.school] : undefined,
  ].filter((h): h is string => typeof h === 'string' && !!h);
}

/** dnd5e's and Foundry's placeholder icons count as none. */
export function isDefaultIcon(img: unknown): boolean {
  return (
    typeof img !== 'string' ||
    !img ||
    img.startsWith('systems/dnd5e/icons/svg/') ||
    img.startsWith('icons/svg/')
  );
}

function plainText(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z]+;/gi, ' ')
    .replace(/\s+/g, ' ');
}
