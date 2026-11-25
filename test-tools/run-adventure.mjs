/**
 * One labelled, complete adventure import in headless Chrome, for comparing settings.
 *
 *   node run-adventure.mjs --label noai  https://www.dndbeyond.com/sources/dnd/cm
 *   node run-adventure.mjs --label gemma --ai --model gemma-4-e4b-it --chapters 3 <url>
 *
 * Everything the run creates is filed under its own folders
 *   Actors   dndbeyond/<label>/…      Items  dndBeyond/<label>/Spells      Journal  dndbeyond/<label>/<title>
 * and nothing is shared with other imports, so runs can be repeated and compared side by side:
 *
 *   node audit-import.mjs --label noai
 *
 * The world's AI settings are changed for the run and restored afterwards.
 * Timing and AI statistics are written to runs/<label>/adventure.json.
 */
import { mkdirSync, writeFileSync } from 'fs';
import { openFoundry } from './browser.mjs';

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const value = (name) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined);
const url = args.find((a) => a.startsWith('http'));
const label = value('label');
if (!label || !url) {
  console.error('usage: node run-adventure.mjs --label <name> [--ai] [--model <local model>] [--chapters N] [--compendium] <adventure url>');
  process.exit(1);
}
const useAi = flag('ai');
const compendium = flag('compendium');
const model = value('model');
const maxChapters = value('chapters') ? parseInt(value('chapters'), 10) : undefined;

const AI = 'beavers-ai-assistant';
const BBP = 'beavers-beyond-parser';
const { browser, page } = await openFoundry();

let last = '';
await page.exposeFunction('bbpProgress', (msg) => {
  // one line per actor / phase instead of one per item
  const key = msg.replace(/: action .*| \[\d+%\]$/g, '');
  if (key !== last) console.log(`  ${new Date().toISOString().slice(11, 19)} ${msg}`);
  last = key;
});
page.on('console', (m) => {
  if (/\[bbp\]|beavers-beyond-parser \|/.test(m.text())) console.log('   foundry:', m.text().slice(0, 240));
});

const previous = await page.evaluate(
  async ({ AI, BBP, useAi, model, label }) => {
    if (!game.user.isGM) throw new Error('The test user must be a GM.');
    if (!game[BBP]?.importAdventure) throw new Error(`${BBP} is not active (or an old build) in this world.`);
    const taken = game.folders.find((f) => f.name === label && /^dndbeyond$/i.test(f.folder?.name ?? ''));
    if (taken) throw new Error(`A run labelled "${label}" already exists. Pick another label or delete its folders.`);
    const aiActive = !!game.modules.get(AI)?.active;
    if (useAi && !aiActive) throw new Error(`${AI} is not active in this world.`);
    const before = {
      aiSupportEnabled: game.settings.get(BBP, 'aiSupportEnabled'),
      aiProvider: aiActive ? game.settings.get(AI, 'aiProvider') : undefined,
      localModel: aiActive ? game.settings.get(AI, 'localModel') : undefined,
    };
    await game.settings.set(BBP, 'aiSupportEnabled', useAi);
    if (useAi && model) {
      await game.settings.set(AI, 'aiProvider', 'local-ai');
      await game.settings.set(AI, 'localModel', model);
    }
    return before;
  },
  { AI, BBP, useAi, model, label },
);

const effective = await page.evaluate(
  ({ AI }) => (game.modules.get(AI)?.active ? `${game.settings.get(AI, 'aiProvider')} / ${game.settings.get(AI, 'localModel')}` : 'none'),
  { AI },
);
console.log(`run "${label}": ai=${useAi ? effective : 'off'}${maxChapters ? `, first ${maxChapters} chapter(s)` : ''}\n  ${url}`);

let result;
try {
  result = await page.evaluate(
    ({ BBP, url, label, maxChapters, compendium }) =>
      game[BBP].importAdventure(url, { label, maxChapters, compendium, onProgress: (msg) => window.bbpProgress(msg) }),
    { BBP, url, label, maxChapters, compendium },
  );
} finally {
  await page.evaluate(
    async ({ AI, BBP, previous }) => {
      await game.settings.set(BBP, 'aiSupportEnabled', previous.aiSupportEnabled);
      if (previous.aiProvider !== undefined) await game.settings.set(AI, 'aiProvider', previous.aiProvider);
      if (previous.localModel !== undefined) await game.settings.set(AI, 'localModel', previous.localModel);
    },
    { AI, BBP, previous },
  );
  await browser.close();
}

const outDir = new URL(`./runs/${label}/`, import.meta.url);
mkdirSync(outDir, { recursive: true });
writeFileSync(new URL('adventure.json', outDir), JSON.stringify({ label, url, ai: useAi, model: useAi ? effective : null, maxChapters, finished: new Date().toISOString(), ...result }, null, 1));
console.log(`\ndone: ${result.chapters} chapter(s), ${result.journals} journal(s), ${result.pages} page(s), ${result.actorsCreated} actor(s)`);
console.log('seconds:', result.seconds, '\nAI:', result.aiStats);
if (result.compendium) console.log('compendium folder:', result.compendium.folder, result.compendium.counts, '\nskipped:', result.compendium.skipped.join(', ') || 'nothing');
