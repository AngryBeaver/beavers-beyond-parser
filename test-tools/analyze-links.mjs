/**
 * Offline check of journal link rewriting: fetches an adventure through the proxy, runs the
 * module's real parser + link rewriter in headless Chrome (no Foundry needed) and reports
 * which links would stay unresolved D&D Beyond links in the imported journal.
 *
 *   node analyze-links.mjs https://www.dndbeyond.com/sources/dnd/lmop [--chapters 3]
 */
import './env.mjs';
import { launch } from './browser.mjs';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

const require = createRequire(new URL('../foundry/package.json', import.meta.url));
const esbuild = require('esbuild');

const url = process.argv[2];
if (!url) throw new Error('usage: node analyze-links.mjs <adventure url> [--chapters N]');
const limitIdx = process.argv.indexOf('--chapters');
const limit = limitIdx > 0 ? parseInt(process.argv[limitIdx + 1], 10) : Infinity;
// Rule terms dnd5e 6.0 can reference (conditions, skills, abilities and the glossary rules).
const RULES = Object.fromEntries(
  `blinded charmed deafened exhaustion frightened grappled incapacitated invisible paralyzed petrified poisoned prone
   restrained stunned unconscious acrobatics animalhandling arcana athletics deception history insight intimidation
   investigation medicine nature perception performance persuasion religion sleightofhand stealth survival
   strength dexterity constitution intelligence wisdom charisma advantage disadvantage inspiration surprise
   initiative concentration cover difficultterrain opportunityattacks hitpoints temporaryhitpoints
   shortrest longrest`.split(/\s+/).filter(Boolean).map((k) => [k, `rule=${k}`]),
);
const PROXY = (process.env.PROXY_URL ?? 'http://localhost:3001').replace(/\/$/, '');

const fetchPage = async (u) => {
  const res = await fetch(`${PROXY}/fetch?url=${encodeURIComponent(u)}`);
  if (!res.ok) throw new Error(`${u}: proxy ${res.status}`);
  return res.text();
};

const bundle = await esbuild.build({
  stdin: {
    contents: `export { BeyondParser } from './src/modules/BeyondParser.ts';
               export { rewriteLinks, normalizeAnchor } from './src/modules/JournalBuilder.ts';`,
    resolveDir: fileURLToPath(new URL('../foundry', import.meta.url)),
    loader: 'ts',
  },
  bundle: true, format: 'iife', globalName: 'bbp', write: false, logLevel: 'silent',
});

const browser = await launch();
const page = await browser.newPage();
await page.goto('about:blank');
await page.addScriptTag({ content: bundle.outputFiles[0].text });

const toc = await page.evaluate((html, u) => bbp.BeyondParser.parseToc(html, u), await fetchPage(url), url);
const stubs = toc.chapterStubs.slice(0, limit);
console.log(`"${toc.title}" — ${toc.chapterStubs.length} chapters, analysing ${stubs.length}`);

const htmls = [];
for (const stub of stubs) htmls.push(await fetchPage(stub.url));

const report = await page.evaluate((htmls, rules) => {
  const chapters = htmls.map((h) => bbp.BeyondParser.parseChapter(h));
  // Same maps JournalBuilder builds, with stand-in ids.
  const slugToData = new Map();
  chapters.forEach((chapter, c) => {
    const anchorToPageId = new Map();
    chapter.pages.forEach((p, i) => {
      const norm = bbp.normalizeAnchor(p.name);
      if (norm) anchorToPageId.set(norm, `page${i}`);
      const d = new DOMParser().parseFromString(p.content, 'text/html');
      for (const el of d.querySelectorAll('[id]')) anchorToPageId.set(bbp.normalizeAnchor(el.id), `page${i}`);
    });
    slugToData.set(chapter.slug, { journalUuid: `JournalEntry.journal${c}`, anchorToPageId });
  });

  // Every monster and spell counts as imported, so what remains is a genuine rewriting gap.
  // Monsters, spells and items count as imported; rules resolve when dnd5e knows the term
  // (--rules passes a real list exported from a world, otherwise none resolve).
  const any = { get: () => 'Doc.x' };
  const norm = (t) => t.toLowerCase().replace(/[^a-z0-9]/g, '');
  const findRule = (names) => { const hit = names.find((n) => rules[norm(n)]); return hit ? rules[norm(hit)] : null; };

  const left = {};
  let total = 0, resolved = 0;
  const perChapter = [];
  for (const chapter of chapters) {
    let cTotal = 0, cLeft = 0;
    for (const p of chapter.pages) {
      const before = new DOMParser().parseFromString(p.content, 'text/html').querySelectorAll('a[href]').length;
      const out = bbp.rewriteLinks(p.content, { slugToData, monsterPathToActorId: any, spellNameToItemId: any, itemPathToUuid: any, findRule, currentChapterData: slugToData.get(chapter.slug) });
      const after = new DOMParser().parseFromString(out, 'text/html');
      const remaining = [...after.querySelectorAll('a[href]')].filter((a) => !/\.(jpe?g|png|webp|gif)$/i.test(a.getAttribute('href').split(/[?#]/)[0]));
      total += before; cTotal += before; cLeft += remaining.length;
      for (const a of remaining) {
        const href = a.getAttribute('href');
        let kind;
        if (href.startsWith('#')) kind = 'in-page anchor not found';
        else {
          const path = href.replace(/^https?:\/\/[^/]+/, '');
          const seg = path.split('/').filter(Boolean);
          kind = seg[0] === 'sources' ? (path.includes('#') ? 'sources link, anchor' : 'sources link, no anchor') : `/${seg[0] ?? ''}/…`;
          if (!href.startsWith('/') && !/dndbeyond\.com/.test(href)) kind = 'external site';
        }
        (left[kind] ??= []).push(`${href}  «${a.textContent.trim().slice(0, 40)}»  [${chapter.slug} / ${p.name}]`);
      }
    }
    perChapter.push({ slug: chapter.slug, pages: chapter.pages.length, links: cTotal, unresolved: cLeft });
  }
  resolved = total - Object.values(left).reduce((n, l) => n + l.length, 0);
  return { total, resolved, perChapter, left, slugs: [...slugToData.keys()] };
}, htmls, RULES);

console.log(`\nlinks: ${report.total}, rewritten or image: ${report.resolved}`);
console.table(report.perChapter);
console.log('chapter slugs:', report.slugs.join(', '));
for (const [kind, list] of Object.entries(report.left).sort((a, b) => b[1].length - a[1].length)) {
  console.log(`\n── ${kind}: ${list.length}`);
  for (const l of [...new Set(list)].slice(0, 12)) console.log('   ' + l);
}
await browser.close();
