# Mech3D Studio • Character and wardrobe prompt

Copy this guide into your assistant and append a character brief. Save its JSON response as a UTF-8 .json file. In Body Studio open Shape, scroll to Load body settings or drop the file onto the viewport. For photos, load the settings first and attach the images separately. The Examples folder contains ready-to-load files.

## Prompt for the assistant

Design a clothed adult game character for Mech3D. Use the brief as the source of identity, costume, gesture and mood. If a reference is missing, choose a believable value without claiming to have measured it. Use the directions below to make a reproducible first fitting.

### Deliverables

1. Return one valid JSON file. If chat is the only output, return the raw object with no Markdown or comments. Set the root `studio` to `Mech3D Body 3` and put the settings in `body`. Use JSON numbers, literal booleans and six-digit hex colors. Omit fields you intend to inherit. Use the exact spelling and case here.
2. For a dress or an image-based outfit, supply a separate image brief or actual image files if requested and available. Keep delivery notes and image prompts outside the JSON. Never insert image paths or invented texture keys. Mention which projection target to select.
3. Set `anatomyDetail` to `mannequin` and choose both garments for a complete outfit. Use `fit: null` for all manual poses. Never fabricate landmark vectors. Only preserve a fit object when it comes from the user's own exported settings.
4. Start from a compatible body preset. Female presets are Game Heroine, Classic, Hourglass, Athletic and Curvy. Male presets are Classic, Athletic, Lean and Broad. A named preset supplies starting values. Specific numeric overrides take priority, including zeros. A partial file starts from defaults rather than the last character in the editor.
5. Keep a named pose or expression when using its values unchanged. For a variation, inherit the named preset and include only the overrides. For a completely specified manual pose use Custom with every desired joint angle. A pose changes the model, while camera framing remains a viewport choice.

### Creative direction when the brief leaves room

Start with a moment, not a list of sliders. What has the character been doing for the last hour? What have they chosen to wear for it? Pick one readable silhouette, one material contrast and one small expression cue. Preserve specified features. Invent only in the gaps. Do not infer personality, occupation or athletic ability from a face or body shape.

- **Field recordist, listening for a second take:** a boxy rust jacket against dark jeans, a small head turn, gaze slightly ahead of the turn. See `Examples/Field-recordist.json`. For a warmer afternoon change the outer layer to a T-Shirt; preserve face values and palette so the character stays recognizable.
- **Dance coach, between demonstrations:** a loose pale shirt, dark Bermuda shorts and a weight shift. A small smile with relaxed eyes reads differently from a performance grin. See `Examples/Dance-coach.json`.
- **For variants:** keep a master identity JSON. Change wardrobe and gesture in separate copies. Compare front, side and back at the same camera distance, then shrink to game-camera scale. If the only difference is lost at that size, change the cut rather than increasing every detail slider. For animation, test the neutral rig before committing to a posed export.

### Sculpt controls for both body bases

These are signed slider values from **-20 to 20**, not centimetres. Start with a 3–6 point change and inspect again. Omission inherits defaults; zero is an explicit override.

| Keys | What to check |
| --- | --- |
| `clavicle`, `obliques` | Collarbone relief and side waist fullness. Check the shoulder transition and the profile above the waistband. |
| `forearm`, `wristWidth` | Adjust volume separately from the joint. Check a bent arm and sleeve cuff. |
| `quadSweep`, `kneeForm` | Outer thigh contour and kneecap relief. Compare a straight leg with a softly bent one. |
| `calfPeak`, `ankleWidth` | Calf prominence and ankle taper. Check from behind as well as in profile. |
| `faceLength`, `cheekVolume` | Lower face length and cheek fullness. Check the jaw at three-quarter view. |
| `noseLength`, `mouthWidth`, `browHeight` | Set length independently of nose size, width independently of lip fullness, and brow position before expression. |

`lipColor` takes a six-digit hex tint such as `"#984e41"` or `""` for automatic color. Check it under neutral lighting.

### Image → editable game character: instructions for the AI

Use `Examples/Trail-guide.json` as a complete neutral rig starting point. With references, separate **visible**, **estimated**, and **unknown** decisions in your working notes. Output only the settings object unless notes were requested. Never treat a coat silhouette as a measurement of the body inside it.

| Evidence | Apply | Keep unchanged or verify |
| --- | --- | --- |
| Front only | Set `height` from supplied cm; match `shoulders`, `waist`, `hips` in that order. | Keep profile values from the master JSON; don't derive torso depth from width. |
| Front + profile | Select **2 Sides** in Image to Human. Stand straight, move the near arm out of the torso outline. Compare the profile readout before applying. | `chestDepth` affects the rib cage, `abdomen` the midsection, `lowerAbdomen` the lower curve. Move one by 2–4 steps then inspect the side. Don't compensate for thick fabric by changing all three. |
| Two profiles disagree | Check camera height, scale and arm occlusion. Retry with just the cleaner side in 2 Sides. | Disagreements over 4% of estimated stature skip that depth measurement. Top and neural cues can still shift the result. |
| Portrait | Use flat diffuse light. The fitter trims extreme cheek/forehead samples but does not remove colored lighting. | Compare `customSkinHex` in Studio before changing `undertone`. Use `skinFlush` for localized warmth, not a global color fix. |
| Loose jacket or denim | Start `clothFit` 40–55, `clothWeight` 65–80, `clothWrinkles` 25–40. | Check bent elbows and knees; reduce wrinkles when the photo already includes deep shadows. |

**Recovery:** An unclear profile is ignored. Try a high-contrast uninterrupted torso outline with head and shoes in frame. If the front fails, replace it before applying; a valid portrait can still apply **only the face**. Use Undo after an unwanted fit. Keep **Anatomy basis → Keep current** for a chosen base. Export the fitted JSON, merge only the desired overrides into its `body` object and reload the full file, not the patch. For rigging switch to manual A-pose and `fit: null`. Reattach images after loading JSON.

### Reference-first workflow

1. Load the character settings, then use **Image to Human → Add portrait**. A single front-facing adult portrait in diffuse light works without a full-body shot. Keep both eyes and jaw visible. Prefer a face wider than 170 pixels for iris sampling. If detection fails, try a closer, straighter crop rather than upscaling a distant face.
2. The local detector uses 478 landmarks to estimate proportions, not to build a scanned head. Leave **Expression** off for identity fitting. Inspect the eyes, jaw and sampled skin and lip tints before styling hair. Use a profile to guide manual correction of depth. Never invent a `Photo` measurement or embed a photograph in JSON.
3. For an outfit, add a standing front view. Choose **Estimate colors & cut only** for a clean base or **Estimate outfit + project** to retain visible patterns. The estimator compares colors along the limbs and gaps in the silhouette. Crossed legs, matching skin and fabric tones or shadows can mislead it. Override the cut when needed. If fingers or hair appear on fabric, switch to isolated clothing images below.
4. Save settings separately from reference images. Round-trip the GLB in your target renderer and inspect seams, cuffs and the back. A projected image supplies color, not modeled buttons, pockets or hidden layers.

### Fitting order

Set height, frame and mass first. Balance shoulder and pelvis breadth in a front view. In profile adjust chest depth, abdomen and pelvic depth independently. Use waistHeight with waist, and gluteLift with glutes. A higher waist, a stronger back or a raised hip contour should rarely require increasing total mass. Use the rear view to judge shoulder blades and upper hip transitions. Recheck the side silhouette in a relaxed stance before committing to a dynamic pose.

Choose a face preset, then vary two or three recognizable features. Set the expression after the identity. Confirm that eyelids follow the intended mood, the gaze has a target, and a smile still reads in three-quarter view. For a subtle expression reduce mouth and brow motion together. Select a hair style whose outline still works at thumbnail size. Inspect the nape, ears and the shoulder nearest the turned head.

Set the skin swatch under Studio lighting. Start with a moderate gloss and subtle variation. Tan masks approximate fixed garment patterns. They do not read arbitrary uploaded fabric boundaries. Compare a neutral front view and the final camera angle. Save a PNG for the viewport look and a GLB for geometry and editable materials. The procedural shaders do not transfer unchanged to other renderers.

## Garment image specification

**Four separate images are the recommended starting set for a dress.** Choose six when the shoulder panels, collar or underside of a flared hem have distinct details. Keep one garment, one colorway and one seam layout throughout. The app projects images onto a chosen clothing mesh. Select the garment silhouette before projecting.

| Count | Direct clothing import filenames | Use |
| --- | --- | --- |
| 1 | front.png | Fast concept. The rear mirrors the front, including any lettering. |
| 2 | front.png, back.png | Separate front and back closures or graphics. |
| 4 | Add left.png and right.png | Side seams, stripes, pockets and sleeve designs. |
| 6 | Add top.png and bottom.png | Shoulder panels and downward-facing sections of the hem. |

For a clothing upload choose Surface → Clothes → Apply to. Select **Top** or **Bottom** for one isolated piece, **Outfit** for a complete isolated dress or coordinated set, or **Full body** for a complete head-to-foot image of a clothed person. Select all files for one set together with Add photos. A new set replaces the previous projection. To change a target, select it and reload the files. Use an isolated outfit to avoid printing hair, arms or scenery onto fabric.

For **Image to Human**, use the person wearing the outfit and the slots shown on screen. The two-image choice here is **front and profile**. Four adds back and the opposite profile. Six adds top and bottom. Enter known standing height, use a relaxed A-pose, show both feet, and keep the camera level for the four horizontal views. Choose a clothing transfer option before running depth. The front view drives pose. Side profiles refine thickness and posture. Overhead aspect can inform chest depth. Bottom imagery supplies clothing projection where visible. These are estimates and cannot recover hidden geometry.

### Reusable image-generation brief

Produce a coordinated catalog turnaround of [garment name], [cut and sleeve shape], [material], [exact base color], [trim], [seam and closure locations], [print dimensions relative to the torso]. Render one separate PNG per listed direction. Maintain the same size, hem height, collar width, pattern scale and closures across views. Use a stationary garment on an invisible form, diffuse white lighting and a plain contrasting background or clean transparent alpha. Use a long lens or orthographic view. Leave five to ten percent margin. Aim for 1600 to 2000 pixels along the long edge. Keep all edges visible, with sleeves separated from the waist. Exclude people, hangers, overlaid view labels, cast shadows, collages and watermarks. Match the left and right side seams to the front and rear. Use wearer-relative left and right. Look straight down for top.png and directly up at the garment hem for bottom.png. Do not invent an underside if there is no reference.

### Dress construction and verification

- For a day dress pair V-Neck with Midi Skirt. For a long column dress pair Tank Top with Maxi Skirt, low flare and a small negative hem adjustment. For a skater silhouette pair Long Sleeve with Pleated Skirt. Match both base colors and use a common fabric. These are coordinated top and skirt meshes with a waist join.
- Begin with Texture Only. Orbit through front, both profiles, back and a raised angle. Place any emblem near the middle of its panel. Check hem and waistband alignment before trying depth. If side graphics break at a seam, recrop all panels consistently or simplify the design near the edge.
- The full Body Studio build includes Depth Anything V3 Small for offline use. The other neural options need network access. Try relief between 15 and 35 for woven fabric. Increase gradually for padded seams. If the texture looks inflated, reduce relief and wrinkles before changing the body. The projection uses a 1024-pixel tile per direction. A larger source does not create a scanned 4K skin map.
- Test standing and the target pose. Long skirts and hair can intersect limbs in extreme poses. Prefer a shorter hem or wider skirt where needed. Keep the named PNGs beside the JSON for repeatability. GLB embeds the active projected texture. JSON preserves the control settings.

## Settings reference

### 1. Core Identity & Mode
| Key | Type | Allowed Values / Range | Description |
| --- | --- | --- | --- |
| `sex` | string | `"female"`, `"male"` | Primary anatomical mode |
| `anatomyDetail` | string | `"mannequin"` | Use this mode for dressed characters |
| `preset` | string | `"Custom"` (or preset name) | Label shown in editor |

### 2. Build & Silhouette
| Key | Range | Unit | Description |
| --- | --- | --- | --- |
| `height` | `145` to `210` | cm | Standing height |
| `frame` | `0` to `100` | % | Skeletal frame (`0–15` = feminine, `80–100` = masculine) |
| `muscle` | `0` to `100` | % | Overall muscular tone & definition |
| `mass` | `0` to `100` | % | Body fat / soft-tissue mass |
| `posture` | `-20` to `25` | % | Lumbar lordosis & spinal S-curve |
| `ribTaper` | `-15` to `45` | % | Lower ribcage narrowing & waist cinch (great for realistic female hourglass) |
| `hipCurve` | `-15` to `50` | % | Lateral iliac & trochanteric hip sweep |
| `shoulderSlope` | -20 to 20 | % | Positive values lower the outer shoulder |
| `scapula` | 0 to 100 | % | Shoulder blade definition |
| `lumbar` | -20 to 20 | % | Forward shift of lower spine |
| `waistHeight` | -20 to 20 | % | Move waist shaping down or up |
| `costalArch` | -20 to 20 | slider | Lower rib contour; default 4 |
| `abdominalTone` | -20 to 20 | slider | Paired abdominal definition; default 4. Negative softens relief. |
| `lowerAbdomen` | -20 to 20 | % | Lower front contour independently of waist |
| `iliacWidth` | -20 to 20 | % | Upper hip breadth |

### 3. Proportions
| Key | Range | Description |
| --- | --- | --- |
| `shoulders` | `-16` to `16` | Shoulder breadth |
| `chest` | `-16` to `16` | Upper torso / ribcage width |
| `chestDepth` | `-18` to `18` | Front-to-back chest depth |
| `waist` | `-20` to `20` | Waist width (negative = cinched waist) |
| `abdomen` | `-20` to `20` | Lower belly fullness (negative = flat/taut) |
| `hips` | `-18` to `18` | Hip width |
| `pelvisDepth` | `-18` to `18` | Front-to-back pelvic depth |
| `legs` | `-15` to `15` | Leg length ratio |
| `arms` | `-15` to `15` | Arm length ratio |
| `neck` | `-16` to `16` | Neck thickness |
| `headSize` | `-12` to `12` | Head scale |

### 4. Musculature & Curves
| Key | Range | Description |
| --- | --- | --- |
| `traps` | `-15` to `30` | Clavicle prominence & trapezius slope |
| `deltoids` | `-15` to `30` | Shoulder deltoid cap |
| `pecs` | `-20` to `30` | Pectoral volume |
| `abs` | `0` to `100` | Rectus abdominis (6-pack) & linea alba definition |
| `lats` | `-15` to `30` | Back V-taper width |
| `glutes` | `-20` to `40` | Gluteus maximus volume & projection |
| `gluteLift` | `-20` to `35` | Upper-glute shelf lift & perkiness |
| `thighs` | `-20` to `32` | Quadriceps, hamstrings & thigh fullness |
| `calves` | `-20` to `30` | Gastrocnemius calf volume |
| `biceps` | `-20` to `30` | Upper arm & forearm fullness |

### 5. Bust & Chest Anatomy
| Key | Type / Range | Description |
| --- | --- | --- |
| `bustType` | `"Natural"`, `"Teardrop"`, `"Perky"`, `"Full"`, `"Athletic"` | Female breast contour preset |
| `bustSize` | `0` to `100` | Female breast volume (set `0` for male) |
| `bustGravity` | `0` to `100` | Natural teardrop lower-pole gravity hang |
| `bustLift` | `-30` to `30` | Firmness & vertical lift |
| `bustSep` | `-25` to `25` | Cleavage proximity (`negative` = closer cleavage, `positive` = wider separation) |
| `bustUpper` | `-20` to `30` | Upper-pole fullness |
| `bustLateral` | `-20` to `30` | Outer lateral fullness |
| `pecShelf` | `0` to `100` | Male lower pectoral shelf (set `0` for female) |
### 6. Face Shape & Facial Expressions
| Key | Type / Range | Description |
| --- | --- | --- |
| `facePreset` | `"Classic"`, `"Runway"`, `"Soft"`, `"Chiseled"`, `"Heroic"` | Face identity preset |
| `jawWidth` | `-25` to `25` | Jawline width (`negative` = V-tapered) |
| `chinShape` | `-25` to `25` | Chin projection |
| `cheekbones` | `-25` to `25` | Zygomatic cheekbone prominence |
| `noseSize` | `-25` to `25` | Nose bridge & width |
| `lipFullness` | `-20` to `35` | Upper & lower lip fullness |
| `eyeSize` | `-20` to `25` | Eye openness / size |
| `browRidge` | `-20` to `25` | Brow bone prominence |
| `expressionPreset` | `"Neutral"`, `"Smile"`, `"Smirk"`, `"Surprised"`, `"Fierce"`, `"Thoughtful"`, `"Playful"`, `"Laugh"`, `"Doubt"`, `"Whistle"`, `"Concern"` | Quick expression preset |
| `exprSmile` | `-40` to `100` | Negative = frown, positive = smile |
| `exprMouthOpen` | `0` to `100` | Jaw & lower lip drop |
| `exprBrowRaise` | `-50` to `100` | Negative = fierce brow furrow, positive = surprised raise |
| `exprEyeSquint` | `-20` to `100` | Smiling squint / eye narrowing |
| `exprSmirk` | `-50` to `50` | Asymmetric smirk |
| `exprPucker` | 0 to 100 | Lip purse |
| `exprBrowTilt` | -100 to 100 | One-sided brow lift |
| `gazeX`, `gazeY` | -100 to 100 | Horizontal and vertical gaze |
| `eyeColor` | #RRGGBB | Iris tint |

### 7. 3D Hairstyles
- **Female `hairStyle`**: `"None"`, `"Long Wavy"`, `"Sleek Straight"`, `"High Ponytail"`, `"Messy Bun"`, `"Layered Bob"`, `"Twin Braids"`, `"Side Waves"`, `"French Bob"`, `"Butterfly Layers"`, `"Pixie Sweep"`, `"Low Chignon"`
- **Male `hairStyle`**: `"None"`, `"Textured Crop"`, `"Slick Back"`, `"Messy Flow"`, `"Buzz Cut"`, `"Long Tied"`, `"Curly Fade"`, `"Side Part"`, `"Curtains"`
- `hairColor`: Hex string (e.g. `"#18171c"`, `"#2e2019"`, `"#543524"`, `"#7c3420"`, `"#c79c5b"`, `"#ded7c8"`, `"#a6acb5"`, `"#a84f3d"`)
- `hairLength`: `0` to `100`
- `hairVolume`: `0` to `100`
- `hairShine`: `0` to `100`

### 8. Skin Tone, Sun-Kissed Gradient & Lighting
- `color`: Integer `0`–`23`:
  - `0` Porcelain Ivory, `1` Fair Rose, `2` Warm Peach, `3` Sunlit Sand, `4` Golden Olive, `5` Honey Tan, `6` Warm Caramel, `7` Rich Bronze, `8` Deep Chestnut, `9` Warm Espresso, `10` Deep Ebony
  - `11` Studio Clay, `12` Sculptor Gray, `13` Graphite, `14` Jade Clay, `15` Glacier Clay
  - 16 Rose beige, 17 Apricot, 18 Terracotta, 19 Mahogany, 20 Umber, 21 Cocoa, 22 Walnut, 23 Deep neutral
- `skinScatter`: 0–100 (55 default). Viewport light diffusion approximation, not opacity. `skinFlush`: 0–100 (48 default), cheek and nose warmth; also affects GLB vertex colors.
- `skinDetail`, `freckles`, `mottle` each accept 0 to 100. Freckles are easiest to see in a close-up with pore detail enabled.
- `undertone` ranges from -50 (cool) to 50 (warm).
- `customSkinHex`: `""` (empty to use `color` index) OR custom hex like `"#d49e78"`
- `gloss`: `0` to `100` (skin specular highlight; `14–24` = natural skin)
- `lighting`: `"Studio"`, `"Sculptor"`, `"Anatomy"`
- **Sun-Kissed / Tan-Line Body Gradient**:
  - `tanEnabled`: `true` or `false`
  - `tanStyle`: `"Sun-Kissed"`, `"Swimwear"`, `"Tank Top"`, `"Crop & Shorts"`
  - `tanIntensity`: `0` to `100`
  - `tanSoftness`: `0` to `100` (`10–25` = crisp tan line, `55–85` = soft sun-kissed gradient)
  - `tanWarmth`: `-50` to `50`

### 9. Clothing & Materials
- `clothTop`: `"None"`, `"T-Shirt"`, `"Tank Top"`, `"Crop Top"`, `"Sports Bra"`, `"Bikini Top"`, `"Long Sleeve"`, `"Bodysuit"`, `"Jacket"`, `"V-Neck"`
- `clothBottom`: `"None"`, `"Briefs"`, `"Bikini Bottom"`, `"Shorts"`, `"Leggings"`, `"Jeans"`, `"Mini Skirt"`, `"Midi Skirt"`, `"Bermuda"`, `"Pleated Skirt"`, `"Maxi Skirt"`
- `clothTopColor`: Hex color (e.g. `"#1e232d"`)
- `clothBottomColor`: Hex color (e.g. `"#2b4566"`)
- `clothFabric`: `"Cotton"`, `"Spandex"`, `"Denim"`, `"Leather"`, `"Silk"`
- `clothFit`: `0` to `100` (looseness / offset from skin)
- `clothWeight`: 0–100; heavier fabric suppresses short folds. Folds respond to manual elbow and knee bends in the editor, not after export.
- `clothWrinkles`: `0` to `100` (organic fabric folds)
- `clothTrim` controls binding and stitching from 0 to 100.
- `clothHem` changes bottom length from -20 to 20. Positive values lengthen the hem up to the ankle.
- `clothFlare` sets skirt spread from 0 to 100.
- `clothDepthRelief`: `0` to `100` (3D relief intensity when an Image-to-Cloth texture is active)

### 10. Pose & Joint Angles
- `pose`: `"Relaxed"`, `"A-pose"`, `"T-pose"`, `"Contrapposto"`, `"Runway"`, `"Athletic"`, `"Hands Hips"`, `"Crossed"`, `"Stride"`, `"Combat"`, `"Glamour"`, `"Reach"`, `"Pivot"`, `"Balance"`, `"Wave"`, `"Half squat"`, `"Sprint"`, `"Stretch"`, or `"Custom"`
- `fit`: `null`
- Joint angles (degrees):
  - Head & Torso: `turn` (`-55..55`), `nod` (`-30..30`), `twist` (`-38..38`), `tilt` (`-20..20`), `lean` (`-20..40`)
  - Stance: `stance` (`0..32`), `motion` (`-32..32`)
  - Arms: `lArm` / `rArm` (`6..145`), `lFront` / `rFront` (`-36..94`), `lElbow` / `rElbow` (`0..120`), `lRoll` / `rRoll` (-110 to 110), `wrist` (`-45..45`)
  - Legs: `lThigh` / `rThigh` (`-25..84`), `lKnee` / `rKnee` (`0..110`)

---


### Day dress

```json
{
  "studio": "Mech3D Body 3",
  "body": {
    "anatomyDetail": "mannequin",
    "fit": null,
    "sex": "female",
    "preset": "Classic",
    "height": 171,
    "waistHeight": 6,
    "lumbar": 5,
    "scapula": 44,
    "lowerAbdomen": 3,
    "iliacWidth": 2,
    "shoulderSlope": 4,
    "facePreset": "Soft",
    "expressionPreset": "Smile",
    "hairStyle": "Low Chignon",
    "hairColor": "#4e3327",
    "eyeColor": "#725239",
    "color": 17,
    "undertone": -6,
    "skinDetail": 83,
    "mottle": 38,
    "freckles": 22,
    "gloss": 17,
    "tanEnabled": true,
    "tanStyle": "Sun-Kissed",
    "tanIntensity": 23,
    "tanSoftness": 78,
    "tanWarmth": 5,
    "clothTop": "V-Neck",
    "clothBottom": "Midi Skirt",
    "clothFabric": "Cotton",
    "clothTopColor": "#487973",
    "clothBottomColor": "#487973",
    "clothFit": 28,
    "clothHem": 0,
    "clothFlare": 40,
    "clothTrim": 40,
    "clothWrinkles": 38,
    "clothDepthRelief": 22,
    "pose": "Contrapposto",
    "turn": 12
  }
}
```

### Commuter

```json
{
  "studio": "Mech3D Body 3",
  "body": {
    "anatomyDetail": "mannequin",
    "fit": null,
    "sex": "male",
    "preset": "Lean",
    "height": 181,
    "facePreset": "Chiseled",
    "expressionPreset": "Thoughtful",
    "gazeX": 14,
    "hairStyle": "Side Part",
    "hairColor": "#281a14",
    "color": 7,
    "skinDetail": 76,
    "clothTop": "Jacket",
    "clothBottom": "Jeans",
    "clothFabric": "Denim",
    "clothTopColor": "#444d54",
    "clothBottomColor": "#25354e",
    "clothFit": 48,
    "clothWrinkles": 40,
    "clothHem": 2,
    "clothTrim": 72,
    "pose": "Pivot",
    "turn": -19
  }
}
```

### Studio athlete

```json
{
  "studio": "Mech3D Body 3",
  "body": {
    "anatomyDetail": "mannequin",
    "fit": null,
    "sex": "female",
    "preset": "Athletic",
    "height": 168,
    "muscle": 74,
    "mass": 43,
    "shoulderSlope": -3,
    "scapula": 54,
    "facePreset": "Classic",
    "expressionPreset": "Smirk",
    "hairStyle": "High Ponytail",
    "color": 18,
    "clothTop": "T-Shirt",
    "clothBottom": "Leggings",
    "clothFabric": "Spandex",
    "clothTopColor": "#923f55",
    "clothBottomColor": "#293244",
    "pose": "Wave"
  }
}
```
