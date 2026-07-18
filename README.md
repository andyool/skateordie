# SKATE OR DIE 💀🛹

A Hades-style action roguelike about a skeleton who skateboards, drawn in a
hand-sketched ink style — every line wobbles like boiling hand-drawn animation.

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

Chain tricks without getting hit to build a **STYLE combo** multiplier. Getting
hit mid-trick makes you bail and lose the trick.

## The run

Nine chambers, Hades-style: clear a chamber's waves, collect its reward (boons
are picked by **clicking a card**), then skate through one of the **exit doors**
in the far wall — each door previews what the next chamber's reward will be.

- Enemies drop **bones**, the underworld's currency.
- Chambers 4 and 8 are **Charon's Half-Pipe** — a shop. Talk to the ghost
  regular, browse Charon's pedestals, and press **F** to buy upgrades.
- Chamber 9: **THE GRIM RIPPER**. Good luck.

Enemies: shades, dive-bombing imps, bone archers, exploding shriekers,
hulking brutes, and teleporting wraiths.

## Controls

|                | Key |
|----------------|-----|
| Move           | WASD / arrows |
| Hop on/off board | E or Shift |
| Talk / buy     | F (or click) |
| **On board:** ollie | Space |
| Flip trick (in air) | J / left click |
| Grab trick (in air, hold) | K / right click |
| Grind          | land on a rail while falling; Space to hop off |
| **On foot:** swing board (3-hit combo) | J / left click |
| Dodge roll     | Space |
| Flip Shot      | 1 or U |
| Rail Slash     | 2 or I |
| Grave Slam     | 3 or O |

While riding fast you knock enemies aside (board check), but you can't attack —
riding is for style, speed, and survival.

## Tech

Vanilla JavaScript + Canvas 2D, no frameworks, no image assets, no build.

- `js/art.js` — the hand-drawn rendering layer: double-stroked jittered "sketch"
  primitives with a re-rolling wobble seed, baked environment canvases
  (stone slabs, cracks, gravestones, torches, banners, chains), dynamic
  flames/fog/embers, all character/enemy/NPC art, vignette + paper grain.
- `js/game.js` — game logic: rooms, rewards, doors, combat, tricks, shops.
- Synth sound effects via WebAudio.
