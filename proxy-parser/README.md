# Beyond Parser Proxy

Node.js proxy that fetches D&D Beyond pages and images server-side for the Foundry module
(browsers are blocked by CORS). Published as the `angrybeaver/beyond-parser` Docker image.

## Configuration

Copy `.env.example` to `.env` and fill it in:

| Variable | Default | Meaning |
|---|---|---|
| `COBALT_SESSION` | — | Value of your D&D Beyond `CobaltSession` cookie (required) |
| `PORT` | `3001` | Port the proxy listens on |

The `.env` file is never copied into the image (see `.dockerignore`); it is passed to the container at runtime.
Write plain `KEY=value` lines without quotes — Docker keeps quotes as part of the value.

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
