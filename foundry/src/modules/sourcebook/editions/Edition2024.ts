import { Article, firstLineOf, looseKey, sectionOf, textOf, toHtml } from '../Article.js';
import { levelsWith, readProgressionTable } from '../ClassTable.js';
import {
  BookBackground,
  BookClass,
  BookFeat,
  BookFeature,
  BookSpecies,
  BookSubclass,
  ClassBasics,
} from '../model.js';
import { readBackgrounds, readSpecies } from './Origins2024.js';
import {
  abilitiesIn,
  armorIn,
  COUNT_WORDS,
  listIn,
  RulesEdition,
  spellAbilityIn,
  weaponsIn,
} from './RulesEdition.js';

/** "Level 3: Experimental Elixir" */
const LEVEL_HEADING = /^Level (\d+): (.+)$/i;
/** "Origin Feat", "Dragonmark Feat (Prerequisite: Eberron Campaign)" */
const FEAT_LINE = /^(.+?) Feat(?:\s*\((.*)\))?$/i;
const FEAT_SUBTYPES: Record<string, string> = {
  origin: 'origin',
  general: 'general',
  fightingstyle: 'fightingStyle',
  epicboon: 'epicBoon',
};

/**
 * 2024 books (Player's Handbook 2024, Forge of the Artificer …):
 *
 *   <h1>The Artificer</h1>
 *   <table><caption><h2>Core Artificer Traits</h2></caption>…</table>
 *   <h2>Artificer Class Features</h2>  <table>Artificer Features</table>
 *     <h3>Level 1: Spellcasting</h3> …
 *   <h2>Artificer Subclasses</h2>
 *     <h3>Alchemist</h3> <p>intro</p>  <h4>Level 3: Experimental Elixir</h4> …
 *
 *   <h4>Mark of Detection</h4> <p><em>Dragonmark Feat (Prerequisite: …)</em></p>
 *
 *   Species and backgrounds: see Origins2024.
 */
export class Edition2024 implements RulesEdition {
  readonly version = '2024' as const;

  recognizes(article: Article): boolean {
    return article.headings.some(
      (h) => LEVEL_HEADING.test(textOf(h)) || FEAT_LINE.test(firstLineOf(h)),
    );
  }

  readClass(article: Article): BookClass | null {
    const featuresHeading = article.heading(/^.+ Class Features$/i);
    const subclassesHeading = article.heading(/^.+ Subclasses$/i);
    const name = /^(.+) (?:Class Features|Subclasses)$/i.exec(
      textOf(featuresHeading ?? subclassesHeading),
    )?.[1];
    if (!name) return null;

    const features = featuresHeading ? this.featuresUnder(article, featuresHeading) : [];
    const subclasses = subclassesHeading
      ? article.childrenOf(subclassesHeading).map((h) => this.subclass(article, h))
      : [];
    const table = readProgressionTable(article);
    return {
      name,
      complete: !!table && features.length > 0,
      description: featuresHeading ? toHtml(article.before(featuresHeading)) : '',
      basics: this.readBasics(article),
      table,
      features,
      subclasses: subclasses.filter((s) => s.features.length > 0),
      subclassLevel:
        levelsWith(table, /subclass$/i)[0] ??
        Math.min(3, ...subclasses.flatMap((s) => s.features.map((f) => f.level))),
      extraHtml: featuresHeading
        ? toHtml(
            article
              .childrenOf(featuresHeading)
              .filter((h) => !LEVEL_HEADING.test(textOf(h)))
              .flatMap((h) => [h, ...sectionOf(h)]),
          )
        : '',
      sections: {
        features: featuresHeading ? textOf(featuresHeading) : undefined,
        subclasses: subclassesHeading ? textOf(subclassesHeading) : undefined,
      },
    };
  }

  readSpecies(article: Article): BookSpecies[] {
    return readSpecies(article);
  }

  readBackgrounds(article: Article): BookBackground[] {
    return readBackgrounds(article);
  }

  readFeats(article: Article): BookFeat[] {
    const feats: BookFeat[] = [];
    for (const h of article.headings) {
      const line = FEAT_LINE.exec(firstLineOf(h));
      if (!line) continue;
      const category = line[1].trim();
      const prerequisite = (line[2] ?? '').replace(/^Prerequisites?:\s*/i, '');
      feats.push({
        name: textOf(h),
        category,
        subtype: FEAT_SUBTYPES[looseKey(category)] ?? '',
        prerequisite,
        level: parseInt(/Level (\d+)\+/i.exec(prerequisite)?.[1] ?? '', 10) || null,
        html: toHtml(sectionOf(h).slice(1)),
      });
    }
    return feats;
  }

  /** The "Level N: Name" headings directly in the section of `heading`. */
  private featuresUnder(article: Article, heading: Element): BookFeature[] {
    return sectionOf(heading)
      .filter((el) => article.headings.includes(el))
      .flatMap((h) => {
        const m = LEVEL_HEADING.exec(textOf(h));
        return m ? [{ name: m[2], level: parseInt(m[1], 10), html: toHtml(sectionOf(h)) }] : [];
      });
  }

  private subclass(article: Article, heading: Element): BookSubclass {
    return {
      name: textOf(heading),
      description: toHtml(sectionOf(heading, true)),
      features: this.featuresUnder(article, heading),
    };
  }

  /** The "Core Artificer Traits" table: Primary Ability, Hit Point Die, Saving Throw … */
  private readBasics(article: Article): ClassBasics | null {
    const table = article
      .tables()
      .find((t) => /^Core .+ Traits$/i.test(textOf(t.caption?.querySelector('h1,h2,h3,h4'))));
    if (!table) return null;
    const traits = new Map(
      Array.from(table.rows, (row) => [looseKey(textOf(row.cells[0])), textOf(row.cells[1])]),
    );
    const trait = (label: string): string => traits.get(looseKey(label)) ?? '';

    // "Choose 2: Arcana, History, …, or Sleight of Hand"
    const skills = /^Choose (\w+):?\s*(.*)$/i.exec(trait('Skill Proficiencies'));
    return {
      hitDie: parseInt(/d(\d+)/i.exec(trait('Hit Point Die'))?.[1] ?? '8', 10),
      primaryAbilities: abilitiesIn(trait('Primary Ability')),
      saves: abilitiesIn(trait('Saving Throw Proficiencies')),
      armor: armorIn(trait('Armor Training')),
      weapons: weaponsIn(trait('Weapon Proficiencies')),
      skills: {
        count:
          parseInt(skills?.[1] ?? '', 10) || COUNT_WORDS[skills?.[1]?.toLowerCase() ?? ''] || 0,
        names: listIn(skills?.[2] ?? ''),
      },
      spellAbility: spellAbilityIn(article.text),
    };
  }
}
