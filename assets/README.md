# assets/

Blender sources (`.blend` files and export scripts) were planned to live here.

**Cut for the overnight build.** The Blender phase was timeboxed and cut in
favor of a polished, reliable demo: the shipped 3D village is the procedural
react-three-fiber scene in `frontend/components/VillageScene.tsx` (port of
`../solaris3d.html`, same coordinates, named emissive meshes). Without a
browser in the build environment, GLB modeling + integration could not be
verified end to end, and an unverified asset swap was judged riskier than the
procedural scene it would replace.

To revive: model the village at the same coordinates (see
`MUSE_PROMPT.md` Phase 3 asset list), export optimized `.glb` files to
`frontend/public/models/`, keep the `*_Window` / `EV_Screen` mesh names so the
simulation can keep driving their glow, and re-run `npm run verify`.
