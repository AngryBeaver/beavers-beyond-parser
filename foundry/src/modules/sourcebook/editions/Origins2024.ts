import { Article, looseKey, sectionOf, textOf, toHtml } from '../Article.js';
import {
  BookBackground,
  BookEquipment,
  BookSpecies,
  BookTrait,
  ProficiencyChoice,
} from '../model.js';
import { abilitiesIn, COUNT_WORDS, listIn } from './RulesEdition.js';

/**
 * Species and backgrounds in the layout of the 2024 books (Player's Handbook 2024, Forge of the
 * Artificer):
 *
 *   <h3>Changeling</h3> <p>introduction</p>
 *     <h4>Changeling Traits</h4>
 *     <div><p><strong>Creature Type:</strong> Fey</p> <p><strong>Size:</strong> …</p> …</div>
 *     <p><strong><em>Shape-Shifter.</em></strong> As an action, …</p>
 *
 *   <h3>Aberrant Heir</h3> <figure/>
 *   <div><p><strong>Ability Scores:</strong> Strength, Constitution, Charisma</p>
 *        <p><strong>Feat:</strong> Aberrant Dragonmark …</p> … </div>
 */

export const SIZES: Record<string, string> = {
  tiny: 'tiny',
  small: 'sm',
  medium: 'med',
  large: 'lg',
  huge: 'huge',
  gargantuan: 'grg',
};

export function readSpecies(article: Article): BookSpecies[] {
  return article.headings.flatMap((heading) => {
    const block = statBlock(heading, 'Creature Type');
    if (!block) return [];
    // "Changeling Traits" under "Changeling": the species is the section around the traits
    const traitsOf = /^(.+) Traits$/i.exec(textOf(heading))?.[1];
    const parent = article.parentOf(heading);
    const section = traitsOf && looseKey(textOf(parent)) === looseKey(traitsOf) ? parent! : heading;

    const line = labelledLines(block);
    const traitElements = sectionOf(heading).filter((el) => el !== block);
    const sizeText = line('Size');
    return [
      {
        name: textOf(section),
        description: toHtml(sectionOf(section)),
        creatureType: line('Creature Type'),
        sizes: (sizeText.toLowerCase().match(/[a-z]+/g) ?? []).map((w) => SIZES[w]).filter(Boolean),
        sizeText,
        speed: parseInt(/\d+/.exec(line('Speed'))?.[0] ?? '30', 10),
        darkvision: parseInt(
          /Darkvision with a range of (\d+) feet/i.exec(
            traitElements.map((el) => textOf(el)).join(' '),
          )?.[1] ?? '0',
          10,
        ),
        traits: traitsIn(traitElements),
      },
    ];
  });
}

export function readBackgrounds(article: Article): BookBackground[] {
  return article.headings.flatMap((heading) => {
    const block = statBlock(heading, 'Ability Scores');
    if (!block) return [];
    const line = labelledLines(block);
    if (!line('Feat')) return [];

    const tools = line('Tool Proficiency') || line('Tool Proficiencies');
    const toolChoice = /^Choose (?:one|a) kind of (.+?)\.?$/i.exec(tools)?.[1];
    const equipment = line('Equipment');
    // "Choose A or B: (A) Dagger, …, 16 GP; or (B) 50 GP"
    const optionA = /\(A\)\s*(.*?)(?:;\s*or\s*\(B\)|$)/i.exec(equipment)?.[1] ?? equipment;
    const toolChoices = toolChoice ? [toolChoice] : [];
    return [
      {
        name: textOf(heading),
        description: toHtml(sectionOf(heading)),
        abilities: abilitiesIn(line('Ability Scores')),
        // "Magic Initiate (Cleric)", "Aberrant Dragonmark (see “Dragonmark Feats”)"
        feat: line('Feat').replace(/\s*\(.*$/, ''),
        skills: listIn(line('Skill Proficiencies')),
        tools: toolChoice ? [] : listIn(tools),
        toolChoices,
        equipment: equipmentIn(optionA, linksIn(block), toolChoices),
        wealth: /\(B\)\s*(\d+)\s*GP/i.exec(equipment)?.[1] ?? '',
      },
    ];
  });
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** The block of "Label: value" lines at the start of a section, when it starts with `label`. */
function statBlock(heading: Element, label: string): Element | undefined {
  const starts = new RegExp(`^${label}:`, 'i');
  return sectionOf(heading, true).find((el) => starts.test(textOf(el)));
}

/** "Creature Type: Fey" lines of a stat block, read by label. */
function labelledLines(block: Element): (label: string) => string {
  const lines = new Map<string, string>();
  for (const p of Array.from(block.querySelectorAll('p'))) {
    const text = textOf(p);
    const colon = text.indexOf(':');
    if (colon > 0) lines.set(looseKey(text.slice(0, colon)), text.slice(colon + 1).trim());
  }
  return (label) => lines.get(looseKey(label)) ?? '';
}

/**
 * Traits start with a bold italic name ("Shape-Shifter."); the paragraphs after one belong to
 * it, including options in plain bold ("Beasthide."). Paragraphs before the first trait are left
 * out. `leadOf` finds the name of a trait at the start of a paragraph.
 */
export function traitsIn(
  elements: Element[],
  leadOf: (el: Element) => Element | null = traitLead,
): BookTrait[] {
  const traits: { name: string; parts: Element[] }[] = [];
  for (const el of elements) {
    const lead = leadOf(el);
    if (lead) {
      const first = el.cloneNode(true) as Element;
      first.firstElementChild?.remove();
      traits.push({ name: textOf(lead).replace(/\.$/, ''), parts: [first] });
    } else {
      traits.at(-1)?.parts.push(el);
    }
  }
  return traits.map((t) => {
    const text = t.parts.map((el) => textOf(el)).join(' ');
    return { name: t.name, level: 0, html: toHtml(t.parts), ...grantsIn(text) };
  });
}

const count = (word: string): number => parseInt(word, 10) || COUNT_WORDS[word.toLowerCase()] || 1;

/**
 * What a trait grants for good: resistances and proficiency choices. A proficiency that changes
 * with each Long Rest ("Skill Versatility") is left to the player.
 */
export function grantsIn(text: string): Pick<BookTrait, 'resistances' | 'choices' | 'skills'> {
  // "Resistance to Poison damage" (2024), "resistance against poison damage" (2014)
  const resistances = Array.from(
    text.matchAll(/Resistance (?:to|against) (\w+) damage/gi),
    (m) => m[1][0].toUpperCase() + m[1].slice(1).toLowerCase(),
  );
  // "You have proficiency in the Athletics skill."
  const skills = Array.from(
    text.matchAll(/proficiency in the ([A-Z][\w ]*?) skill\b/g),
    (m) => m[1],
  );
  if (/Long Rest/i.test(text)) return { resistances, choices: [], skills };

  const choices: ProficiencyChoice[] = [];
  // "proficiency in two of the following skills of your choice: Deception, …, or Persuasion."
  const listed = /proficiency in (\w+) of the following skills[^:]*:\s*([^.]+)/i.exec(text);
  if (listed) choices.push({ trait: 'skills', count: count(listed[1]), names: listIn(listed[2]) });
  // "You gain one skill proficiency and one tool proficiency of your choice."
  const anySkill = /\b(\w+) skill proficienc/i.exec(text);
  if (!listed && anySkill) choices.push({ trait: 'skills', count: count(anySkill[1]), names: [] });
  const anyTool = /\b(\w+) tool proficienc/i.exec(text);
  if (anyTool) choices.push({ trait: 'tool', count: count(anyTool[1]), names: [] });
  return { resistances, choices, skills };
}

function traitLead(el: Element): Element | null {
  const lead = el.tagName === 'P' ? el.firstElementChild : null;
  if (!lead || !/^(STRONG|EM|B|I)$/.test(lead.tagName)) return null;
  const boldItalic = !!lead.querySelector('strong, em, b, i');
  return boldItalic && textOf(el).startsWith(textOf(lead)) ? lead : null;
}

export function linksIn(block: Element): Map<string, string> {
  return new Map(
    Array.from(block.querySelectorAll('a[href]'), (a) => [
      looseKey(textOf(a)),
      a.getAttribute('href') ?? '',
    ]),
  );
}

/** "Dagger, Disguise Kit, 2 Pouches, Artisan’s Tools (same as above), 16 GP" */
function equipmentIn(
  text: string,
  links: Map<string, string>,
  toolChoices: string[],
): BookEquipment[] {
  return text
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part): BookEquipment => {
      const coins = /^(\d+)\s*(CP|SP|EP|GP|PP)$/i.exec(part);
      if (coins) {
        return {
          kind: 'currency',
          amount: parseInt(coins[1], 10),
          denomination: coins[2].toLowerCase(),
        };
      }
      // "2 Pouches", "Paper (30 sheets)", "Artisan’s Tools (same as above)"
      const counted = /^(\d+)\s+(.+)$/.exec(part);
      const name = (counted?.[2] ?? part).replace(/\s*\(.*\)$/, '');
      const count = counted?.[1] ?? /\((\d+) \w+\)$/.exec(part)?.[1] ?? '1';
      if (toolChoices.some((t) => looseKey(t) === looseKey(name))) return { kind: 'tool', name };
      return {
        kind: 'item',
        name,
        href: links.get(looseKey(name)) ?? '',
        count: parseInt(count, 10),
      };
    });
}
