#!/usr/bin/env node
// build-icon-usage.mjs — learn which core Foundry icon official content gives which item, and write
// icon-usage.json (shipped with the module, read by src/modules/icons/IconUsage.ts).
//
// Usage: node build-icon-usage.mjs --data C:/vtts/v14.368/Data
//
// Reads every item of the dnd5e system packs (SRD 5.1 and 5.2) and of the official modules below,
// including the items inside actors (a monster's Claw, Bite, Multiattack). Only images below `icons/`
// that are in the core icon index count; pictures the modules bring themselves are ignored.
//
// icon-usage.json:
//   names: { "<type>|<name key>": "icons/…" } — the icon official content gives an item of this dnd5e
//          type and name most often (a monster's Claw is a weapon, its Multiattack a feat).
//   tags:  { "icons/…": "word word …" } — the names of the items using an icon, its search words.

import { ClassicLevel } from 'classic-level';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const MODULES = [
  'dnd-players-handbook',
  'dnd-dungeon-masters-guide',
  'dnd-phandelver-below',
  'dnd-heroes-borderlands',
];
const MAX_TAG_WORDS = 8;
const STOPWORDS = new Set(
  'the and of a an to in on with for from by at or your you its his her their'.split(' '),
);

/** Same as nameKey in src/modules/icons/IconUsage.ts. */
export function nameKey(name) {
  return String(name)
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\([^)]*\)/g, ' ')
    .replace(/'s\b/g, 's')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w))
    .join(' ');
}

const dataArg = process.argv.indexOf('--data');
const DATA = dataArg >= 0 ? process.argv[dataArg + 1] : null;
if (!DATA || !existsSync(DATA)) {
  console.error('Usage: node build-icon-usage.mjs --data <Foundry Data folder>');
  process.exit(1);
}

const core = new Set(
  JSON.parse(readFileSync(join(__dirname, 'vtt14-icons.json'), 'utf8')).map((p) => `icons/${p}`),
);

const packDirs = [];
const addPacks = (root, label) => {
  if (!existsSync(root)) return console.warn(`missing: ${root}`);
  for (const d of readdirSync(root, { withFileTypes: true }))
    if (d.isDirectory()) packDirs.push({ dir: join(root, d.name), label: `${label}/${d.name}` });
};
addPacks(join(DATA, 'systems/dnd5e/packs'), 'dnd5e');
for (const m of MODULES) addPacks(join(DATA, 'modules', m, 'packs'), m);

/** "<type>|<key>" → icon → count */
const byName = new Map();
/** icon → word → count */
const words = new Map();
let items = 0;
let counted = 0;

const tmp = mkdtempSync(join(tmpdir(), 'icon-usage-'));
try {
  for (const { dir, label } of packDirs) {
    // a copy, so a running Foundry holding the pack's lock does not matter
    const copy = join(tmp, label.replace(/[\\/]/g, '__'));
    cpSync(dir, copy, { recursive: true });
    rmSync(join(copy, 'LOCK'), { force: true });
    const db = new ClassicLevel(copy, { valueEncoding: 'json' });
    try {
      for await (const [key, doc] of db.iterator()) {
        if (!key.startsWith('!items!') && !key.startsWith('!actors.items!')) continue;
        items++;
        const img = doc?.img;
        if (typeof img !== 'string' || !core.has(img) || !doc.name) continue;
        counted++;
        const type = doc.type;
        const k = `${type}|${nameKey(doc.name)}`;
        if (!byName.has(k)) byName.set(k, new Map());
        byName.get(k).set(img, (byName.get(k).get(img) ?? 0) + 1);
        if (!words.has(img)) words.set(img, new Map());
        for (const w of nameKey(doc.name).split(' '))
          if (w.length > 2 && !STOPWORDS.has(w) && !/^\d+$/.test(w))
            words.get(img).set(w, (words.get(img).get(w) ?? 0) + 1);
      }
    } catch (err) {
      console.warn(`${label}: ${err.message}`);
    } finally {
      await db.close();
    }
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

const names = {};
/** names whose icon varies: the most used one is taken all the same */
let mixed = 0;
for (const [k, icons] of [...byName].sort(([a], [b]) => a.localeCompare(b))) {
  const total = [...icons.values()].reduce((a, b) => a + b, 0);
  const [src, n] = [...icons].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  names[k] = src;
  if (n * 2 < total) {
    mixed++;
    if (process.argv.includes('--verbose')) console.log(k, Object.fromEntries(icons));
  }
}
const tags = {};
for (const [img, counts] of [...words].sort(([a], [b]) => a.localeCompare(b))) {
  tags[img] = [...counts]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, MAX_TAG_WORDS)
    .map(([w]) => w)
    .join(' ');
}

writeFileSync(join(__dirname, 'icon-usage.json'), JSON.stringify({ names, tags }));
console.log(
  `${packDirs.length} packs, ${items} items, ${counted} with a core icon → ` +
    `${Object.keys(names).length} names (${mixed} with varying icons), ${Object.keys(tags).length} icons tagged`,
);
