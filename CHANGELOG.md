# Changelog

## 1.0.1

### Fixed

- **Import window:** a finished import now shows a summary: the book, what was imported, and anything that was
  skipped. It has two buttons, **Import another** (back to the form) and **Close**. Before, the window went back
  to the form with the Import button still there, as if the import had not started.
- **Import window:** after closing and reopening the window it stayed on *"Reading your D&D Beyond library…"*. It
  now shows the library again.

## 1.0.0

First release.

- **Adventures** become journals, one per chapter and one page per heading. Links between chapters, monsters and
  spells point to Foundry documents.
- **Monsters** become NPC actors with their actions, traits and spells.
- **Spells** are linked from your compendiums, or created when no compendium has them.
- **Sourcebooks** become world compendiums laid out like the official Player's Handbook module: the book's text,
  classes and subclasses, species and backgrounds, feats, spells, equipment and actors. Character creation and
  level-up offer them.
  - Both the 2014 layout and the 2024 layout are read, and every item is marked with its rules (2014 or 2024).
  - Uses are read from the rules text.
- **Books** come from your D&D Beyond library, sorted by title.
- **Images** are copied into your Foundry data. Items without a picture get a Foundry icon. Where official content
  uses one for the same name, it's that icon.
- **Proxy:**
  - The CobaltSession can be kept in the proxy (`COBALT_SESSION`) or in the GM's browser (**Set CobaltSession**
    in the module settings). The browser's session wins, so one proxy can serve several Foundry servers.
  - Only the GM can import.
  - The proxy fetches only from D&D Beyond, and follows redirects only within D&D Beyond.
  - `ALLOWED_ORIGINS` limits which web pages may use the proxy.
