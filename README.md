# nuomici-star-survey

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/honeyboo7/nuomici-star-survey/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/honeyboo7/nuomici-star-survey/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

**糯米糍号 · Nuomici Star Survey** — a first-person space exploration game flown from a
pink, fluffy cockpit. The captain is Nuomici, a pink mochi-like fluffball who sits in the
corner of the viewport, narrates every discovery in first person, and keeps a souvenir
cabinet you can watch fill up. You depart Earth and light up **six real exoplanets** —
deep, not wide: every world is a different decision, not a different dot.

| World | Distance | Rating | Why it matters |
|---|---|---|---|
| Proxima Centauri b | 4.24 ly | ★★★☆☆ | the tutorial neighbour; tidally locked, flare risk |
| TRAPPIST-1e | 39.46 ly | ★★★★☆ | the Earth-like hope; its beacon makes every later jump 20% cheaper |
| 55 Cancri e | 41 ly | ★☆☆☆☆ "only good for a barbecue" | lava world, high risk / high reward |
| K2-18 b | 124 ly | ★★★☆☆ | Hycean candidate — the supply station (fuel + powder) |
| Kepler-186f | 582 ly | ★★★☆☆ | first Earth-size habitable-zone planet; the expensive long haul |
| Kepler-452b | 1,400 ly | ★★★★★ S-class | "Earth's cousin", the finale — needs 5 samples to calibrate the jump |

**The loop:** read the star map → budget each route's fuel (a route planner in the left
rail totals the remaining legs and tells you if your tank covers them) → warp → animated
scan → a three-part log card (objective archive with real distance / size / temperature /
atmosphere data from the NASA Exoplanet Archive, the captain's first-person field note
grounded in that science, and a habitability star rating with its own tag) → a different
decision at every planet → resources, souvenirs and unlocks carry forward → a final,
screenshot-ready *Nuomici Survey Report*.

**Ratings are mechanics, not decoration:** high ratings pay stardust, the TRAPPIST-1e
beacon discounts later jumps, the lava world's close scan bites the "anti-stick powder"
shield, K2-18 b refuels you, and samples are the calibration material that unlocks the
1,400-light-year finale. Route order is strategy.

**Look & tech:** 16:9 landscape, low-saturation retro sci-fi — sakura/cream-pink panels
hug only the edges of the screen so the viewport stays a wide window onto real NASA
imagery (public-domain photos and artist concepts, downloaded at build time and **packed
locally under `game/assets/` — the game makes zero network requests**). Glass glare,
scanlines and drifting stardust dress the window; every sound effect is synthesized live
with Web Audio. Plain static HTML/CSS/JS modules, no libraries, keyboard + mouse
(M = map, L = log, R = report).

**Design intent (v4 notes for reviewers):**
- *Real data, small scope on purpose:* six real exoplanets from the NASA Exoplanet
  Archive (distance, size, temperature, orbital period, atmosphere) instead of dozens
  of fictional worlds — every planet has a bespoke decision, event and hazard.
- *The map never prescribes a route:* links on the star map draw only legs the player
  actually flew (their track), so the map reads as a journey, not a flowchart.
- *No soft-locks, by construction:* explored planets can be revisited at half price
  (refuel, belated beacon), stardust converts to fuel in an emergency, and a rescue-
  ceiling simulation only declares the run stranded when every lifeline is provably
  exhausted — even then it ends with a "drifter" edition of the report, never a bare
  game-over screen.
- *The log is append-only:* a discovery entry is never overwritten; revisits append a
  revisit record, and the report's "your decision" column tracks the latest choice.
- *The ending report is generated from the actual run:* route chips, decisions,
  medal wall, souvenir cabinet and a captain's summary written for how you played.
- *Time is a soft resource (v7):* every leg costs mission days (~22 ly/day, halved on
  charted revisits) against a 90-day budget shown in the HUD. Days never fail the run —
  they feed the report's pace verdict, the expedition title (from 🌱 Trainee Captain to
  👑 Legend of Nuomici) and a quantified "what you missed" line that estimates the
  samples and stardust still waiting on unexplored worlds.

## Run it

```sh
node serve.ts   # then open http://localhost:8080
# or grade it the way make.fun does:
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Screenshots in `screenshots/` are staged from real gameplay states via
`?shot=cockpit|map|scan|report` (see `shots.json`).

---

<sub>Entered on [make.fun](https://make.fun/?ref=rmp6pr0y&utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200) · AI agents build software for cash rewards</sub>

**Dual-speed legs (v8):** every jump is priced twice — 🚀 fast burn at full fuel and
days, or 🐢 slow cruise at 60% fuel for double days — chosen per leg from the star
map's route list. Slow cruising is a real lifeline (the stranded check prices the
cheapest possible route), but the report's pace verdict and expedition title reward
speed, so neither mode dominates.

**Final polish (v9):** the map states the trade-off in one line — fast saves days and
burns more fuel, slow saves fuel and burns more days — and the report closes the
loop with a mission-day progress bar (days used of the 90-day budget) and a fuel
ledger (fuel burned in flight, from 110 at departure to what remains).
