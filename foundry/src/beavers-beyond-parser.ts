import { NAMESPACE, SETTINGS } from './definitions.js';
import { ImportAdventureWindow } from './apps/ImportAdventureWindow.js';
import { ImportMonsterWindow } from './apps/ImportMonsterWindow.js';
import { ImportItemWindow } from './apps/ImportItemWindow.js';
import { NpcBuilder } from './modules/monsterBuilder/index.js';
import { ImageStore } from './modules/ImageStore.js';
import { importAdventure } from './modules/AdventureImporter.js';

Hooks.once('init', () => {
  game.settings.register(NAMESPACE, SETTINGS.PROXY_URL, {
    name: 'Parser Proxy URL',
    hint: 'URL of the running beavers-beyond-parser Docker container. Start with: docker compose -f beyond-parser-compose.yml up -d',
    scope: 'world',
    config: true,
    type: String,
    default: 'http://localhost:3001',
  });

  // The GM's D&D Beyond login. Client scope: world and user settings are sent to every
  // connected client, this one stays in the GM's browser. Not in the settings list (players
  // would see the field there); the GM-only menu below edits it, and only a GM's requests send it.
  game.settings.register(NAMESPACE, SETTINGS.COBALT_SESSION, {
    scope: 'client',
    config: false,
    type: String,
    default: '',
  });

  game.settings.registerMenu(NAMESPACE, 'cobaltSession', {
    name: 'D&D Beyond CobaltSession',
    label: 'Set CobaltSession',
    hint: 'Optional. Your D&D Beyond CobaltSession cookie. It is sent with every proxy request and wins over the proxy’s own COBALT_SESSION, so one proxy can serve several Foundry servers with different accounts. Stored in this browser only; GM only.',
    icon: 'fas fa-key',
    type: class extends (foundry.applications.api.ApplicationV2 as any) {
      render() {
        void editCobaltSession();
        return this;
      }
    } as any,
    restricted: true,
  });

  game.settings.register(NAMESPACE, SETTINGS.AI_SUPPORT_ENABLED, {
    name: 'Enable AI Support',
    hint: 'Uses beavers-ai-assistant to semantically match and patch compendium items. Requires the beavers-ai-assistant module to be active and configured.',
    scope: 'world',
    config: true,
    type: Boolean,
    default: false,
  });

  // Button shown in Module Settings for this module
  game.settings.registerMenu(NAMESPACE, 'importAdventure', {
    name: 'Import Adventure',
    label: 'Import Adventure',
    hint: 'Open the D&D Beyond adventure importer.',
    icon: 'fas fa-file-import',
    type: class extends (foundry.applications.api.ApplicationV2 as any) {
      render() {
        ImportAdventureWindow.open();
        return this;
      }
    } as any,
    restricted: true,
  });
});

/** Asks the GM for the CobaltSession; an empty value removes it. */
async function editCobaltSession(): Promise<void> {
  if (!game.user?.isGM) return;
  const stored = !!game.settings.get(NAMESPACE, SETTINGS.COBALT_SESSION);
  const value = await (foundry.applications.api as any).DialogV2.prompt({
    window: { title: 'D&D Beyond CobaltSession', icon: 'fas fa-key' },
    content: `<p>${stored ? 'A session is stored in this browser. Paste a new one to replace it, or leave the field empty to remove it.' : 'Paste the value of your D&D Beyond <code>CobaltSession</code> cookie.'}</p>
      <input type="password" name="session" autocomplete="off" placeholder="${stored ? '••••••••' : ''}">`,
    ok: {
      label: 'Save',
      callback: (_event: Event, button: HTMLButtonElement) =>
        (button.form?.elements.namedItem('session') as HTMLInputElement | null)?.value ?? '',
    },
    rejectClose: false,
  });
  if (typeof value !== 'string') return; // closed
  await game.settings.set(NAMESPACE, SETTINGS.COBALT_SESSION, value.trim());
  ui.notifications?.info(
    value.trim() ? 'CobaltSession saved in this browser.' : 'CobaltSession removed.',
  );
}

const BBP_SOCKET = `module.${NAMESPACE}`;

Hooks.once('ready', () => {
  console.log(`${NAMESPACE} | Ready`);

  // Expose API for other modules (e.g. beavers-ai-assistant socket bridge).
  (game as any)[NAMESPACE] = { NpcBuilder, ImageStore, importAdventure };

  const aiEnabled = game.settings.get(NAMESPACE, SETTINGS.AI_SUPPORT_ENABLED) as boolean;
  if (aiEnabled) {
    if (!(game.modules as any).get('beavers-ai-assistant')?.active) {
      ui.notifications?.warn(
        'beavers-beyond-parser: AI support is enabled but the beavers-ai-assistant module is not active.',
      );
    } else if (!(game as any)['beavers-ai-assistant']?.AiService?.isConfigured()) {
      ui.notifications?.warn(
        'beavers-beyond-parser: AI support is enabled but beavers-ai-assistant has no API key configured.',
      );
    }
  }

  // Socket API for external tooling (validation, testing).
  game.socket.on(BBP_SOCKET, async (data: any) => {
    if (!game.user.isGM) return;
    if (!data?.id || !data?.action) return;

    let result: unknown;
    let error: string | undefined;

    try {
      switch (data.action) {
        case 'previewMonsterImport': {
          const opts = (data.args[1] as { skipAi?: boolean } | undefined) ?? {};
          result = await NpcBuilder.previewMonsterImport(data.args[0] as string, opts);
          break;
        }
        default:
          throw new Error(`Unknown action: ${data.action}`);
      }
    } catch (e: unknown) {
      error = (e as Error).message;
    }

    game.socket.emit(BBP_SOCKET, {
      id: data.id,
      ...(error ? { error } : { data: result }),
    });
  });
});

// "Import Adventure" button in the Journal sidebar header
Hooks.on('renderJournalDirectory', (_app: unknown, html: unknown) => {
  if (!game.user?.isGM) return;
  const root = html instanceof HTMLElement ? html : (html as any)?.[0];
  const actionButtons = root?.querySelector?.('.header-actions.action-buttons');
  if (!actionButtons || actionButtons.querySelector('.bbp-journal-import')) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.classList.add('bbp-journal-import');
  btn.innerHTML = '<i class="fa-solid fa-file-import"></i><span>Import Adventure</span>';
  btn.addEventListener('click', () => ImportAdventureWindow.open());
  actionButtons.appendChild(btn);
});

// "Import Sourcebook" button in the Compendium sidebar header
Hooks.on('renderCompendiumDirectory', (_app: unknown, html: unknown) => {
  if (!game.user?.isGM) return;
  const root = html instanceof HTMLElement ? html : (html as any)?.[0];
  const actionButtons = root?.querySelector?.('.header-actions.action-buttons');
  if (!actionButtons || actionButtons.querySelector('.bbp-sourcebook-import')) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.classList.add('bbp-sourcebook-import');
  btn.innerHTML = '<i class="fa-solid fa-book-atlas"></i><span>Import Sourcebook</span>';
  btn.addEventListener('click', () => ImportAdventureWindow.open({ sourcebook: true }));
  actionButtons.appendChild(btn);
});

// "Import Items" button in the Items sidebar header
Hooks.on('renderItemDirectory', (_app: unknown, html: unknown) => {
  if (!game.user?.isGM) return;
  const root = html instanceof HTMLElement ? html : (html as any)?.[0];
  const actionButtons = root?.querySelector?.('.header-actions.action-buttons');
  if (!actionButtons || actionButtons.querySelector('.bbp-item-import')) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.classList.add('bbp-item-import');
  btn.innerHTML = '<i class="fa-solid fa-hat-wizard"></i><span>Import Items</span>';
  btn.addEventListener('click', () => ImportItemWindow.open());
  actionButtons.appendChild(btn);
});

// "Import Monster" button in the Actors sidebar header
Hooks.on('renderActorDirectory', (_app: unknown, html: unknown) => {
  if (!game.user?.isGM) return;
  const root = html instanceof HTMLElement ? html : (html as any)?.[0];
  const actionButtons = root?.querySelector?.('.header-actions.action-buttons');
  if (!actionButtons || actionButtons.querySelector('.bbp-actor-import')) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.classList.add('bbp-actor-import');
  btn.innerHTML = '<i class="fa-solid fa-dragon"></i><span>Import Monster</span>';
  btn.addEventListener('click', () => ImportMonsterWindow.open());
  actionButtons.appendChild(btn);
});
