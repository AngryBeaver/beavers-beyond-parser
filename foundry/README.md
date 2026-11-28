# Beaver's Beyond Parser

![Latest Release](https://img.shields.io/github/v/release/AngryBeaver/beavers-beyond-parser)
![Foundry Core Compatible Version](https://img.shields.io/endpoint?url=https%3A%2F%2Ffoundryshields.com%2Fversion%3Fstyle%3Dflat%26url%3Dhttps%3A%2F%2Fgithub.com%2FAngryBeaver%2Fbeavers-beyond-parser%2Freleases%2Flatest%2Fdownload%2Fmodule.json)
![Foundry Systems](https://img.shields.io/endpoint?url=https%3A%2F%2Ffoundryshields.com%2Fsystem%3FnameType%3Draw%26showVersion%3D1%26style%3Dflat%26url%3Dhttps%3A%2F%2Fgithub.com%2FAngryBeaver%2Fbeavers-beyond-parser%2Freleases%2Flatest%2Fdownload%2Fmodule.json)
![Download Count](https://img.shields.io/github/downloads/AngryBeaver/beavers-beyond-parser/total?color=green)

![Setup Complexity](https://img.shields.io/badge/setup%20complexity-3%2F5-orange)

Imports content you own on D&D Beyond into Foundry VTT (dnd5e):

- **Adventures** become journals: one `JournalEntry` per chapter, one page per heading, with links between
  chapters, monsters and spells rewritten to Foundry links.
- **Monsters** become NPC actors with their actions, traits and spells.
- **Spells** are linked from your compendiums, or created when no compendium has them.
- **Sourcebooks** (Compendium sidebar → *Import Sourcebook*) become world compendiums in a folder named after the
  book, laid out like the official Player's Handbook module: the book's text as journals, **Character Classes**
  (classes with hit points, proficiencies, features per level, ASIs, scale values and spellcasting; subclasses
  granting their features), **Character Origins** (species with size, speed, darkvision, traits, resistances and
  skill choices; backgrounds with ability scores, proficiencies, their feat and starting equipment), **Feats**,
  **Spells**, **Equipment** and **Actors**. Character creation and the level-up dialogs offer them. Class
  chapters get dnd5e class and subclass journal pages. Both the 2014 layout (Tasha's, Xanathar's, Eberron:
  Rising from the Last War, Guildmasters' Guide …) and the 2024 layout (Player's Handbook 2024, Forge of the
  Artificer) are understood, and every item is marked with the rules it belongs to. What a feature does stays in
  its description; it is not automated.
- **Images** (portraits / tokens, maps, artwork) are copied into your Foundry data, so everything works offline.

## ⚠️ Setup ⚠️

<div style="background-color: #171713; border-left: 4px solid #e68a00; padding: 15px; margin: 10px 0; border-radius: 4px;">

**⚠️ Medium Complexity Warning ⚠️**
This module is not plug-and-play. Besides the module itself you have to run a small Docker container and copy a
cookie out of your browser. If you have never used Docker or your browser's developer tools, expect to spend some
time on the steps below.
</div>
Stuck? Feed this documentation to your AI of choice (ChatGPT, Claude, etc.) and it will likely be able to guide you
through the setup. No do not contact me and ask about how to set this up this has a medium complexity if you can't set this up this is probably not for you.

### Requirements

- Foundry VTT 13 or 14 with the **dnd5e** system (5.3 or newer, including 6.x)
- [Docker](https://www.docker.com/products/docker-desktop/) on the machine your browser runs on
- A D&D Beyond account that owns the content you want to import

### 1 — Get your CobaltSession cookie

The proxy fetches pages from D&D Beyond as you, so it needs your session cookie.

1. Log in to [dndbeyond.com](https://www.dndbeyond.com) in your browser.
2. Open the developer tools (`F12`) → **Application** (Chrome / Edge) or **Storage** (Firefox) → **Cookies** →
   `https://www.dndbeyond.com`.
3. Copy the value of the cookie named `CobaltSession`.

Treat this value like a password: anyone who has it can act as you on D&D Beyond. It expires after a while; when
imports start failing with *"DDB rejected CobaltSession"*, copy a fresh one and restart the container.

### 2 — Start the proxy

Browsers are not allowed to read D&D Beyond pages from inside Foundry, so a small proxy does it for them.

```bash
docker run -d --name beyond-parser --restart unless-stopped \
  -p 3001:3001 \
  -e COBALT_SESSION=paste_your_cookie_value_here \
  angrybeaver/beyond-parser:latest
```

Open <http://localhost:3001/health> — it should answer `{"ok":true}`.

To change the cookie later: `docker rm -f beyond-parser`, then run the command again with the new value.

**Or keep the cookie in Foundry.** Leave `COBALT_SESSION` out. In the module settings, click **Set CobaltSession**
(only the GM sees it) and paste the cookie there. The module sends it with each proxy request, and it wins over the
proxy's own. One proxy can then serve several Foundry servers with different D&D Beyond accounts, and a fresh
cookie needs no container restart.

The cookie stays in the GM's browser: Foundry sends its stored settings to every connected client, so the module
doesn't store the cookie there. Set it in each browser you import from. Only the GM can import; players get neither
the import buttons nor the cookie, and the module never calls the proxy for them. Without `COBALT_SESSION` the proxy
holds no login of its own, so even someone who reaches its port can't use your D&D Beyond account.
To update the proxy: `docker pull angrybeaver/beyond-parser:latest`, then remove and start it again.

> The proxy has no authentication and hands out content from your D&D Beyond account. Keep it on your own machine
> (`localhost`) and do not expose port 3001 to the internet.

**Limit it to your Foundry.** By default every web page open in your browser may use the proxy, including any
site you visit while it runs. Add `-e ALLOWED_ORIGINS=http://localhost:30000` with the address you open Foundry at
(several separated by commas, as shown in the browser's address bar without a path). The proxy then refuses
requests from all other web pages. Either way it only fetches from D&D Beyond, never from other addresses.

### 3 — Install and configure the module

Install the module in Foundry with this manifest URL:

```
https://github.com/AngryBeaver/beavers-beyond-parser/releases/latest/download/module.json
```

Enable it in your world, then check **Game Settings → Configure Settings → Beaver's Beyond Parser**:

| Setting | Meaning |
|---|---|
| **Parser Proxy URL** | Where the proxy runs. The default `http://localhost:3001` matches the command above. |
| **Enable AI Support** | Optional. Uses the [beavers-ai-assistant](https://github.com/AngryBeaver/beavers-ai-assistant) module to match monster features against compendium items. Leave it off if you do not use that module. |

## Usage

All importers are GM only and sit in the header of the matching sidebar tab.

| Sidebar | Button | What you give it | Where it lands |
|---|---|---|---|
| Journal | **Import Adventure** | a book from the dropdown, or its URL | the world: journals, actors, spells |
| Compendium | **Import Sourcebook** | a book from the dropdown, or its URL | world compendiums in a folder named after the book |
| Actors | **Import Monster** | a monster page, e.g. `https://www.dndbeyond.com/monsters/16907-goblin` | the `dndbeyond` actor folder |
| Items | **Import Items** | a spell page (`https://www.dndbeyond.com/spells/…`) | `dndBeyond → Spells` |

### Choosing a book

Both book importers open with a dropdown of your D&D Beyond library: every sourcebook and adventure your account
owns, is shared with, or gets for free, with its cover, ordered by title. Both importers list sourcebooks and
adventures alike: an adventure can go into compendiums as well, a sourcebook into the world. Type in the filter
to find a book by its title. Pasting the
book's URL into the field below the dropdown still works.

![Choosing a book from your D&D Beyond library](pictures/book-dropdown.png)

The import shows its progress and, when it is done, what it made.

![An import running](pictures/import-running.png)

### What you get

An imported sourcebook, here *Eberron: Rising from the Last War*, its text
as journals, and its items, spells and monsters as compendiums next to it.

![Eberron: Rising from the Last War imported as compendiums](pictures/compendiums.png)

| Part of the book | Becomes |
|---|---|
| Chapters | one journal per chapter, one page per heading. Links to other chapters, monsters, spells and items point to the Foundry documents. Pictures and maps are pages in the journal. |
| Classes and subclasses | class items with hit points, proficiencies, features per level, ASIs, scale values and spellcasting; subclasses that grant their features; dnd5e class and subclass journal pages. Level up and character creation offer them. |
| Species and backgrounds, 2024 books | species with size, speed, darkvision, traits, resistances and skill choices; backgrounds with ability scores, proficiencies, their feat and starting equipment |
| Races and backgrounds, 2014 books | races with their ability score increase, size, speed, darkvision, languages, traits, resistances and skills. Like the SRD's *Hill Dwarf*, each subrace is a race of its own with the traits of both (*Beasthide Shifter*). Backgrounds with their proficiencies, languages, their feature and starting equipment |
| Feats, spells, equipment, magic items | items of the matching dnd5e type, sorted into folders |
| Monsters | NPC actors with their stats, actions, traits, legendary actions and spells, their portrait and token |

**2014 or 2024.** Every item is marked with the rules of its book in dnd5e's own field (`system.source.rules`:
`2014` or `2024`), the way the SRD and the official Player's Handbook modules mark theirs, so dnd5e's legacy and
modern content filters sort them. dnd5e plays 2014 content as well as 2024 content.

**Uses.** Features, feats, traits and background features whose text limits them ("a number of times equal to your
Intelligence modifier (minimum of once) … when you finish a Long Rest", "Once you use this feature, you can't use
it again until you finish a Short or Long Rest") get those uses and their recovery, so the sheet tracks them.
Identifiers are built the way dnd5e builds them (*Tinker’s Magic* → `tinkers-magic`), so other modules find the
features.

What an import does **not** do:

- **No automation.** What a feature, feat or magic item *does* stays in its description. Attacks, saves and damage
  of monsters and spells are set up so they can be rolled; class features, feats and magic items are not scripted.
- **No scenes.** Maps are imported as pictures in the journals, without walls or lights.
- **No race variants of other books.** Variants that change a race from another book (*Variant Human: Mark of
  Making*, *Halfling Subrace: Mark of Healing*) have no race to combine with; they stay text in the journals.
- **Not every 2014 class layout.** Classes written like the 2014 Player's Handbook, where each feature states its
  level in its first sentence ("At 1st level, …") instead of a "1st-level artificer feature" line, are not read
  yet (the artificer of *Eberron: Rising from the Last War*). Their chapters are journals as usual.
- **Not D&D Beyond's newer book reader.** Books D&D Beyond shows in its newer reader (*Monsters of the
  Multiverse*, `/sources/motm/…`) cannot be imported.
- **Nothing you do not own.** Chapters and monsters your account cannot open on D&D Beyond are skipped.
- **Your compendiums win.** A spell, item or monster that already exists in an installed compendium (the official
  Player's Handbook or Monster Manual modules, the dnd5e SRD) is linked, not imported again.

Importing the same book again updates it: the compendiums are rewritten, images already copied are reused.

An adventure import also imports every monster and spell the adventure links to. New actors land in the `dndbeyond`
actor folder, new spells in `dndBeyond → Spells`.

## Images

Every image an import references is copied into your Foundry user data under `beyond/` before the documents are
created. Imported content therefore works offline, and tokens render on the canvas.

```
beyond/
  index.json                           which D&D Beyond image each copy came from
  monsters/16907-goblin/portrait.png   one folder per monster, named after its D&D Beyond id
  sources/lmop/map-1-1-cragmaw-hideout.jpg
  spells/schools/evocation.png
```

Images are stored per entity, not under their D&D Beyond file name. Importing something again reuses the existing
copy, and when D&D Beyond has replaced the artwork in the meantime the copy is overwritten instead of stored twice.

If the proxy cannot deliver images (not running, or an old version), the import still works but keeps links to
D&D Beyond. Those images need an internet connection and do not show up as tokens on the canvas.

## Icons

Every item needs an icon, and D&D Beyond only has pictures for some of them (magic items, monsters). Items a
sourcebook import creates, and the actions and traits of imported monsters, get an icon that fits them, without
AI:

1. the icon an installed compendium gives an item of the same type and name (*Dagger* from the Player's Handbook)
2. otherwise the icon official content gives items of that type and name most often, even when those modules are
   not installed. `icon-usage.json`, shipped with the module, lists it for some 3,000 names: a monster's *Claw*,
   *Bite* or *Multiattack*, *Pack Tactics*, *Legendary Resistance*, the spell *Fireball*. It is built by
   `build-icon-usage.mjs` from the items of the dnd5e SRD (5.1 and 5.2) and of the official Player's Handbook,
   Dungeon Master's Guide, Phandelver and Below and Heroes of the Borderlands modules, monsters' actions included,
   counting only Foundry's own icons (`icons/…`); pictures those modules bring themselves are left out.
3. otherwise the Foundry icon whose name fits best. Icon names are word lists
   (`magic/defensive/shield-barrier-glowing-blue`), matched against the item's name, what it belongs to (its
   class, species or monster) and its description. The names of the official items that use an icon count as
   extra words of that icon. A monster's attacks may also take creature icons (*Bite*, *Tentacle*). Rules words
   no icon is named after are translated first (`src/modules/icons/IconConcepts.ts`: *psychic* → brain, mind;
   *Warforged* → construct, golem).

Spells D&D Beyond only shows with their school's symbol get an icon the same way (*Snare*, *Absorb Elements*);
the school symbol stays when no icon fits.

Items with a picture of their own (magic items from D&D Beyond) keep it; the generic stand-in D&D Beyond shows for
items without art (one wondrous item picture for seventy items) does not count. Book artwork is not cut into icons: it is
made to be seen large, not as a 64 px square. When nothing fits well enough, the item keeps the dnd5e default icon
rather than getting a random one.

## Troubleshooting

| Problem | Likely cause |
|---|---|
| *"Proxy URL not set"* or the import window reports the proxy as unavailable | The container is not running, or **Parser Proxy URL** points to the wrong address. Check <http://localhost:3001/health>. |
| *"DDB rejected CobaltSession"* | The cookie expired or was copied incompletely. Get a fresh one and put it in the module setting, or restart the container with it. |
| The proxy is unavailable although <http://localhost:3001/health> answers | `ALLOWED_ORIGINS` doesn't list the address you open Foundry at. The container log names the allowed ones. |
| *"No CobaltSession"* | Neither the module setting nor the proxy's `COBALT_SESSION` has a cookie. |
| Imports fail as soon as a CobaltSession is set in Foundry | The proxy is older than the module and rejects the session header. Pull the latest image and restart the container. |
| A chapter or monster is skipped | Your D&D Beyond account does not own that content. |
| The book dropdown says *"Your library could not be read"* | The proxy could not open your D&D Beyond library, mostly an expired cookie. Pasting the URL still works. |
| *"images are not copied locally"* | The proxy is older than the module. Pull the latest image and restart the container. |
| Tokens of earlier imports are blank on the canvas | They still link to D&D Beyond. Delete the actor and import it again. |
