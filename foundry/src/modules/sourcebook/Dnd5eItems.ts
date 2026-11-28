import { formatIdentifier } from './Identifier.js';
import { FeatureUses, featureUses } from './FeatureUses.js';
import { levelsWith } from './ClassTable.js';
import { BookClass, BookFeat, BookFeature, BookSubclass, ProgressionTable } from './model.js';
import { TraitKeys } from './TraitKeys.js';

/**
 * dnd5e item data for the rules content of a book, shaped like the items of the official
 * modules so that the character sheet and the level-up dialogs use them:
 *   class    → hit points, proficiencies, features per level, ASIs, scale values, spellcasting
 *   subclass → its features per level, chosen through the class's Subclass advancement
 *   feature  → a "class feature" feat item with the level it is gained at
 *   feat     → a feat item with its category and level prerequisite
 *
 * Species and backgrounds: see Dnd5eOrigins. What a feature does stays in its description;
 * activities are not created.
 */

export type ItemData = Record<string, any>;
/** Item UUIDs by the level they are granted at. */
export type GrantsByLevel = Map<number, string[]>;

const ABILITY_SCORE_IMPROVEMENT = /^(ability score improvement|epic boon)$/i;
const SUBCLASS_CHOICE = /^.+ subclass$/i;

/** Features the class item expresses as advancements of its own, as the official classes do. */
export const isAdvancementFeature = (feature: BookFeature): boolean =>
  ABILITY_SCORE_IMPROVEMENT.test(feature.name) || SUBCLASS_CHOICE.test(feature.name);

/** `system.uses` when the rules text describes limited uses. */
export function usesOf(html: string): { uses?: FeatureUses } {
  const uses = featureUses(html);
  return uses ? { uses } : {};
}

export function featureItem(feature: BookFeature, owner: string): ItemData {
  return {
    name: feature.name,
    type: 'feat',
    system: {
      description: { value: feature.html },
      type: { value: 'class', subtype: '' },
      identifier: formatIdentifier(feature.name),
      ...usesOf(feature.html),
      prerequisites: { level: feature.level },
      requirements: `${owner} ${feature.level}`,
    },
  };
}

export function featItem(feat: BookFeat): ItemData {
  return {
    name: feat.name,
    type: 'feat',
    system: {
      description: { value: feat.html },
      type: { value: 'feat', subtype: feat.subtype },
      identifier: formatIdentifier(feat.name),
      ...usesOf(feat.html),
      prerequisites: { level: feat.level },
      requirements: feat.prerequisite,
    },
  };
}

export function subclassItem(
  sub: BookSubclass,
  classIdentifier: string,
  grants: GrantsByLevel,
): ItemData {
  return {
    name: sub.name,
    type: 'subclass',
    system: {
      description: { value: sub.description },
      identifier: formatIdentifier(sub.name),
      classIdentifier,
      advancement: advancements(itemGrants(grants)),
    },
  };
}

export function classItem(
  cls: BookClass,
  identifier: string,
  grants: GrantsByLevel,
  keys: TraitKeys,
): ItemData {
  const basics = cls.basics;
  const scaleValues = scaleValueAdvancements(cls.table);
  const preparedSpells = scaleValues.find((a) =>
    /^prepared(-spells)?$/.test(a.configuration.identifier),
  );
  const progression = spellProgression(identifier, cls.table);
  return {
    name: cls.name,
    type: 'class',
    system: {
      description: { value: cls.description },
      identifier,
      hd: { denomination: `d${basics?.hitDie ?? 8}`, spent: 0, additional: '' },
      primaryAbility: { value: basics?.primaryAbilities ?? [], all: true },
      spellcasting: {
        progression,
        ability: progression === 'none' ? '' : (basics?.spellAbility ?? ''),
        preparation: {
          formula: preparedSpells
            ? `@scale.${identifier}.${preparedSpells.configuration.identifier}`
            : '',
        },
      },
      advancement: advancements([
        { type: 'HitPoints', configuration: {} },
        ...traitAdvancements(cls, keys),
        ...itemGrants(grants),
        ...levelsWith(cls.table, ABILITY_SCORE_IMPROVEMENT).map((level) => ({
          type: 'AbilityScoreImprovement',
          level,
          configuration: { points: 2, fixed: {}, cap: 2, locked: [], recommendation: null },
        })),
        ...scaleValues,
        ...(cls.subclasses.length || cls.complete
          ? [{ type: 'Subclass', level: cls.subclassLevel, configuration: {} }]
          : []),
      ]),
    },
  };
}

// ── Advancements ──────────────────────────────────────────────────────────────

/**
 * Advancements keyed by id, the way dnd5e stores them. Their label goes in as `title`; dnd5e 6
 * calls it `name` (and only migrates `title`), dnd5e 5 calls it `title` — both are written.
 */
export function advancements(list: ItemData[]): Record<string, ItemData> {
  return Object.fromEntries(
    list.map(({ title, ...a }) => {
      const _id = foundry.utils.randomID();
      const label = title ? { name: title, title } : {};
      return [_id, { _id, value: {}, flags: {}, hint: '', ...label, ...a }];
    }),
  );
}

function itemGrants(byLevel: GrantsByLevel): ItemData[] {
  return [...byLevel.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([level, uuids]) => ({
      type: 'ItemGrant',
      level,
      title: 'Features',
      configuration: {
        items: uuids.map((uuid) => ({ uuid, optional: false, sort: 0 })),
        optional: false,
        spell: null,
        sorting: 'm',
      },
    }));
}

function traitAdvancements(cls: BookClass, keys: TraitKeys): ItemData[] {
  const basics = cls.basics;
  if (!basics) return [];
  const trait = (grants: string[], choices: ItemData[] = [], primaryOnly = false): ItemData => ({
    type: 'Trait',
    level: 1,
    ...(primaryOnly ? { classRestriction: 'primary' } : {}),
    configuration: { mode: 'default', allowReplacements: false, grants, choices },
  });
  const skillKeys = keys.keysOf('skills', basics.skills.names);
  return [
    ...(basics.saves.length
      ? [
          trait(
            basics.saves.map((s) => `saves:${s}`),
            [],
            true,
          ),
        ]
      : []),
    ...(basics.skills.count && skillKeys.length
      ? [trait([], [{ count: basics.skills.count, pool: skillKeys }], true)]
      : []),
    ...(basics.armor.length ? [trait(basics.armor.map((a) => `armor:${a}`))] : []),
    ...(basics.weapons.length ? [trait(basics.weapons.map((w) => `weapon:${w}`))] : []),
  ];
}

/** One scale value per scaling column of the class table ("Plans Known" → @scale.artificer.plans-known). */
function scaleValueAdvancements(table: ProgressionTable | null): ItemData[] {
  return (table?.scaleColumns ?? []).map((column) => {
    const cells = table!.rows.map((r) => ({ level: r.level, text: r.values[column] ?? '' }));
    const numeric = cells.every((c) => /^(\d+|—|-|)$/.test(c.text.replace(/^\+/, '')));
    const scale: Record<string, ItemData> = {};
    let previous = '';
    for (const { level, text } of cells) {
      if (!/\w/.test(text) || text === previous) continue;
      scale[level] = numeric ? { value: parseInt(text.replace(/^\+/, ''), 10) } : { value: text };
      previous = text;
    }
    return {
      type: 'ScaleValue',
      title: column,
      configuration: {
        identifier: formatIdentifier(column),
        type: numeric ? 'number' : 'string',
        distance: { units: '' },
        scale,
      },
    };
  });
}

/** dnd5e's own progression for the class, or one derived from the slot columns of its table. */
function spellProgression(identifier: string, table: ProgressionTable | null): string {
  if (identifier in ((CONFIG as any).DND5E?.spellProgression ?? {})) return identifier;
  if (!table) return 'none';
  if (table.pactMagic) return 'pact';
  if (table.maxSpellLevel >= 9) return 'full';
  if (table.maxSpellLevel === 5) return 'half';
  if (table.maxSpellLevel === 4) return 'third';
  return 'none';
}
