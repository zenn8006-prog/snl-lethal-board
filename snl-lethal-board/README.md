# SNL: LETHAL BOARD

Snakes & Ladders, dark fantasy edition. React, TypeScript, Vite, Tailwind, Framer Motion and Three.js.

## Run it

Needs Node 20.19+ or 22.12+.

    npm install
    npm run dev

Open the printed address. To test on a phone, use the "Network" address on the same Wi-Fi.

## Phase 1 (this drop)

- Title, Mode & Arena setup, Champion selection, basic Settings and Stats screens
- Live 3D temple, snakes, ladders, braziers, embers and a rotating hero pedestal
- Four procedural champions and four board themes
- Serializable store (`src/state/gameStore.ts`) driven by plain-object actions
- Sound engine with synthesized effects and optional file overrides

Next: Phase 2 (dice, turns, HUD), Phase 3 (kill scenes and finishers), Phase 4 (victory, history, `ASSETS_GUIDE.md`).

## Layout

    src/pages/            one file per screen
    src/components/ui/    design system
    src/game/core/        pure rules and data (no rendering imports)
    src/game/scene/       procedural models and textures
    src/game/             SceneManager, CameraDirector, VfxEngine, AssetManager
    src/audio/            SoundEngine
    src/state/            gameStore

`KillScenes.ts` is added in Phase 3.

## Optional assets

See the notes in `public/models/` and `public/sfx/`. Everything works with both folders empty.
