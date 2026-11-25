/** Prints the normalized HTML of the sections under the given headings of a sourcebook chapter. */
import './env.mjs';
import { launch } from './browser.mjs';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
const require = createRequire(new URL('../foundry/package.json', import.meta.url));
const esbuild = require('esbuild');
const [url, chapter, ...names] = process.argv.slice(2);
const PROXY = (process.env.PROXY_URL ?? 'http://localhost:3001').replace(/\/$/, '');
const fetchPage = async (u) => (await fetch(`${PROXY}/fetch?url=${encodeURIComponent(u)}`)).text();
const bundle = await esbuild.build({
  stdin: { contents: `export { BeyondParser } from './src/modules/BeyondParser.ts';
    export { Article, sectionOf, textOf } from './src/modules/sourcebook/Article.ts';`,
    resolveDir: fileURLToPath(new URL('../foundry', import.meta.url)), loader: 'ts' },
  bundle: true, format: 'iife', globalName: 'bbp', write: false, logLevel: 'silent' });
const browser = await launch();
const page = await browser.newPage();
await page.goto('about:blank');
await page.addScriptTag({ content: bundle.outputFiles[0].text });
const toc = await page.evaluate((h, u) => bbp.BeyondParser.parseToc(h, u), await fetchPage(url), url);
const stub = toc.chapterStubs.find((s) => s.title.includes(chapter));
const html = await fetchPage(stub.url);
console.log(await page.evaluate((html, names) => {
  const a = new bbp.Article(bbp.BeyondParser.parseChapter(html).html);
  return names.map((n) => {
    const h = a.headings.find((x) => bbp.textOf(x) === n);
    return h ? [h, ...bbp.sectionOf(h)].map((e) => e.outerHTML).join('\n') : `(no heading ${n})`;
  }).join('\n\n======\n\n');
}, html, names));
await browser.close();
