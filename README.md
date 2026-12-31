# Boat-Racing

## Evening regatta

A boat race in three.js (r188, vendored) and WebGL 2. No build step and no image files.

    python3 -m http.server 8000     # then open http://localhost:8000

Left and right arrows steer, down eases off. On a phone, hold the left or right side of the screen.

- `#step-0` to `#step-12` stops at that visual upgrade, for comparison. `progress/` has a screenshot of each.
- `?q=low` or `?q=high` forces the phone or desktop quality tier (`js/config.js`).

| File | What it holds |
|---|---|
| `race.js` | Rules, boat handling, rivals |
| `world.js`, `scene.js`, `geo.js`, `trees.js` | River and hills, layout, models, foliage |
| `textures.js`, `materials.js`, `glsl.js` | Noise baking, surface shaders, lighting |
| `water.js`, `wake.js`, `mirror.js`, `spray.js` | River, wave tank, reflection, droplets |
| `sky.js`, `shadow.js`, `post.js` | HDR sky, sun shadows, beams, blur, bloom, grade |
