# 🕵️ Alibi: Find the Imposter

A detective-themed party game for 3–20 players. Everyone gets a secret word except the **imposter(s)**, who have to bluff their way through. Play on **one phone** (pass and play), or on **everyone's own phone**, either online or **completely offline**.

It's an installable web app (PWA): open it in a browser and choose **Add to Home Screen** to get an app icon and full-screen play.

Also in the box: a **🌙 game night** (several cases in a row, then awards), **🌍 community word packs** that anyone can make and add to, **📺 TV mode** for a big screen, and **typed clues + chat** for playing over a video call.

## Playing offline
After each phone has opened the app **once with internet** (ideally added to the home screen), it works in airplane mode:
- **Pass & play** works fully offline.
- **Offline multi-phone:** the host's phone creates a **game code** (shown as text and as a QR). Each player types the code (or scans the QR) and taps their name. Every phone works out the *same* secret round from the code, so nothing is sent anywhere. For each new case the host reads out a short **round code**. Voting and results happen on the host's phone. Anti-streak still applies.
- **Online rooms** need internet. Everyone votes **in secret on their own phone**, then the votes are revealed together in a tally.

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
| 💬 Questions | Everyone secretly answers a question. The imposter got a *different* question with similar-sounding answers. Answers are shown side by side, then the real question is revealed. |
| 🎨 Draw | Everyone adds to one drawing, one line per turn (or free drawing), going round the table 1–4 times. The imposter has to fake it. Big canvas with brush sizes, undo, full screen, replay, per-player highlighting and saving the picture. |
| 📌 Evidence Board | Everyone sees a 4×4 board of 16 words from one topic (squares A1–D4). The crew's card says which square is the secret word; the imposter only sees the board. If the imposter is caught, they get one guess: tap a square. |
| ⚔️ Rival Teams | No imposters. About half the players get one word and the rest get a similar one, and nobody knows who is on which team. At the end everyone secretly picks who they think had the same word (+1 each right, −1 each wrong) and guesses the other team's word (+2). The team with the higher average wins. Needs 4+ players. |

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

## 🌙 Game night
Pick how many cases (5, 8, 10 or 12) and which modes to rotate through, in order or shuffled. Every mode comes up once before any repeats. After the last case everyone gets an award: 🏆 Night MVP, 🎭 Master of Disguise, 🔎 Sherlock, 🧠 Mind Reader, 🤝 Best Teammate, 😬 Most Suspicious, 🤡 Easily Fooled, 🃏 Agent of Chaos and more, with something for everyone. There are no scores. The awards can be shared as a picture. Works in pass & play and online rooms (not in offline multi-phone games). Tip: in pass & play, use the secret ballot so the awards know who voted for whom.

## 🌍 Community word packs
Anyone can make a word pack (a name, an icon, a language, who it's for, and at least 6 words, each with an optional hint). Packs are stored on the server and **everyone who uses the site can find and play them**. If the maker leaves *Let anyone add words* on, other players can add words too. Packs show up as extra topics next to the built-in ones; a pack needs 16+ words to be used in Evidence Board.
- **✨ Make it with AI:** on the *Make a word pack* screen, type any topic (e.g. "Harry Potter") and the AI writes the words and hints in the pack's language and for its audience. You check and fix them before publishing. It uses Groq (see *Deploying*). Each phone can use it 5 times a day and the whole site 250 times a day (Groq's free plan allows about 100 requests a day per model, and the helper uses three) (change with an `AI_DAILY_LIMIT` variable), and a topic someone already asked for reuses the saved list. The AI's words go through the same word filter.
- **Safety:** links, emails and phone numbers are blocked, a word filter blocks slurs everywhere and rude words outside 18+ packs, and adding is rate-limited. Anyone can report a pack or a word; after 3 different reports it's hidden until a moderator looks at it.
- **Offline:** packs you add to your game are saved on your phone, so they still work in pass & play without internet. Offline multi-phone codes only use built-in topics.
- **Moderating:** set an `ADMIN_KEY` secret on the Worker (see *Deploying*). Then in the app open **Word packs → 🛡️ Moderators**, type the key, and you can see reported packs, remove words from any pack, delete packs and restore hidden ones.

## 🌍 Playing apart (video calls)
In an online room, the host can turn on **Type clues instead of saying them**. Players take turns typing one clue each (1–3 times round), everyone sees the clues appear in order, and there's a chat. The discussion timer starts once all the clues are in.

## 📺 TV screen
Show an online room on a TV, laptop or tablet: open the site there and choose **Multiple phones → 📺 TV screen**, then type the room code (or open the link the lobby shows, `/?tv=CODE`), or start a new room from the TV. The TV shows the join code and QR, the players, the table and timer, typed clues and chat, the vote tally, the board and drawings, the big reveals and the awards. It never shows anyone's secret card. Phones stay the controllers.

## Story moments
Each case opens with an animated case file, and accusations end in a drumroll and card-flip reveal (plus a reveal for the imposter's last guess). Tap to skip.

## Voting
- **Online:** votes are secret until everyone has voted (or the host reveals them early), then shown as a tally.
- **Pass & play:** use the normal group vote, or the **secret ballot**: the phone goes round, everyone votes privately, then the tally is shown. Ties are settled by the group.

## Themes (all free)
🕵️ **Noir**, 🌃 **Neon City**, 🏚️ **Haunted Manor** and 🏴‍☠️ **Pirate Cove**. Each has its own colours, fonts, background, case-file wording and background music.

## Languages
The menus come in **English, Español and Français** (picked on the home screen, defaults to the phone's language). Each language has its **own word lists and questions** (28 topics), chosen separately under *Word language* in the case rules. In an online room every phone sees the menus and its card in its own language.

## Content
- **👨‍👩‍👧 Family:** leaves out grown-up words (casino, prison, poison…).
- **🙂 Standard:** the normal mix.
- **🌶️ Spicy 18+:** adds party topics and questions (Date Night, Party Night, Awkward Moments, Guilty Pleasures). Nothing explicit.

## Options
- **Background music** during the discussion (made in code, works offline, one style per theme), with its own on/off switch
- **Sound effects & vibration** (made in code, so they work offline). The reveal sounds and buzzes the same for every role, so it never gives the imposter away. Sound, music, vibration, theme and language are all in **⚙️ Settings** on the home screen.
- **Characters**: every player picks an emoji character, shown on the table, suspect cards and results
- Number of imposters
- **Imposter clue**: nothing / topic / topic + a loose hint word
- Whether imposters know each other
- **Topics**: pick from 28 categories, 626 words in English and 466 each in Spanish and French (food, animals, space, under the sea, spooky, history, science, crime scene and more)
- Discussion timer
- **Anti-streak**: after being imposter twice in a row, a player's chance of a third time drops to about 1–2%.
- Words don't repeat until a topic runs out.
- **Fair speaking order**: a random player starts and the direction (clockwise or anticlockwise) is random each round, with numbered seats on the table, so going last never gives anyone away.
- **End-of-round report** ("Who had what"): every player's role, word or question, answer, hint, and any clues their role gave them.

## Project layout
```
public/                 static app (served by Workers Static Assets)
  index.html, css/, icons/, manifest.webmanifest, sw.js
  js/app.js             UI + pass-and-play game
  js/online.js          WebSocket client
  js/story.js           animated story moments (case intro, reveals)
  js/draw.js            drawing board for Draw mode
  js/themes.js          the four themes
  js/sfx.js             sound effects and music (Web Audio)
  js/shared/game.js     game rules (shared with the server)
  js/shared/words*.js   word banks (en, es, fr): "Word|Hint|Undercover word"
  js/shared/questions*.js  Questions mode lists: "Crew question|Imposter question"
  js/shared/bank.js     brings the word and question lists together
  js/shared/i18n.js     translations; lang/es.js and lang/fr.js hold the text
  js/shared/offline-code.js  offline multi-phone game/round codes
  js/shared/night.js    game night playlist, stats and awards
  js/shared/packs-core.js  word pack rules and word filter (shared with the server)
  js/packs.js           word pack API client + copies saved on the phone
  js/vendor/qrcode.js   QR generator (MIT, Kazuhiko Arase)
src/worker.js           Worker: routes /api/* and serves the app
src/room.js             Durable Object: one per online room (WebSockets)
src/packs.js            Durable Object: the shared community word pack store (SQLite)
src/ai.js               AI topic helper (asks Groq for a word list, then cleans it)
wrangler.toml           Cloudflare config
```

## Deploying to Cloudflare
Connected via the Cloudflare dashboard (Workers → Import a repository):
- **Project name:** `imposter-game` (must match `name` in `wrangler.toml`)
- **Build command:** *(empty)*
- **Deploy command:** `npx wrangler deploy`

Durable Objects use the SQLite backend, which is included on the free Workers plan. The word pack store is added by migration `v2` in `wrangler.toml`; `wrangler deploy` applies it automatically.

**AI helper key (optional):** make a free API key at console.groq.com, then add it like the moderator key below, as a **Secret** named `GROQ_API_KEY`. Without it, the *Make it with AI* box simply doesn't appear. It uses the `openai/gpt-oss-120b` model and falls back to others if Groq retires it; set a `GROQ_MODEL` variable to try a different model first.

**Moderator key (optional, for word packs):** in the Cloudflare dashboard open **Workers & Pages → imposter-game → Settings → Variables and Secrets → Add**, choose type **Secret**, name it `ADMIN_KEY` and give it a long random value (or run `npx wrangler secret put ADMIN_KEY`). Keep it private: anyone with it can delete packs. Without it, everything works except the moderator tools.

## Local development
```bash
npm install
npm run dev     # http://localhost:8787
npm test        # game logic tests
npm run icons   # re-render PNG icons from icons/icon.svg (needs Playwright)
```
To try the moderator tools locally, put `ADMIN_KEY=some-test-key` in a `.dev.vars` file (it's git-ignored).

### Adding words
Edit `public/js/shared/words.js` (or `words-es.js` / `words-fr.js`). Each entry is `"Word|Hint|Undercover word"`; a leading `!` hides it in Family mode. Keep hints loose: they should point toward the word without giving it away. Every language must keep the same topics in the same order.

### Translating
Menu text lives in `public/js/shared/lang/es.js` and `fr.js`, keyed by the English text. New service-worker files need adding to `CORE` in `public/sw.js` (and `OFFLINE_FILES` in `app.js`) so they work offline.
