# Mech3D Studio v3

Standalone, single-file browser 3D studio combining **Image to 3D** (default tab) and **Body Studio** (human anatomy, face, hair, skin gradients, clothing, and multi-view Image-to-Human).

## Quick Start
Open `index.html` directly in any modern Chromium, Safari, or Firefox browser with WebGL 2 enabled.

## Highlights
1. **Default Tab — Image to 3D**: Opens directly in Image to 3D with on-device neural depth models:
   - **Apple Depth Pro 2 Small** (Latest metric depth, `384x672` FP16 ONNX)
   - **Depth Anything V3 Small** (`29 MB` quantized ONNX)
   - **Apple Depth Pro V1** & **Depth Anything V2**
2. **Body Studio — Full Male & Female Anatomy**:
   - Dedicated **Male** and **Female** modes with **Full Anatomy** and **Mannequin** toggles.
   - Realistic Female body structure: ribcage & waist taper, trochanteric hip curve, lumbar lordosis, glute volume & lift, sacral dimples, 5 bust types (`Natural`, `Teardrop`, `Perky`, `Full`, `Athletic`) with gravity/lift/cleavage/upper/lateral/areola/nipple sliders, and sculpted female pelvic anatomy (`Natural`, `Defined`, `Soft`, `Athletic` + mons, outer/inner labia, cleft depth).
   - Flush-connected, anatomically sculpted Male pelvic anatomy (`Circumcised`, `Uncircumcised`, `Compact`) with shaft length/girth/angle, glans & corona detail, and perineum-anchored bilobed scrotal volume & hang sliders.
3. **Face Shape, Expressions & 14 Procedural 3D Hairstyles**:
   - 5 Face Presets + 7 Expression Presets (`Neutral`, `Smile`, `Smirk`, `Surprised`, `Fierce`, `Thoughtful`, `Playful`) + individual face & expression sliders.
   - 8 Female hairstyles & 6 Male hairstyles anchored to the Head bone, with 8 hair colors, custom color picker, length, volume, and sheen sliders.
4. **Realistic Skin Colors & Sun-Kissed / Tan-Line Body Gradients**:
   - 12 Fitzpatrick skin tones + 4 studio clays + custom skin color picker.
   - Toggleable **Sun-Kissed & Under-Cloth Gradient** (`Sun-Kissed`, `Swimwear`, `Tank Top`, `Crop & Shorts`) with intensity, blend softness, and warmth sliders.
5. **Clothing & Image-to-Cloth (Texture + Neural Depth 3D Relief)**:
   - Built-in body-conforming 3D tops, bottoms, skirts, 6 outfit presets, and 5 fabric shaders (`Cotton`, `Spandex`, `Denim`, `Leather`, `Silk`).
   - **Image-to-Cloth**: Upload any clothing/outfit photo (or project directly from 1/2/4/6-side Image-to-Human photos) with **Apple Depth Pro 2 Small** or **Depth Anything V3 Small** 3D depth relief.
6. **12 Studio Poses & Full Exports**:
   - 12 curated poses + full manual joint controls.
   - Export as **GLB (Color)**, **GLB (16-Bone Rigged)**, **OBJ**, **STL (mm)**, and **JSON (`Mech3D Body 3`)**.
7. **AI Character Generator Prompt (`ADDING_BODY.md`)**:
   - Paste `ADDING_BODY.md` into any LLM to generate schema-exact `Mech3D Body 3` JSON files (anatomy, face, hair, skin gradient, clothing, and pose) ready to load via **Load body settings**.

## Rebuilding `index.html` from Source
```bash
cd source
npm ci
python3 build.py
```
