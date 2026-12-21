# 🕵️ Sus Sleuth: Find the Imposter

A detective-themed party game for 3–20 players. Everyone gets a secret word except the **imposter(s)**, who have to bluff their way through. Play on **one phone** (pass and play) or on **everyone's own phone** (online rooms).

It's an installable web app (PWA): open it in a browser and choose **Add to Home Screen** to get an app icon, full-screen play, and offline support for pass and play.

## How to play
1. Choose a **game mode**.
2. Enter names **in seating order** (clockwise).
3. Each player **presses and holds** to reveal their secret card. Letting go hides it.
4. Go round the table, each saying one word linked to the secret word. Crew should be niche enough to prove they know it without giving it away.
5. Tap **Guess imposter(s)** and pick the suspects.
   - **Wrong:** the imposters win.
   - **Right:** the imposters get one chance to guess the word and steal the win.

## Modes
| Mode | What's different |
|---|---|
| 🕵️ Classic | The standard game. Imposters get no word. |
| 🎭 Party | Extra roles: **Jester** (wins if accused), **Detective** (gets a lead), **Accomplice** (knows the imposter and wins with them). |
| 🎩 Undercover | Imposters get a *similar* word and aren't told they're the imposter. |
| ❓ Mystery | The imposter count is secret, from 0 up to the max you choose. |
| ⏱️ Blitz | Forced 90-second timer. |

## Options
- Number of imposters
- **Imposter clue**: nothing / topic / topic + a loose hint word
- Whether imposters know each other
- **Topics**: pick any of 15 categories (food, animals, places, jobs, sports, crime scene, and more)
- Discussion timer
- **Anti-streak**: after being imposter twice in a row, a player's chance of a third time drops to about 1–2%.
- Words don't repeat until a topic runs out. A leaderboard keeps score across rounds.

## Project layout
```
public/                 static app (served by Workers Static Assets)
  index.html, css/, icons/, manifest.webmanifest, sw.js
  js/app.js             UI + pass-and-play game
  js/online.js          WebSocket client
  js/shared/game.js     game rules (shared with the server)
  js/shared/words.js    word bank: "Word|Hint|Undercover word"
src/worker.js           Worker: routes /api/* and serves the app
src/room.js             Durable Object: one per online room (WebSockets)
wrangler.toml           Cloudflare config
```

## Deploying to Cloudflare
Connected via the Cloudflare dashboard (Workers → Import a repository):
- **Project name:** `imposter-game` (must match `name` in `wrangler.toml`)
- **Build command:** *(empty)*
- **Deploy command:** `npx wrangler deploy`

Durable Objects use the SQLite backend, which is included on the free Workers plan.

## Local development
```bash
npm install
npm run dev     # http://localhost:8787
npm test        # game logic tests
npm run icons   # re-render PNG icons from icons/icon.svg (needs Playwright)
```

### Adding words
Edit `public/js/shared/words.js`. Each entry is `"Word|Hint|Undercover word"`. Keep hints loose: they should point toward the word without giving it away.
