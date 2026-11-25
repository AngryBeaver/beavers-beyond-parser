import { ParsedChapter, ParsedPage } from '../../types.js';
import { looseKey } from './Article.js';
import { ClassChapterItems } from './SourcebookCompendium.js';

/**
 * Lays out the journal of a class chapter like the official books do: a dnd5e class page —
 * which shows the class table and the features from the class item — followed by one subclass
 * page per subclass. The text pages of the class features and subclasses sections are replaced
 * by them; the other sections of the chapter stay as they are.
 *
 *   Overview, Core Traits, Becoming an Artificer   → class page "Artificer" (its description)
 *   Artificer Class Features                       → (shown by the class page)
 *   Artificer Subclasses                           → subclass pages "Alchemist", "Armorer" …
 *   Spell                                          → text page, unchanged
 */
export function classJournalPages(chapter: ParsedChapter, items: ClassChapterItems): ParsedPage[] {
  const { cls, classUuid, subclassUuids } = items;
  const sectionIndex = (name?: string): number =>
    name ? chapter.pages.findIndex((p) => looseKey(p.name) === looseKey(name)) : -1;
  const featuresAt = classUuid ? sectionIndex(cls.sections.features) : -1;
  const subclassesAt = subclassUuids.size ? sectionIndex(cls.sections.subclasses) : -1;

  const pages: ParsedPage[] = [];
  let classPage: ParsedPage | undefined;
  if (featuresAt >= 0) {
    const intro = chapter.pages
      .slice(0, featuresAt)
      .map((p, i) => (i === 0 ? p.content : `<h2>${p.name}</h2>${p.content}`))
      .join('');
    classPage = {
      name: cls.name,
      content: intro + cls.extraHtml,
      item: { type: 'class', uuid: classUuid! },
    };
    pages.push(classPage);
  }

  chapter.pages.forEach((page, i) => {
    if (i <= featuresAt) return;
    if (i !== subclassesAt) return void pages.push(page);

    const intro = introOf(page.content);
    if (classPage?.item) classPage.item.subclassIntro = intro;
    else if (intro) pages.push({ name: page.name, content: intro });
    for (const sub of cls.subclasses) {
      const uuid = subclassUuids.get(sub.name);
      if (uuid)
        pages.push({ name: sub.name, content: sub.description, item: { type: 'subclass', uuid } });
    }
  });
  return pages;
}

/** The HTML of a page up to its first heading. */
function introOf(html: string): string {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const out: string[] = [];
  for (const el of Array.from(doc.body.firstElementChild?.children ?? [])) {
    if (/^H[1-6]$/.test(el.tagName)) break;
    out.push(el.outerHTML);
  }
  return out.join('');
}
