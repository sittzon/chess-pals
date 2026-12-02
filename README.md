# Chess Pals / Schackkompisar

A friendly chess PWA for kids and grown-ups: cute pieces that blink, hop, squash and get knocked into the tray,
in English and Swedish, on any screen from a small phone to a wide desktop. It installs as an app and plays offline
(the computer and two-player modes); online games run over WebSockets on the [fieldkit](fieldkit/README.md) engine.

```sh
npm start            # http://localhost:8080 (PORT), or the next free port above it; prints LAN addresses
npm run dev          # the same, reading files from disk on every request
npm test             # rules (perft), the computer opponent, and the online game end to end
```

Node 20+ (the tests use Node 22+'s built-in WebSocket). No dependencies, no build step.

## Ways to play

- **The computer**: five buddies from 🐣 Chick (learning the moves, makes mistakes on purpose) to 🐲 Dragon
  (iterative-deepening alpha-beta, about 9 plies in under a second). Undo and hints (an arrow) for learning.
- **Learn to play**: Professor Owl teaches each piece in a short lesson: the piece's moves are always shown, and the
  child moves it around to collect every star (the pawn lesson ends with a capture and a promotion to a queen).
- **Two players** on one device, optionally turning the board for each player.
- **Online**: create a game and share the four-letter code or link (`/?join=CODE`), join by code, or quick match.
  Reconnects on its own and resumes the seat; rematch swaps colours. Kid-safe by design: names are picked from
  word lists ("Brave Penguin" / "Modig pingvin"), never typed, and there is no chat, only emotes.

Games in progress are saved, so a closed tab comes back to the same position.

## Layout

| Path | What |
| --- | --- |
| `shared/chess.js` | The rules (0x88 board, make/unmake, Zobrist keys, SAN, every draw rule); used by server, page and AI |
| `shared/ai.js` | The computer opponent and its levels |
| `shared/protocol.js` | The online messages (binary, on fieldkit's wire codec) |
| `shared/lessons.js` | The piece lessons: positions, stars, and how one piece moves (tested to be solvable) |
| `server.js` | Static PWA host with generated service worker, and the rooms: the server referees every move |
| `app/` | The page: `main.js` (screens, modes), `board.js` (board, input, animations), `pieces.js` (SVG pieces), `fx.js` (particles), `sound.js` (synthesised sounds), `net.js` (online client), `i18n.js` (en/sv), `ai-worker.js` |
| `public/` | `index.html`, `app.css`, manifest and icons |
| `fieldkit/` | The fieldkit engine, as a git subtree |

The URL tree mirrors the file tree (`/fieldkit/...`, `/shared/...`, `/app/...`; `public/` at `/`), so the same
relative imports work in Node and the browser.

## The fieldkit subtree

`fieldkit/` is the engine from [github.com/sittzon/fieldkit](https://github.com/sittzon/fieldkit), added with `git subtree --squash`.
Nothing in it imports from this game. Pulls go over HTTPS (no account needed); pushes over SSH.

```sh
npm run fieldkit:pull    # bring engine changes in
npm run fieldkit:push    # send changes made here back
npm run test:fieldkit    # the engine's own tests
```

## Docker (and OrbStack)

```sh
docker compose up -d --build     # build and start; restarts with Docker
docker compose logs -f           # the server log
docker compose down              # stop and remove
```

With [OrbStack](https://orbstack.dev) the game is at **https://chess-pals.orb.local**, with a certificate this Mac
trusts. Other devices on the network use `http://<this Mac's address>:8080`. To use another host port, set
`CHESS_PORT` (`CHESS_PORT=9000 docker compose up -d`). The image is Node 22 on Alpine plus the source (no
dependencies). It runs as a non-root user on a read-only filesystem and reports its health from `/api/health`.
After pulling new code, run `docker compose up -d --build` again; installed copies of the app update on their
next start.

## Deploying

Run `node server.js` (or the Docker image) behind any HTTPS proxy that forwards WebSocket upgrades on `/ws` (set `TRUST_PROXY=1` so the
per-IP connection limit sees the client's address). A deploy changes the service worker's version hash, so
installed apps pick up the new build on their next start; an online client that is out of date is told so and reloads.
