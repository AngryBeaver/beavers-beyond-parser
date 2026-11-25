import { Article, textOf } from './Article.js';
import { ProgressionRow, ProgressionTable } from './model.js';

/**
 * The class table ("The Artificer" in 2014 books, "Artificer Features" in 2024 books) — the same
 * layout in both editions: Level | Proficiency Bonus | (Class) Features | scaling columns | slots.
 */

const LEVEL = /^level$/i;
const FEATURES = /features$/i;
const FIXED_COLUMNS = /^(level|proficiency bonus|(class )?features)$/i;
/** "1", "1st", "9th" — one column per spell slot level. */
const SLOT_COLUMN = /^(\d)(?:st|nd|rd|th)?$/i;

const cellTexts = (row: HTMLTableRowElement): string[] => Array.from(row.cells, (c) => textOf(c));
const number = (text: string): number => {
  const n = parseInt(text.replace(/[^\d]/g, ''), 10);
  return Number.isNaN(n) ? 0 : n;
};

export function readProgressionTable(article: Article): ProgressionTable | null {
  for (const table of article.tables()) {
    const headerRows = Array.from(table.tHead?.rows ?? []);
    const header = headerRows.length ? cellTexts(headerRows[headerRows.length - 1]) : [];
    if (!LEVEL.test(header[0] ?? '') || !header.some((h) => FEATURES.test(h))) continue;

    const featureCol = header.findIndex((h) => FEATURES.test(h));
    const slotCols = header.flatMap((h, i) => (SLOT_COLUMN.test(h) ? [i] : []));
    const pactMagic =
      header.some((h) => /^spell slots$/i.test(h)) && header.some((h) => /^slot level$/i.test(h));
    const scaleCols = header.flatMap((h, i) =>
      FIXED_COLUMNS.test(h) || slotCols.includes(i) ? [] : [i],
    );

    const rows: ProgressionRow[] = [];
    for (const row of Array.from(table.tBodies[0]?.rows ?? [])) {
      const cells = cellTexts(row);
      const level = number(cells[0] ?? '');
      if (!level) continue;
      rows.push({
        level,
        features: (cells[featureCol] ?? '')
          .split(',')
          .map((f) => f.trim())
          .filter((f) => f && f !== '—' && !/^subclass feature$|specialist feature$/i.test(f)),
        values: Object.fromEntries(scaleCols.map((i) => [header[i], cells[i] ?? ''])),
        slots: slotCols.map((i) => number(cells[i] ?? '')),
      });
    }
    if (!rows.length) continue;
    return {
      scaleColumns: scaleCols.map((i) => header[i]),
      maxSpellLevel: slotCols.length,
      pactMagic,
      rows,
    };
  }
  return null;
}

/** Levels at which the table lists a feature whose name matches. */
export const levelsWith = (table: ProgressionTable | null, name: RegExp): number[] =>
  (table?.rows ?? []).filter((r) => r.features.some((f) => name.test(f))).map((r) => r.level);
