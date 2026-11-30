# Yuzo, a cat made of 66,000 dots

A full-screen WebGL (three.js 0.170) portfolio hero: Yuzo, a botanist cat, drawn from 66,000 soft glowing dots that assembles from a loading ring, follows a cursor light, and glints. Below it, a video section where a top-down Yuzo walks over every video as you scroll.

## Files

- `index.html`: markup, import map, font preconnects
- `styles.css`: layout, loader ring, type, grain overlay, mobile and reduced-motion rules
- `src/main.js`: loader with real download progress, scene, camera, timeline, pointer
- `src/dots.js`: samples `assets/yuzo.glb` into 66,000 dots (voxel thinning, leaf sprig, visor fitted to his face, depth values)
- `assets/yuzo.glb`: the 3D model of Yuzo (faces +Z, Y up)
- `src/walk.js`: the video section: placeholder clips, real clips when set, and the top-down Yuzo who walks over the videos as you scroll
- `src/shaders.js`: GLSL for Yuzo, the cursor light and the dust

## Add a real video

Put the file in a `videos/` folder and set `data-video` on its card in `index.html`, for example `data-video="/videos/nap.mp4"`. It plays muted on a loop while on screen and replaces the placeholder. MP4 (H.264) under about 10 MB per clip keeps it quick.

## Run locally

```
npx serve .
```

## Deploy

Vercel, "Other" preset, no build command, no output directory.
