import { Article } from '../Article.js';
import { BookBackground, BookClass, BookFeat, BookSpecies, RulesVersion } from '../model.js';

/**
 * How the books of one rules edition lay out their rules content on D&D Beyond.
 *
 * 2014 books mark each feature with a line under its heading ("3rd-level Alchemist feature") and
 * state class basics in prose; 2024 books put the level into the heading ("Level 3: Experimental
 * Elixir"), list class basics in a "Core … Traits" table and tag feats with their category.
 */
export interface RulesEdition {
  readonly version: RulesVersion;

  /** Whether the article is written in this edition's layout. */
  recognizes(article: Article): boolean;

  /** The class described by a class chapter, or null for any other chapter. */
  readClass(article: Article): BookClass | null;

  readFeats(article: Article): BookFeat[];

  /** Character origins: species and backgrounds. */
  readSpecies(article: Article): BookSpecies[];
  readBackgrounds(article: Article): BookBackground[];
}

export const ABILITIES: Record<string, string> = {
  strength: 'str',
  dexterity: 'dex',
  constitution: 'con',
  intelligence: 'int',
  wisdom: 'wis',
  charisma: 'cha',
};

export const COUNT_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 };

/** Ability keys named in a text: "Constitution and Intelligence" → ["con", "int"]. */
export const abilitiesIn = (text: string): string[] =>
  (text.toLowerCase().match(/[a-z]+/g) ?? []).map((w) => ABILITIES[w]).filter(Boolean);

export const armorIn = (text: string): string[] =>
  (
    [
      ['light', 'lgt'],
      ['medium', 'med'],
      ['heavy', 'hvy'],
      ['shield', 'shl'],
    ] as const
  )
    .filter(([word]) => text.toLowerCase().includes(word))
    .map(([, key]) => key);

export const weaponsIn = (text: string): string[] =>
  (
    [
      ['simple', 'sim'],
      ['martial', 'mar'],
    ] as const
  )
    .filter(([word]) => text.toLowerCase().includes(word))
    .map(([, key]) => key);

/** "Intelligence is your spellcasting ability" → "int". */
export const spellAbilityIn = (text: string): string =>
  ABILITIES[/(\w+) is your spellcasting ability/i.exec(text)?.[1]?.toLowerCase() ?? ''] ?? '';

/** "Arcana, History, or Sleight of Hand" → ["Arcana", "History", "Sleight of Hand"]. */
export const listIn = (text: string): string[] =>
  text
    .split(/,|\bor\b|\band\b/)
    .map((s) => s.trim())
    .filter(Boolean);
