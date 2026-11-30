# Noa Ellsworth — a botanist made of 66,000 dots

A full-screen WebGL (three.js 0.170) portfolio hero: a point-cloud bust that assembles from a loading ring, follows a cursor light, and glints.

## Files

- `index.html` — markup, import map, font preconnects
- `styles.css` — layout, loader ring, type, grain overlay, mobile and reduced-motion rules
- `src/main.js` — loader, download progress, scene, camera, timeline and pointer
- `src/dots.js` — samples the GLB into 66,000 dots (voxel thinning, leaf sprig, fitted visor, depth values)
- `src/shaders.js` — GLSL for the bust, cursor light and dust

No build step. three.js, the model and the fonts load from their CDNs.

## Run locally

```
npx serve .
```

## Deploy

Import the repo in Vercel, choose the "Other" framework preset, and leave the build command and output directory empty.
