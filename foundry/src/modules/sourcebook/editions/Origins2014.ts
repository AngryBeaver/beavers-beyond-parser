import { Article, headingRank, looseKey, sectionOf, textOf, toHtml } from '../Article.js';
import {
  AbilityIncrease,
  BookBackground,
  BookEquipment,
  BookSpecies,
  BookTrait,
  LanguageGrant,
} from '../model.js';
import { linksIn, SIZES, traitsIn } from './Origins2024.js';
import { ABILITIES, COUNT_WORDS, listIn } from './RulesEdition.js';

/**
 * Races and backgrounds in the layout of the 2014 books (Player's Handbook 2014, Eberron: Rising
 * from the Last War, Guildmasters' Guide, Explorer's Guide to Wildemount …):
 *
 *   <h3>Changeling Traits</h3> <p>Your changeling character has the following traits.</p>
 *     <p><strong><em>Ability Score Increase.</em></strong> Your Charisma score increases by 2 …</p>
 *     <p><em>Age.</em> …</p> <p><em>Size.</em> … Your size is Medium.</p> <p><em>Speed.</em> …</p>
 *     <p><em>Shapechanger.</em> As an action, …</p>  <p><em>Languages.</em> …</p>
 *   Subraces, each with an "Ability Score Increase" of its own, follow the traits (PHB: <h3>Hill
 *   Dwarf</h3> next to <h3>Dwarf Traits</h3>), lie below them (<h4>Beasthide</h4>) or under a
 *   "… Subraces" heading. dnd5e has no subrace item: like the SRD's "Hill Dwarf", each subrace
 *   becomes a race of its own with the traits of both.
 *
 *   <h3>House Agent</h3> <p>intro</p>
 *     <p><strong>Skill Proficiencies:</strong> Investigation, Persuasion</p>
 *     <p><strong>Tool Proficiency:</strong> …</p> <p><strong>Languages:</strong> Two of your choice</p>
 *     <p><strong>Equipment:</strong> A set of fine clothes, …, and a purse containing 20 gp</p>
 *     <h4>Feature: House Connections</h4> …
 *
 * Variants that change a race of another book ("Variant Human: Mark of Making", "Halfling
 * Subrace: Mark of Healing") have no race to combine with here; they stay journal text.
 */

/** Traits that are part of the race item itself, not trait items of their own. */
const BUILT_IN =
  /^(ability score increases?|age|alignment|size|speed|languages?|subraces?|creature type)$/i;

/** "Changeling Traits", "Goblin Racial Traits" → the race. */
const TRAITS_HEADING = /^(.+?)(?: Racial)? Traits$/i;

export function readSpecies2014(article: Article): BookSpecies[] {
  return article.headings.flatMap((heading) => {
    const base = TRAITS_HEADING.exec(textOf(heading))?.[1];
    if (!base || /^racial$/i.test(base)) return [];
    const race = raceSection(heading);
    if (!race.traits.some((t) => /^speed$/i.test(t.name))) return [];

    const subraces = subraceHeadings(article, heading)
      .map((h) => ({ heading: h, ...raceSection(h) }))
      .filter((s) => s.traits.some((t) => /^ability score increases?$/i.test(t.name)));
    if (!subraces.length) return [species(base, [heading], race.traits)];
    return subraces.map((sub) => {
      const name = textOf(sub.heading);
      return species(
        looseKey(name).includes(looseKey(base)) ? name : `${name} ${base}`,
        [heading, sub.heading],
        [...race.traits.filter((t) => !/^subraces?$/i.test(t.name)), ...sub.traits],
      );
    });
  });
}

export function readBackgrounds2014(article: Article): BookBackground[] {
  return article.headings.flatMap((heading) => {
    const intro = sectionOf(heading, true);
    const line = labelled(intro);
    if (!line('Skill Proficiencies')) return [];
    const featureHeading = article.childrenOf(heading).find((h) => /^Feature:/i.test(textOf(h)));

    const skillText = line('Skill Proficiencies').replace(/,?\s*as appropriate\b.*$/i, '');
    // "History, plus your choice of one from among Arcana, Nature, and Religion",
    // "Choose two from among Deception, Insight, Persuasion, and Stealth"
    const plus =
      /^(.*?),?\s*plus (?:your choice of )?(\w+) (?:from among|of) (.+?)\.?$/i.exec(skillText) ??
      /^()choose (\w+) (?:from among|of) (.+?)\.?$/i.exec(skillText);
    const tools = line('Tool Proficiencies') || line('Tool Proficiency');
    // "One type of artisan's tools", "One type of gaming set"
    const toolKind = /^one (?:type|kind) of (.+?)(?: of your choice)?\.?$/i.exec(tools)?.[1];
    const equipment = line('Equipment');
    return [
      {
        name: textOf(heading).replace(/^Background:\s*/i, ''),
        description: toHtml(
          sectionOf(heading).filter((el) => !featureHeading || !isWithin(el, featureHeading)),
        ),
        abilities: [],
        feat: '',
        skills: listIn(plus ? plus[1] : skillText),
        skillChoices: plus
          ? [{ trait: 'skills', count: count(plus[2]), names: listIn(plus[3]) }]
          : [],
        // "Two proficiencies from the House Tool Proficiencies table" is left to the player
        tools: toolKind || /\btable\b/i.test(tools) ? [] : listIn(tools),
        toolChoices: toolKind ? [capitalize(toolKind)] : [],
        languages: languagesIn(line('Languages')),
        equipment: equipmentIn(equipment, linksIn(wrap(intro)), toolKind),
        wealth: '',
        feature: featureHeading
          ? {
              name: textOf(featureHeading).replace(/^Feature:\s*/i, ''),
              level: 0,
              html: toHtml(sectionOf(featureHeading)),
            }
          : undefined,
      },
    ];
  });
}

// ── Races ─────────────────────────────────────────────────────────────────────

/** The traits a heading's own section lists (up to the next heading). */
function raceSection(heading: Element): { traits: BookTrait[] } {
  return { traits: traitsIn(sectionOf(heading, true), traitLead2014) };
}

/**
 * Headings that may hold subraces of the race whose traits are under `traits`: those below it,
 * the headings after it in the same section (PHB 2014), and those under a "… Subraces" heading.
 */
function subraceHeadings(article: Article, traits: Element): Element[] {
  const parent = article.parentOf(traits);
  const siblings = parent ? article.childrenOf(parent) : [];
  const after: Element[] = [];
  // up to the traits of the next race in the same section (ERLW: Goblin, Bugbear, Hobgoblin)
  for (const h of siblings.slice(siblings.indexOf(traits) + 1)) {
    if (TRAITS_HEADING.test(textOf(h))) break;
    after.push(h);
  }
  return [
    ...article.childrenOf(traits),
    ...after.flatMap((h) => (/subraces?$/i.test(textOf(h)) ? article.childrenOf(h) : [h])),
  ].filter((h) => headingRank(h) > 0 && !TRAITS_HEADING.test(textOf(h)));
}

function species(name: string, headings: Element[], traits: BookTrait[]): BookSpecies {
  const named = (pattern: RegExp): string =>
    traits
      .filter((t) => pattern.test(t.name))
      .map((t) => plain(t.html))
      .join(' ');
  const sizeText = named(/^size$/i);
  // "Your size is Medium.", "You are Medium or Small."
  const sizeWords = (/(?:size is|you are|you're)\s+([^.]*)/i.exec(sizeText)?.[1] ?? sizeText)
    .toLowerCase()
    .match(/[a-z]+/g);
  const darkvision = /(\d+)\s*feet/i.exec(named(/darkvision/i))?.[1];
  const creatureType = /you are an? (\w+)/i.exec(named(/^creature type$/i))?.[1];
  return {
    name,
    description: headings.map((h) => toHtml([h, ...sectionOf(h, true)])).join(''),
    creatureType: creatureType ?? 'Humanoid',
    sizes: [...new Set((sizeWords ?? []).map((w) => SIZES[w]).filter(Boolean))],
    sizeText: sizeText.replace(/\s+/g, ' ').trim(),
    // the subrace's speed, if it has one, comes last
    speed: parseInt(
      [...named(/^speed$/i).matchAll(/walking speed is (\d+) feet/gi)].pop()?.[1] ?? '30',
      10,
    ),
    darkvision: darkvision ? parseInt(darkvision, 10) : 0,
    traits: traits.filter((t) => !BUILT_IN.test(t.name)),
    abilityIncrease: abilityIncreaseIn(named(/^ability score increases?$/i)),
    languages: languagesIn(named(/^languages?$/i)),
  };
}

/**
 * "Your Constitution score increases by 2, and your Strength score increases by 1.",
 * "Your Charisma score increases by 2. In addition, one other ability score of your choice
 *  increases by 1.", "Your ability scores each increase by 1."
 */
export function abilityIncreaseIn(text: string): AbilityIncrease {
  const fixed: Record<string, number> = {};
  if (/ability scores each increase by (\d)/i.test(text)) {
    const n = parseInt(/each increase by (\d)/i.exec(text)![1], 10);
    for (const key of Object.values(ABILITIES)) fixed[key] = n;
    return { fixed, points: 0 };
  }
  // "your Dexterity increases by 1" (Wildhunt Shifter) leaves out "score"
  for (const m of text.matchAll(/(\w+)(?: score)? (?:increases|increase) by (\d)/gi)) {
    const key = ABILITIES[m[1].toLowerCase()];
    if (key) fixed[key] = (fixed[key] ?? 0) + parseInt(m[2], 10);
  }
  let points = 0;
  for (const m of text.matchAll(
    /(\w+) (?:other |different )?ability scores? of your choice (?:each )?increases? by (\d)/gi,
  ))
    points += count(m[1]) * parseInt(m[2], 10);
  // Tasha's custom origin and later books: "Increase one score by 2 and increase a different
  // score by 1, or increase three different scores by 1."
  if (!points && !Object.keys(fixed).length && /increase one score by 2/i.test(text)) points = 3;
  return { fixed, points };
}

/** "Common and two other languages of your choice", "Common, Elvish, and one extra language …" */
export function languagesIn(text: string): LanguageGrant {
  const clause = (/(?:speak, read, and write|speak, read and write)\s+([^.]*)/i.exec(text)?.[1] ??
    text.split('.')[0]) as string;
  const choice =
    /(\w+) (?:other |extra |additional )?languages? (?:of your choice|that you and your DM agree)/i.exec(
      clause,
    );
  // "Two of your choice", "Any one of your choice"
  const ofYourChoice = /^(?:any )?(\w+) of your choice/i.exec(clause.trim());
  const named = clause
    .replace(
      /(?:,\s*)?(?:and\s+)?(\w+) (?:other |extra |additional )?languages? of your choice.*$/i,
      '',
    )
    .replace(/^(\w+) of your choice$/i, '');
  return {
    names: listIn(named).filter((n) => /^[A-Z][\w’' -]*$/.test(n) && !/\bchoice\b/i.test(n)),
    choices: choice ? count(choice[1]) : ofYourChoice ? count(ofYourChoice[1]) : 0,
  };
}

/** A trait name at the start of a paragraph: bold or italic, or D&D Beyond's "Inline-Subhead". */
function traitLead2014(el: Element): Element | null {
  const lead = el.tagName === 'P' ? el.firstElementChild : null;
  if (!lead) return null;
  const marked =
    /^(STRONG|EM|B|I)$/.test(lead.tagName) || /subhead/i.test(lead.getAttribute('class') ?? '');
  const text = textOf(lead);
  return marked && /\.$/.test(text) && textOf(el).startsWith(text) ? lead : null;
}

// ── Backgrounds ───────────────────────────────────────────────────────────────

/** "Skill Proficiencies: …" lines among the elements, read by label. */
function labelled(elements: Element[]): (label: string) => string {
  const lines = new Map<string, string>();
  for (const el of elements) {
    const text = textOf(el);
    const m = /^([A-Z][\w ]{2,30}):\s*(.*)$/.exec(text);
    if (m && !lines.has(looseKey(m[1]))) lines.set(looseKey(m[1]), m[2].trim());
  }
  return (label) => lines.get(looseKey(label)) ?? '';
}

/**
 * "A set of fine clothes, house signet ring, identification papers, and a purse containing 20 gp":
 * the coins, and the items the book links to or names.
 */
function equipmentIn(
  text: string,
  links: Map<string, string>,
  toolKind: string | undefined,
): BookEquipment[] {
  const out: BookEquipment[] = [];
  // "a purse containing 20 gp" — not "a gem worth 10 gp", which is what an item is worth
  for (const coins of text.matchAll(/(?<!worth\s)(?<!\d)(\d+)\s*(cp|sp|ep|gp|pp)\b/gi))
    out.push({
      kind: 'currency',
      amount: parseInt(coins[1], 10),
      denomination: coins[2].toLowerCase(),
    });
  const parts = text
    .replace(/\(.*?\)/g, '')
    .split(/,|\band\b/)
    .map((p) => p.trim())
    .filter((p) => p && !/\d+\s*(cp|sp|ep|gp|pp)\b/i.test(p));
  for (const part of parts) {
    // "a set of fine clothes", "an Azorius insignia", "two candles"
    const counted = /^(one|two|three|four|five|ten|\d+)\s+(.+)$/i.exec(part);
    const name = (counted?.[2] ?? part)
      .replace(/^(?:a|an|the)\s+/i, '')
      .replace(/^(?:set|pair|bottle|vial|pouch|case) of\s+/i, '')
      .replace(/\.$/, '');
    if (toolKind && looseKey(name).includes(looseKey(toolKind))) {
      out.push({ kind: 'tool', name: capitalize(toolKind) });
      continue;
    }
    out.push({
      kind: 'item',
      name: capitalize(name),
      href: links.get(looseKey(name)) ?? '',
      count: counted ? count(counted[1]) : 1,
    });
  }
  return out;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const count = (word: string): number =>
  parseInt(word, 10) || COUNT_WORDS[word.toLowerCase()] || (/^ten$/i.test(word) ? 10 : 1);

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

function plain(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ');
}

/** Whether `el` is `heading` or lies in its section. */
function isWithin(el: Element, heading: Element): boolean {
  return el === heading || sectionOf(heading).includes(el);
}

/** The elements as children of one element, for querying their links. */
function wrap(elements: Element[]): Element {
  const box = (elements[0]?.ownerDocument ?? document).createElement('div');
  for (const el of elements) box.append(el.cloneNode(true));
  return box;
}
