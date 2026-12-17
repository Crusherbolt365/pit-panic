# Devpost submission draft — Pit Panic

Category: **Category 3 — Event Mini Game**
Deadline: 12 Jan 2027, 14:00 EST

## Title

Pit Panic

## Tagline

Ninety seconds, three pads, one squad — call the objectives, ride the
crowd into Fever, and don't let the arena fall.

## Inspiration

The best booth games borrow the feeling of a live match without needing
anyone to already know a game. Pit Panic puts the player in the
shot-caller's seat: objectives light up, contesters move in, and every
decision is "who do I send where, right now?" It reads in three seconds
from the back of a queue — glowing pad, tap it, ring fills — and the
broadcast scorebug framing (clock, combo, integrity, hype) makes a
90-second run feel like the closing stretch of a real final. All names,
art and assets are original; the arena, pads and squad are geometric
shapes drawn in code.

## What it does

- A complete loop under three minutes: menu with a three-line tutorial →
  90-second run → results with grade, stats, name entry and a local
  top-5 leaderboard → instant restart.
- Three objective pads (West Vault, Mid Relay, East Vault). Tap a pad or
  press 1/2/3 to send two of your five squad members; tap again to
  reinforce. Contesters arrive and drain the capture ring.
- Combo multiplier (up to x2.5) for chained captures, a hype meter that
  erupts into Fever (double score, 8s), and arena integrity that falls
  when a pad is lost and hits zero for defeat.
- Three abilities on Q/W/E: Rally (speed + capture surge), Flash play
  (+35 capture on the most urgent pad), Crowd surge (spend hype to clear
  contesters).
- Upgrade picks at 30s and 60s pause the clock briefly: Swift boots,
  Cool heads, Loud crowd.
- Escalating pressure all run: faster spawns, up to three simultaneous
  objectives, sooner and stronger contesters, shrinking windows.
- Booth-ready: offline from a single folder, localStorage leaderboard,
  clean reset every run, an unattended upgrade screen that auto-picks
  after 12s so the queue never stalls, and a downloadable PNG score card.
- Mouse, touch and keyboard; portrait phones get a stacked scorebug and
  grid controls. WebAudio bleeps, mutable, nothing autoplays.

## How we built it

Pure JavaScript, canvas and DOM. No build step, no dependencies, no
external requests — open `index.html` and play. `game.js` splits into a
pure logic core (spawning, capture, scoring, combo, hype, integrity,
abilities, upgrades, grades) that Node can require, and a guarded browser
shell with fixed-timestep 60 Hz logic, a requestAnimationFrame render
loop and a devicePixelRatio-aware canvas. The core is deterministic under
a seeded RNG, which powers a 13-test Node suite and a balance bot that
plays full runs: perfect bot play scores ~4,200, so the S threshold sits
at 3,600 — earned, not given. Screenshots are captured with Playwright
driving the real game through its public actions.

> **PLACEHOLDER — JetBrains tooling.** Name the exact tool and version
> (IDE / Air / Junie), what it was used for, and attach a screenshot.
> Commit the `.idea/` (or `.junie/` / `.air/`) folder to the repo.
> [PLACEHOLDER]

## Challenges we ran into

- Balance without playtesters. The first build's bot scored ~9,500
  against an S threshold of 3,800 with zero losses — the game was a
  parade, not a panic. Seeded bot runs across five seeds let us tune
  capture rate, enemy drain, payouts and combo cap until perfect play
  landed just above S and doing nothing reliably lost the arena.
- Readability at booth distance. Early screenshots showed score floaters
  colliding with pad labels and a mobile scorebug that overlapped itself.
  Three Playwright render rounds fixed floater placement, keycap/label
  spacing, and the portrait layout.
- Keeping it honest offline. Leaderboard, score card and sound all had
  to work with no network and no assets: localStorage, an offscreen
  canvas rendered to PNG, and oscillator bleeps.

## Accomplishments that we're proud of

- A full start → play → grade loop that fits a booth queue, with a
  tutorial that is three lines long.
- A testable core: 13 Node tests, deterministic seeded runs, and grades
  calibrated against a playing bot rather than vibes.
- Zero-dependency, zero-request delivery that runs from disk, a USB
  stick, or any static host.
- A broadcast-desk look — quiet graphite chrome, one amber accent,
  tabular figures, scorebug HUD — with all the colour saved for the arena.

## What we learned

- Escalation curves are the game. Spawn interval, enemy delay/cap/drain
  and window length as pure functions of elapsed time made difficulty
  tunable and unit-testable in one place.
- A bot is a cheap playtester. It cannot tell you if a game is fun, but
  it is ruthless about whether scores, grades and win/lose are sane.
- Booth constraints are design constraints: auto-picking an idle upgrade
  screen and dismissing the hint on first input both came from thinking
  about the next person in line.

## What's next for Pit Panic

- A two-player versus mode on one keyboard (split pads, shared hype).
- Daily seeded runs so a booth leaderboard compares like with like.
- Optional gamepad support and a big-screen attract mode for the booth.

## Built with

- JavaScript (canvas + DOM, no framework)
- Node.js (test suite and balance bot)
- Playwright (screenshots)
- [PLACEHOLDER: JetBrains tool — IDE / Air / Junie, exact name and version]

## Methodology

Design target: a session under three minutes that a first-time player
understands from the menu alone, with a complete loop and a score worth
chasing. The core loop (call → capture → combo/hype → Fever) was built
first as pure, deterministic logic, then wrapped in the browser shell.
Balance was set empirically: a bot that calls objectives and uses
abilities plays full seeded runs, and grade thresholds, payouts and
escalation curves were tuned against its scores and loss counts, plus an
idle-player run that must lose. Interface iterations were screenshot-
driven (Playwright, desktop 1440×900 and mobile 390×844), three render
rounds, checking readability of pads, HUD and results at a glance.
Verification: `node tests/test.js` (13 tests) and the screenshot set in
`assets/`.

## Tooling explanation

> **PLACEHOLDER — required for judging (Technological Implementation).**
> State which JetBrains tool was used, for which parts of the build
> (editing, test running, debugging, AI assistance), and link a
> screenshot. The repo should also contain the `.idea/` / `.junie/` /
> `.air/` folder as evidence. [PLACEHOLDER]

## AI workflow story (bonus entry draft)

Pit Panic was built with an AI agent in the loop from design to
screenshots: it drafted the game, wrote the deterministic logic core and
its 13-test suite, built a balance bot that exposed grade inflation in
the first build (~9,500 points against an S bar of 3,800), and ran three
Playwright screenshot rounds, fixing what the images showed — floater
collisions, a broken mobile scorebug, keycaps sitting on pad labels.
The human set the brief, the booth constraints and the quality bar, and
reviewed every render.

> **PLACEHOLDER — add the JetBrains/Air/Junie specifics and the public
> URL to the case study or video:** [PLACEHOLDER: URL]

## Submission checklist

- [ ] Working demo link (deploy the folder to any static host)
- [ ] Public repo with LICENSE at root (MIT, included) and `.idea/` /
      `.junie/` / `.air/` folder committed
- [ ] Demo video, 3 minutes or under, on YouTube
- [ ] Methodology write-up (above)
- [ ] Tooling explanation with screenshot (placeholder above)
- [ ] Category: Category 3 — Event Mini Game
- [ ] Bonus: AI Workflow Story case study/video URL (placeholder above)
