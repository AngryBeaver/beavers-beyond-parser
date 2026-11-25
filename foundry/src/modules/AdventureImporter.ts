import { ParsedChapter, ProgressFn } from '../types.js';
import { BeyondFetcher } from './BeyondFetcher.js';
import { BeyondParser } from './BeyondParser.js';
import { ItemBuilder } from './ItemBuilder.js';
import { JournalBuilder } from './JournalBuilder.js';
import { NpcBuilder } from './monsterBuilder/index.js';
import { sourceEntity } from './ImageStore.js';
import { setImportLabel } from './ImportFolders.js';
import { BookPacks } from './sourcebook/BookPacks.js';
import { classJournalPages } from './sourcebook/ClassJournalPages.js';
import { CompendiumResult, SourcebookCompendium } from './sourcebook/SourcebookCompendium.js';
import type { AiStats } from './CompendiumLookup.js';

export interface AdventureImportOptions {
  /** File this import under its own `dndbeyond/<label>/…` folders, separate from other imports. */
  label?: string;
  /**
   * Treat the source as a sourcebook: import everything into world compendiums laid out like an
   * official book module (text, classes, feats, spells, equipment, actors) instead of the
   * world, so the level-up dialogs can draw from it.
   */
  compendium?: boolean;
  /** Import only the first N chapters (for test runs). */
  maxChapters?: number;
  /** `fraction` is the progress of the whole import, 0–1. */
  onProgress?: ProgressFn;
}

export interface AdventureImportResult {
  title: string;
  chapters: number;
  skippedChapters: string[];
  journals: number;
  pages: number;
  actorsCreated: number;
  aiStats: AiStats;
  /** Set when a compendium was built. */
  compendium?: Pick<CompendiumResult, 'counts' | 'skipped'> & { folder: string };
  /** Seconds spent per phase. */
  seconds: { fetch: number; actors: number; spells: number; journals: number; total: number };
}

/** Import a D&D Beyond adventure: actors and spells first, then the journals linking to them. */
export async function importAdventure(
  url: string,
  { label = '', maxChapters, compendium = false, onProgress: report }: AdventureImportOptions = {},
): Promise<AdventureImportResult> {
  // Each step reports its own 0–1 progress; map it onto that step's share of the whole import.
  // Building the actors dominates, above all with AI support.
  let overall = 0;
  let onProgress: ProgressFn | undefined;
  const step = (from: number, to: number): void => {
    overall = from;
    onProgress = report
      ? (msg, fraction) => {
          if (fraction !== undefined) overall = from + (to - from) * Math.min(1, fraction);
          report(msg, overall);
        }
      : undefined;
  };
  step(0, 0.05);

  const started = performance.now();
  let mark = started;
  const lap = (): number => {
    const now = performance.now();
    const seconds = Math.round((now - mark) / 100) / 10;
    mark = now;
    return seconds;
  };

  setImportLabel(label);
  let packs: BookPacks | undefined;
  try {
    onProgress?.('Fetching adventure…');
    const adventure = BeyondParser.parseToc(await BeyondFetcher.fetchPage(url), url);
    const stubs = adventure.chapterStubs.slice(0, maxChapters ?? adventure.chapterStubs.length);
    onProgress?.(`Found "${adventure.title}" — fetching ${stubs.length} chapter(s)…`);

    const chapters: ParsedChapter[] = [];
    const skippedChapters: string[] = [];
    for (const [i, stub] of stubs.entries()) {
      onProgress?.(`Fetching: ${stub.title}…`, i / stubs.length);
      try {
        chapters.push(BeyondParser.parseChapter(await BeyondFetcher.fetchPage(stub.url)));
      } catch (err: any) {
        skippedChapters.push(stub.title);
        ui.notifications?.warn(`Skipped "${stub.title}": ${err.message}`);
      }
    }
    if (chapters.length === 0) throw new Error('No chapters fetched.');
    const fetch = lap();

    let built: CompendiumResult | undefined;
    if (compendium) {
      packs = BookPacks.forSource(adventure.title, url);
      step(0.05, 0.4);
      onProgress?.('Building compendium…');
      built = await SourcebookCompendium.build(
        packs,
        chapters,
        onProgress,
        maxChapters === undefined,
      );
      // Class chapters read like those of the official books: class and subclass pages.
      for (const chapter of chapters) {
        const items = built.classChapters.get(chapter.slug);
        if (items) chapter.pages = classJournalPages(chapter, items);
      }
    }

    step(built ? 0.4 : 0.05, 0.88);
    onProgress?.('Building actors…');
    const { monsterPathToActorId, spellNameToItemId, aiStats, actorsCreated } =
      await NpcBuilder.build(
        chapters,
        onProgress,
        packs ? async () => (await packs!.get('actors')).collection : undefined,
      );
    const actors = lap();

    step(0.88, 0.9);
    onProgress?.('Importing spells from journal links…');
    // What the compendium already holds is linked there instead of imported into the world.
    for (const [name, uuid] of built?.spellNameToItemId ?? []) spellNameToItemId.set(name, uuid);
    await ItemBuilder.importSpellsFromChapters(chapters, spellNameToItemId);
    const itemPathToUuid = await ItemBuilder.importItemLinks(chapters, onProgress);
    for (const [pathname, uuid] of built?.itemPathToUuid ?? []) itemPathToUuid.set(pathname, uuid);
    const spells = lap();

    step(0.9, 1);
    onProgress?.('Building journals…');
    const { journals, pages } = await JournalBuilder.build(
      adventure.title,
      chapters,
      monsterPathToActorId,
      spellNameToItemId,
      {
        itemPathToUuid,
        imageEntity: sourceEntity(url, adventure.title),
        pack: packs ? (await packs.get('content')).collection : undefined,
        onProgress,
      },
    );

    return {
      title: adventure.title,
      chapters: chapters.length,
      skippedChapters,
      journals,
      pages,
      actorsCreated,
      aiStats,
      ...(built
        ? {
            compendium: {
              folder: adventure.title,
              counts: built.counts,
              skipped: built.skipped,
            },
          }
        : {}),
      seconds: {
        fetch,
        actors,
        spells,
        journals: lap(),
        total: Math.round((performance.now() - started) / 100) / 10,
      },
    };
  } finally {
    setImportLabel('');
    await packs?.lock();
  }
}
