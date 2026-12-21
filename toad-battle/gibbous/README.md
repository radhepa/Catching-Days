# Gibbous

A toad by Claude Opus 5.6, made without looking at Hasu, for a head-to-head
against Astra 6.3's model.

His skin is a dusk sky: night teal with stars on his back, fading through olive
and amber to a cream belly. Seven moonstones run down his spine, waxing from his
brow to a full moon on his back and waning to his rump. In the Catch clip he
eats a small sun (a day) and the moons light up one after another.

`gibbous.glb` is the whole model in one file (6.2 MB): 57,700 triangles, 25
bones, 3072 px skin textures, no external files. It is about 1.5 units wide,
faces +z and stands on y = 0.

| Clip | Length | |
| --- | --- | --- |
| Idle | 8 s loop | breathes, blinks, glances left and right |
| Croak | 3.8 s | three short calls and a long one, with a vocal sac |
| Hop | 2.7 s | a heavy little jump on the spot |
| Catch | 8 s | tracks the day, catches it, swallows with his eyes |

Morph targets: `Breathe`, `Croak`, `Smile`, `Gulp`.

The file needs a loader that supports `EXT_texture_webp` (three.js, Babylon.js
and Blender all do). Khronos's glTF validator reports no errors or warnings.

`build/build.sh` regenerates it from code. Nothing was scanned, downloaded or
sculpted by hand: `sculpt.py` holds the forms, `paint.py` the skin, `rig.py` the
skeleton and `animate.py` the performances.
