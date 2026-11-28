import { ParsedChapter, ProgressFn } from '../../types.js';
import { formatIdentifier } from './Identifier.js';
import {
  buildSpellData,
  displayName,
  fetchItemPageData,
  fetchSpellPage,
  looseName,
  resolvedSpellPackList,
} from '../ItemBuilder.js';
import { BookIcons, IconSource, isDefaultIcon } from './BookIcons.js';
import { BookPacks, PackKind } from './BookPacks.js';
import { BookReader } from './BookReader.js';
import {
  classItem,
  featItem,
  featureItem,
  GrantsByLevel,
  isAdvancementFeature,
  ItemData,
  subclassItem,
} from './Dnd5eItems.js';
import {
  backgroundFeatureItem,
  backgroundItem,
  speciesItem,
  speciesTraitItem,
} from './Dnd5eOrigins.js';
import { BookBackground, BookClass, BookFeat, BookFeature, BookSpecies } from './model.js';
import { ItemSource, PackWriter } from './PackWriter.js';
import { TraitKeys } from './TraitKeys.js';

/** The items written for one class chapter, for laying out its journal pages. */
export interface ClassChapterItems {
  cls: BookClass;
  /** Set when the book defines the class and its class item was written. */
  classUuid?: string;
  /** subclass name → item UUID */
  subclassUuids: Map<string, string>;
}

export interface CompendiumResult {
  counts: Record<
    | 'classes'
    | 'subclasses'
    | 'features'
    | 'species'
    | 'backgrounds'
    | 'feats'
    | 'items'
    | 'spells',
    number
  >;
  /** How the written items got their icons. */
  icons: Record<IconSource, number>;
  /** Things the book has that could not be turned into items, for the import summary. */
  skipped: string[];
  /** "/magic-items/…" and "/equipment/…" link path → item UUID */
  itemPathToUuid: Map<string, string>;
  /** lowercased spell name → item UUID */
  spellNameToItemId: Map<string, string>;
  /** chapter slug → its class items */
  classChapters: Map<string, ClassChapterItems>;
}

/** What the installed compendiums (other than this book's own) already provide, by loose name. */
interface KnownItems {
  /** loose class name → class identifier */
  classes: Map<string, string>;
  feats: Map<string, string>;
  items: Map<string, string>;
  spells: Map<string, string>;
  /** `${type}:${loose name}` → icon (see BookIcons) */
  icons: Map<string, string>;
}

/**
 * Writes a sourcebook's rules content into its compendiums, built the way the official modules
 * are (see Dnd5eItems):
 *   • a class item for each class the book defines, with its features per level
 *   • subclass items for new and existing classes, granting their features
 *   • species with their traits, and backgrounds
 *   • feats, sorted into their categories
 *   • the magic items and spells the book links to, unless an installed compendium has them
 *
 * Importing the same book again updates the existing entries in place.
 */
export class SourcebookCompendium {
  private writers = new Map<PackKind, PackWriter>();
  private result: CompendiumResult = {
    counts: {
      classes: 0,
      subclasses: 0,
      features: 0,
      species: 0,
      backgrounds: 0,
      feats: 0,
      items: 0,
      spells: 0,
    },
    icons: { compendium: 0, matched: 0, none: 0 },
    skipped: [],
    itemPathToUuid: new Map(),
    spellNameToItemId: new Map(),
    classChapters: new Map(),
  };
  /** loose feat name → UUID of the book's own feats */
  private featUuids = new Map<string, string>();

  private constructor(
    private packs: BookPacks,
    private reader: BookReader,
    private known: KnownItems,
    private keys: TraitKeys,
    private icons: BookIcons,
  ) {}

  /** `prune` removes entries of an earlier import this one no longer writes — only for a complete import. */
  static async build(
    packs: BookPacks,
    chapters: ParsedChapter[],
    onProgress?: ProgressFn,
    prune = true,
  ): Promise<CompendiumResult> {
    const reader = BookReader.forChapters(chapters.map((c) => c.html));
    const known = await knownItems(packs.collections());
    const book = new SourcebookCompendium(
      packs,
      reader,
      known,
      await TraitKeys.load(),
      await BookIcons.load(known.icons),
    );
    const species: BookSpecies[] = [];
    const backgrounds: BookBackground[] = [];

    for (const [i, chapter] of chapters.entries()) {
      onProgress?.(`Compendium: ${chapter.title}…`, (i / chapters.length) * 0.4);
      const content = reader.read(chapter.html);
      await book.writeFeats(content.feats);
      if (content.class) await book.writeClass(chapter, content.class);
      species.push(...content.species);
      backgrounds.push(...content.backgrounds);
    }
    await book.writeLinkedItems(chapters, (msg, fraction = 0) =>
      onProgress?.(msg, 0.4 + fraction * 0.55),
    );
    // after feats and equipment: backgrounds grant and list them
    onProgress?.('Compendium: character origins…', 0.95);
    await book.writeOrigins(species, backgrounds);

    if (prune) for (const writer of book.writers.values()) await writer.prune();
    book.result.icons = { ...book.icons.counts };
    return book.result;
  }

  private get source(): ItemSource {
    return { custom: this.packs.title, rules: this.reader.edition.version };
  }

  private async writer(kind: PackKind): Promise<PackWriter> {
    if (!this.writers.has(kind)) {
      this.writers.set(
        kind,
        await PackWriter.open(await this.packs.get(kind), this.source, this.icons),
      );
    }
    return this.writers.get(kind)!;
  }

  // ── Feats ──────────────────────────────────────────────────────────────────

  private async writeFeats(feats: BookFeat[]): Promise<void> {
    for (const feat of feats) {
      const folder = feat.category ? [`${feat.category} Feats`] : [];
      const uuid = await (
        await this.writer('feats')
      ).write(folder, `feat:${looseName(feat.name)}`, featItem(feat));
      this.featUuids.set(looseName(feat.name), uuid);
      this.result.counts.feats++;
    }
  }

  // ── Classes ────────────────────────────────────────────────────────────────

  /**
   * Laid out like the official "Character Classes" pack:
   *   Artificer/  class and subclass items
   *     Class Features/  Subclass Features/Alchemist/ …
   */
  private async writeClass(chapter: ParsedChapter, cls: BookClass): Promise<void> {
    const identifier = cls.complete
      ? formatIdentifier(cls.name)
      : this.known.classes.get(looseName(cls.name));
    if (!identifier) {
      // subclasses for a class no installed compendium has (e.g. sidekick classes)
      for (const sub of cls.subclasses) this.result.skipped.push(`${sub.name} (${chapter.title})`);
      return;
    }

    const classes = await this.writer('classes');
    const items: ClassChapterItems = { cls, subclassUuids: new Map() };

    // A class from another book only gains optional features here, granted by nothing.
    const granted = cls.complete
      ? cls.features.filter((f) => !isAdvancementFeature(f))
      : cls.features;
    const classGrants = await this.writeFeatures(
      classes,
      [cls.name, 'Class Features'],
      cls.name,
      granted,
    );

    for (const sub of cls.subclasses) {
      const grants = await this.writeFeatures(
        classes,
        [cls.name, 'Subclass Features', sub.name],
        sub.name,
        sub.features,
      );
      const uuid = await classes.write(
        [cls.name],
        `subclass:${looseName(sub.name)}`,
        subclassItem(sub, identifier, grants),
      );
      items.subclassUuids.set(sub.name, uuid);
      this.result.counts.subclasses++;
    }

    if (cls.complete) {
      items.classUuid = await classes.write(
        [cls.name],
        `class:${identifier}`,
        classItem(cls, identifier, classGrants, this.keys),
      );
      this.result.counts.classes++;
    }
    this.result.classChapters.set(chapter.slug, items);
  }

  /** Feature items of one class or subclass; returns their UUIDs by level. */
  private async writeFeatures(
    writer: PackWriter,
    folders: string[],
    owner: string,
    features: BookFeature[],
  ): Promise<GrantsByLevel> {
    const byLevel: GrantsByLevel = new Map();
    for (const feature of features) {
      const uuid = await writer.write(
        folders,
        `feature:${looseName(owner)}:${looseName(feature.name)}`,
        featureItem(feature, owner),
      );
      byLevel.set(feature.level, [...(byLevel.get(feature.level) ?? []), uuid]);
      this.result.counts.features++;
    }
    return byLevel;
  }

  // ── Character origins ──────────────────────────────────────────────────────

  /**
   * Laid out like the official "Character Origins" pack:
   *   Species/  species items    Species/Traits/Changeling/  their traits
   *   Backgrounds/
   */
  private async writeOrigins(species: BookSpecies[], backgrounds: BookBackground[]): Promise<void> {
    if (!species.length && !backgrounds.length) return;
    const origins = await this.writer('origins');

    for (const sp of species) {
      const traitUuids: string[] = [];
      for (const trait of sp.traits) {
        traitUuids.push(
          await origins.write(
            ['Species', 'Traits', sp.name],
            `trait:${looseName(sp.name)}:${looseName(trait.name)}`,
            speciesTraitItem(trait, sp.name),
          ),
        );
      }
      await origins.write(
        ['Species'],
        `species:${looseName(sp.name)}`,
        speciesItem(sp, traitUuids, this.keys),
      );
      this.result.counts.species++;
    }

    for (const bg of backgrounds) {
      const feat = looseName(bg.feat);
      const featUuid = this.featUuids.get(feat) ?? this.known.feats.get(feat);
      if (bg.feat && !featUuid)
        this.result.skipped.push(`feat ${bg.feat} of background ${bg.name}`);
      const itemUuid = (href: string, name: string): string | undefined =>
        (href &&
          this.result.itemPathToUuid.get(new URL(href, 'https://www.dndbeyond.com').pathname)) ||
        this.known.items.get(looseName(name)) ||
        this.known.items.get(looseName(name.replace(/s$/, '')));
      // 2014: the background's feature, as the SRD's backgrounds grant theirs
      const featureUuid = bg.feature
        ? await origins.write(
            ['Backgrounds', 'Features'],
            `bgfeature:${looseName(bg.name)}`,
            backgroundFeatureItem(bg),
          )
        : undefined;
      await origins.write(
        ['Backgrounds'],
        `background:${looseName(bg.name)}`,
        backgroundItem(bg, { featUuid, featureUuid, itemUuid }, this.keys),
      );
      this.result.counts.backgrounds++;
    }
  }

  // ── Magic items and spells the book links to ───────────────────────────────

  private async writeLinkedItems(chapters: ParsedChapter[], onProgress: ProgressFn): Promise<void> {
    const links = collectLinks(chapters);
    let done = 0;
    for (const [pathname, text] of links) {
      const fraction = done++ / links.size;
      const slug = pathname.split('/').filter(Boolean).pop() ?? '';
      const name = slug.replace(/^\d+-/, '').replace(/-/g, ' ');
      const isSpell = pathname.startsWith('/spells/');
      const register = (uuid: string): void => {
        if (isSpell) {
          for (const key of [name, text])
            this.result.spellNameToItemId.set(key.toLowerCase(), uuid);
        } else {
          this.result.itemPathToUuid.set(pathname, uuid);
        }
      };

      const existing = [name, text, text.replace(/s$/, '')]
        .map((c) => (isSpell ? this.known.spells : this.known.items).get(looseName(c)))
        .find(Boolean);
      if (existing) {
        register(existing);
        continue;
      }

      onProgress(`Compendium: ${displayName(name)}…`, fraction);
      const writer = await this.writer(isSpell ? 'spells' : 'equipment');
      try {
        const data = isSpell
          ? await this.spellData(pathname, name)
          : await fetchItemPageData(pathname, displayName(name));
        if (!data) continue;
        register(
          await writer.write(
            isSpell ? spellFolder(data) : equipmentFolder(data),
            `link:${pathname}`,
            data,
          ),
        );
        this.result.counts[isSpell ? 'spells' : 'items']++;
      } catch (err: any) {
        writer.markIncomplete();
        console.warn(`[bbp] could not import ${pathname}:`, err?.message);
      }
    }
  }

  /** The page knows the proper name ("Tasha’s Mind Whip"); the link only gives a slug. */
  private async spellData(pathname: string, name: string): Promise<ItemData> {
    const page = await fetchSpellPage(pathname, displayName(name));
    return buildSpellData(page?.name ?? name, page);
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const ORDINALS = ['Cantrips', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];

/** "Cantrips", "1st Level" … as in the official Spells packs. */
function spellFolder(data: ItemData): string[] {
  const level = Number(data.system?.level ?? 0);
  return [level === 0 ? ORDINALS[0] : `${ORDINALS[level] ?? level} Level`];
}

const EQUIPMENT_FOLDERS: Record<string, string> = {
  weapon: 'Weapons',
  equipment: 'Equipment',
  consumable: 'Consumables',
  tool: 'Tools',
  container: 'Containers',
  loot: 'Treasure',
};

function equipmentFolder(data: ItemData): string[] {
  const armor =
    data.type === 'equipment' && /light|medium|heavy|shield/.test(data.system?.type?.value ?? '');
  return [armor ? 'Armor' : (EQUIPMENT_FOLDERS[data.type] ?? 'Other')];
}

async function knownItems(own: Set<string>): Promise<KnownItems> {
  const known: KnownItems = {
    classes: new Map(),
    feats: new Map(),
    items: new Map(),
    spells: new Map(),
    icons: new Map(),
  };
  for (const pack of resolvedSpellPackList()) {
    if (own.has(pack.collection)) continue;
    try {
      const index = await pack.getIndex({ fields: ['system.identifier', 'system.type.value'] });
      for (const entry of index as Iterable<any>) {
        const key = looseName(entry.name ?? '');
        if (!key) continue;
        const uuid = `Compendium.${pack.collection}.Item.${entry._id}`;
        const iconKey = BookIcons.key(entry.type, entry.name);
        if (!isDefaultIcon(entry.img) && !known.icons.has(iconKey))
          known.icons.set(iconKey, entry.img);
        if (entry.type === 'class') {
          if (!known.classes.has(key))
            known.classes.set(key, entry.system?.identifier || formatIdentifier(entry.name));
        } else if (entry.type === 'feat' && entry.system?.type?.value === 'feat') {
          if (!known.feats.has(key)) known.feats.set(key, uuid);
        } else if (entry.type === 'spell') {
          if (!known.spells.has(key)) known.spells.set(key, uuid);
        } else if (!['subclass', 'feat', 'background', 'race'].includes(entry.type)) {
          if (!known.items.has(key)) known.items.set(key, uuid);
        }
      }
    } catch {
      // skip unavailable/broken packs
    }
  }
  return known;
}

/** Distinct item and spell pages linked from the chapters: path → link text. */
function collectLinks(chapters: ParsedChapter[]): Map<string, string> {
  const links = new Map<string, string>();
  for (const chapter of chapters) {
    const doc = new DOMParser().parseFromString(chapter.html, 'text/html');
    for (const a of Array.from(doc.querySelectorAll<HTMLAnchorElement>('a[href]'))) {
      let pathname: string;
      try {
        pathname = new URL(a.getAttribute('href') ?? '', 'https://www.dndbeyond.com').pathname;
      } catch {
        continue;
      }
      if (/^\/(magic-items|equipment|spells)\/[^/]+$/.test(pathname) && !links.has(pathname)) {
        links.set(pathname, a.textContent?.trim() ?? '');
      }
    }
  }
  return links;
}
