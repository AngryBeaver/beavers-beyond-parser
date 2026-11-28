import { describe, expect, it } from 'vitest';
import { featureUses } from '../src/modules/sourcebook/FeatureUses.js';
import { formatIdentifier } from '../src/modules/sourcebook/Identifier.js';

describe('formatIdentifier (as dnd5e builds identifiers)', () => {
  it('drops apostrophes instead of splitting the word', () => {
    expect(formatIdentifier('Tinker’s Magic')).toBe('tinkers-magic');
    expect(formatIdentifier("Tinker's Magic")).toBe('tinkers-magic');
  });
  it('handles parentheses, colons, slashes, accents and ampersands', () => {
    expect(formatIdentifier('Dragonmark (Heir)')).toBe('dragonmark-heir');
    expect(formatIdentifier('Fighting Style: Archery')).toBe('fighting-style-archery');
    expect(formatIdentifier('Bard/Cleric')).toBe('bard-cleric');
    expect(formatIdentifier('Heroes of Faerûn')).toBe('heroes-of-faerun');
    expect(formatIdentifier('Sword & Board')).toBe('sword-and-board');
    expect(formatIdentifier('  Arcane  Armor ')).toBe('arcane-armor');
  });
});

describe('featureUses', () => {
  it('reads an ability modifier with a minimum of once (2024)', () => {
    const html =
      '<p>You can use this feature a number of times equal to your Intelligence modifier (minimum of once), and you regain all expended uses when you finish a Long Rest.</p>';
    expect(featureUses(html)).toEqual({
      max: 'max(1, @abilities.int.mod)',
      spent: 0,
      recovery: [{ period: 'lr', type: 'recoverAll' }],
    });
  });

  it('reads the 2014 wording', () => {
    const html =
      '<p>You can use this feature a number of times equal to your Charisma modifier (a minimum of once). You regain all expended uses when you finish a long rest.</p>';
    expect(featureUses(html)?.max).toBe('max(1, @abilities.cha.mod)');
    expect(featureUses(html)?.recovery).toEqual([{ period: 'lr', type: 'recoverAll' }]);
  });

  it('reads the proficiency bonus', () => {
    const html =
      '<p>You can use this feature a number of times equal to your Proficiency Bonus, and you regain all expended uses when you finish a Long Rest.</p>';
    expect(featureUses(html)?.max).toBe('@prof');
  });

  it('reads once per rest', () => {
    const html =
      '<p>Once you use this feature, you can’t use it again until you finish a Short or Long Rest.</p>';
    expect(featureUses(html)).toEqual({
      max: '1',
      spent: 0,
      recovery: [{ period: 'sr', type: 'recoverAll' }],
    });
  });

  it('reads a count and a partial recovery', () => {
    const html =
      '<p>You can use this feature twice. You regain one expended use when you finish a Short Rest, and you regain all expended uses when you finish a Long Rest.</p>';
    expect(featureUses(html)).toEqual({
      max: '2',
      spent: 0,
      recovery: [
        { period: 'sr', type: 'formula', formula: '1' },
        { period: 'lr', type: 'recoverAll' },
      ],
    });
  });

  it('ignores features without limited uses', () => {
    expect(featureUses('<p>You gain proficiency with heavy armor.</p>')).toBeNull();
    expect(featureUses('<p>Once per turn, you can deal an extra 1d6 damage.</p>')).toBeNull();
  });
});
