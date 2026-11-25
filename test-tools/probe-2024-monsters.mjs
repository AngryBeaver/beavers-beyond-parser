/**
 * Quick smoke-test for the 2024 D&D Beyond individual monster page parser.
 * Calls previewMonsterImport for each URL and prints the key parsed fields.
 *
 * Usage:
 *   node probe-2024-monsters.mjs
 */

import './env.mjs';
import { BeaversClient } from 'beavers-voice-transcript-client';

const FOUNDRY_URL  = process.env.FOUNDRY_URL;
const FOUNDRY_USER = process.env.FOUNDRY_USER;
const FOUNDRY_PASS = process.env.FOUNDRY_PASS;

const MONSTERS = [
  { name: 'Aboleth',                     url: 'https://www.dndbeyond.com/monsters/5194867-aboleth' },
  { name: 'Adult Black Dragon',          url: 'https://www.dndbeyond.com/monsters/5194869-adult-black-dragon' },
  { name: 'Adult Blue Dragon',           url: 'https://www.dndbeyond.com/monsters/5194870-adult-blue-dragon' },
  { name: 'Ankylosaurus',                url: 'https://www.dndbeyond.com/monsters/5194898-ankylosaurus' },
  { name: 'Allosaurus',                  url: 'https://www.dndbeyond.com/monsters/5194879-allosaurus' },
  { name: 'Ancient Black Dragon',        url: 'https://www.dndbeyond.com/monsters/5194880-ancient-black-dragon' },
  { name: 'Animated Rug of Smothering',  url: 'https://www.dndbeyond.com/monsters/5194896-animated-rug-of-smothering' },
  { name: 'Ankheg',                      url: 'https://www.dndbeyond.com/monsters/5194897-ankheg' },
];

const client = new BeaversClient({ url: FOUNDRY_URL, userId: FOUNDRY_USER, password: FOUNDRY_PASS, timeout: 120_000 });

try {
  process.stdout.write('Connecting to Foundry… ');
  await client.connect();
  console.log('OK\n');

  for (const { name, url } of MONSTERS) {
    console.log(`${'─'.repeat(60)}`);
    console.log(`${name}`);

    const result = await client.previewMonsterImport(url, { skipAi: true });
    if (!result) {
      console.log('  FAIL — returned null (parser found no stat block)');
      continue;
    }

    const { actorData } = result;
    const sys = actorData?.system ?? {};
    const ab = sys?.abilities ?? {};
    const hp = sys?.attributes?.hp ?? {};
    const ac = sys?.attributes?.ac ?? {};
    const mv = sys?.attributes?.movement ?? {};
    const traits = sys?.traits ?? {};

    console.log(`  name : ${actorData?.name}`);
    console.log(`  hp   : ${hp.value} (${hp.formula})`);
    console.log(`  ac   : ${ac.flat}`);
    console.log(`  cr   : ${sys?.details?.cr}`);
    console.log(`  move : walk=${mv.walk} fly=${mv.fly} swim=${mv.swim} burrow=${mv.burrow}`);
    console.log(`  STR/DEX/CON : ${ab.str?.value} / ${ab.dex?.value} / ${ab.con?.value}`);
    console.log(`  INT/WIS/CHA : ${ab.int?.value} / ${ab.wis?.value} / ${ab.cha?.value}`);
    console.log(`  di   : ${JSON.stringify(traits?.di?.value)}`);
    console.log(`  dr   : ${JSON.stringify(traits?.dr?.value)}`);
    console.log(`  ci   : ${JSON.stringify(traits?.ci?.value)}`);
    console.log(`  lang : ${JSON.stringify(traits?.languages?.value)}`);
    console.log(`  items(${(actorData?.items ?? []).length}): ${(actorData?.items ?? []).map(i => i.name).join(', ')}`);
    console.log(`  img  : ${actorData?.img ? 'YES' : 'no'}`);
  }

} finally {
  await client.disconnect();
}
