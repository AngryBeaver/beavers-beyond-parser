/**
 * Read-only quality audit of what the importer created in the running world.
 *
 *   node audit-import.mjs --label noai [--json out.json]     a labelled run (dndbeyond/<label>/…)
 *   node audit-import.mjs "Candlekeep Mysteries"             an unlabelled import: top-level journal
 *                                                            folder of that name + dndbeyond folders
 *
 * Looks only at those folders. Changes nothing.
 */
import { writeFileSync } from 'fs';
import { openFoundry } from './browser.mjs';

const args = process.argv.slice(2);
const value = (name, dflt) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : dflt);
const label = value('label');
const journalFolder = label ? `dndbeyond/${label}` : args[0];
if (!journalFolder || journalFolder.startsWith('--')) {
  console.error('usage: node audit-import.mjs --label <run label> | "<journal folder>"   [--json <file>]');
  process.exit(1);
}
const actorFolder = label ? `dndbeyond/${label}` : 'dndbeyond';
const itemFolder = label ? `dndBeyond/${label}` : 'dndBeyond';

const { browser, page } = await openFoundry();
const report = await page.evaluate(
  async ({ journalFolder, actorFolder, itemFolder, labelled }) => {
    const byPath = (type, path) => {
      let folder = null;
      for (const name of path.split('/')) {
        folder = game.folders.find((f) => f.type === type && f.name === name && (f.folder?.id ?? null) === (folder?.id ?? null));
        if (!folder) return null;
      }
      return folder;
    };
    const isRemote = (src) => /^(https?:)?\/\//.test(src ?? '');
    const isDefaultIcon = (src) => !src || /icons\/svg\/|mystery-man/.test(src);
    const inFolder = (doc, root) => {
      for (let f = doc.folder; f; f = f.folder) if (f.id === root.id) return true;
      return false;
    };
    const top = (map, n = 12) => Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, n);
    const count = (map, key) => (map[key] = (map[key] ?? 0) + 1);

    // ── Actors ──────────────────────────────────────────────────────────────
    // An unlabelled import files its actors directly in the root; sub-folders there are labelled runs.
    const aRoot = byPath('Actor', actorFolder);
    const actors = aRoot ? game.actors.filter((a) => (labelled ? inFolder(a, aRoot) : a.folder?.id === aRoot.id)) : [];
    const A = { count: actors.length, portrait: {}, token: {}, items: 0, itemTypes: {}, itemIcon: {}, itemsNoIcon: {}, noItems: [], zeroHp: [], zeroAc: [], noActivities: 0, duplicates: [], detail: {} };
    const seen = {};
    for (const actor of actors) {
      count(seen, actor.name);
      count(A.portrait, isDefaultIcon(actor.img) ? 'default' : isRemote(actor.img) ? 'remote (D&D Beyond)' : 'local');
      const tok = actor.prototypeToken?.texture?.src;
      count(A.token, isDefaultIcon(tok) ? 'default' : isRemote(tok) ? 'remote (D&D Beyond)' : 'local');
      if (!actor.items.size) A.noItems.push(actor.name);
      if (!actor.system.attributes?.hp?.max) A.zeroHp.push(actor.name);
      if (!actor.system.attributes?.ac?.value) A.zeroAc.push(actor.name);
      A.detail[actor.name] = actor.items.map((i) => ({ name: i.name, type: i.type, img: i.img, source: i._stats?.compendiumSource ?? null, activities: [...(i.system.activities ?? [])].map((a) => a.type).join(',') }));
      for (const item of actor.items) {
        A.items++;
        count(A.itemTypes, item.type);
        const icon = isDefaultIcon(item.img) ? 'no icon' : isRemote(item.img) ? 'remote' : 'has icon';
        count(A.itemIcon, `${item.type}: ${icon}`);
        if (icon === 'no icon') count(A.itemsNoIcon, item.name);
        if (item.type !== 'spell' && !item.system.activities?.size && item.type !== 'equipment') A.noActivities++;
      }
    }
    A.duplicates = Object.entries(seen).filter(([, n]) => n > 1).map(([name, n]) => `${name} ×${n}`);
    A.itemsNoIcon = top(A.itemsNoIcon, 25);

    // ── World items ─────────────────────────────────────────────────────────
    const iRoot = byPath('Item', labelled ? itemFolder : `${itemFolder}/Spells`);
    const items = iRoot ? game.items.filter((i) => inFolder(i, iRoot)) : [];
    const I = { count: items.length, list: items.map((i) => ({ name: i.name, type: i.type, img: i.img, description: (i.system.description?.value ?? '').length, activities: i.system.activities?.size ?? 0 })) };

    // ── Journals ────────────────────────────────────────────────────────────
    const jRoot = byPath('JournalEntry', journalFolder);
    const journals = jRoot ? game.journal.filter((j) => inFolder(j, jRoot)).sort((a, b) => a.sort - b.sort) : [];
    const J = { count: journals.length, pages: 0, emptyPages: [], images: {}, imageHosts: {}, links: {}, linkSamples: {}, uuid: { total: 0, broken: 0 }, brokenUuid: {}, embeds: { total: 0, broken: 0 }, references: 0, rawHtml: {}, perJournal: [] };
    for (const journal of journals) {
      const row = { journal: journal.name, pages: journal.pages.size, links: 0, uuid: 0, broken: 0, embeds: 0, images: 0 };
      for (const p of journal.pages) {
        J.pages++;
        const html = p.text?.content ?? '';
        if (html.replace(/<[^>]*>/g, '').trim().length < 20) J.emptyPages.push(`${journal.name} / ${p.name}`);
        const doc = new DOMParser().parseFromString(html, 'text/html');

        for (const img of doc.querySelectorAll('img')) {
          const src = img.getAttribute('src') ?? '';
          row.images++;
          count(J.images, isRemote(src) ? 'remote' : src.startsWith('beyond/') ? 'local copy' : 'other');
          if (isRemote(src)) count(J.imageHosts, new URL(src, 'https://x').hostname);
        }
        for (const a of doc.querySelectorAll('a[href]')) {
          const href = a.getAttribute('href');
          const text = a.textContent.trim();
          let kind;
          if (/\.(jpe?g|png|webp|gif)(\?|$)/i.test(href)) kind = isRemote(href) ? 'image link: remote' : 'image link: local';
          else if (href.startsWith('#')) kind = text ? 'in-page anchor (dead in Foundry)' : 'empty heading permalink';
          else if (href.startsWith('/')) kind = `relative, broken in Foundry: /${href.split('/')[1]}/`;
          else if (/dndbeyond\.com/.test(href)) kind = `absolute D&D Beyond: /${new URL(href).pathname.split('/')[1]}/`;
          else kind = 'other';
          count(J.links, kind);
          row.links++;
          (J.linkSamples[kind] ??= []).length < 4 && J.linkSamples[kind].push(`${href.slice(0, 90)} «${text.slice(0, 30)}»`);
        }
        for (const m of html.matchAll(/@UUID\[([^\]]+)\]/g)) {
          J.uuid.total++; row.uuid++;
          let ok = false;
          try { ok = !!(m[1].startsWith('Compendium.') ? await fromUuid(m[1]) : fromUuidSync(m[1])); } catch {}
          if (!ok) { J.uuid.broken++; row.broken++; count(J.brokenUuid, m[1].split('.').slice(0, 2).join('.')); }
        }
        for (const m of html.matchAll(/@Embed\[([^\]]+)\]/g)) {
          J.embeds.total++; row.embeds++;
          let ok = false;
          try { ok = !!(await fromUuid(m[1].split(' ')[0])); } catch {}
          if (!ok) J.embeds.broken++;
        }
        J.references += (html.match(/&(amp;)?Reference\[/g) ?? []).length;
        // D&D Beyond markup that means nothing inside Foundry
        for (const [label, sel] of [['tooltip spans', '.tooltip-hover'], ['more-info blocks', '.more-info'], ['raw stat blocks', '.stat-block-background, .mon-stat-block'], ['dice roll spans', '[data-rolltype]'], ['tables', 'table'], ['asides / read-aloud', 'aside, .read-aloud-text, blockquote']]) {
          const n = doc.querySelectorAll(sel).length;
          if (n) J.rawHtml[label] = (J.rawHtml[label] ?? 0) + n;
        }
      }
      J.perJournal.push(row);
    }
    J.links = top(J.links, 30);
    J.brokenUuid = top(J.brokenUuid);
    return { actors: A, items: I, journals: J };
  },
  { journalFolder, actorFolder, itemFolder, labelled: !!label },
);
await browser.close();

if (value('json')) writeFileSync(value('json'), JSON.stringify(report, null, 1));
const { actors: A, items: I, journals: J } = report;

console.log(`\n══ Actors in "${actorFolder}": ${A.count}`);
console.log('portrait:', A.portrait, ' token:', A.token);
console.log(`embedded items: ${A.items}`, A.itemTypes);
console.table(Object.entries(A.itemIcon).sort().map(([k, n]) => ({ 'item type: icon': k, count: n })));
console.log('most frequent items without icon:', A.itemsNoIcon.map(([n, c]) => `${n} (${c})`).join(', '));
console.log(`feats/weapons without any activity: ${A.noActivities}`);
console.log('duplicates:', A.duplicates.join(', ') || 'none', '\nno items:', A.noItems.join(', ') || 'none', '\nhp 0:', A.zeroHp.join(', ') || 'none', '\nac 0:', A.zeroAc.join(', ') || 'none');

console.log(`\n══ World items in "${itemFolder}": ${I.count}`);
console.table(I.list);

console.log(`\n══ Journals in "${journalFolder}": ${J.count} entries, ${J.pages} pages`);
console.table(J.perJournal);
console.log('images:', J.images, J.imageHosts);
console.log(`@UUID links: ${J.uuid.total} (broken ${J.uuid.broken})`, J.brokenUuid, ` @Embed: ${J.embeds.total} (broken ${J.embeds.broken})  &Reference: ${J.references}`);
console.log('remaining <a> links:');
console.table(J.links.map(([kind, n]) => ({ kind, count: n, examples: (J.linkSamples[kind] ?? []).slice(0, 2).join('   ') })));
console.log('D&D Beyond markup left in pages:', J.rawHtml);
console.log('empty pages:', J.emptyPages.join(', ') || 'none');
