import { formatIdentifier } from './Identifier.js';
import { advancements, ItemData, usesOf } from './Dnd5eItems.js';
import {
  AbilityIncrease,
  BookBackground,
  BookSpecies,
  BookTrait,
  LanguageGrant,
  ProficiencyChoice,
} from './model.js';
import { ABILITIES } from './editions/RulesEdition.js';
import { TraitKeys } from './TraitKeys.js';

/**
 * dnd5e items for character origins, shaped like those of the Player's Handbook 2024 module:
 *   species → size, speed, darkvision, creature type; grants its traits, plus the resistances
 *             and proficiency choices the traits give
 *   trait   → a "species feature" feat item
 *   background → ability score increase, skill and tool proficiencies, the feat, languages and
 *                starting equipment
 */

export function speciesTraitItem(trait: BookTrait, species: string): ItemData {
  return {
    name: trait.name,
    type: 'feat',
    system: {
      description: { value: trait.html },
      type: { value: 'race', subtype: '' },
      identifier: formatIdentifier(trait.name),
      ...usesOf(trait.html),
      requirements: species,
    },
  };
}

/** `traitUuids` are the trait items written for the species. */
export function speciesItem(species: BookSpecies, traitUuids: string[], keys: TraitKeys): ItemData {
  const creatureType = species.creatureType.toLowerCase();
  const known = creatureType in ((CONFIG as any).DND5E?.creatureTypes ?? {});
  const speed = String(species.speed);
  return {
    name: species.name,
    type: 'race',
    system: {
      description: { value: species.description },
      identifier: formatIdentifier(species.name),
      type: {
        value: known ? creatureType : 'custom',
        subtype: creatureType === 'humanoid' ? species.name : '',
        custom: known ? '' : species.creatureType,
      },
      // dnd5e 6 reads `speeds` and `ranges`, dnd5e 5 the flat fields
      movement: { walk: species.speed, speeds: { walk: speed } },
      senses: species.darkvision
        ? { darkvision: species.darkvision, ranges: { darkvision: species.darkvision } }
        : {},
      advancement: advancements([
        {
          type: 'Size',
          level: 0,
          hint: species.sizeText,
          configuration: { sizes: species.sizes.length ? species.sizes : ['med'] },
        },
        ...(traitUuids.length
          ? [
              {
                type: 'ItemGrant',
                level: 0,
                title: `${species.name} Traits`,
                configuration: {
                  items: traitUuids.map((uuid) => ({ uuid, optional: false, sort: 0 })),
                  optional: false,
                  spell: null,
                  sorting: 'm',
                },
              },
            ]
          : []),
        ...species.traits.flatMap((trait) => traitGrants(trait, keys)),
        ...(species.abilityIncrease ? [abilityIncrease(species.abilityIncrease)] : []),
        ...(species.languages ? languages(species.languages, keys) : []),
      ]),
    },
  };
}

/** A 2014 background's feature ("Feature: House Connections"), granted by the background. */
export function backgroundFeatureItem(background: BookBackground): ItemData {
  const feature = background.feature!;
  return {
    name: feature.name,
    type: 'feat',
    system: {
      description: { value: feature.html },
      type: { value: 'background', subtype: '' },
      identifier: formatIdentifier(feature.name),
      ...usesOf(feature.html),
      requirements: background.name,
    },
  };
}

/** References a background points to, resolved by the caller. */
export interface BackgroundRefs {
  featUuid?: string;
  /** The 2014 feature item written for the background. */
  featureUuid?: string;
  /** UUID of an equipment item, by its link and name. */
  itemUuid(href: string, name: string): string | undefined;
}

export function backgroundItem(
  background: BookBackground,
  refs: BackgroundRefs,
  keys: TraitKeys,
): ItemData {
  return {
    name: background.name,
    type: 'background',
    system: {
      description: { value: background.description },
      identifier: formatIdentifier(background.name),
      startingEquipment: startingEquipment(background, refs, keys),
      wealth: background.wealth,
      advancement: advancements([
        // 2024: the background raises ability scores; 2014 races do that themselves
        ...(background.abilities.length
          ? [
              {
                type: 'AbilityScoreImprovement',
                level: 0,
                title: 'Background Ability Score Improvement',
                value: { type: 'asi' },
                configuration: {
                  points: 3,
                  cap: 2,
                  fixed: Object.fromEntries(Object.values(ABILITIES).map((a) => [a, 0])),
                  locked: Object.values(ABILITIES).filter((a) => !background.abilities.includes(a)),
                  recommendation: null,
                },
              },
            ]
          : []),
        trait(
          'Background Proficiencies',
          [...keys.keysOf('skills', background.skills), ...keys.keysOf('tool', background.tools)],
          [
            ...background.toolChoices.flatMap((name) => {
              const kind = keys.key('tool', name);
              return kind ? [{ count: 1, pool: [`${kind}:*`] }] : [];
            }),
            ...(background.skillChoices ?? []).flatMap((c) => choice(c, keys)),
          ],
        ),
        ...grant('Background Feat', refs.featUuid),
        ...grant('Feature', refs.featureUuid),
        ...(background.languages
          ? languages(background.languages, keys)
          : // Common plus two standard languages, chosen with the background as in the 2024 rules
            [
              trait(
                'Choose Languages',
                ['languages:standard:common'],
                [{ count: 2, pool: ['languages:standard:*'] }],
              ),
            ]),
      ]),
    },
  };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function trait(title: string, grants: string[], choices: ItemData[] = []): ItemData {
  return {
    type: 'Trait',
    level: 0,
    title,
    configuration: { mode: 'default', allowReplacements: false, grants, choices },
  };
}

function grant(title: string, uuid: string | undefined): ItemData[] {
  return uuid
    ? [
        {
          type: 'ItemGrant',
          level: 0,
          title,
          configuration: {
            items: [{ uuid, optional: false, sort: 0 }],
            optional: false,
            spell: null,
            sorting: 'm',
          },
        },
      ]
    : [];
}

/** A 2014 race's ability score increase, as the SRD's races have it. */
function abilityIncrease(increase: AbilityIncrease): ItemData {
  return {
    type: 'AbilityScoreImprovement',
    level: 0,
    title: 'Ability Score Increase',
    configuration: {
      points: increase.points,
      cap: 2,
      fixed: Object.fromEntries(Object.values(ABILITIES).map((a) => [a, increase.fixed[a] ?? 0])),
      locked: [],
      recommendation: null,
    },
  };
}

/** "Common and Dwarvish", "two of your choice". */
function languages(grant: LanguageGrant, keys: TraitKeys): ItemData[] {
  const names = keys.keysOf('languages', grant.names);
  if (!names.length && !grant.choices) return [];
  return [
    trait(
      'Languages',
      names,
      grant.choices ? [{ count: grant.choices, pool: ['languages:*'] }] : [],
    ),
  ];
}

/** The resistances, skills and proficiency choices of one species trait, named after it. */
function traitGrants(t: BookTrait, keys: TraitKeys): ItemData[] {
  const grants = [...keys.keysOf('dr', t.resistances), ...keys.keysOf('skills', t.skills ?? [])];
  const choices = t.choices.flatMap((c) => choice(c, keys));
  return grants.length || choices.length ? [trait(t.name, grants, choices)] : [];
}

function choice(c: ProficiencyChoice, keys: TraitKeys): ItemData[] {
  const pool = c.names.length ? keys.keysOf(c.trait, c.names) : [`${c.trait}:*`];
  return pool.length ? [{ count: c.count, pool }] : [];
}

/** Option A as one group of entries; option B is the background's `wealth`. */
function startingEquipment(
  background: BookBackground,
  refs: BackgroundRefs,
  keys: TraitKeys,
): ItemData[] {
  const group = foundry.utils.randomID();
  const entries: ItemData[] = background.equipment.flatMap((part): ItemData[] => {
    switch (part.kind) {
      case 'currency':
        return [{ type: 'currency', key: part.denomination, count: part.amount }];
      case 'tool': {
        // "tool:art" → "art"
        const kind = keys.key('tool', part.name)?.replace(/^tool:/, '');
        return kind ? [{ type: 'tool', key: kind, count: null }] : [];
      }
      case 'item': {
        const uuid = refs.itemUuid(part.href, part.name);
        return uuid
          ? [{ type: 'linked', key: uuid, count: part.count > 1 ? part.count : null }]
          : [];
      }
    }
  });
  if (!entries.length) return [];
  return [
    { _id: group, type: 'AND', group: '', sort: 100000, requiresProficiency: false },
    ...entries.map((entry, i) => ({
      _id: foundry.utils.randomID(),
      group,
      sort: (i + 2) * 100000,
      requiresProficiency: false,
      ...entry,
    })),
  ];
}
