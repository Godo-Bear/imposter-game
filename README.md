# 🕵️ Alibi: Find the Imposter

A detective-themed party game for 3–20 players. Everyone gets a secret word except the **imposter(s)**, who have to bluff their way through. Play on **one phone** (pass and play), or on **everyone's own phone**, either online or **completely offline**.

It's an installable web app (PWA): open it in a browser and choose **Add to Home Screen** to get an app icon and full-screen play.

## Playing offline
After each phone has opened the app **once with internet** (ideally added to the home screen), it works in airplane mode:
- **Pass & play** works fully offline.
- **Offline multi-phone:** the host's phone creates a **game code** (shown as text and as a QR). Each player types the code (or scans the QR) and taps their name. Every phone works out the *same* secret round from the code, so nothing is sent anywhere. For each new case the host reads out a short **round code**. Voting and results happen on the host's phone. Anti-streak still applies.
- **Online rooms** need internet (live voting on every phone).

A checksum catches typos, and a word-bank fingerprint warns if phones are on different app versions.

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
| 🕵️ Classic | The standard game. Imposters get no word. Optionally switch on any **extra roles** (below). |
| 🎩 Undercover | Nobody is told who the imposter is, not even the imposter. Their word is *close* to the real one (e.g. Waffles vs Pancakes), so spot the clue that's slightly off. |
| ❓ Mystery | The imposter count is secret, from 0 up to the max you choose (up to everyone but one). |
| ⏱️ Blitz | Forced 90-second timer. |

## Extra roles (Classic)
Switch each one on or off in setup:
| Role | Team | What it does |
|---|---|---|
| 🃏 Jester | Solo | Knows the word, wants to be accused. Wins alone if voted out. |
| 🔍 Detective | Crew | Told that one of two names is an imposter. |
| 👁️ Witness | Crew | Knows one player who is definitely not an imposter. |
| 🛡️ Bodyguard | Crew | Secretly protects one player. The first accusation against them is blocked. |
| 👯 Twins | Crew | Two crew members who know each other are innocent. |
| 🐀 Mole | Imposters | Knows the word and plays for the imposters. The imposters know the Mole; the Mole doesn't know them. |
| 🤝 Accomplice | Imposters | Knows the word and who the imposters are, but they don't know the Accomplice. |

## Options
- **Noir-jazz background music** during the discussion (made in code, works offline), with its own on/off switch
- **Sound effects & vibration** (made in code, so they work offline). The reveal sounds and buzzes the same for every role, so it never gives the imposter away. Both can be switched off on the home screen.
- **Characters**: every player picks an emoji character, shown on the table, suspect cards and results
- Number of imposters
- **Imposter clue**: nothing / topic / topic + a loose hint word
- Whether imposters know each other
- **Topics**: pick any of 24 categories, 554 words in total (food, animals, space, under the sea, spooky, history, science, crime scene and more)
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
  js/shared/offline-code.js  offline multi-phone game/round codes
  js/vendor/qrcode.js   QR generator (MIT, Kazuhiko Arase)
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
