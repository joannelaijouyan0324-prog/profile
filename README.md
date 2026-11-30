# Yuzo, in 66,000 dots

A full-screen WebGL (three.js 0.170) portrait of Yuzo the cat, sculpted in 3D and drawn from 66,000 soft glowing dots. The dots gather from a loading ring, a cursor light brightens whatever it's near, his body turns a little and his head turns further toward it, and dust drifts through the room.

## Files

- `index.html`: markup, import map, font preconnects
- `styles.css`: layout, loader ring, type, grain overlay, mobile and reduced-motion rules
- `src/main.js`: loader with real download progress, scene, camera, timeline, pointer
- `src/dots.js`: reads `assets/dots.bin` and `assets/proxy.bin`
- `src/shaders.js`: GLSL for Yuzo, the cursor light and the dust
- `assets/dots.bin`: the 66,000 dots (position, normal, fur relief, loose fur, photo tone, head weight, part)
- `assets/proxy.bin`: a coarse copy of his body drawn invisibly, so his near side hides the dots behind it
- `tools/build_dots.py`: cuts his outline from the sitting photo, inflates it into a round, chubby 3D body (deeper at the back, face forward, thin ears), paints the photo's light and dark onto the side facing the camera, and writes both asset files

## Rebuild the dots from the photo

```
pip install numpy opencv-python scipy scikit-image
python3 tools/build_dots.py path/to/yuzo.png assets/dots.bin
```

The outline in the script is traced for the sitting, front-facing photo; a different photo needs a new outline. BACK_DEPTH sets how chubby he is.

## Run locally

```
npx serve .
```

## Deploy

Vercel, "Other" preset, no build command, no output directory.
