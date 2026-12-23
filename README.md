# Mech3D Studio

Open **index.html** in a current desktop browser with WebGL 2 enabled. Body Studio includes its anatomy mesh, font, shaders, and MediaPipe pose detector offline. Image to 3D and optional on-device neural depth engines (**Depth Anything V3 Small**, **Apple Depth Pro 2 Small**, **Apple Depth Pro V1**, and **Depth Anything V2**) download weights on demand via ONNX Runtime Web / Transformers.js.

## What's New

1. **Multi-View Image-to-Human Studio (1, 2, 4, or 6 Sides)** — Reconstruct a 3D human figure from a single front view or full 2-, 4-, or 6-side turnaround photos (`Front`, `Right Side`, `Back`, `Left Side`, `Top`, `Bottom / 3/4`). Fuses front/back widths with side-profile depth (chest depth, abdomen, glutes, thighs, calves, posture) and optional **Depth Anything V3 Small** or **Apple Depth Pro 2 Small** neural depth refinement.
2. **Upgraded Studio Human Anatomy** — High-resolution anatomical sculpting on the 53.5k-vertex Catmull-Clark mesh with muscular controls (`Clavicle & Traps`, `Deltoids`, `Pectorals`, `Abdominals 6-Pack`, `Lats V-Taper`, `Glutes`, `Thighs & Quads`, `Calves`, `Biceps & Arms`, `Posture S-Curve`), dynamic crevice ambient occlusion, warm subsurface-wrap skin shading, 10 studio skin & clay swatches, and 3 studio lighting presets (`Studio`, `Sculptor`, `Anatomy`).
3. **Male & Female Full Anatomy Mode** — Dedicated `Male` / `Female` anatomy switcher with sex-specific presets (`Classic`, `Athletic`, `Lean`, `Broad` for Male; `Classic`, `Athletic`, `Hourglass`, `Curvy` for Female), `Full Anatomy` vs `Mannequin` toggle, bust/pectoral anatomy sliders (`Breast Size`, `Lift`, `Separation`, `Upper Fullness`, `Pectoral Shelf`, `Areola & Nipple Detail`), and Male & Female pelvic anatomy sculpting sliders cleanly skinned to the `Hips` bone for GLB (static & rigged), OBJ, and STL export.
4. **Apple Depth Pro 2 Small & Depth Anything V3 Small** — Integrated directly via ONNX Runtime Web in both **Image to 3D** mode and **Body Studio (Image to Human)** mode, alongside Apple Depth Pro V1 and Depth Anything V2.

## Formats

| File | Contents |
| --- | --- |
| GLB · Color model | Static posed mesh, Y up, meters, sculpt/skin color |
| GLB · Rigged body | 16-bone skeleton with up to four weights per vertex (including pelvic anatomy bound to `Hips`) |
| OBJ | Static Y-up mesh with normals (1 unit = 1 meter) |
| STL | Binary Z-up geometry in millimeters |
| JSON | Editable Body Studio parameters and fitted limb vectors |

## Rebuild

```sh
cd source
npm ci
python3 build.py
```

The build compiles `source/app.js` and bundles `mech3d-main/index.html` into the standalone root `index.html`.
