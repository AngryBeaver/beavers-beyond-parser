/**
 * One comparison run of the monster import, in headless Chrome inside the running Foundry world.
 *
 *   node run-import.mjs --label no-ai
 *   node run-import.mjs --label gemma --ai --model gemma-4-e4b-it
 *   node run-import.mjs --label qwen  --ai --model qwen3.5-9b --monsters my-urls.txt
 *
 * Nothing is created in the world: the run uses the module's preview API, which builds the
 * complete actor data (items, AI matching, icons) without creating documents. Each run is saved
 * under runs/<label>/ instead, so runs never overwrite each other and can be compared with
 *
 *   node compare-runs.mjs no-ai gemma qwen
 *
 * The AI settings of the world are changed for the run and restored afterwards.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import { openFoundry } from './browser.mjs';

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const value = (name) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined);

const label = value('label');
if (!label) {
  console.error('usage: node run-import.mjs --label <name> [--ai] [--model <local model>] [--monsters <file>]');
  process.exit(1);
}
const useAi = flag('ai');
const model = value('model');

const DEFAULT_MONSTERS = ['16907-goblin', '16817-bugbear', '17092-nothic', '16975-owlbear', '16947-mage', '17073-young-green-dragon'];
const urls = (
  value('monsters')
    ? readFileSync(value('monsters'), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
    : DEFAULT_MONSTERS
).map((m) => (m.startsWith('http') ? m : `https://www.dndbeyond.com/monsters/${m}`));

const outDir = new URL(`./runs/${label}/`, import.meta.url);
mkdirSync(outDir, { recursive: true });

const { browser, page } = await openFoundry();
page.on('console', (msg) => {
  if (msg.text().includes('[bbp]')) console.log('   foundry:', msg.text());
});

const AI = 'beavers-ai-assistant';
const BBP = 'beavers-beyond-parser';

// Remember the world's AI settings, apply the ones of this run.
const previous = await page.evaluate(
  async ({ AI, BBP, useAi, model }) => {
    if (!game.user.isGM) throw new Error('The test user must be a GM.');
    if (!game[BBP]?.NpcBuilder) throw new Error(`${BBP} is not active in this world.`);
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
  { AI, BBP, useAi, model },
);

const effective = await page.evaluate(
  ({ AI }) => (game.modules.get(AI)?.active ? `${game.settings.get(AI, 'aiProvider')} / ${game.settings.get(AI, 'localModel')}` : 'none'),
  { AI },
);
console.log(`run "${label}": ai=${useAi ? effective : 'off'}, ${urls.length} monster(s)`);

const summary = { label, ai: useAi, model: useAi ? effective : null, started: new Date().toISOString(), monsters: [] };
try {
  for (const url of urls) {
    const t0 = Date.now();
    const result = await page.evaluate(
      ({ BBP, url, skipAi }) => game[BBP].NpcBuilder.previewMonsterImport(url, { skipAi }),
      { BBP, url, skipAi: !useAi },
    );
    const seconds = (Date.now() - t0) / 1000;
    const slug = url.split('/').pop();
    if (!result) {
      console.log(`  ✗ ${slug}: preview failed`);
      summary.monsters.push({ slug, url, failed: true, seconds });
      continue;
    }
    writeFileSync(new URL(`${slug}.json`, outDir), JSON.stringify(result.actorData, null, 1));
    const stats = result.aiStats ?? {};
    summary.monsters.push({ slug, url, name: result.name, seconds, buildSeconds: (result.buildMs ?? 0) / 1000, items: result.actorData.items.length, aiStats: stats });
    console.log(
      `  ✓ ${result.name.padEnd(22)} ${seconds.toFixed(1).padStart(7)}s  ${String(result.actorData.items.length).padStart(2)} items` +
        (useAi ? `  AI calls ${stats.calls}, match ${stats.match}, patch ${stats.patch}, icons ${stats.iconSuggest}/${stats.iconSuggest + stats.iconMiss}` : ''),
    );
  }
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

summary.totalSeconds = summary.monsters.reduce((n, m) => n + m.seconds, 0);
writeFileSync(new URL('summary.json', outDir), JSON.stringify(summary, null, 1));
console.log(`total ${summary.totalSeconds.toFixed(1)}s → runs/${label}/`);
