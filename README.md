# Mech3D Studio • Body Studio revision

Open **index.html** in a current browser with WebGL 2, WebAssembly SIMD and DecompressionStream. If the browser restricts local files, run `python3 -m http.server 8080 --bind 127.0.0.1` in this folder and visit `http://127.0.0.1:8080/`. No build is required to use the supplied app.

Body Studio opens first. Append `#legacy` to the URL to start in the original Image to 3D tool. Its code is preserved in source/legacy.html. Body Studio starts in Male / Mannequin with a T-shirt and jeans. Drop any file in Examples onto the Body Studio viewport to try it.

## Editing

- **Shape** has shortcuts for Torso, Face, Expression and Hair. These also frame the selected region. Use the focus tool to return to the whole character. Drag to orbit, Shift-drag to pan, and scroll to zoom. Individual reset arrows restore the starting values for the current sex.
- **Pose** offers 18 starting poses, adjustable elbow planes, wrist rotation and joint angles. Use a modest stance for long dresses. An imported photo can control the limbs until you choose manual posing.
- **Surface** includes 19 skin colors and five clay swatches, custom color, skin variation, freckle density, gloss and adjustable tan masks. Clothes includes dress combinations, garment colors, trim contrast, hem length and skirt flare.
- **Image to Human → Add portrait** fits facial proportions and colors from a front-facing portrait locally. Optionally enable Expression. Apply a portrait alone to leave the body, pose and clothes unchanged. This estimates slider values, not an exact likeness or skin texture.
- **Image to Human** accepts 1, 2, 4 or 6 body views. Try Estimate colors & cut only before projecting the photo onto the garment. Review the estimated cut and adjust if necessary. Start with a clear standing front view. Body fitting estimates proportions and pose from landmarks and silhouettes. Enter actual standing height. Add a profile for two views.
- **Surface → Clothes → Add photos** accepts 1, 2, 4 or 6 images. Two garment images mean front and back. Use separate PNGs named front, back, left, right, top and bottom. Select the target and depth setting before uploading. See [ADDING_BODY.md](ADDING_BODY.md) for the exact directions, image prompt and JSON examples.
- **Depth Anything V3 Small** runs locally in the full Body Studio build. Select this model for offline depth. Image to Human also needs Run Depth Refinement. The optional Apple model choices and the separate original Image to 3D tab may need network access. Large models can take time on CPU. Texture Only skips inference.

## Saving

JSON preserves sliders and poses. Reattach photo textures separately. Static and rigged GLB retain the active garment texture. The rig binds the current pose to 16 joints and estimates garment weights from nearby skin vertices. For animation, export a neutral A-pose first and inspect the result in your target application. OBJ and STL are geometry exports. PNG renders the current view at 3,840 pixels on its longer side. The PNG preserves the shader look. It is not a 4K UV texture set.

## Where the approximation shows

The studio uses a morphable base mesh, procedural materials and modeled hair locks. Long hair follows the head rigidly. Cloth follows the body with smoothed panels and fitted skirts. It does not simulate fabric physics. Extreme bends can clip or stretch, particularly at shoulders and hems. Image projection does not infer custom garment topology or invisible surfaces. Hair or arms covering an outfit, busy backgrounds, inconsistent scale and mismatched panels can transfer unwanted pixels. Use isolated garment views where possible. Skin shading, anisotropic hair highlights and procedural trim are viewport effects and can differ from exported GLB materials.

## Rebuilding

Python 3 and Node.js with npm are required. From source run

```sh
npm ci
python3 build.py
```

The build writes ../index.html. The full source archive includes the original legacy app, pose task, body data, preset previews, quantized ONNX model, WebAssembly runtime and license notices. Setting LITE=1 omits the depth runtime and weights and uses network downloads for inference. QUICK=1 is for render development only and omits the embedded pose detector too. To regenerate the preview images at runtime after changing presets, replace source/previews.json with `{"male":{},"female":{}}` before building.

## Third-party material

See source/LICENSES.txt, source/depth-assets/LICENSE-ORT.txt and source/depth-assets/ThirdPartyNotices.txt. The base mesh derives from MakeHuman. The offline fitting engine is MediaPipe. The quantized depth model is en970's Depth Anything V3 Small ONNX export, used under Apache 2.0. Rendering uses Three.js. The original Image to 3D tab retains its own dependencies.

## Browser verification

With Playwright for Python and Chromium installed, run `python3 verification.py --out verification` from this folder. The test starts a temporary local HTTP server, switches the browser context offline after initial load, loads the supplied presets, captures a six-angle synthetic turnaround and applies it with the local neural depth model. It checks the GLB textures and joint attributes and reloads the JSON export. This checks functionality. It does not measure the accuracy of fitting real photographs.

## Body Studio • realism revision

Drag `Examples/Trail-guide.json` into Body Studio. Compare **Shape → Torso contours**, **Surface → Cheek & nose warmth / Light diffusion** and the profile readout under **Image to Human**. See ADDING_BODY.md for a reference-first AI workflow. Original Image to 3D is unchanged.

[Digital Humans (Epic Games)](https://dev.epicgames.com/documentation/en-us/unreal-engine/digital-humans?application_version=4.27) describes cleaned scans, separate albedo, roughness, scatter and normal maps, layered highlights and light transmission. Here the browser uses procedural regional masks, softens diffuse normal detail differently per color channel and broadens unresolved highlights. This is not measured skin, physically simulated diffusion or a claim about Rockstar's implementation.

For natural skin in both GLBs, keep vertex colors and the embedded metallic-roughness texture. Body UV0 is a scalar lookup into a 256×2 roughness ramp, **not paintable UV islands**. Preserve it when retopologizing or bake to new UVs first. Clothing uses its own UVs. Recreate scatter and micro-normals in-engine. The dense authoring mesh needs LOD, collision, weight and deformation review before shipping. The example exports use synthetic references, not validated real-person scans.

After npm ci in source, run `node fit_check.cjs` and `node morph_check.cjs` from the repository root. With the server on port 8080, `python3 reference_check.py` exercises bad-file recovery, front + profile and undo offline. `python3 verification.py --out verification` also checks the skin material and fitted garment exports.
