import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { coreEntries } from '../src/modules/icons/IconIndex.js';
import { IconMatcher, normalize } from '../src/modules/icons/IconMatcher.js';
import { nameKey } from '../src/modules/icons/IconUsage.js';

const ROOT = join(__dirname, '..');
const matcher = new IconMatcher(
  coreEntries(JSON.parse(readFileSync(join(ROOT, 'vtt14-icons.json'), 'utf8'))),
);
const src = (name: string, type: string, hints: string[] = [], description = '') =>
  matcher.match({ name, type, hints, description })?.src ?? null;

/** With what official content uses (icon-usage.json, built by build-icon-usage.mjs). */
const usage = JSON.parse(readFileSync(join(ROOT, 'icon-usage.json'), 'utf8'));
const official = new IconMatcher(
  coreEntries(JSON.parse(readFileSync(join(ROOT, 'vtt14-icons.json'), 'utf8')), usage.tags),
  usage,
);
const officialSrc = (name: string, type: string) => official.match({ name, type }) ?? null;

describe('icons official content uses', () => {
  it('builds lookup names the way the build script does', () => {
    expect(nameKey('Claws (Hybrid Form Only)')).toBe('claw');
    expect(nameKey('Legendary Resistance (3/Day)')).toBe('legendary resistance');
    expect(nameKey('Tinker’s Magic')).toBe('tinker magic');
  });

  it('gives monster features the icon official monsters have', () => {
    for (const [name, type] of [
      ['Claw', 'natural'],
      ['Bite', 'natural'],
      ['Multiattack', 'feat'],
      ['Pack Tactics', 'feat'],
      ['Legendary Resistance (3/Day)', 'feat'],
      ['Fireball', 'spell'],
    ]) {
      const match = officialSrc(name, type);
      expect(match?.why, name).toEqual(['official']);
      expect(match?.src, name).toBe(
        usage.names[`${type === 'natural' ? 'weapon' : type}|${nameKey(name)}`],
      );
    }
  });

  it('falls back to matching words for names official content does not have', () => {
    expect(officialSrc('Xyzzy Plugh', 'feat')).toBeNull();
    expect(officialSrc('Eldritch Cannon', 'feat')?.why).not.toEqual(['official']);
  });
});

describe('IconMatcher', () => {
  it('normalizes plurals', () => {
    expect(normalize('Claws')).toBe('claw');
    expect(normalize('abilities')).toBe('ability');
    expect(normalize('glass')).toBe('glass');
  });

  it('finds items by their name', () => {
    expect(src('Pouch', 'container')).toMatch(/pouch/);
    expect(src('Fireball', 'spell')).toMatch(/fireball/);
    expect(src('Eldritch Cannon', 'feat', ['artillerist'])).toMatch(/cannon/);
  });

  it('keeps an item type to its folders', () => {
    expect(src('Dagger', 'weapon')).toMatch(/^icons\/weapons\//);
    expect(src('Boots of Speed', 'equipment')).toMatch(/^icons\/equipment\//);
  });

  it('gives monster attacks weapon or creature icons', () => {
    expect(src('Longsword', 'natural', ['Hobgoblin'])).toMatch(/^icons\/weapons\/swords\//);
    expect(src('Bite', 'natural', ['Wolf'])).toMatch(/bite/);
    expect(src('Slam', 'natural', ['Zombie'])).toMatch(/fist|punch/);
    expect(src('Claw', 'natural', ['Owlbear'])).toMatch(/claw/);
    expect(src('Tentacle', 'natural', ['Aboleth'])).toMatch(/tentacle/);
  });

  it('translates rules words that no icon is named after', () => {
    expect(src('Warforged', 'race')).toMatch(/golem|construct/);
    expect(src('Changeling', 'race')).toMatch(/mask|face/);
    expect(src('Mental Discipline', 'feat', ['kalashtar'], 'Resistance to Psychic damage')).toMatch(
      /brain|mind/,
    );
  });

  it('uses what an item belongs to when its name says nothing', () => {
    expect(src('Artillerist', 'subclass', ['artificer'])).toMatch(/cannon/);
    expect(src('Tinker’s Magic', 'feat', ['artificer'])).toMatch(/cog|gear|wrench/);
  });

  it('matches a translated word only through its translations', () => {
    // "mark" is listed as sigil/rune/symbol, so the crosshair "mark" icon does not win
    expect(src('Mark of Healing', 'feat')).not.toMatch(/crosshair/);
    expect(src('House Cannith Heir', 'background')).not.toMatch(/settlement\/house/);
  });

  it('gives up rather than guess', () => {
    expect(src('Xyzzy Plugh', 'feat')).toBeNull();
  });

  it('picks the same icon on every import', () => {
    expect(src('Dual Mind', 'feat', ['kalashtar'])).toBe(src('Dual Mind', 'feat', ['kalashtar']));
  });
});
