# Yuzo, in 66,000 dots

A full-screen WebGL (three.js 0.170) portrait of Yuzo the cat, drawn from 66,000 soft glowing dots. The dots gather from a loading ring, a cursor light brightens whatever it's near, his head turns gently toward it, and dust drifts through the room.

## Files

- `index.html`: markup, import map, font preconnects
- `styles.css`: layout, loader ring, type, grain overlay, mobile and reduced-motion rules
- `src/main.js`: loader with real download progress, scene, camera, timeline, pointer
- `src/dots.js`: reads `assets/dots.bin`
- `src/walk.js`: the video section: placeholder clips, real clips when set, and the top-down Yuzo who walks over the videos as you scroll
- `src/shaders.js`: GLSL for Yuzo, the cursor light and the dust
- `assets/dots.bin`: the 66,000 dots (position, normal, fur relief, edge thinness, photo tone, head weight, part)
- `tools/build_dots.py`: makes `assets/dots.bin` from a photo (outline traced by hand for the sitting photo and refined with GrabCut, puffy body with a rounded head, dots placed like a stipple)

## Add a real video

Put the file in a `videos/` folder and set `data-video` on its card in `index.html`, for example `data-video="/videos/nap.mp4"`. It plays muted on a loop while on screen and replaces the placeholder. MP4 (H.264) under about 10 MB per clip keeps it quick.

## Rebuild the dots from the photo

```
pip install numpy opencv-python scipy
python3 tools/build_dots.py path/to/yuzo.png assets/dots.bin
```

The outline polygon in the script is traced for the original photo; a different photo needs a new outline.

## Run locally

```
npx serve .
```

## Deploy

Vercel, "Other" preset, no build command, no output directory.
