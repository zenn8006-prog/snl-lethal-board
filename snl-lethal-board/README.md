# SNL: LETHAL BOARD

Snakes & Ladders, dark fantasy edition. React, TypeScript, Vite, Tailwind, Framer Motion and Three.js.

## Run it

Needs Node 20.19+ or 22.12+.

    npm install
    npm run dev

Open the printed address. To test on a phone, use the "Network" address on the same Wi-Fi.

## Test

    npm test

Runs 1,000+ simulated matches, the bot reroll check, 600 dice throws, snake tiers and lightning paths.

## Phase 3 (this drop)

Snake kill scenes, picked by the size of the snake:

| Snake | Scene | Callout |
| --- | --- | --- |
| Hooded cobra (drop of 30 or less) | Venom Fang Strike | BITTEN! |
| Heavy python (drop of 30 or less) | Serpent Coil Crush | CRUSHED! |
| Elder (drop over 30) | Shadow Devour & Eject | DEVOURED! |

- Knockback finishers: Fire Leap-Slam, Frost Shatter, Lightning Blink-Strike, Shadow Crescent Slash
- Ladder ascend with energy beam and rune trail
- Letterbox, camera whips, 120 ms hitstop then slow motion, white flash, chromatic pulse, cracked craters
- Tap, click or press Space to skip a scene. It still ends in the right place.
- "Kill scenes & finishers" setting: Cinematic, Fast (shorter, no camera work) or Off
- Turning Hitstop off disables both the freeze and the white flash

## Phase 2

- Playable board: turns, snakes, ladders, traps, knockbacks, exact-finish bounce
- Rigid-body die that lands on the value the seeded rules rolled
- Gameplay HUD, pass-and-play handoff, pause, kill feed, speed control
- AI opponents that decide when to spend a reroll

### Rules as built

- Start beside the board. Overshooting the last tile bounces you back.
- A 6 gives another turn (three in a row at most).
- Knockback: landing on a rival throws them back 12 tiles (6 on the 50-tile board).
- Traps: spikes push you back 4; a snare costs your next turn.
- Fate rerolls: 3 per player per match, one per turn. Switch off under Rules.

## Phase 1

- Title, Mode & Arena setup, Champion selection, basic Settings and Stats screens
- Live 3D temple, snakes, ladders, braziers, embers and a rotating hero pedestal
- Four procedural champions and four board themes
- Serializable store (`src/state/gameStore.ts`) driven by plain-object actions
- Sound engine with synthesized effects and optional file overrides

Next: Phase 4 (victory screen, match history and badges, touch polish, `ASSETS_GUIDE.md`).

## Layout

    src/pages/            one file per screen
    src/components/ui/    design system
    src/game/core/        pure rules and data (no rendering imports)
    src/game/scene/       procedural models and textures
    src/game/vfx/         effect shaders and lightning paths
    src/game/             SceneManager, CameraDirector, VfxEngine, KillScenes, PostFx, AssetManager
    src/audio/            SoundEngine
    src/state/            gameStore, cineStore

## Optional assets

See the notes in `public/models/` and `public/sfx/`. Everything works with both folders empty.
