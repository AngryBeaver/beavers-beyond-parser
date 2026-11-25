/**
 * Time the three kinds of AI request the importer makes, directly against LocalAI.
 *
 *   node bench-ai.mjs [model ...]        default: gemma-4-e4b-it
 *
 * Shows whether a model is slow in general or only on the (very large) icon prompt.
 */
import { readFileSync } from 'fs';

const AI_URL = process.env.LOCAL_AI_URL ?? 'http://localhost:8080';
const models = process.argv.slice(2).length ? process.argv.slice(2) : ['gemma-4-e4b-it'];

const icons = JSON.parse(readFileSync(new URL('../foundry/vtt14-icons.json', import.meta.url), 'utf8'));
const iconList = (prefixes) =>
  icons.filter((p) => prefixes.some((x) => p.startsWith(x))).map((p) => p.replace(/\.[^.]+$/, '')).join('\n');

const ICON_SYSTEM = `You are a D&D 5e Foundry VTT expert. Given an item name and description, pick the single best matching icon from the list below.
Each line is a slash-separated path without extension. Return ONLY that exact path (e.g. weapons/swords/longsword).
Return exactly "miss" if no icon fits well. No other text.`;
const MATCH_SYSTEM = `You are a D&D 5e rules expert. Compare two item descriptions and return exactly one word: MATCH, PATCH or REJECT.`;
const NIMBLE = 'Nimble Escape. The goblin can take the Disengage or Hide action as a bonus action on each of its turns.';

const cases = [
  ['classify (small)', MATCH_SYSTEM, `Description A:\n${NIMBLE}\n\nDescription B:\nThe goblin takes the Disengage or Hide action.`, 10],
  ['icon weapon list', ICON_SYSTEM, `Item: Scimitar\nDescription: Melee Weapon Attack: +4 to hit, reach 5 ft. Hit: 5 (1d6 + 2) slashing damage.\n\nAvailable icons:\n${iconList(['weapons/', 'equipment/'])}`, 80],
  ['icon feat list', ICON_SYSTEM, `Item: Nimble Escape\nDescription: ${NIMBLE}\n\nAvailable icons:\n${iconList(['skills/', 'magic/', 'equipment/', 'consumables/', 'creatures/'])}`, 80],
];

for (const model of models) {
  console.log(`\n=== ${model}`);
  for (const [label, system, user, max_tokens] of cases) {
    const t0 = performance.now();
    let out;
    try {
      const res = await fetch(`${AI_URL}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, max_tokens, temperature: 0, messages: [{ role: 'system', content: `/no_think\n${system}` }, { role: 'user', content: user }] }),
      });
      const json = await res.json();
      const msg = json.choices?.[0]?.message ?? {};
      out = { status: res.status, finish: json.choices?.[0]?.finish_reason, usage: json.usage, answer: (msg.content || msg.reasoning || json.error?.message || '').trim().slice(0, 90), timings: json.timings };
    } catch (e) {
      out = { error: e.message };
    }
    const secs = ((performance.now() - t0) / 1000).toFixed(1);
    console.log(`${label.padEnd(18)} ${secs.padStart(6)}s  prompt chars ${String(user.length).padStart(6)}  ${JSON.stringify(out)}`);
  }
}
