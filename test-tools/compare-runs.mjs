/**
 * Compare runs made with run-import.mjs. The first label is the baseline.
 *
 *   node compare-runs.mjs no-ai gemma qwen
 *
 * Shows per run: time, AI calls and what the AI changed compared to the baseline —
 * items replaced by a compendium item, items that got an icon, and which icon.
 */
import { existsSync, readFileSync } from 'fs';

const labels = process.argv.slice(2);
if (labels.length < 2) {
  console.error('usage: node compare-runs.mjs <baseline> <run> [<run> ...]');
  process.exit(1);
}

const load = (label, file) => {
  const path = new URL(`./runs/${label}/${file}`, import.meta.url);
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
};
const DEFAULT_ICON = /^icons\/svg\/|mystery-man|item-bag/;
const hasIcon = (item) => !!item?.img && !DEFAULT_ICON.test(item.img);
// A compendium item keeps the identity of its source document; a built one has none.
const fromCompendium = (item) => !!(item?._stats?.compendiumSource || item?._id || item?.flags?.core?.sourceId);
// Activity ids are random per build, so compare the activities themselves.
const mechanics = (item) =>
  JSON.stringify({
    type: item.type,
    system: { ...item.system, description: undefined, activities: Object.values(item.system?.activities ?? {}).map((act) => ({ ...act, _id: undefined })) },
  });

const summaries = Object.fromEntries(labels.map((l) => [l, load(l, 'summary.json')]));
for (const l of labels) if (!summaries[l]) throw new Error(`runs/${l}/summary.json not found — run run-import.mjs --label ${l} first`);

console.log('\n── Time and AI usage');
console.table(
  labels.map((l) => {
    const s = summaries[l];
    const sum = (k) => s.monsters.reduce((n, m) => n + (m.aiStats?.[k] ?? 0), 0);
    const icons = sum('iconSuggest') + sum('iconMiss');
    return {
      run: l,
      model: s.model ?? 'no AI',
      monsters: s.monsters.filter((m) => !m.failed).length,
      'total s': +s.totalSeconds.toFixed(1),
      's / monster': +(s.totalSeconds / Math.max(1, s.monsters.length)).toFixed(1),
      'AI calls': sum('calls'),
      match: sum('match'),
      patch: sum('patch'),
      'icons found': icons ? `${sum('iconSuggest')}/${icons}` : '-',
    };
  }),
);

const [baseline, ...others] = labels;
for (const label of others) {
  console.log(`\n── ${label} vs ${baseline}`);
  const totals = { items: 0, sameAsBaseline: 0, compendiumGained: 0, mechanicsChanged: 0, iconGained: 0, iconChanged: 0 };
  const rows = [];
  for (const monster of summaries[label].monsters) {
    if (monster.failed) continue;
    const a = load(baseline, `${monster.slug}.json`);
    const b = load(label, `${monster.slug}.json`);
    if (!a || !b) continue;
    const baseByName = new Map(a.items.map((i) => [i.name, i]));
    for (const item of b.items) {
      const base = baseByName.get(item.name);
      totals.items++;
      const changes = [];
      if (!base) changes.push('new item');
      else {
        if (fromCompendium(item) && !fromCompendium(base)) (totals.compendiumGained++, changes.push('compendium item'));
        else if (mechanics(item) !== mechanics(base)) (totals.mechanicsChanged++, changes.push('mechanics differ'));
        if (hasIcon(item) && !hasIcon(base)) (totals.iconGained++, changes.push(`icon: ${item.img}`));
        else if (hasIcon(item) && item.img !== base.img) (totals.iconChanged++, changes.push(`icon: ${base.img} → ${item.img}`));
      }
      if (changes.length) rows.push({ monster: monster.name, item: item.name, change: changes.join('; ') });
      else totals.sameAsBaseline++;
    }
  }
  console.table([totals]);
  console.table(rows);
}
