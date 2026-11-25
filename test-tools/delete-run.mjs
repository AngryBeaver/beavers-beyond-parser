/**
 * Delete the folders of one labelled test run (see run-adventure.mjs) — and nothing else.
 *
 *   node delete-run.mjs --label noai
 *
 * Removes dndbeyond/<label> (actors, journals) and dndBeyond/<label> (items) with their contents.
 * Compendiums and the image copies in beyond/ are kept.
 */
import { rmSync } from 'fs';
import { openFoundry } from './browser.mjs';

const args = process.argv.slice(2);
const label = args.includes('--label') ? args[args.indexOf('--label') + 1] : undefined;
if (!label) throw new Error('usage: node delete-run.mjs --label <name>');

const { browser, page } = await openFoundry();
const log = await page.evaluate(async (label) => {
  const log = [];
  for (const type of ['Actor', 'Item', 'JournalEntry']) {
    const root = game.folders.find((f) => f.type === type && /^dndbeyond$/i.test(f.name) && !f.folder);
    const run = root && game.folders.find((f) => f.type === type && f.name === label && f.folder?.id === root.id);
    if (!run) continue;
    await run.delete({ deleteSubfolders: true, deleteContents: true });
    log.push(`${type}: deleted ${root.name}/${label}`);
  }
  return log;
}, label);
await browser.close();
rmSync(new URL(`./runs/${label}/`, import.meta.url), { recursive: true, force: true });
console.log(log.join('\n') || `no folders labelled "${label}"`);
