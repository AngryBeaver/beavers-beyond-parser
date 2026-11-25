/**
 * Headless Chrome session inside a running Foundry world.
 *
 *   const { page, browser } = await openFoundry();
 *   const names = await page.evaluate(() => game.actors.map((a) => a.name));
 *
 * Credentials come from .env:
 *   FOUNDRY_URL   e.g. http://localhost:14368
 *   FOUNDRY_USER  user name (Foundry 14 asks for the name; older versions also accept the user id)
 *   FOUNDRY_PASS  password, may be empty
 */
import './env.mjs';
import puppeteer from 'puppeteer-core';
import { existsSync } from 'fs';

const CHROME_PATHS = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);

export async function launch() {
  const executablePath = CHROME_PATHS.find((p) => existsSync(p));
  if (!executablePath) throw new Error('Chrome not found — set CHROME_PATH in .env');
  return puppeteer.launch({
    executablePath,
    headless: true,
    // Foundry needs WebGL for the canvas; SwiftShader keeps the headless run off the GPU the AI uses.
    args: ['--window-size=1600,1000', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'],
    defaultViewport: { width: 1600, height: 1000 },
    protocolTimeout: 0,
  });
}

export async function openFoundry({
  url = process.env.FOUNDRY_URL,
  user = process.env.FOUNDRY_USER,
  pass = process.env.FOUNDRY_PASS ?? '',
} = {}) {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(0);
    await page.goto(`${url}/join`, { waitUntil: 'networkidle2' });
    await page.waitForSelector('#join-game-form button[name="join"], form button[name="join"]', { timeout: 60000 });

    // Foundry 14: free text user name. Foundry 13 and older: a <select> of users.
    if (await page.$('input[name="username"]')) {
      await page.type('input[name="username"]', user);
    } else {
      const id = await page.$$eval(
        'select[name="userid"] option',
        (opts, user) => opts.find((o) => o.value === user || o.textContent.trim() === user)?.value,
        user,
      );
      if (!id) throw new Error(`User "${user}" is not offered on the join screen of ${url}`);
      await page.select('select[name="userid"]', id);
    }
    if (pass) await page.type('input[name="password"]', pass);
    await page.click('button[name="join"]');

    const joined = await page
      .waitForFunction(() => location.pathname.endsWith('/game'), { timeout: 30000 })
      .then(() => true, () => false);
    if (!joined) {
      const notice = await page.evaluate(() => document.querySelector('#notifications')?.textContent?.trim() ?? '');
      throw new Error(`Login to ${url} as "${user}" failed${notice ? `: ${notice}` : ' — check FOUNDRY_USER / FOUNDRY_PASS in .env'}`);
    }
    await page.waitForFunction(() => globalThis.game?.ready === true, { timeout: 180000 });
    return { browser, page };
  } catch (err) {
    await browser.close();
    throw err;
  }
}
