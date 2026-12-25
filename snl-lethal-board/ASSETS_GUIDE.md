# Assets guide

The game runs with no downloaded files. Drop files into `public/` using the names below to replace
the procedural models and synthesized sounds, then reload the page. Each file is optional and
independent.

## Character models: `public/models/`

| File | Champion |
| --- | --- |
| `hero_ignis.glb` | Ignis |
| `hero_glacia.glb` | Glacia |
| `hero_volt.glb` | Volt |
| `hero_umbra.glb` | Umbra |

### Animation clips

Name the clips exactly like this (capitals don't matter; an `Armature|` prefix is ignored):

| Clip | Loops | Used when |
| --- | --- | --- |
| `Idle` | yes | standing, hero select |
| `Run` | yes | walking the rolled tiles (export it **In Place**) |
| `Jump` | no | climbing a ladder |
| `Attack_Slam` | no | Ignis's finisher |
| `Attack_Slash` | no | Glacia's, Volt's and Umbra's finishers |
| `Hit_React` | no | knocked back or caught in a trap |
| `Knockback_Fall` | no | thrown by a snake or a finisher |
| `Victory` | yes | winning, on the board and on the podium |
| `Death` | no | accepted, but no scene plays it yet |

Include `Idle` at least, or the model stands in its bind pose. A missing clip leaves the previous
one running.

Contact happens at a fixed moment after the attack clip starts, so trim the clip to match
(Fast kill scenes take about half as long):

| Champion | Contact after |
| --- | --- |
| Ignis | 0.7 s |
| Glacia | 0.8 s |
| Volt | 0.3 s |
| Umbra | 0.45 s |

### From Mixamo to `.glb`

Mixamo exports FBX, not glTF, so convert with Blender (free):

1. Download the character as **FBX, With Skin**. Download each animation as **FBX, Without Skin**
   (tick **In Place** for the run).
2. Import the character, then import each animation FBX.
3. In the Action Editor, rename each action to a clip name above and press the shield icon (Fake
   User) so it is kept. Delete the extra armatures that came with the animations.
4. **File > Export > glTF 2.0**, format **glTF Binary (.glb)**, with animations set to export all
   actions.

The model is scaled and stood on the floor automatically. It should face **+Z** in the exported
file, which Mixamo characters do by default. Head tracking, cape motion and the victory arm raise
belong to the procedural champions; an external model only does what its clips do.

## Snake models: `public/models/`

| File | Replaces | Snakes |
| --- | --- | --- |
| `snake_cobra.glb` | hooded cobras | drop of 30 tiles or less, Venom Fang Strike |
| `snake_python.glb` | heavy pythons | drop of 30 tiles or less, Serpent Coil Crush |
| `snake_elder.glb` | Elder snakes | drop of more than 30, Shadow Devour |

| Clip | Loops | Used when |
| --- | --- | --- |
| `Idle_Coil` | yes | resting on the board |
| `Hiss_Alert` | yes | winding up to strike or swallow |
| `Strike_Bite` | no | the bite and the swallow |
| `Coil_Crush` | yes | wrapping the victim |

The model replaces the **head and neck**. The long body stays procedural, because its path shows
which tile the snake leads to. The two giant serpents on the rear pillars are always procedural.

Prepare the model so that it:

- faces **+Z**
- is centred on the origin
- is a compact, coiled pose (it is scaled so its longest side is 1.5 to 2.3 tiles)
- keeps its own textures (board themes don't recolour it)

Sketchfab models marked as downloadable usually offer a glTF download. If you get a `.gltf` folder
rather than one `.glb`, open it in Blender and export as glTF Binary. Rename the clips as above.

## Format limits

Export **without Draco or Meshopt compression and without KTX2 textures**: no decoders are bundled.
A file that fails to load is skipped with a warning in the browser console. For phones, aim for
under about 5 MB per model and textures no larger than 1024 px.

## Sounds: `public/sfx/`

Name each file `<id>.wav` or `<id>.mp3` (if both exist, `.wav` wins). Volume and pitch are varied a
little on every play, and sounds are panned by board column. Search terms are suggestions for
Freesound.

| Id | Plays when | Length | Search for |
| --- | --- | --- | --- |
| `ui_hover` | pointer over a button | 0.05 s | ui hover tick |
| `ui_click` | button press | 0.1 s | stone click |
| `ui_back` | back or cancel | 0.1 s | ui back |
| `ui_confirm` | Enter the board, a bot rerolls | 0.8 s | dark confirm |
| `select_ignis` | picking Ignis | 0.6 s | fire whoosh |
| `select_glacia` | picking Glacia, ice closing | 0.7 s | ice chime |
| `select_volt` | picking Volt, blink | 0.3 s | electric zap |
| `select_umbra` | picking Umbra | 0.7 s | dark whoosh |
| `dice_clatter` | die thrown | 0.6 s | dice roll stone |
| `dice_hit` | die bounces | 0.1 s | dice hit |
| `step` | each tile walked | 0.15 s | stone footstep |
| `trap` | spikes or snare | 0.4 s | spike trap |
| `anticipation` | kill scene build-up | 1.1 s | sub riser hiss rattle |
| `impact` | the hitstop contact | 1 s | cinematic sub drop crunch |
| `aftermath` | after the hit | 2.5 s | dark rumble tail |
| `ascend` | ladder | 1 s | magic ascend chime |
| `victory` | match won | 2 s | fantasy fanfare |
| `venom` | cobra bite | 0.9 s | acid sizzle |
| `crush` | coil squeeze, swallow | 0.5 s | bone crunch |
| `heartbeat` | before the squeeze | 0.4 s | heartbeat single |
| `vortex` | Elder pull | 1.3 s | vortex suck |
| `spit` | Elder ejects | 0.5 s | creature spit |
| `firestorm` | Ignis impact | 1.3 s | fire explosion |
| `shatter` | Glacia impact | 0.5 s | ice shatter |
| `thunder` | Volt impact | 1.6 s | thunder strike close |
| `slash` | Umbra impact | 0.4 s | blade slash |
| `ambient_loop` | always, replaces the built-in wind | 30 s or more, seamless | cave wind fire loop |

## Licences

Check the licence of every file before you publish. Freesound mixes CC0, attribution and
non-commercial licences, and Sketchfab models carry their own terms. Keep a credits list for
anything that asks for attribution.
