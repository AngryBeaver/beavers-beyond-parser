// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { BookReader } from '../src/modules/sourcebook/BookReader.js';
import { abilityIncreaseIn, languagesIn } from '../src/modules/sourcebook/editions/Origins2014.js';

/** A 2014 race chapter the way D&D Beyond lays it out (made-up race, PHB layout). */
const RACES = `
<h1>Chapter 2: Races</h1>
<h2>Stoneborn</h2><p>Stoneborn are made-up folk for this test.</p>
<h3>Stoneborn Names</h3><p>Grum, Hask</p>
<h3>Stoneborn Traits</h3><p>Your stoneborn character has the following traits.</p>
<p><strong><em>Ability Score Increase.</em></strong> Your Constitution score increases by 2.</p>
<p><strong><em>Age.</em></strong> Stoneborn live long.</p>
<p><strong><em>Size.</em></strong> Stoneborn are short. Your size is Medium.</p>
<p><strong><em>Speed.</em></strong> Your base walking speed is 25 feet.</p>
<p><strong><em>Darkvision.</em></strong> You can see in dim light within 60 feet of you.</p>
<p><strong><em>Stone Resilience.</em></strong> You have resistance against poison damage.</p>
<p><strong><em>Languages.</em></strong> You can speak, read, and write Common and Dwarvish.</p>
<p><strong><em>Subrace.</em></strong> Choose one of these subraces.</p>
<h3>Hill Stoneborn</h3><p>Hill folk.</p>
<p><strong><em>Ability Score Increase.</em></strong> Your Wisdom score increases by 1.</p>
<p><strong><em>Keen Eye.</em></strong> You have proficiency in the Perception skill.</p>
<h3>Deep Stoneborn</h3>
<p><strong><em>Ability Score Increase.</em></strong> Your Strength score increases by 2.</p>
<p><strong><em>Tunneler.</em></strong> Once you use this trait, you can't use it again until you finish a long rest.</p>
<h2>Shapeling</h2>
<h3>Shapeling Traits</h3>
<p><span class="Inline-Subhead">Ability Score Increase.</span> Your Charisma score increases by 2. In addition, one other ability score of your choice increases by 1.</p>
<p><span class="Inline-Subhead">Size.</span> Your size is Medium.</p>
<p><span class="Inline-Subhead">Speed.</span> Your base walking speed is 30 feet.</p>
<p><span class="Inline-Subhead">Shift.</span> As an action, you change your appearance.</p>
<p><span class="Inline-Subhead">Languages.</span> You can speak, read, and write Common and two other languages of your choice.</p>
`;

const BACKGROUNDS = `
<h1>Chapter 5: Backgrounds</h1>
<h2>Lamplighter</h2><p>You kept the city's lamps burning.</p>
<p><strong>Skill Proficiencies:</strong> History, plus your choice of one from among Arcana, Nature, and Religion</p>
<p><strong>Tool Proficiencies:</strong> One type of artisan's tools</p>
<p><strong>Languages:</strong> Two of your choice</p>
<p><strong>Equipment:</strong> A set of <a href="/equipment/40-clothes-fine">fine clothes</a>, a gem worth 10 gp, and a purse containing 15 gp</p>
<h3>Feature: Night Watch</h3><p>Once you use this feature, you can't use it again until you finish a long rest.</p>
<h3>Suggested Characteristics</h3><p>…</p>
`;

describe('2014 races and backgrounds', () => {
  const reader = BookReader.forChapters([RACES, BACKGROUNDS]);

  it('recognizes a book with races only as a 2014 book', () => {
    expect(reader.edition.version).toBe('2014');
  });

  it('makes each subrace a race of its own, with the traits of both', () => {
    const species = reader.read(RACES).species;
    expect(species.map((s) => s.name)).toEqual(['Hill Stoneborn', 'Deep Stoneborn', 'Shapeling']);
    const hill = species[0];
    expect(hill.abilityIncrease).toEqual({ fixed: { con: 2, wis: 1 }, points: 0 });
    expect(hill.speed).toBe(25);
    expect(hill.sizes).toEqual(['med']);
    expect(hill.darkvision).toBe(60);
    expect(hill.languages).toEqual({ names: ['Common', 'Dwarvish'], choices: 0 });
    expect(hill.traits.map((t) => t.name)).toEqual(['Darkvision', 'Stone Resilience', 'Keen Eye']);
    expect(hill.traits[1].resistances).toEqual(['Poison']);
    expect(hill.traits[2].skills).toEqual(['Perception']);
  });

  it('reads races marked with D&D Beyond subheads and free choices', () => {
    const shapeling = reader.read(RACES).species[2];
    expect(shapeling.abilityIncrease).toEqual({ fixed: { cha: 2 }, points: 1 });
    expect(shapeling.languages).toEqual({ names: ['Common'], choices: 2 });
    expect(shapeling.traits.map((t) => t.name)).toEqual(['Shift']);
  });

  it('reads a background with its feature', () => {
    const [bg] = reader.read(BACKGROUNDS).backgrounds;
    expect(bg.name).toBe('Lamplighter');
    expect(bg.abilities).toEqual([]);
    expect(bg.skills).toEqual(['History']);
    expect(bg.skillChoices).toEqual([
      { trait: 'skills', count: 1, names: ['Arcana', 'Nature', 'Religion'] },
    ]);
    expect(bg.toolChoices).toEqual(["Artisan's tools"]);
    expect(bg.languages).toEqual({ names: [], choices: 2 });
    expect(bg.feature?.name).toBe('Night Watch');
    expect(bg.equipment).toContainEqual({ kind: 'currency', amount: 15, denomination: 'gp' });
    expect(bg.equipment).not.toContainEqual({ kind: 'currency', amount: 10, denomination: 'gp' });
    expect(bg.equipment).toContainEqual({
      kind: 'item',
      name: 'Fine clothes',
      href: '/equipment/40-clothes-fine',
      count: 1,
    });
  });
});

describe('2014 wording', () => {
  it('reads ability score increases', () => {
    expect(abilityIncreaseIn('Your ability scores each increase by 1.').fixed).toMatchObject({
      str: 1,
      cha: 1,
    });
    expect(
      abilityIncreaseIn(
        'Your Charisma score increases by 2, and two other ability scores of your choice increase by 1.',
      ),
    ).toEqual({ fixed: { cha: 2 }, points: 2 });
  });

  it('reads languages', () => {
    expect(
      languagesIn(
        'You can speak, read, and write Common, Elvish, and one extra language of your choice.',
      ),
    ).toEqual({
      names: ['Common', 'Elvish'],
      choices: 1,
    });
    expect(languagesIn('Any one of your choice')).toEqual({ names: [], choices: 1 });
  });
});

describe('2014 wording, as printed', () => {
  it('reads an increase without the word "score"', () => {
    expect(
      abilityIncreaseIn('Your Wisdom score increases by 2, and your Dexterity increases by 1.'),
    ).toEqual({ fixed: { wis: 2, dex: 1 }, points: 0 });
  });
});
