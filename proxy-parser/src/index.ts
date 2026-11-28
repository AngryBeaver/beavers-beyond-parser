import { createServer, IncomingMessage, ServerResponse } from 'node:http';
import { URL } from 'node:url';

const COBALT_SESSION = process.env.COBALT_SESSION ?? '';
const PORT = parseInt(process.env.PORT ?? '3001', 10);

/**
 * Web pages allowed to use the proxy, e.g. "http://localhost:30000,https://vtt.example.org".
 * Empty: every page may (Access-Control-Allow-Origin: *). Requests without an Origin header
 * (scripts, curl) are not from a web page and always pass.
 */
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS ?? '')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, '').toLowerCase())
  .filter(Boolean);

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

// The proxy only fetches from D&D Beyond, so it cannot be used to reach arbitrary
// (e.g. internal) addresses: pages from PAGE_HOSTS, images from IMAGE_HOSTS.
const PAGE_HOSTS = ['dndbeyond.com'];
const IMAGE_HOSTS = ['dndbeyond.com', 'cursecdn.com'];

/** The URL in ?url= when it is https on one of the hosts, otherwise null. */
function targetOf(reqUrl: URL, hosts: string[]): URL | null {
  try {
    const target = new URL(reqUrl.searchParams.get('url') ?? '');
    return target.protocol === 'https:' && hostMatches(target.hostname, hosts) ? target : null;
  } catch {
    return null;
  }
}

function hostMatches(hostname: string, domains: string[]): boolean {
  return domains.some((d) => hostname === d || hostname.endsWith(`.${d}`));
}

/**
 * The CobaltSession for one request: the one Foundry sends (module setting, so one proxy can
 * serve several Foundry servers with different D&D Beyond accounts) wins over the proxy's own
 * COBALT_SESSION. A pasted "CobaltSession=…" is accepted as well.
 */
function sessionOf(req: IncomingMessage): string {
  const header = req.headers['x-cobalt-session'];
  const sent = (Array.isArray(header) ? header[0] : (header ?? '')).trim();
  return sent.replace(/^CobaltSession=/i, '') || COBALT_SESSION;
}

/** The session cookie is only ever sent to D&D Beyond itself. */
function sessionCookie(target: URL, session: string): Record<string, string> {
  return session && target.protocol === 'https:' && hostMatches(target.hostname, ['dndbeyond.com'])
    ? { Cookie: `CobaltSession=${session}` }
    : {};
}

const MAX_REDIRECTS = 5;

/**
 * Fetches target, following redirects only to the given hosts: fetch would otherwise follow
 * them anywhere, with the session cookie and to addresses the URL check never saw.
 */
async function fetchWithin(
  target: URL,
  hosts: string[],
  session: string,
  headers: Record<string, string>,
): Promise<Response> {
  for (let hop = 0; ; hop++) {
    const response = await fetch(target, {
      headers: { ...sessionCookie(target, session), 'User-Agent': USER_AGENT, ...headers },
      redirect: 'manual',
    });
    const location = response.headers.get('location');
    if (response.status < 300 || response.status >= 400 || !location) return response;
    const next = new URL(location, target);
    if (next.protocol !== 'https:' || !hostMatches(next.hostname, hosts)) {
      throw new Error(`DDB redirected outside D&D Beyond (${next.hostname})`);
    }
    if (hop >= MAX_REDIRECTS) throw new Error('DDB redirected too often');
    target = next;
  }
}

const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
  const origin = (req.headers.origin ?? '').replace(/\/+$/, '').toLowerCase();
  if (!ALLOWED_ORIGINS.length) {
    res.setHeader('Access-Control-Allow-Origin', '*');
  } else {
    res.setHeader('Vary', 'Origin');
    if (origin && !ALLOWED_ORIGINS.includes(origin)) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: `Origin ${origin} is not in ALLOWED_ORIGINS` }));
      return;
    }
    if (origin) res.setHeader('Access-Control-Allow-Origin', req.headers.origin as string);
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'X-Cobalt-Session');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const reqUrl = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  const session = sessionOf(req);

  if (reqUrl.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (reqUrl.pathname === '/fetch') {
    const target = targetOf(reqUrl, PAGE_HOSTS);
    if (!target) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'url must be an https://www.dndbeyond.com page' }));
      return;
    }

    try {
      const response = await fetchWithin(target, PAGE_HOSTS, session, {
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      });

      if (!response.ok) {
        const statusText =
          response.status === 401 || response.status === 403
            ? session
              ? 'DDB rejected CobaltSession — update it in the module settings or the proxy’s COBALT_SESSION'
              : 'No CobaltSession — set it in the module settings or the proxy’s COBALT_SESSION'
            : `DDB returned ${response.status}`;
        res.writeHead(response.status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: statusText }));
        return;
      }

      const html = await response.text();
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: message }));
    }
    return;
  }

  // Binary-safe image fetch. Browsers cannot read D&D Beyond images cross-origin (no CORS
  // headers), so the Foundry module downloads them through here to store local copies.
  if (reqUrl.pathname === '/image') {
    const sendError = (status: number, error: string) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error }));
    };

    const target = targetOf(reqUrl, IMAGE_HOSTS);
    if (!target) return sendError(400, 'url must be an https:// D&D Beyond image');

    try {
      const response = await fetchWithin(target, IMAGE_HOSTS, session, {
        Accept: 'image/*,*/*;q=0.8',
      });
      if (!response.ok) return sendError(response.status, `DDB returned ${response.status}`);

      const contentType = response.headers.get('content-type') ?? '';
      if (!contentType.startsWith('image/')) {
        return sendError(415, `Not an image: ${contentType || 'unknown content type'}`);
      }

      const body = Buffer.from(await response.arrayBuffer());
      res.writeHead(200, { 'Content-Type': contentType, 'Content-Length': body.length });
      res.end(body);
    } catch (err: unknown) {
      sendError(502, err instanceof Error ? err.message : String(err));
    }
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
});

server.listen(PORT, () => {
  console.log(`[beyond-parser-proxy] Listening on port ${PORT}`);
  if (!COBALT_SESSION) {
    console.log(
      '[beyond-parser-proxy] COBALT_SESSION not set — each Foundry sends its own from the module settings',
    );
  }
  console.log(
    ALLOWED_ORIGINS.length
      ? `[beyond-parser-proxy] Web pages allowed: ${ALLOWED_ORIGINS.join(', ')}`
      : '[beyond-parser-proxy] ALLOWED_ORIGINS not set — every web page may use this proxy',
  );
});
