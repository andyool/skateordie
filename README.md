# SKATE OR DIE 💀🛹

A Hades-style action roguelike about a skeleton who skateboards.

**Skate to build power. Get off the board to fight — the board IS your weapon.**

## How to play

No build step, no dependencies. Either open `index.html` directly in a browser, or:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

## The core loop

Your three trick meters are your ammo. You charge them **on the board** and spend
them **off the board**:

| Trick (on board)          | Meter | Special attack (on foot)              |
|---------------------------|-------|---------------------------------------|
| Flip tricks (kickflips…)  | FLIP  | **Flip Shot** — volley of spinning board bullets |
| Grinds (land on a rail)   | GRIND | **Rail Slash** — dashing slash through enemies   |
| Grab tricks (hold in air) | GRAB  | **Grave Slam** — leaping heavy AoE smash         |

Chain tricks without getting hit to build a **STYLE combo** multiplier for faster
meter gain. Getting hit mid-trick makes you bail and lose the trick.

Clear each chamber's waves, pick one of two **boon doors** (Hades-style upgrades),
and survive 6 chambers to face **THE GRIM RIPPER**.

## Controls

|                | Key |
|----------------|-----|
| Move           | WASD / arrows |
| Hop on/off board | E or Shift |
| **On board:** ollie | Space |
| Flip trick (in air) | J / left click |
| Grab trick (in air, hold) | K / right click |
| Grind          | land on a rail while falling; Space to hop off |
| **On foot:** swing board (3-hit combo) | J / left click |
| Dodge roll     | Space |
| Flip Shot      | 1 or U |
| Rail Slash     | 2 or I |
| Grave Slam     | 3 or O |

While riding fast you also knock enemies aside (board check), but you can't attack —
riding is for style, speed, and survival.

## Tech

Vanilla JavaScript + Canvas 2D, single file game logic in `js/game.js`.
Synth sound effects via WebAudio. No frameworks, no assets, no build.
