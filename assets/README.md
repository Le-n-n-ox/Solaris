# assets/

Blender sources for the shipped hero asset plus the revival path for the rest.

## What shipped (Night 2)

`boda.py` models the e-boda stage bike headlessly, saves `boda.blend`, and
exports `../frontend/public/models/boda.glb` (Y-up, metres, forward +X, ground
origin) with a preview render (`boda_preview.png`).

Re-run (Windows, Blender 5.3 installed):

```powershell
$env:BLENDER_OUT = "$env:TEMP\blender_out"
& 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe' -b --python assets\boda.py
Copy-Item $env:TEMP\blender_out\boda.glb frontend\public\models\boda.glb -Force
```

In-app integration (`frontend/components/VillageScene.tsx`): the `BodaGLB`
component loads `/models/boda.glb` inside the existing animated boda group
(same ride-in/out, yaw, cable anchor), wrapped in `Suspense` + `GlbBoundary`
so a missing or broken GLB silently falls back to the procedural bike.
`window.__solarisGlb` flips true once the GLB mounts; `npm run verify`
asserts it after triggering an EV session.

## Revival path (not done)

The rest of the village is still the procedural react-three-fiber scene in
`frontend/components/VillageScene.tsx`, deliberately: after the Night-2
terrain/sky/weather/detail pass it reads as one cohesive stylized world, and
per-part Blender swaps were cut by the prompt's own 1.5 h rule once the boda
(the doc's hero object and the tour's final close-up) landed.

To revive more parts: model at the same world coordinates the procedural
meshes use, keep the `*_Window` / `EV_Screen` / `Battery_Level` mesh names so
the simulation keeps driving their glow, export optimized `.glb` files to
`frontend/public/models/`, follow the `BodaGLB` + fallback pattern, and
re-run `npm run verify`.
