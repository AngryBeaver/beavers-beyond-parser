import { NAMESPACE, SETTINGS } from '../definitions.js';

export class BeyondFetcher {
  /**
   * Headers for a proxy request: this browser's CobaltSession, when set, which the proxy uses
   * instead of its own. Without one no custom header is sent (no CORS preflight), so older
   * proxies keep working.
   */
  static proxyHeaders(): Record<string, string> {
    BeyondFetcher.requireGM();
    const session = ((game.settings.get(NAMESPACE, SETTINGS.COBALT_SESSION) ?? '') as string)
      .trim()
      .replace(/^CobaltSession=/i, '');
    return session ? { 'X-Cobalt-Session': session } : {};
  }

  /** D&D Beyond content comes from the GM's account: players never reach the proxy. */
  static requireGM(): void {
    if (!game.user?.isGM) throw new Error('Only the GM can import from D&D Beyond.');
  }

  static async fetchPage(url: string): Promise<string> {
    const proxyUrl = (game.settings.get(NAMESPACE, SETTINGS.PROXY_URL) ?? '').replace(/\/$/, '');
    if (!proxyUrl) {
      throw new Error(
        'Proxy URL not set. Start the Docker container and set the URL in Module Settings.',
      );
    }

    const response = await fetch(`${proxyUrl}/fetch?url=${encodeURIComponent(url)}`, {
      headers: BeyondFetcher.proxyHeaders(),
    });
    if (!response.ok) {
      let msg = `Proxy returned ${response.status}`;
      try {
        const body = (await response.json()) as { error?: string };
        if (body.error) msg = body.error;
      } catch {}
      throw new Error(msg);
    }
    return response.text();
  }
}
