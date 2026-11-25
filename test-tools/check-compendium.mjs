/**
 * Checks the compendiums of an imported sourcebook the way a player meets them: how they are
 * laid out, whether the level-up dialogs offer their subclasses and feats, and whether picking
 * a subclass grants its features.
 *
 *   node check-compendium.mjs tcoe [--class fighter] [--subclass "Rune Knight"]
 *
 * "tcoe" is the book's slug, the last part of its D&D Beyond URL.
 * Creates one temporary character for the level-up test and deletes it again.
 */
import { openFoundry } from './browser.mjs';

const args = process.argv.slice(2);
const value = (name, dflt) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : dflt);
const book = args[0];
if (!book || book.startsWith('--')) throw new Error('usage: node check-compendium.mjs <book slug> [--class fighter] [--subclass "Rune Knight"]');
const prefix = `world.ddb-${book}-`;
const classId = value('class', 'fighter');
const subclassName = value('subclass', 'Rune Knight');

const { browser, page } = await openFoundry();
page.on('console', (m) => {
  if (m.type() === 'error' && !/favicon|404/.test(m.text())) console.log('   foundry error:', m.text().slice(0, 200));
});

const overview = await page.evaluate(async (prefix) => {
  const packs = game.packs.filter((p) => p.collection.startsWith(prefix));
  const out = [];
  for (const pack of packs) {
    const index = await pack.getIndex();
    const lines = [];
    const walk = (parent, depth) => {
      for (const f of pack.folders.filter((x) => (x.folder?.id ?? null) === parent).sort((a, b) => a.name.localeCompare(b.name))) {
        const own = [...index].filter((e) => e.folder === f.id);
        const types = {};
        for (const e of own) types[e.type] = (types[e.type] ?? 0) + 1;
        lines.push(`${'  '.repeat(depth)}${f.name}/  ${Object.entries(types).map(([t, n]) => `${n} ${t}`).join(', ')}`);
        walk(f.id, depth + 1);
      }
    };
    walk(null, 1);
    const loose = [...index].filter((e) => !e.folder);
    out.push({ id: pack.collection, label: pack.metadata.label, type: pack.documentName, locked: pack.locked, folder: pack.folder?.name ?? null, total: index.size, loose: loose.length, sample: loose.slice(0, 4).map((e) => e.name), lines });
  }
  return out;
}, prefix);
if (!overview.length) throw new Error(`No compendiums named ${prefix}*`);
console.log(`\n══ Compendium folder "${overview[0].folder}"`);
for (const p of overview) {
  console.log(`\n■ ${p.label}  (${p.type}, ${p.total} entries, ${p.locked ? 'locked' : 'UNLOCKED'})${p.loose ? `  — ${p.loose} at top level, e.g. ${p.sample.join(', ')}` : ''}`);
  const show = p.lines.length > 28 ? [...p.lines.slice(0, 26), `  … ${p.lines.length - 26} more folders`] : p.lines;
  for (const l of show) console.log(l);
}

// ── What the level-up dialogs would offer ───────────────────────────────────
const offered = await page.evaluate(async ({ prefix, classId }) => {
  const Browser = dnd5e.applications.CompendiumBrowser;
  const mine = (docs) => docs.filter((d) => d.uuid.startsWith(`Compendium.${prefix}`)).map((d) => d.name).sort();
  const subclasses = await Browser.fetch(Item, { types: new Set(['subclass']), filters: [{ k: 'system.classIdentifier', v: classId }] });
  const feats = await Browser.fetch(Item, { types: new Set(['feat']), filters: [{ k: 'system.type.value', v: 'feat' }] });
  return { subclassesTotal: subclasses.length, subclasses: mine(subclasses), featsTotal: feats.length, feats: mine(feats) };
}, { prefix, classId });
console.log(`\n══ Level-up: subclass choice for "${classId}" lists ${offered.subclassesTotal}, from this book: ${offered.subclasses.join(', ') || 'NONE'}`);
console.log(`══ Level-up: feat choice lists ${offered.featsTotal}, from this book: ${offered.feats.join(', ') || 'NONE'}`);

// ── Take the subclass on a level 3 character ────────────────────────────────
const granted = await page.evaluate(async ({ prefix, classId, subclassName }) => {
  let subclass = null;
  let classDoc = null;
  for (const p of game.packs) {
    if (p.documentName !== 'Item') continue;
    const idx = await p.getIndex({ fields: ['system.identifier'] });
    if (!subclass && p.collection.startsWith(prefix)) {
      const hit = [...idx].find((e) => e.type === 'subclass' && e.name === subclassName);
      if (hit) subclass = await p.getDocument(hit._id);
    }
    if (!classDoc) {
      const hit = [...idx].find((e) => e.type === 'class' && e.system?.identifier === classId);
      if (hit) classDoc = await p.getDocument(hit._id);
    }
  }
  if (!subclass) return { error: `subclass "${subclassName}" not in ${prefix}*` };
  if (!classDoc) return { error: `no class "${classId}" in any compendium` };

  const actor = await Actor.create({ name: 'bbp level-up check (temporary)', type: 'character' });
  try {
    const classData = classDoc.toObject();
    classData.system.levels = 3;
    classData.system.advancement = {}; // only the subclass is under test
    await actor.createEmbeddedDocuments('Item', [classData]);

    const manager = dnd5e.applications.advancement.AdvancementManager.forNewItem(actor, subclass.toObject());
    if (manager.steps.length) {
      await manager.render(true);
      // Item grants need no decision: step through the dialog like a player pressing "Next".
      for (let i = 0; i < 30 && manager.element?.isConnected; i++) {
        const el = manager.element;
        const btn = el.querySelector('[data-action="complete"], button[name="complete"]') ?? el.querySelector('[data-action="next"], button[name="next"]');
        if (!btn) break;
        btn.click();
        await new Promise((r) => setTimeout(r, 700));
      }
    } else {
      await actor.createEmbeddedDocuments('Item', [subclass.toObject()]);
    }
    await new Promise((r) => setTimeout(r, 1000));
    return { classFrom: classDoc.pack, items: actor.items.map((i) => ({ name: i.name, type: i.type, level: i.system.prerequisites?.level ?? null })) };
  } finally {
    await actor.delete();
  }
}, { prefix, classId, subclassName });

if (granted.error) console.log('\n══ Level-up test failed:', granted.error);
else {
  console.log(`\n══ Level 3 ${classId} (class from ${granted.classFrom}) takes "${subclassName}":`);
  for (const i of granted.items) console.log(`   ${i.type.padEnd(9)} ${i.name}${i.level ? `  (level ${i.level})` : ''}`);
}
await browser.close();
