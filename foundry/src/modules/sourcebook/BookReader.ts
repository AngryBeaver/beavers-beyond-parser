import { Article } from './Article.js';
import { Edition2014 } from './editions/Edition2014.js';
import { Edition2024 } from './editions/Edition2024.js';
import { RulesEdition } from './editions/RulesEdition.js';
import { BookChapter } from './model.js';

const EDITIONS: RulesEdition[] = [new Edition2024(), new Edition2014()];

/** Reads the rules content of a book's chapters, in the layout of the book's rules edition. */
export class BookReader {
  private constructor(readonly edition: RulesEdition) {}

  /**
   * One edition for the whole book, recognized from any of its chapters — a chapter of feats
   * alone does not tell. Books that show neither layout are read as 2024 books.
   */
  static forChapters(chapterHtml: string[]): BookReader {
    const articles = chapterHtml.map((html) => new Article(html));
    const edition = EDITIONS.find((e) => articles.some((a) => e.recognizes(a))) ?? EDITIONS[0];
    return new BookReader(edition);
  }

  read(chapterHtml: string): BookChapter {
    const article = new Article(chapterHtml);
    return {
      class: this.edition.readClass(article),
      feats: this.edition.readFeats(article),
      species: this.edition.readSpecies(article),
      backgrounds: this.edition.readBackgrounds(article),
    };
  }
}
