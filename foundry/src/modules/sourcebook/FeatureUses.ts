/**
 * Limited uses of a class feature, feat or trait, read from its rules text and written the way the
 * official Player's Handbook module writes them, so the sheet tracks them and other modules can rely
 * on them:
 *   "a number of times equal to your Intelligence modifier (minimum of once) … regain all expended
 *    uses when you finish a Long Rest"   → max "max(1, @abilities.int.mod)", recovery lr
 *   "… equal to your Proficiency Bonus"  → max "@prof"
 *   "You can use this feature twice …"   → max "2"
 *   "Once you use this feature, you can't use it again until you finish a Short or Long Rest"
 *                                        → max "1", recovery sr (a Long Rest restores it as well)
 *   "regain one expended use when you finish a Short Rest" → recovery of 1 per Short Rest
 * Both the 2024 wording and the lower-case 2014 wording ("a minimum of once") are understood.
 */

export interface FeatureUses {
  max: string;
  spent: number;
  recovery: { period: string; type: string; formula?: string }[];
}

const ABILITIES: Record<string, string> = {
  strength: 'str',
  dexterity: 'dex',
  constitution: 'con',
  intelligence: 'int',
  wisdom: 'wis',
  charisma: 'cha',
};

const COUNTS: Record<string, number> = {
  once: 1,
  twice: 2,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
};

const REST = String.raw`(short or long|long|short) rest`;

function period(rest: string): string {
  return /short/i.test(rest) ? 'sr' : 'lr';
}

function count(word: string): number | null {
  const w = word.toLowerCase();
  return COUNTS[w] ?? (/^\d+$/.test(w) ? parseInt(w, 10) : null);
}

export function plainText(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&rsquo;|[’‘]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function maxUses(text: string): string | null {
  const ability = text.match(
    /a number of times equal to (?:your|its) (strength|dexterity|constitution|intelligence|wisdom|charisma) modifier(\s*\((?:a\s+)?minimum of (?:once|one|1)\))?/i,
  );
  if (ability) {
    const key = `@abilities.${ABILITIES[ability[1].toLowerCase()]}.mod`;
    return ability[2] ? `max(1, ${key})` : key;
  }
  if (/a number of times equal to (?:your|its) proficiency bonus/i.test(text)) return '@prof';

  const times = text.match(
    /\b(?:use|activate|invoke) (?:this|that|the) (?:feature|ability|trait|benefit)\s+(once|twice|(?:one|two|three|four|five|six|\d+) times?)\b/i,
  );
  const n = times ? count(times[1].split(' ')[0]) : null;
  if (n) return String(n);

  const usesOf = text.match(
    /\byou have (one|two|three|four|five|six|\d+) uses? of (?:this|that) (?:feature|ability|trait)/i,
  );
  const u = usesOf ? count(usesOf[1]) : null;
  if (u) return String(u);

  if (
    new RegExp(
      String.raw`once you (?:use|have used) (?:this|that|the) [\w\s']{0,40}?, you can't (?:use|do) (?:it|so|this|that)[\w\s']{0,30}? again until you finish a ${REST}`,
      'i',
    ).test(text)
  )
    return '1';
  return null;
}

function recovery(text: string): FeatureUses['recovery'] {
  const result: FeatureUses['recovery'] = [];
  const one = text.match(
    new RegExp(
      String.raw`regain (one|1) expended use[\w\s']{0,30}? when you finish a ${REST}`,
      'i',
    ),
  );
  if (one) result.push({ period: period(one[2]), type: 'formula', formula: '1' });
  const all =
    text.match(
      new RegExp(
        String.raw`regain all (?:of )?(?:your |its |the )?expended uses[\w\s']{0,30}? when you finish a ${REST}`,
        'i',
      ),
    ) ??
    text.match(
      new RegExp(
        String.raw`can't (?:use|do) (?:it|so|this|that)[\w\s']{0,30}? again until you finish a ${REST}`,
        'i',
      ),
    );
  if (all) result.push({ period: period(all[1]), type: 'recoverAll' });
  return result;
}

/** The uses the rules text describes, or null when it describes none. */
export function featureUses(html: string): FeatureUses | null {
  const text = plainText(html);
  const max = maxUses(text);
  if (!max) return null;
  return { max, spent: 0, recovery: recovery(text) };
}
