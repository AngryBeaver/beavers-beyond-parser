/**
 * The rules content of a sourcebook as the book states it, independent of D&D Beyond's markup
 * and of how dnd5e stores it.
 */

export type RulesVersion = '2014' | '2024';

export interface BookFeature {
  name: string;
  level: number;
  html: string;
}

export interface BookSubclass {
  name: string;
  /** Introduction of the subclass, without its features. */
  description: string;
  features: BookFeature[];
}

/** The facts of a class the book states once (traits table or "Proficiencies" block). */
export interface ClassBasics {
  hitDie: number;
  /** Ability keys: "int". */
  primaryAbilities: string[];
  saves: string[];
  /** dnd5e armor proficiency keys: "lgt", "med", "hvy", "shl". */
  armor: string[];
  /** dnd5e weapon proficiency keys: "sim", "mar". */
  weapons: string[];
  /** "Choose 2: Arcana, History, …" */
  skills: { count: number; names: string[] };
  spellAbility: string;
}

/** One row of the class table: "3 | +2 | Artificer Subclass | 4 | 2 | …". */
export interface ProgressionRow {
  level: number;
  features: string[];
  /** Column name → cell text, for the columns that scale with level ("Plans Known"). */
  values: Record<string, string>;
  /** Spell slots per spell level, index 0 = level 1 slots. */
  slots: number[];
}

export interface ProgressionTable {
  /** The columns in `values`, in table order. */
  scaleColumns: string[];
  /** Highest spell level the slot columns go to; 0 without slots. */
  maxSpellLevel: number;
  /** "Spell Slots" + "Slot Level" columns, as for the Warlock. */
  pactMagic: boolean;
  rows: ProgressionRow[];
}

/**
 * A class chapter. `complete` is set when the chapter defines the whole class (a new class);
 * otherwise it adds subclasses or optional features to a class from another book.
 */
export interface BookClass {
  name: string;
  complete: boolean;
  /** Everything the chapter says before the class features: introduction, traits, multiclassing. */
  description: string;
  basics: ClassBasics | null;
  table: ProgressionTable | null;
  features: BookFeature[];
  subclasses: BookSubclass[];
  /** The level at which the subclass is chosen. */
  subclassLevel: number;
  /** Parts of the class features section that are no feature (the class spell list). */
  extraHtml: string;
  /** Section (top-level heading) texts of the chapter, for laying out its journal. */
  sections: {
    /** "Artificer Class Features" — shown by the class page itself. */
    features?: string;
    /** "Artificer Subclasses" — replaced by one subclass page each. */
    subclasses?: string;
  };
}

export interface BookFeat {
  name: string;
  /** dnd5e feat subtype ("origin", "general", "fightingStyle", "epicBoon") or '' for others. */
  subtype: string;
  /** Category as the book names it ("Dragonmark"), for the compendium folder. */
  category: string;
  prerequisite: string;
  /** Minimum character level from the prerequisite ("Level 4+"). */
  level: number | null;
  html: string;
}

/** A choice of proficiencies; no names means any skill or tool. */
export interface ProficiencyChoice {
  trait: 'skills' | 'tool';
  count: number;
  names: string[];
}

/** A species trait, with what it grants that dnd5e tracks on the character. */
export interface BookTrait extends BookFeature {
  /** Damage types: "Resistance to Poison damage" → ["Poison"]. */
  resistances: string[];
  /** "proficiency in two of the following skills of your choice: …" */
  choices: ProficiencyChoice[];
  /** Skills granted outright: "You have proficiency in the Athletics skill." */
  skills?: string[];
}

/** A 2014 ability score increase: "Your Charisma score increases by 2, and one other … by 1." */
export interface AbilityIncrease {
  /** Ability key → increase: { cha: 2 }. */
  fixed: Record<string, number>;
  /** Points of +1 the player places freely. */
  points: number;
}

/** "Common and two other languages of your choice" → names ["Common"], choices 2. */
export interface LanguageGrant {
  names: string[];
  choices: number;
}

/** A species ("Changeling") with its stat block and its traits. */
export interface BookSpecies {
  name: string;
  /** The whole species section: introduction, stat block and traits. */
  description: string;
  /** "Fey", "Humanoid" */
  creatureType: string;
  /** dnd5e size keys to choose from: ["med", "sm"]. */
  sizes: string[];
  /** The size line as written: "Medium (about 4–7 feet tall) or Small (…)". */
  sizeText: string;
  speed: number;
  /** Darkvision range in feet, 0 without. */
  darkvision: number;
  /** Traits, all gained at character creation (level 0). */
  traits: BookTrait[];
  /** 2014 species raise ability scores themselves; 2024 species leave that to the background. */
  abilityIncrease?: AbilityIncrease;
  /** 2014 species grant languages; in 2024 the background does. */
  languages?: LanguageGrant;
}

/** One part of a background's equipment option "(A) Dagger, 2 Pouches, 16 GP". */
export type BookEquipment =
  | { kind: 'item'; name: string; href: string; count: number }
  | { kind: 'currency'; amount: number; denomination: string }
  /** "Artisan's Tools (same as above)": a kind of tool, not a specific one. */
  | { kind: 'tool'; name: string };

/** A background: ability scores and feat (2024) or feature (2014), proficiencies and equipment. */
export interface BookBackground {
  name: string;
  description: string;
  /** Ability keys the background may raise: ["str", "con", "cha"]. */
  abilities: string[];
  /** Name of the granted feat ("Magic Initiate"). */
  feat: string;
  skills: string[];
  /** Named tools ("Disguise Kit"). */
  tools: string[];
  /** Kinds of tools to choose one from ("Artisan's Tools"). */
  toolChoices: string[];
  /** Option A of "Choose A or B". */
  equipment: BookEquipment[];
  /** Gold pieces of option B: "50". */
  wealth: string;
  /** 2014: "plus your choice of one from among Arcana, Nature, and Religion". */
  skillChoices?: ProficiencyChoice[];
  /** 2014: the background's feature ("Feature: House Connections") instead of a feat. */
  feature?: BookFeature;
  /** 2014: the languages it states; 2024 backgrounds give Common and two standard languages. */
  languages?: LanguageGrant;
}

export interface BookChapter {
  class: BookClass | null;
  feats: BookFeat[];
  species: BookSpecies[];
  backgrounds: BookBackground[];
}
