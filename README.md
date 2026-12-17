# Pit Panic

A 90-second arena shot-calling game for a booth queue. You call the
objectives, your five-person squad runs the lanes, contesters try to drain
each pad before you fill its capture ring, and the crowd turns chained
captures into Fever — eight seconds of double score.

Built for Cloud9 x JetBrains, Category 3 (Event Mini Game). All names, art
and assets are original geometric work drawn in code. No logos, characters
or assets from any existing game.

![Menu](assets/01-menu.png)
![Gameplay](assets/02-gameplay.png)

## How to play

1. Objectives light up on three pads: West Vault, Mid Relay, East Vault.
   Tap a pad (or press `1` / `2` / `3`) to send two squad members.
   Tap again to reinforce with two more.
2. Squad members on a pad fill its capture ring. Contesters arrive over
   time and drain it. Fill the ring before the bar under the pad runs out.
3. A lost pad costs arena integrity (10–12) and breaks your combo.
   Captures restore 3 integrity.
4. Chain captures within 12 seconds to raise the combo multiplier
   (up to x2.5) and build hype. Full hype starts Fever: double score
   for 8 seconds.
5. At 30s and 60s the clock pauses for an upgrade pick: Swift boots,
   Cool heads, or Loud crowd.
6. Survive 90 seconds for a grade — S at 3,600+, A at 2,600+, B at
   1,600+, otherwise C. Integrity at zero ends the run early with a D.

Pressure escalates all run: objectives spawn faster (7.5s → 3.6s apart,
up to three at once), contesters arrive sooner, stack higher (1 → 3) and
drain harder, and capture windows shrink (17s → 12.5s).

## Controls

| Input | Action |
|---|---|
| Click / tap a pad, or `1` `2` `3` | Send two squad members to that pad |
| `Q` | Rally — squad speed and capture rate surge for 5s (12s cooldown) |
| `W` | Flash play — +35 capture on the most urgent pad (18s cooldown) |
| `E` | Crowd surge — spend 40 hype, clear all contesters (6s cooldown) |
| `P` or `Esc` | Pause |
| `M` | Sound on/off |
| `Enter` | Start / play again |

Touch works throughout: pads, the pad buttons and the ability bar are all
tappable, and portrait phones get a stacked scorebug and grid controls.

## Booth mode

- **One sitting, under three minutes.** Menu → 90-second run → results →
  name entry → next player. `Enter` restarts instantly from results.
- **Local leaderboard.** Top 5 scores with names, stored in
  `localStorage` on the booth machine. No account, no network.
- **Clean reset.** Every run starts from a fresh state; nothing carries
  over except the leaderboard. An unattended upgrade screen auto-picks
  after 12 seconds so the queue never stalls.
- **Works offline.** Open `index.html` from disk. Zero external requests,
  fonts, images or libraries — everything is drawn and synthesised in code.
- **Readable from the queue.** One accent colour, tabular figures, a
  broadcast scorebug (clock, score, combo, integrity, hype), and pads
  that show capture percentage and time left at a glance.
- **Shareable score card.** The results screen renders a 1200×630 PNG
  score card with a download button.

## Tech

- Pure JavaScript canvas + DOM HUD. No build step, no dependencies.
- `game.js` is split in two: a pure logic core (state, spawning, capture,
  scoring, combo, hype/Fever, integrity, abilities, upgrades, grades)
  that Node can `require`, and a browser shell guarded behind
  `typeof document !== 'undefined'`.
- Fixed-timestep logic at 60 Hz with a `requestAnimationFrame` render
  loop, devicePixelRatio-aware canvas, responsive layout.
- Sound is WebAudio oscillator bleeps, created on first interaction,
  mutable with `M` or the Sound button. Nothing autoplays.
- Deterministic under a seeded RNG (mulberry32), which is how the tests
  and balance bot work.

### Tests

```sh
node tests/test.js
```

13 tests cover determinism, a bot that plays full runs to a win on five
seeds (score ~4,200, grade S — perfect play; a first-time human lands
lower), losing by doing nothing, capture scoring and combo chains, combo
reset, integrity loss on expiry and drain, hype → Fever doubling,
ability costs and cooldowns, upgrade effects, spawn/enemy escalation
curves, grade thresholds, call accuracy, and pause.

### Screenshots

```sh
~/workspace/tools/playwright-venv/bin/python screenshots.py
```

Serves the folder locally and captures `assets/01-menu.png` through
`05-mobile.png`, driving the real game through its public actions via a
small `window.__pitpanic` hook (start, call, ability, advance time). The
hook cannot set score or integrity, so it cannot cheat a normal run.

## JetBrains tooling

> **PLACEHOLDER — fill in before submitting.** This section must name the
> exact JetBrains tool used (IDE / Air / Junie), what it was used for, and
> include a screenshot. Do not submit with this placeholder in place.
>
> - Tool: [PLACEHOLDER: e.g. WebStorm / IntelliJ IDEA / Junie / Air, version]
> - Used for: [PLACEHOLDER: editing, running tests, debugging, AI assistance]
> - Screenshot: [PLACEHOLDER: add `assets/jetbrains.png`]
> - Also commit the `.idea/` (or `.junie/` / `.air/`) folder to the repo.

## AI workflow story

Pit Panic was built with AI assistance, honestly and on the record: an AI
agent drafted the game design, wrote the logic core and browser shell,
wrote the Node test suite (including a balance bot that plays full seeded
runs so grade thresholds are calibrated against real scores, not
guesses), and captured and reviewed Playwright screenshots across three
render rounds — fixing floater collisions, a broken mobile scorebug, and
grade inflation the bot exposed (an early build scored ~9,500 against an
S threshold of 3,800).

> **PLACEHOLDER — JetBrains specifics.** Add where Junie / Air / the IDE's
> AI features fit into this loop, with a link to the case study or video
> for the AI Workflow Story bonus: [PLACEHOLDER: URL]

## Design credit

Interface direction adapted from
[Unslop](https://heydamir.design/unslop) by Damir Sokolovsky
([@heydamir](https://x.com/heydamir)), licensed CC BY 4.0: quiet graphite
chrome, one amber accent, tabular mono figures, sentence case, and the
arena canvas as the one rich moment. The signature detail is the
broadcast scorebug HUD.

## License

MIT — see [LICENSE](LICENSE). Copyright (c) 2026 Vidhan Gupta.
