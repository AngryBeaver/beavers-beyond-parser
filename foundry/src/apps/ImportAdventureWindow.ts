import { NAMESPACE, SETTINGS } from '../definitions.js';
import { importAdventure } from '../modules/AdventureImporter.js';
import { AiLookup } from '../modules/AiLookup.js';
import { estimateCost } from '../modules/AiCostEstimate.js';
import { LibrarySource, loadLibrary } from '../modules/BeyondLibrary.js';
import type { AdventureImportResult } from '../modules/AdventureImporter.js';

/** What the window shows once an import finished. */
interface ImportSummary {
  title: string;
  rows: { label: string; count: number }[];
  notes: string[];
}

export class ImportAdventureWindow extends (foundry.applications.api.HandlebarsApplicationMixin(
  foundry.applications.api.ApplicationV2,
) as any) {
  static DEFAULT_OPTIONS = {
    id: 'beavers-beyond-parser',
    window: { title: 'Import Adventures from D&D Beyond', resizable: true },
    position: { width: 600, height: 'auto' as const },
    actions: {
      import: ImportAdventureWindow._onImport,
      togglePicker: ImportAdventureWindow._onTogglePicker,
      pickSource: ImportAdventureWindow._onPickSource,
      importAnother: ImportAdventureWindow._onImportAnother,
      closeWindow: ImportAdventureWindow._onCloseWindow,
    },
  };

  static PARTS = {
    main: { template: `modules/${NAMESPACE}/templates/import-adventure-window.hbs` },
  };

  private static _instance: ImportAdventureWindow | null = null;

  /**
   * The same window serves both imports: an adventure goes into the world (opened from the
   * Journal sidebar), a sourcebook into compendiums (opened from the Compendium sidebar).
   */
  private _sourcebook = false;

  static open({ sourcebook = false }: { sourcebook?: boolean } = {}): void {
    const open = ImportAdventureWindow._instance;
    if (open?._importing) return void open.render({ force: true }); // keep the running import's view
    // The other kind of import gets a fresh window, so title and content always match.
    if (open && open._sourcebook !== sourcebook) void open.close();
    if (!ImportAdventureWindow._instance) {
      ImportAdventureWindow._instance = new ImportAdventureWindow();
    }
    ImportAdventureWindow._instance._sourcebook = sourcebook;
    void ImportAdventureWindow._instance.render({ force: true });
  }

  get title(): string {
    return this._sourcebook
      ? 'Import Sourcebook from D&D Beyond'
      : 'Import Adventure from D&D Beyond';
  }

  async _prepareContext(_options: object): Promise<object> {
    if (this._summary) return { sourcebook: this._sourcebook, summary: this._summary };

    const proxyUrl = ((game.settings.get(NAMESPACE, SETTINGS.PROXY_URL) ?? '') as string).replace(
      /\/$/,
      '',
    );

    let proxyAvailable = false;
    if (proxyUrl) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2000);
      try {
        const resp = await fetch(`${proxyUrl}/health`, { signal: controller.signal });
        proxyAvailable = resp.ok;
      } catch {
        proxyAvailable = false;
      } finally {
        clearTimeout(timeout);
      }
    }

    const aiEnabled = AiLookup.isAvailable() && AiLookup.isEnabled() && AiLookup.isConfigured();
    const aiCost = aiEnabled ? estimateCost(20, 50) : null;
    if (proxyAvailable && !this._library && !this._libraryError) this._loadLibrary();
    return {
      proxyUrl,
      proxyAvailable,
      aiCost,
      sourcebook: this._sourcebook,
      library: this._library,
      libraryError: this._libraryError,
      selected: this._selected,
    };
  }

  /** The account's D&D Beyond library; the window shows it once it has arrived. */
  private _library: LibrarySource[] | null = null;
  private _libraryError: string | null = null;
  private _selected: LibrarySource | null = null;

  private _loadLibrary(): void {
    loadLibrary()
      .then((books) => {
        this._library = books;
        if (!books.length) this._libraryError = 'No books found in your D&D Beyond library.';
      })
      .catch((err: Error) => (this._libraryError = err.message))
      .finally(() => {
        // Read once per session: on reopening, the library arrives while the window is still
        // in its first render, which shows "Reading…". Render once more when that one is done.
        if (this._importing) return;
        if (this.rendered) void this.render();
        else this._renderLibrary = true;
      });
  }

  private _renderLibrary = false;

  _onRender(context: object, options: object): void {
    super._onRender?.(context, options);
    if (this._renderLibrary) {
      this._renderLibrary = false;
      if (!this._importing) void this.render();
    }
    const root = this.element as HTMLElement;
    const filter = root.querySelector<HTMLInputElement>('.bbp-picker-filter');
    filter?.addEventListener('input', () => {
      const words = filter.value.toLowerCase().split(/\s+/).filter(Boolean);
      for (const card of Array.from(root.querySelectorAll<HTMLElement>('.bbp-picker-book'))) {
        const name = (card.dataset.name ?? '').toLowerCase();
        card.hidden = !words.every((w) => name.includes(w));
      }
    });
  }

  private _openPicker(open: boolean): void {
    const root = this.element as HTMLElement;
    const panel = root.querySelector<HTMLElement>('.bbp-picker-panel');
    if (!panel) return;
    panel.hidden = !open;
    root.querySelector('.bbp-picker')?.classList.toggle('open', open);
    if (open) root.querySelector<HTMLInputElement>('.bbp-picker-filter')?.focus();
    this.setPosition({ height: 'auto' });
  }

  static _onTogglePicker(this: ImportAdventureWindow): void {
    if (this._importing) return;
    const panel = (this.element as HTMLElement).querySelector<HTMLElement>('.bbp-picker-panel');
    this._openPicker(!!panel?.hidden);
  }

  static _onPickSource(this: ImportAdventureWindow, _event: Event, target: HTMLElement): void {
    const book = this._library?.find((b) => String(b.id) === target.dataset.id);
    if (!book) return;
    this._selected = book;
    const root = this.element as HTMLElement;
    const input = root.querySelector<HTMLInputElement>('.bbp-url-input');
    if (input) input.value = book.url;
    const current = root.querySelector<HTMLElement>('.bbp-picker-current');
    if (current) {
      current.querySelector<HTMLImageElement>('img')!.src = book.cover;
      current.querySelector<HTMLImageElement>('img')!.hidden = false;
      current.querySelector('.bbp-picker-title')!.textContent = book.name;
      current.querySelector('.bbp-picker-type')!.textContent =
        book.type === 'adventure' ? 'Adventure' : 'Sourcebook';
    }
    for (const card of Array.from(root.querySelectorAll('.bbp-picker-book'))) {
      card.classList.toggle('selected', card === target);
    }
    this._openPicker(false);
  }

  async close(options?: object): Promise<this> {
    ImportAdventureWindow._instance = null;
    return super.close(options);
  }

  private _importing = false;

  /** Set when an import finished: the window shows it instead of the form. */
  private _summary: ImportSummary | null = null;

  /** Back to the form for the next book. */
  static _onImportAnother(this: ImportAdventureWindow): void {
    this._summary = null;
    this._selected = null;
    void this.render();
  }

  static _onCloseWindow(this: ImportAdventureWindow): void {
    void this.close();
  }

  /** While an import runs the button is replaced by a progress bar, so it cannot be started twice. */
  private _setImporting(importing: boolean): void {
    this._importing = importing;
    const root = this.element as HTMLElement | undefined;
    root
      ?.querySelector<HTMLElement>('[data-action="import"]')
      ?.toggleAttribute('hidden', importing);
    root?.querySelector<HTMLElement>('.bbp-progress')?.toggleAttribute('hidden', !importing);
    const input = root?.querySelector<HTMLInputElement>('.bbp-url-input');
    if (input) input.disabled = importing;
    const picker = root?.querySelector<HTMLButtonElement>('.bbp-picker-current');
    if (picker) picker.disabled = importing;
    if (importing) this._openPicker(false);
    if (importing) this._setProgress(0);
  }

  private _setProgress(fraction: number): void {
    const pct = Math.max(0, Math.min(100, Math.floor(fraction * 100)));
    const root = this.element as HTMLElement | undefined;
    const bar = root?.querySelector<HTMLProgressElement>('.bbp-progress progress');
    if (bar) bar.value = pct;
    const label = root?.querySelector('.bbp-progress-pct');
    if (label) label.textContent = `${pct}%`;
  }

  private _setStatus(msg: string): void {
    const el = this.element?.querySelector('.bbp-status');
    if (el) el.textContent = msg;
  }

  static async _onImport(this: ImportAdventureWindow): Promise<void> {
    const url = (this.element.querySelector('.bbp-url-input') as HTMLInputElement).value.trim();
    if (!url) return void ui.notifications?.warn('Choose a book or enter a D&D Beyond URL first.');

    if (this._importing) return;
    this._setImporting(true);
    try {
      const result = await importAdventure(url, {
        compendium: this._sourcebook,
        onProgress: (msg, fraction) => {
          this._setStatus(msg);
          if (fraction !== undefined) this._setProgress(fraction);
        },
      });

      this._summary = summaryOf(result);
    } catch (err: any) {
      this._setStatus(`Error: ${err.message}`);
      ui.notifications?.error(`Import failed: ${err.message}`);
    } finally {
      this._setImporting(false);
    }
    if (this._summary) void this.render();
  }
}

function summaryOf(result: AdventureImportResult): ImportSummary {
  const c = result.compendium?.counts;
  const rows = [
    { label: 'Chapters', count: result.chapters },
    { label: 'Journals', count: result.journals },
    { label: 'Pages', count: result.pages },
    { label: 'Actors', count: result.actorsCreated },
    ...(c
      ? [
          { label: 'Classes', count: c.classes },
          { label: 'Subclasses', count: c.subclasses },
          { label: 'Class features', count: c.features },
          { label: 'Species', count: c.species },
          { label: 'Backgrounds', count: c.backgrounds },
          { label: 'Feats', count: c.feats },
          { label: 'Items', count: c.items },
          { label: 'Spells', count: c.spells },
        ]
      : []),
  ].filter((r) => r.count > 0);
  const { aiStats } = result;
  const notes = [
    ...(result.compendium ? [`In the compendium folder “${result.compendium.folder}”.`] : []),
    ...(aiStats.calls > 0
      ? [`AI: ${aiStats.calls} calls, ${aiStats.match} semantic matches, ${aiStats.patch} patched.`]
      : []),
    ...result.skippedChapters.map((ch) => `Skipped (not in your library): ${ch}`),
    ...(result.compendium?.skipped ?? []).map((what) => `Not imported: ${what}`),
  ];
  return { title: result.title, rows, notes };
}
