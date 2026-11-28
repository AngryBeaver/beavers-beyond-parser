import { CONCEPTS } from './IconConcepts.js';
import { IconEntry, loadIcons } from './IconIndex.js';
import { IconUsage, NO_USAGE, officialIcon } from './IconUsage.js';

/**
 * Picks the icon that fits an item best, without AI.
 *
 * An item named like official items of its type (a monster's Claw, Multiattack, the spell
 * Fireball) gets the icon official content gives them most often (IconUsage). Otherwise: icon file and folder names are lists of
 * words ("weapons/thrown/bottle-fire-rag-green"), so an item's words are matched against them.
 *
 *   • the item's name counts most, then hints (the class or species a feature belongs to),
 *     then its description
 *   • rules words that never occur in an icon name are translated first (CONCEPTS:
 *     "psychic" → brain, control, mind, eye)
 *   • a word found in few icons says more than one found in many ("kunai" ≫ "blue")
 *   • the item type limits the folders searched (a weapon gets a weapon icon)
 *
 * Each item word counts mainly through its best match — the word itself or one of its
 * translations, the first translation counting most — and a little through its other matches
 * (a mask with a face beats a face alone for "Changeling"). A word in an icon's file name counts more than one of its extra tags, and those
 * more than its folder. Icons scoring nearly the same as the best are told apart by the item's
 * name, so the features of one class do not all end up with the same picture.
 */

export interface IconQuery {
  name: string;
  /** dnd5e item type: weapon, equipment, consumable, tool, loot, container, spell, feat, … */
  type: string;
  /** Words describing what the item belongs to: its class, species, school, base weapon … */
  hints?: string[];
  /** Plain text of the description. */
  description?: string;
}

export interface IconMatch {
  src: string;
  score: number;
  /** The words that matched, for reports. */
  why: string[];
}

const NAME_WEIGHT = 3;
const HINT_WEIGHT = 1.5;
const DESCRIPTION_WEIGHT = 0.3;
const CONCEPT_FACTOR = 0.8;
/** Each further translation counts a little less than the one before. */
const CONCEPT_DECAY = 0.1;
/** Share of an item word's other matches added to its best one. */
const SECOND_MATCHES = 0.25;
/** Below this the best icon is a guess; the item keeps its default icon. */
const MIN_SCORE = 6;
const DESCRIPTION_WORDS = 80;
/** Icons within this share of the best score are equally good candidates. */
const NEAR_BEST = 0.9;
/** How much a word says about an icon, by where the icon has it. */
const NAME_STRENGTH = 1;
const TAG_STRENGTH = 0.8;
const FOLDER_STRENGTH = 0.6;

/** Folders an item type may take its icon from (prefix match). */
const FOLDERS: Record<string, string[]> = {
  weapon: ['weapons'],
  /** a monster's attacks: a Longsword or a Bite, Claw, Tentacle */
  natural: ['weapons', 'creatures'],
  /** arcane and druidic foci are equipment as well */
  equipment: [
    'equipment',
    'commodities/treasure',
    'commodities/gems',
    'weapons/wands',
    'weapons/staves',
  ],
  consumable: [
    'consumables',
    'weapons/thrown',
    'weapons/ammunition',
    'sundries/scrolls',
    'commodities',
  ],
  tool: ['tools', 'sundries', 'skills/trades', 'containers', 'equipment/head'],
  loot: ['commodities', 'sundries', 'equipment', 'containers'],
  container: ['containers'],
  spell: ['magic', 'skills', 'creatures/abilities'],
};
/** Other types search everywhere but here; portraits of people only suit backgrounds. */
const ANYWHERE_BUT: Record<string, string[]> = {
  background: ['dice', 'pings', 'svg'],
  default: ['dice', 'pings', 'svg', 'environment/people'],
};

const STOPWORDS = new Set(
  (
    'the and you your can with that this for when have has are its which until once use uses ' +
    'feet foot range turn action bonus reaction level creature target roll saving throw check ' +
    'damage hit point long short rest end start minute hour round gain take make also each any ' +
    'one two three four five more than other see chapter table proficiency modifier equal ' +
    'number half instead while within into from they them their there these those per' +
    ' all not but can’t cannot don’t yourself something someone same would could only'
  ).split(/\s+/),
);

/** "Claws," → "claw"; "Abilities" → "ability". */
export function normalize(word: string): string {
  let w = word.toLowerCase();
  if (w.length > 4 && w.endsWith('ies')) w = w.slice(0, -3) + 'y';
  else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
  return w;
}

export function wordsOf(text: string): string[] {
  return (text.toLowerCase().match(/[a-z]+/g) ?? [])
    .filter((w) => w.length > 2 && !STOPWORDS.has(w))
    .map(normalize);
}

interface Indexed {
  entry: IconEntry;
  /** word → how much it says about this icon */
  words: Map<string, number>;
}

/** One word of the item: itself and its translations, each with the weight it counts with. */
type QueryWord = Map<string, number>;

export class IconMatcher {
  private icons: Indexed[];
  private idf = new Map<string, number>();

  /** icon paths that exist in this Foundry version */
  private known: Set<string>;

  constructor(
    entries: IconEntry[],
    private usage: IconUsage = NO_USAGE,
  ) {
    this.known = new Set(entries.map((e) => e.src));
    this.icons = entries.map((entry) => {
      const words = new Map<string, number>();
      const add = (text: string, strength: number): void => {
        for (const w of wordsOf(text)) words.set(w, Math.max(words.get(w) ?? 0, strength));
      };
      add(entry.folder, FOLDER_STRENGTH);
      add(entry.tags, TAG_STRENGTH);
      add(entry.name, NAME_STRENGTH);
      return { entry, words };
    });
    const df = new Map<string, number>();
    for (const icon of this.icons)
      for (const w of icon.words.keys()) df.set(w, (df.get(w) ?? 0) + 1);
    for (const [w, n] of df) this.idf.set(w, Math.log(this.icons.length / n));
  }

  match(query: IconQuery): IconMatch | null {
    const official = officialIcon(this.usage, query.type, query.name);
    if (official && this.known.has(official))
      return { src: official, score: 100, why: ['official'] };
    const words = this.queryWords(query);
    const folders = FOLDERS[query.type];
    const excluded = ANYWHERE_BUT[query.type] ?? ANYWHERE_BUT.default;
    const allowed = (f: string): boolean =>
      folders ? folders.some((p) => f.startsWith(p)) : !excluded.some((p) => f.startsWith(p));
    const scored: { icon: Indexed; score: number; why: string[] }[] = [];
    for (const icon of this.icons) {
      if (!allowed(icon.entry.folder)) continue;
      let score = 0;
      const why: string[] = [];
      for (const variants of words) {
        let bestWord = '';
        let bestValue = 0;
        let total = 0;
        for (const [w, weight] of variants) {
          const value = weight * (icon.words.get(w) ?? 0) * (this.idf.get(w) ?? 0);
          total += value;
          if (value > bestValue) [bestWord, bestValue] = [w, value];
        }
        if (!bestValue) continue;
        score += bestValue + SECOND_MATCHES * (total - bestValue);
        if (!why.includes(bestWord)) why.push(bestWord);
      }
      if (score) scored.push({ icon, score, why });
    }
    const top = Math.max(0, ...scored.map((s) => s.score));
    if (top < MIN_SCORE) return null;
    // nearly as good as the best: the item's name decides, the same way on every import
    const near = scored
      .filter((s) => s.score >= top * NEAR_BEST)
      .sort((a, b) => b.score - a.score || a.icon.entry.src.localeCompare(b.icon.entry.src));
    const pick = near[hash(query.name) % near.length];
    return { src: pick.icon.entry.src, score: Math.round(pick.score * 10) / 10, why: pick.why };
  }

  /** The item's words, each once, with the weight of the most telling place it occurs in. */
  private queryWords(query: IconQuery): QueryWord[] {
    const weightOf = new Map<string, number>();
    const add = (words: string[], weight: number): void => {
      for (const w of words) weightOf.set(w, Math.max(weightOf.get(w) ?? 0, weight));
    };
    add(wordsOf(query.description ?? '').slice(0, DESCRIPTION_WORDS), DESCRIPTION_WEIGHT);
    add(wordsOf((query.hints ?? []).join(' ')), HINT_WEIGHT);
    add(wordsOf(query.name), NAME_WEIGHT);
    return [...weightOf].map(([word, weight]) => {
      const concepts = CONCEPTS[word];
      // A translated word looks like its translations; it only matches itself when listed
      // there ("mark" of a dragonmark is a sigil, not the crosshair-mark icon).
      if (!concepts) return new Map([[word, weight]]);
      const variants: QueryWord = new Map();
      concepts.forEach((concept, i) => {
        const w = normalize(concept);
        const factor = w === word ? 1 : CONCEPT_FACTOR * Math.max(0.5, 1 - CONCEPT_DECAY * i);
        if (!variants.has(w)) variants.set(w, weight * factor);
      });
      return variants;
    });
  }
}

function hash(text: string): number {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

let shared: Promise<IconMatcher> | null = null;

/** One matcher over all Foundry icons, built once and shared by every import. */
export function loadMatcher(moduleId: string): Promise<IconMatcher> {
  shared ??= loadIcons(moduleId).then(({ entries, usage }) => new IconMatcher(entries, usage));
  return shared;
}
