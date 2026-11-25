/**
 * Offline check of sourcebook parsing: fetches a book through the proxy, runs the module's
 * real chapter parser in headless Chrome (no Foundry needed) and lists the classes, subclasses,
 * feats, species and backgrounds it finds.
 *
 *   node analyze-book.mjs https://www.dndbeyond.com/sources/dnd/tcoe
 */
import './env.mjs';
import { launch } from './browser.mjs';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

const require = createRequire(new URL('../foundry/package.json', import.meta.url));
const esbuild = require('esbuild');

const url = process.argv[2];
if (!url) throw new Error('usage: node analyze-book.mjs <sourcebook url>');
const PROXY = (process.env.PROXY_URL ?? 'http://localhost:3001').replace(/\/$/, '');
const fetchPage = async (u) => {
  const res = await fetch(`${PROXY}/fetch?url=${encodeURIComponent(u)}`);
  if (!res.ok) throw new Error(`${u}: proxy ${res.status}`);
  return res.text();
};

const bundle = await esbuild.build({
  stdin: {
    contents: `export { BeyondParser } from './src/modules/BeyondParser.ts';
               export { BookReader } from './src/modules/sourcebook/BookReader.ts';`,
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
console.log(`"${toc.title}" — ${toc.chapterStubs.length} chapters`);

const chapters = [];
for (const stub of toc.chapterStubs) chapters.push({ stub, html: await fetchPage(stub.url) });

const books = await page.evaluate((pages) => {
  const parsed = pages.map((html) => bbp.BeyondParser.parseChapter(html));
  const reader = bbp.BookReader.forChapters(parsed.map((c) => c.html));
  return {
    edition: reader.edition.version,
    chapters: parsed.map((c) => {
      const b = reader.read(c.html);
      const cls = b.class;
      return {
        pages: c.pages.map((p) => `${p.name} (${p.content.length})`),
        class: cls && {
          name: cls.name,
          complete: cls.complete,
          subclassLevel: cls.subclassLevel,
          sections: cls.sections,
          extra: cls.extraHtml.length,
          basics: cls.basics,
          table: cls.table && { scale: cls.table.scaleColumns, maxSpellLevel: cls.table.maxSpellLevel, pact: cls.table.pactMagic, rows: cls.table.rows.length, asi: cls.table.rows.filter((r) => r.features.some((f) => /ability score|epic boon/i.test(f))).map((r) => r.level) },
          features: cls.features.map((f) => `${f.level}:${f.name}`),
          subclasses: cls.subclasses.map((s) => ({ name: s.name, intro: s.description.length, features: s.features.map((f) => `${f.level}:${f.name}(${f.html.length})`) })),
        },
        species: b.species.map((sp) => ({ ...sp, description: sp.description.length, traits: sp.traits.map((t) => `${t.name}(${t.html.length})${t.resistances.length ? " dr:" + t.resistances : ""}${t.choices.map((c) => ` ${c.trait}:${c.count} of [${c.names}]`).join("")}`) })),
        backgrounds: b.backgrounds.map((bg) => ({ ...bg, description: bg.description.length })),
        feats: b.feats.map((f) => `${f.name}${f.subtype ? ' <' + f.subtype + '>' : f.category ? ' <' + f.category + '>' : ''}${f.prerequisite ? ` [${f.prerequisite}]` : ''}`),
      };
    }),
  };
}, chapters.map((c) => c.html));

console.log(`rules edition: ${books.edition}`);
for (const [i, { stub }] of chapters.entries()) {
  const book = books.chapters[i];
  console.log(`
■ ${stub.title} — pages: ${book.pages.join(', ') || 'NONE'}`);
  const cls = book.class;
  if (cls) {
    console.log(`   class "${cls.name}" complete=${cls.complete} subclass at ${cls.subclassLevel}, sections ${JSON.stringify(cls.sections)}, extra ${cls.extra} chars`);
    if (cls.basics) console.log('   basics:', JSON.stringify(cls.basics));
    if (cls.table) console.log('   table:', JSON.stringify(cls.table));
    if (cls.features.length) console.log(`   class features (${cls.features.length}):`, cls.features.join(', '));
    for (const s of cls.subclasses) console.log(`   subclass ${s.name} (intro ${s.intro} chars): ${s.features.join(', ')}`);
  }
  for (const sp of book.species) console.log('   species', JSON.stringify(sp));
  for (const bg of book.backgrounds) console.log('   background', JSON.stringify(bg));
  if (book.feats.length) console.log(`   feats (${book.feats.length}):`, book.feats.join(', '));
}
await browser.close();
