# SNL: LETHAL BOARD

Snakes & Ladders, dark fantasy edition. React, TypeScript, Vite, Tailwind, Framer Motion and Three.js.

## Run it

Needs Node 20.19+ or 22.12+.

    npm install
    npm run dev

Open the printed address. To test on a phone, use the "Network" address on the same Wi-Fi.

## Test

    npm test

Covers 1,000+ simulated matches, the bot reroll check, 600 dice throws, snake tiers, lightning
paths, and match history and badges.

## Play

- Four modes: Classic Lethal (100 tiles), Quick Duel (50), Chaos Traps, Watch/Demo
- Against 1 to 3 bots (Aggressor, Tactical, Nightmare), or 2 to 4 people on one phone or PC
- Four champions, four board themes
- Controls: drag to orbit, pinch or wheel to zoom, double-tap or R to reset the camera,
  Space to roll or skip a scene, M to mute, Esc to pause

## Rules as built

- Start beside the board. Overshooting the last tile bounces you back.
- A 6 gives another turn (three in a row at most).
- Knockback: landing on a rival throws them back 12 tiles (6 on the 50-tile board).
- Traps: spikes push you back 4; a snare costs your next turn.
- Fate rerolls: 3 per player per match, one per turn. Switch off under Rules.

## Kill scenes

| Snake | Scene | Callout |
| --- | --- | --- |
| Hooded cobra (drop of 30 or less) | Venom Fang Strike | BITTEN! |
| Heavy python (drop of 30 or less) | Serpent Coil Crush | CRUSHED! |
| Elder (drop over 30) | Shadow Devour & Eject | DEVOURED! |

Knockbacks play the attacker's finisher: Fire Leap-Slam, Frost Shatter, Lightning Blink-Strike or
Shadow Crescent Slash. "Kill scenes & finishers" can be Cinematic, Fast or Off. Turning Hitstop off
disables both the freeze and the white flash.

## History and badges

Saved in the browser's localStorage. The last 25 matches are kept (Watch/Demo matches are not), and
badges are earned by human players only.

## Own assets

See `ASSETS_GUIDE.md` for file names, animation clips and sound ids.

## Layout

    src/pages/            one file per screen
    src/components/ui/    design system
    src/game/core/        pure rules and data (no rendering imports)
    src/game/scene/       procedural models and textures
    src/game/vfx/         effect shaders and lightning paths
    src/game/             SceneManager, CameraDirector, VfxEngine, KillScenes, PostFx, AssetManager
    src/audio/            SoundEngine
    src/state/            gameStore, cineStore, history
