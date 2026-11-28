/**
 * dnd5e item identifier from a name, built the way dnd5e builds one (`formatIdentifier` →
 * `String#slugify({ strict: true })`), so modules that look features up by identifier find them:
 * "Tinker’s Magic" → `tinkers-magic`, "Arcane Armor" → `arcane-armor`, "Bard/Cleric" → `bard-cleric`.
 * Apostrophes disappear instead of splitting the word, accents are dropped, "&" becomes "and".
 */
const CHAR_MAP: Record<string, string> = {
  '&': 'and',
  '’': "'",
  '‘': "'",
  æ: 'ae',
  œ: 'oe',
  ß: 'ss',
  ø: 'o',
  ð: 'd',
  þ: 'th',
};

export function formatIdentifier(name: string): string {
  const slug = name
    .replace(/(\w+)([\\|/])(\w+)/g, '$1-$3')
    .split('')
    .map((c) => CHAR_MAP[c] ?? CHAR_MAP[c.toLowerCase()] ?? c)
    .join('')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // é → e, as Foundry's character map does
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '-')
    .replace(/[^a-z0-9-]/g, '');
  return slug;
}
