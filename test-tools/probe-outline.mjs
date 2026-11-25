/** Prints a sourcebook chapter's heading outline (after normalizeArticle) with each heading's first line. */
import './env.mjs';
import { launch } from './browser.mjs';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
const require = createRequire(new URL('../foundry/package.json', import.meta.url));
const esbuild = require('esbuild');
const [url, filter = ''] = process.argv.slice(2);
const PROXY = (process.env.PROXY_URL ?? 'http://localhost:3001').replace(/\/$/, '');
const fetchPage = async (u) => (await fetch(`${PROXY}/fetch?url=${encodeURIComponent(u)}`)).text();
const bundle = await esbuild.build({
  stdin: { contents: `export { BeyondParser } from './src/modules/BeyondParser.ts';
    export { Article, firstLineOf, textOf } from './src/modules/sourcebook/Article.ts';`,
    resolveDir: fileURLToPath(new URL('../foundry', import.meta.url)), loader: 'ts' },
  bundle: true, format: 'iife', globalName: 'bbp', write: false, logLevel: 'silent' });
const browser = await launch();
const page = await browser.newPage();
await page.goto('about:blank');
await page.addScriptTag({ content: bundle.outputFiles[0].text });
const toc = await page.evaluate((h, u) => bbp.BeyondParser.parseToc(h, u), await fetchPage(url), url);
for (const stub of toc.chapterStubs.filter((s) => s.title.toLowerCase().includes(filter.toLowerCase()))) {
  const html = await fetchPage(stub.url);
  const out = await page.evaluate((html) => {
    const c = bbp.BeyondParser.parseChapter(html);
    const doc = new DOMParser().parseFromString(c.html, 'text/html');
    const a = new bbp.Article(c.html);
    return a.headings.map((h) => `${'  '.repeat(+h.tagName[1] - 1)}${h.tagName} ${bbp.textOf(h)}  | ${bbp.firstLineOf(h).slice(0, 90)}`);
  }, html);
  console.log(`=== ${stub.title}\n${out.join('\n')}`);
}
await browser.close();
