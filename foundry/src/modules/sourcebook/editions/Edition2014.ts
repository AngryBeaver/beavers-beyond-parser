import { Article, firstLineOf, looseKey, sectionOf, textOf, toHtml } from '../Article.js';
import { readProgressionTable } from '../ClassTable.js';
import {
  BookBackground,
  BookClass,
  BookFeat,
  BookFeature,
  BookSpecies,
  BookSubclass,
  ClassBasics,
} from '../model.js';
import {
  abilitiesIn,
  armorIn,
  COUNT_WORDS,
  listIn,
  RulesEdition,
  spellAbilityIn,
  weaponsIn,
} from './RulesEdition.js';
import { readBackgrounds2014, readSpecies2014 } from './Origins2014.js';

/** "3rd-level Rune Knight feature", "1st-level ranger feature, which replaces …" */
const FEATURE_MARKER = /^(\d+)(?:st|nd|rd|th)-level (.+?) feature\b/i;
/** A name with features but no section of its own is an optional feature for another book's subclass. */
const MIN_FEATURES_OF_A_SUBCLASS = 3;

interface MarkedFeature {
  heading: Element;
  owner: string;
  feature: BookFeature;
}

/**
 * 2014 books (Tasha's Cauldron, Xanathar's Guide …):
 *
 *   <h1>Artificer</h1>  <h3>Hit Points</h3> <p>Hit Dice: 1d8 …</p>  <h3>Proficiencies</h3> …
 *   <h2>Class Features</h2>
 *     <h3>Spellcasting</h3> <p><em>1st-level artificer feature</em></p> …
 *   <h2>Artificer Specialists</h2>
 *     <h3>Alchemist</h3> <p>intro</p>
 *       <h4>Alchemist Spells</h4> <p><em>3rd-level Alchemist feature</em></p> …
 *
 *   Feats: a "Feats" chapter or section, one heading per feat, "Prerequisite: …" below it.
 */
export class Edition2014 implements RulesEdition {
  readonly version = '2014' as const;

  /** Class features marked "3rd-level … feature", races with an "Ability Score Increase" trait, or
   * backgrounds with a "Feature: …" — books with races only (Volo's) are 2014 books as well. */
  recognizes(article: Article): boolean {
    return (
      article.headings.some(
        (h) => FEATURE_MARKER.test(firstLineOf(h)) || /^Feature: /i.test(textOf(h)),
      ) || /Ability Score Increase\.\s*Your \w+ score increases by \d/i.test(article.text)
    );
  }

  readClass(article: Article): BookClass | null {
    const marked = this.markedFeatures(article);
    if (!marked.length) return null;

    const className = article.title;
    const classFeatures: MarkedFeature[] = [];
    const subclasses: Array<{ heading: Element | undefined; sub: BookSubclass }> = [];
    for (const [owner, features] of groupBy(marked, (m) => looseKey(m.owner))) {
      if (owner === looseKey(className)) {
        classFeatures.push(...features);
        continue;
      }
      const heading = this.subclassHeading(article, features[0].owner);
      if (!heading && features.length < MIN_FEATURES_OF_A_SUBCLASS) {
        classFeatures.push(...features);
        continue;
      }
      subclasses.push({
        heading,
        sub: {
          name: heading ? textOf(heading) : features[0].owner,
          description: heading ? toHtml(sectionOf(heading, true)) : '',
          features: features.map((m) => m.feature),
        },
      });
    }

    const table = readProgressionTable(article);
    const featuresSection = classFeatures[0] && this.topSection(article, classFeatures[0].heading);
    const firstSubclass = subclasses.find((s) => s.heading)?.heading;
    const subclassesSection = firstSubclass && this.topSection(article, firstSubclass);
    return {
      name: className,
      complete: !!table && classFeatures.length > 0,
      description: featuresSection ? toHtml(article.before(featuresSection)) : '',
      basics: table ? this.readBasics(article) : null,
      table,
      features: classFeatures.map((m) => m.feature),
      subclasses: subclasses.map((s) => s.sub),
      subclassLevel: Math.min(...subclasses.flatMap((s) => s.sub.features.map((f) => f.level)), 20),
      extraHtml: featuresSection
        ? toHtml(
            article
              .childrenOf(featuresSection)
              .filter((h) => !FEATURE_MARKER.test(firstLineOf(h)))
              .flatMap((h) => [h, ...sectionOf(h)]),
          )
        : '',
      sections: {
        features: featuresSection ? textOf(featuresSection) : undefined,
        subclasses: subclassesSection ? textOf(subclassesSection) : undefined,
      },
    };
  }

  /** Races ("Ability Score Increase.", "Languages." traits) and their subraces: see Origins2014. */
  readSpecies(article: Article): BookSpecies[] {
    return readSpecies2014(article);
  }

  readBackgrounds(article: Article): BookBackground[] {
    return readBackgrounds2014(article);
  }

  readFeats(article: Article): BookFeat[] {
    const section = /^feats$/i.test(article.title)
      ? article.headings.find((h) => h.tagName === 'H1')
      : article.heading(/^feats$/i);
    if (!section) return [];
    return article.childrenOf(section).map((h) => {
      const body = sectionOf(h);
      const first = textOf(body[0]);
      const prerequisite = /^Prerequisites?:/i.test(first)
        ? first.replace(/^Prerequisites?:\s*/i, '')
        : '';
      return {
        name: textOf(h),
        category: '',
        subtype: '',
        prerequisite,
        level: parseInt(/(\d+)(?:st|nd|rd|th) level/i.exec(prerequisite)?.[1] ?? '', 10) || null,
        html: toHtml(prerequisite ? body.slice(1) : body),
      };
    });
  }

  private markedFeatures(article: Article): MarkedFeature[] {
    return article.headings.flatMap((heading) => {
      const marker = FEATURE_MARKER.exec(firstLineOf(heading));
      if (!marker) return [];
      return [
        {
          heading,
          owner: marker[2],
          feature: {
            name: textOf(heading),
            level: parseInt(marker[1], 10),
            html: toHtml(sectionOf(heading).slice(1)),
          },
        },
      ];
    });
  }

  /** "Circle of the Stars feature" belongs to the section headed "Circle of Stars". */
  private subclassHeading(article: Article, owner: string): Element | undefined {
    const withoutArticle = (text: string): string => looseKey(text.replace(/\bthe\b/gi, ''));
    return (
      article.headings.find((h) => looseKey(textOf(h)) === looseKey(owner)) ??
      article.headings.find((h) => withoutArticle(textOf(h)) === withoutArticle(owner))
    );
  }

  /** The <h2> section a heading lies in. */
  private topSection(article: Article, heading: Element): Element | undefined {
    let h: Element | undefined = heading;
    while (h && h.tagName !== 'H2') h = article.parentOf(h);
    return h;
  }

  /** The "Hit Points" and "Proficiencies" blocks: "Armor: Light armor, medium armor, shields". */
  private readBasics(article: Article): ClassBasics {
    const flat = article.text.replace(/\s+/g, ' ');
    // The value of a "Label: value" line; the next label starts where the value ends.
    const line = (label: string): string =>
      new RegExp(
        `${label}:\\s*(.*?)\\s*(?:(?:Armor|Weapons|Tools|Saving Throws|Skills):|Equipment|Hit Points|$)`,
        'i',
      )
        .exec(flat)?.[1]
        ?.replace(/(?:The|You)\s.*$/, '') ?? '';

    const skills = /Choose (\w+) (?:skills? )?from (.+)/i.exec(line('Skills'));
    return {
      hitDie: parseInt(/Hit Dic?e:\s*(?:1)?d(\d+)/i.exec(flat)?.[1] ?? '8', 10),
      primaryAbilities: [],
      saves: abilitiesIn(line('Saving Throws')),
      armor: armorIn(line('Armor')),
      weapons: weaponsIn(line('Weapons')),
      skills: {
        count: COUNT_WORDS[skills?.[1]?.toLowerCase() ?? ''] ?? 0,
        names: listIn(skills?.[2] ?? ''),
      },
      spellAbility: spellAbilityIn(flat),
    };
  }
}

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return groups;
}
