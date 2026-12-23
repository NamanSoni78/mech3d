# Mech3D Body Studio

Open **index.html** in a current desktop browser with WebGL 2 enabled. Body Studio includes its model, font, shaders, and pose detector. It works offline. The supplied Mech3D V10 application remains available under **Image to 3D**. Its optional neural depth tools may need an internet connection.

## Start a figure

1. Choose a preset under **Shape**. Drag the sliders or enter numbers. Scroll down to adjust shoulders, chest, waist, hips, legs, arms and head size. Height is standing stature in centimeters. Regional percentages adjust the underlying mesh. They are not circumference measurements.
2. Choose one of five poses below the figure. Use **Pose** for individual joint angles and **Surface** for color and finish. Drag to orbit, Shift-drag to pan, and scroll or pinch to zoom. Double-click to recenter.
3. For a reference, choose **Fit from photo** or drop an image onto the viewport. Use one front-facing standing adult with the full head and both feet visible. Keep the arms clear of the torso. Review the landmark overlay and enter the person's height. The default retains the selected body frame. You can choose an estimated frame in the dialog.
4. Select **Export**. To keep editing in Body Studio, save JSON. Reload it with **Load body settings** under Shape or drop it onto the viewport.

A single image gives an approximate pose and silhouette. Occlusion, viewing angle, loose clothing and foreshortening can change the result. The mesh does not copy the person's identity, hair, clothes or texture. Use manual controls to refine it. The camera guide shows standing stature even when the figure bends.

## Formats

| File | Contents |
| --- | --- |
| GLB · Color model | Static posed mesh, Y up, meters, sculpt color |
| GLB · Rigged body | Same figure with a 16-bone skeleton and up to four weights per vertex. The current pose becomes the bind pose. Use T-pose for a conventional starting point. |
| OBJ | Static Y-up mesh with normals. One unit equals one meter. |
| STL | Binary Z-up geometry in millimeters. Check the scale and supports in your slicer. |
| JSON | Editable parameters and fitted limb directions. No source photo. |

The rig groups hands and feet as single units. Extreme poses can cause intersections. The eyes are separate closed surfaces. Check intersections and merge shells as needed before fabrication. The figure is for creative use and approximate visualization.

**examples/Athletic.glb** and **examples/Athletic.json** contain the default rig and its settings.

## Rebuild

The standalone file is ready to use. To edit and rebuild it, install Node.js 20 or newer and Python 3.10 or newer. Run these commands from the project folder on Linux or macOS.

```sh
cd source
npm ci
python3 build.py
```

The build writes **index.html** in the project root. Keep the original **mech3d-main/index.html** in its subfolder. The build embeds it for Image to 3D.

- **geometry.js** blends 18 adult reference shapes, applies region-based offsets, poses joints with dual quaternions, and smooths the mesh using Catmull-Clark subdivision.
- **body.gz** stores the quad mesh, quantized morphs, joint locations, skinning influences and baked occlusion. **body.json** records the counts and joint order.
- **photo.js** uses MediaPipe Pose Landmarker Lite for landmarks and segmentation. It estimates limb directions and relative body measurements locally.
- **view.js** handles Three.js rendering, camera and studio lighting. **app.js**, **studio.html** and **studio.css** implement the interface. **export.js** handles downloads and rigging.
- **LICENSES.txt** contains third-party credits and licenses, including MakeHuman CC0 geometry, Three.js, Inter, Lucide and MediaPipe.
