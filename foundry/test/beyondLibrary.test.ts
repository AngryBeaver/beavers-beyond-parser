import { describe, expect, it } from 'vitest';
import { parseLibrary } from '../src/modules/BeyondLibrary.js';

/** One source the way D&D Beyond's library page embeds it: JSON with escaped quotes. */
const source = (o: {
  id: number;
  name: string;
  slug: string;
  type: string;
  owned?: boolean;
  shared?: boolean;
  free?: boolean;
  released?: boolean;
}): string =>
  JSON.stringify({
    id: o.id,
    image: { src: `https://www.dndbeyond.com/avatars/${o.id}/cover.jpeg`, alt: o.name },
    name: o.name,
    marketplaceUrl: `https://marketplace.dndbeyond.com/category/${o.slug}`,
    sku: `SRC-${o.id}`,
    relativePath: `/sources/dnd/${o.slug}`,
    isThirdParty: false,
    publisher: 'Wizards of the Coast',
    ruleset: { name: '5e', label: '5e', sortOrder: 200 },
    type: o.type,
    isFree: !!o.free,
    isReleased: o.released ?? true,
    releaseDate: '2017-11-21T00:00:00Z',
    isOwned: !!o.owned,
    isSharedWithMe: !!o.shared,
    isFavorite: false,
    isOnWishlist: false,
    isLegacy: false,
  }).replace(/"/g, '\\"');

const page = (...sources: string[]): string =>
  `<html><script>self.__next_f.push([1,"{\\"sources\\":[${sources.join(',')}]}"])</script></html>`;

describe('parseLibrary', () => {
  const html = page(
    source({
      id: 27,
      name: "Xanathar's Guide to Everything",
      slug: 'xgte',
      type: 'sourcebook',
      owned: true,
    }),
    source({ id: 6, name: 'Curse of Strahd', slug: 'cos', type: 'adventure', owned: true }),
    source({ id: 6, name: 'Curse of Strahd', slug: 'cos', type: 'adventure', owned: true }),
    source({
      id: 40,
      name: 'D&D Beyond Basic Rules',
      slug: 'br-2024',
      type: 'sourcebook',
      free: true,
    }),
    source({ id: 50, name: 'Shared Book', slug: 'sb', type: 'sourcebook', shared: true }),
    source({ id: 7, name: 'Not Owned', slug: 'no', type: 'adventure' }),
    source({
      id: 8,
      name: 'Coming Soon',
      slug: 'cs',
      type: 'sourcebook',
      owned: true,
      released: false,
    }),
    source({ id: 9, name: 'Master Tier', slug: 'sub', type: 'Subscription', owned: true }),
  );
  const books = parseLibrary(html);

  it('keeps released sourcebooks and adventures the account can open', () => {
    expect(books.map((b) => b.name)).toEqual([
      'Curse of Strahd',
      'D&D Beyond Basic Rules',
      'Shared Book',
      "Xanathar's Guide to Everything",
    ]);
  });

  it('reads url, type and cover', () => {
    expect(books.find((b) => b.id === 27)).toMatchObject({
      url: 'https://www.dndbeyond.com/sources/dnd/xgte',
      type: 'sourcebook',
      cover: 'https://www.dndbeyond.com/avatars/27/cover.jpeg',
      owned: true,
    });
    expect(books.find((b) => b.id === 6)?.type).toBe('adventure');
  });

  it('finds nothing on a page without a library', () => {
    expect(parseLibrary('<html>Please log in</html>')).toEqual([]);
  });
});
