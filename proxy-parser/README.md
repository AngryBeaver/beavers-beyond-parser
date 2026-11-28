# Beyond Parser Proxy

Node.js proxy that fetches D&D Beyond pages and images server-side for the Foundry module
(browsers are blocked by CORS). Published as the `angrybeaver/beyond-parser` Docker image.

## Configuration

Copy `.env.example` to `.env` and fill it in:

| Variable | Default | Meaning |
|---|---|---|
| `COBALT_SESSION` | — | Value of your D&D Beyond `CobaltSession` cookie. Optional when each Foundry sends its own (see below) |
| `PORT` | `3001` | Port the proxy listens on |
| `ALLOWED_ORIGINS` | — (every page) | Web pages allowed to use the proxy, comma separated, e.g. `http://localhost:30000,https://vtt.example.org`. Requests from other pages get 403; requests without an `Origin` header (scripts, curl) always pass |

`/fetch` only fetches `https://` pages of `dndbeyond.com`, and `/image` only images of `dndbeyond.com` and
`cursecdn.com`. Redirects are followed only within those hosts, so neither the session cookie nor a request ever
leaves D&D Beyond.

The `.env` file is never copied into the image (see `.dockerignore`); it is passed to the container at runtime.
Write plain `KEY=value` lines without quotes — Docker keeps quotes as part of the value.

A request may bring its own session in an `X-Cobalt-Session` header. The Foundry module sends this header when the GM has
stored one under **Set CobaltSession** in its settings. The header wins over `COBALT_SESSION`, so one proxy can serve
several Foundry servers with different D&D Beyond accounts. Either way, the cookie only goes to `dndbeyond.com`.

## Run with Docker Compose

From this folder:

```bash
cp .env.example .env   # then fill in COBALT_SESSION
pnpm docker:up         # builds the image from this folder and starts it with .env
pnpm docker:logs       # follow the logs
pnpm docker:down       # stop and remove the container
```

These use `../beyond-parser-compose.yml` in the repo root.

## Run with plain Docker

```bash
docker build -t angrybeaver/beyond-parser proxy-parser
docker run -d --name beyond-parser --restart unless-stopped \
  -p 3001:3001 --env-file proxy-parser/.env \
  angrybeaver/beyond-parser
```

## Run without Docker (development)

```bash
cd proxy-parser
pnpm start         # tsx, reads .env
```
