/**
 * The article of one D&D Beyond book page, flattened so that its headings and paragraphs are
 * siblings. Everything that reads a chapter (journal pages, classes, feats) walks this structure.
 */

const DDB_ORIGIN = 'https://www.dndbeyond.com';

/** 1–6 for <h1>–<h6>, 0 for anything else. */
export const headingRank = (el: Element): number => {
  const m = /^H([1-6])$/.exec(el.tagName);
  return m ? parseInt(m[1], 10) : 0;
};

export const textOf = (el: Element | null | undefined): string =>
  el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

/** Lowercase letters and digits only: "Tinker’s Magic" and "Tinkers Magic" compare equal. */
export const looseKey = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]+/g, '');

/** Boxes kept whole: their headings are part of the box, not of the chapter's outline. */
const KEEP_WHOLE = 'table, aside, figure, blockquote, .stat-block-background, .more-info';

/**
 * Brings every heading of the article to the top level, so sections can be read as siblings.
 *
 * Newer books wrap the chapter title in a decorative block — `<div class="efota-title"><div>
 * <p>Chapter 01</p><h1>The Artificer</h1><p>A Magical Crafter…</p></div><p>Chapter 01</p></div>`
 * — which is replaced by the <h1> and what follows it inside its own container. Layout blocks
 * (two-column subclass sections) are replaced by their content. Screen-reader copies of the
 * title and the page navigation go.
 */
export function normalizeArticle(root: Element): void {
  for (const el of Array.from(root.querySelectorAll('.visually-hidden, #comp-next-nav'))) {
    el.remove();
  }
  const holdsOutlineHeading = (block: Element): boolean =>
    Array.from(block.querySelectorAll('h1, h2, h3, h4, h5, h6')).some((h) => {
      const box = h.closest(KEEP_WHOLE);
      return !box || !block.contains(box);
    });

  let changed = true;
  while (changed) {
    changed = false;
    for (const block of Array.from(root.children)) {
      if (headingRank(block) || block.matches(KEEP_WHOLE) || !holdsOutlineHeading(block)) continue;
      const title = block.querySelector('h1');
      if (title && !title.closest(KEEP_WHOLE)) {
        const kept: Element[] = [title];
        for (let el = title.nextElementSibling; el; el = el.nextElementSibling) kept.push(el);
        block.replaceWith(...kept);
      } else {
        block.replaceWith(...Array.from(block.children));
      }
      changed = true;
    }
  }
}

export class Article {
  readonly root: Element;
  /** Headings that are direct children of the article, in document order. */
  readonly headings: Element[];

  constructor(html: string) {
    const doc = new DOMParser().parseFromString(`<div id="bbp-article">${html}</div>`, 'text/html');
    this.root = doc.getElementById('bbp-article')!;
    normalizeArticle(this.root);
    this.headings = Array.from(this.root.children).filter((el) => headingRank(el) > 0);
  }

  get title(): string {
    return textOf(this.headings.find((h) => h.tagName === 'H1'));
  }

  get text(): string {
    return this.root.textContent ?? '';
  }

  /** First heading whose text matches. */
  heading(pattern: RegExp): Element | undefined {
    return this.headings.find((h) => pattern.test(textOf(h)));
  }

  /** The nearest heading above `heading` with a higher rank. */
  parentOf(heading: Element): Element | undefined {
    const rank = headingRank(heading);
    return this.headings
      .slice(0, this.headings.indexOf(heading))
      .reverse()
      .find((h) => headingRank(h) < rank);
  }

  /** Headings inside the section of `heading`, one rank further down (or the next rank used). */
  childrenOf(heading: Element): Element[] {
    const section = sectionOf(heading).filter((el) => headingRank(el) > 0);
    const rank = Math.min(...section.map(headingRank));
    return section.filter((h) => headingRank(h) === rank);
  }

  /** Everything after the chapter title up to `heading` (all of it without a heading). */
  before(heading: Element | undefined): Element[] {
    const out: Element[] = [];
    for (const el of Array.from(this.root.children)) {
      if (el === heading) break;
      if (el.tagName !== 'H1') out.push(el);
    }
    return out;
  }

  /** Tables of the article, including those whose caption holds a heading. */
  tables(): HTMLTableElement[] {
    return Array.from(this.root.querySelectorAll('table'));
  }
}

/**
 * The elements under a heading up to the next heading of the same or a higher rank — or up to
 * any heading with `stopAtAnyHeading`, which gives just the introduction of the section.
 */
export function sectionOf(heading: Element, stopAtAnyHeading = false): Element[] {
  const rank = headingRank(heading);
  const out: Element[] = [];
  for (let el = heading.nextElementSibling; el; el = el.nextElementSibling) {
    const r = headingRank(el);
    if (r && (stopAtAnyHeading || r <= rank)) break;
    out.push(el);
  }
  return out;
}

/** Text of the first element below a heading — where D&D Beyond writes "3rd-level … feature". */
export const firstLineOf = (heading: Element): string => textOf(heading.nextElementSibling);

/** HTML of elements for a Foundry document, without D&D Beyond's bookkeeping. */
export function toHtml(elements: Element[]): string {
  const box = elements[0]?.ownerDocument.createElement('div');
  if (!box) return '';
  for (const el of elements) box.append(el.cloneNode(true));
  for (const a of Array.from(box.querySelectorAll('a[aria-hidden="true"]'))) a.remove();
  for (const el of Array.from(box.querySelectorAll('[data-content-chunk-id]'))) {
    el.removeAttribute('data-content-chunk-id');
  }
  for (const a of Array.from(box.querySelectorAll('a[href]'))) {
    try {
      a.setAttribute('href', new URL(a.getAttribute('href') ?? '', DDB_ORIGIN).href);
    } catch {
      // leave unparseable links alone
    }
  }
  return box.innerHTML.trim();
}
