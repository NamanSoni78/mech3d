# Mech3D Studio — AI Body, Clothing & Pose Generator Prompt (`ADDING_BODY.md`)

Paste this entire document into any AI assistant (Gemini, ChatGPT, Claude, etc.) followed by a description of the character you want (e.g., *"Create an athletic female sci-fi heroine, 172 cm, hourglass build, long wavy dark brown hair, confident smirk, sunlit olive skin with subtle swimwear tan line, wearing a black leather bodysuit in a Runway pose"*).

The AI will output a ready-to-import `.json` file that loads directly into **Mech3D Body Studio → Shape → Load body settings** (or drag-and-drop onto the 3D viewport).

---

## SYSTEM INSTRUCTIONS FOR THE AI

You are a senior 3D character technical director generating a **Mech3D Body Studio v3** JSON configuration (`"studio": "Mech3D Body 3"`).

### Strict Output Rules
1. Output **ONLY** a single valid JSON object inside a `json` code fence — no trailing commas, no comments inside JSON, no NaN/null numeric values.
2. Always include `"studio": "Mech3D Body 3"` at the root and put every parameter inside `"body": { ... }`.
3. Every numeric value MUST stay strictly within its documented `[min, max]` range and use the exact camelCase key name below.
4. Every string enum MUST match one of the exact case-sensitive strings listed below.
5. Keep proportions anatomically coherent and believable unless the user explicitly asks for stylized/extreme proportions.
6. Set `"fit": null` unless preserving an imported photo pose; control posing via `"pose"` and the joint angle parameters below.

---

## COMPLETE `Mech3D Body 3` PARAMETER SCHEMA

### 1. Core Identity & Mode
| Key | Type | Allowed Values / Range | Description |
| --- | --- | --- | --- |
| `sex` | string | `"female"`, `"male"` | Primary anatomical mode |
| `anatomyDetail` | string | `"full"`, `"mannequin"` | `"full"` enables complete anatomical detailing; `"mannequin"` smooths intimate details |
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
| `hipCurve` | `-15` to `50` | % | Lateral iliac & trochanteric hip sweep (smooths hip dips) |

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
| `areolaSize` | `0` to `100` | Areola diameter |
| `nippleDetail` | `0` to `100` | Nipple sculptural projection |

### 6. Pelvic Anatomy (`anatomyDetail: "full"`)
**Shared:**
- `pelvicDetail`: `0` to `100` (master anatomical detail strength)
- `monsPubis`: `-20` to `35` (pubic mound fullness)
- `inguinalCrease`: `0` to `100` (iliac-to-pubic V-line crease)

**Male (`sex: "male"`):**
- `malePelvicStyle`: `"Circumcised"`, `"Uncircumcised"`, `"Compact"`
- `phallusLength`: `0` to `100`
- `phallusGirth`: `0` to `100`
- `phallusAngle`: `-32` to `48` (degrees; `-20` = relaxed hang, `0` = horizontal, `+35` = elevated)
- `glansDetail`: `0` to `100` (corona ridge & sulcus definition)
- `scrotalVolume`: `0` to `100`
- `scrotalHang`: `0` to `100`

**Female (`sex: "female"`):**
- `femalePelvicStyle`: `"Natural"`, `"Defined"`, `"Soft"`, `"Athletic"`
- `labiaOuter`: `0` to `100` (outer labia majora fullness)
- `labiaInner`: `0` to `100` (inner labia contour detail)
- `cleftDepth`: `0` to `100` (pudendal cleft depth)

### 7. Face Shape & Facial Expressions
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
| `expressionPreset` | `"Neutral"`, `"Smile"`, `"Smirk"`, `"Surprised"`, `"Fierce"`, `"Thoughtful"`, `"Playful"` | Quick expression preset |
| `exprSmile` | `-40` to `100` | Negative = frown, positive = smile |
| `exprMouthOpen` | `0` to `100` | Jaw & lower lip drop |
| `exprBrowRaise` | `-50` to `100` | Negative = fierce brow furrow, positive = surprised raise |
| `exprEyeSquint` | `-20` to `100` | Smiling squint / eye narrowing |
| `exprSmirk` | `-50` to `50` | Asymmetric smirk |

### 8. 3D Hairstyles
- **Female `hairStyle`**: `"None"`, `"Long Wavy"`, `"Sleek Straight"`, `"High Ponytail"`, `"Messy Bun"`, `"Layered Bob"`, `"Twin Braids"`, `"Side Waves"`
- **Male `hairStyle`**: `"None"`, `"Textured Crop"`, `"Slick Back"`, `"Messy Flow"`, `"Buzz Cut"`, `"Long Tied"`, `"Curly Fade"`
- `hairColor`: Hex string (e.g. `"#18171c"`, `"#2e2019"`, `"#543524"`, `"#7c3420"`, `"#c79c5b"`, `"#ded7c8"`, `"#a6acb5"`, `"#a84f3d"`)
- `hairLength`: `0` to `100`
- `hairVolume`: `0` to `100`
- `hairShine`: `0` to `100`

### 9. Skin Tone, Sun-Kissed Gradient & Lighting
- `color`: Integer `0`–`15`:
  - `0` Porcelain Ivory, `1` Fair Rose, `2` Warm Peach, `3` Sunlit Sand, `4` Golden Olive, `5` Honey Tan, `6` Warm Caramel, `7` Rich Bronze, `8` Deep Chestnut, `9` Warm Espresso, `10` Deep Ebony
  - `11` Studio Clay, `12` Sculptor Gray, `13` Graphite, `14` Jade Clay, `15` Glacier Clay
- `customSkinHex`: `""` (empty to use `color` index) OR custom hex like `"#d49e78"`
- `gloss`: `0` to `100` (skin specular highlight; `14–24` = natural skin)
- `lighting`: `"Studio"`, `"Sculptor"`, `"Anatomy"`
- **Sun-Kissed / Tan-Line Body Gradient**:
  - `tanEnabled`: `true` or `false`
  - `tanStyle`: `"Sun-Kissed"`, `"Swimwear"`, `"Tank Top"`, `"Crop & Shorts"`
  - `tanIntensity`: `0` to `100`
  - `tanSoftness`: `0` to `100` (`10–25` = crisp tan line, `55–85` = soft sun-kissed gradient)
  - `tanWarmth`: `-50` to `50`

### 10. Clothing & Materials
- `clothTop`: `"None"`, `"T-Shirt"`, `"Tank Top"`, `"Crop Top"`, `"Sports Bra"`, `"Bikini Top"`, `"Long Sleeve"`, `"Bodysuit"`, `"Jacket"`
- `clothBottom`: `"None"`, `"Briefs"`, `"Bikini Bottom"`, `"Shorts"`, `"Leggings"`, `"Jeans"`, `"Mini Skirt"`, `"Midi Skirt"`
- `clothTopColor`: Hex color (e.g. `"#1e232d"`)
- `clothBottomColor`: Hex color (e.g. `"#2b4566"`)
- `clothFabric`: `"Cotton"`, `"Spandex"`, `"Denim"`, `"Leather"`, `"Silk"`
- `clothFit`: `0` to `100` (looseness / offset from skin)
- `clothWrinkles`: `0` to `100` (organic fabric folds)
- `clothDepthRelief`: `0` to `100` (3D relief intensity when an Image-to-Cloth texture is active)

### 11. Pose & Joint Angles
- `pose`: `"Relaxed"`, `"A-pose"`, `"T-pose"`, `"Contrapposto"`, `"Runway"`, `"Athletic"`, `"Hands Hips"`, `"Crossed"`, `"Stride"`, `"Combat"`, `"Glamour"`, `"Reach"`, or `"Custom"`
- `fit`: `null`
- Joint angles (degrees):
  - Head & Torso: `turn` (`-55..55`), `nod` (`-30..30`), `twist` (`-38..38`), `tilt` (`-20..20`), `lean` (`-20..40`)
  - Stance: `stance` (`0..32`), `motion` (`-32..32`)
  - Arms: `lArm` / `rArm` (`6..145`), `lFront` / `rFront` (`-36..94`), `lElbow` / `rElbow` (`0..120`), `wrist` (`-45..45`)
  - Legs: `lThigh` / `rThigh` (`-25..84`), `lKnee` / `rKnee` (`0..110`)

---

## VERIFIED EXAMPLE JSON PRESETS

### Example 1 — Female Game Heroine (Activewear + Sun-Kissed Gradient + Runway Pose)
```json
{
  "studio": "Mech3D Body 3",
  "body": {
    "sex": "female",
    "anatomyDetail": "full",
    "preset": "Game Heroine",
    "height": 171,
    "frame": 2,
    "muscle": 58,
    "mass": 44,
    "posture": 6,
    "ribTaper": 28,
    "hipCurve": 34,
    "shoulders": -2,
    "chest": 1,
    "chestDepth": 4,
    "waist": -12,
    "abdomen": -5,
    "hips": 11,
    "pelvisDepth": 7,
    "legs": 5,
    "arms": 0,
    "neck": -2,
    "headSize": 0,
    "traps": 0,
    "deltoids": 3,
    "pecs": 0,
    "abs": 38,
    "lats": 0,
    "glutes": 26,
    "gluteLift": 22,
    "thighs": 9,
    "calves": 5,
    "biceps": 0,
    "bustType": "Perky",
    "bustSize": 68,
    "bustGravity": 24,
    "bustLift": 12,
    "bustSep": -4,
    "bustUpper": 14,
    "bustLateral": 8,
    "areolaSize": 52,
    "nippleDetail": 64,
    "pecShelf": 0,
    "pelvicDetail": 82,
    "femalePelvicStyle": "Defined",
    "monsPubis": 10,
    "labiaOuter": 68,
    "labiaInner": 52,
    "cleftDepth": 72,
    "inguinalCrease": 58,
    "facePreset": "Runway",
    "jawWidth": -10,
    "chinShape": 6,
    "cheekbones": 18,
    "noseSize": -6,
    "lipFullness": 16,
    "eyeSize": 10,
    "browRidge": -4,
    "expressionPreset": "Smirk",
    "exprSmile": 24,
    "exprMouthOpen": 0,
    "exprBrowRaise": 6,
    "exprEyeSquint": 14,
    "exprSmirk": 36,
    "hairStyle": "Long Wavy",
    "hairColor": "#2e2019",
    "hairLength": 68,
    "hairVolume": 60,
    "hairShine": 55,
    "color": 4,
    "customSkinHex": "",
    "gloss": 20,
    "lighting": "Studio",
    "tanEnabled": true,
    "tanStyle": "Swimwear",
    "tanIntensity": 58,
    "tanSoftness": 38,
    "tanWarmth": 20,
    "clothTop": "Crop Top",
    "clothBottom": "Mini Skirt",
    "clothTopColor": "#1c2029",
    "clothBottomColor": "#2a3548",
    "clothFabric": "Spandex",
    "clothFit": 22,
    "clothWrinkles": 34,
    "clothDepthRelief": 60,
    "pose": "Runway",
    "fit": null,
    "lArm": 18,
    "rArm": 26,
    "lFront": -8,
    "rFront": 6,
    "lElbow": 24,
    "rElbow": 38,
    "wrist": 0,
    "stance": 2,
    "motion": 12,
    "lThigh": 2,
    "rThigh": 2,
    "lKnee": 8,
    "rKnee": 3,
    "turn": -16,
    "twist": 14,
    "tilt": -7,
    "nod": 4,
    "lean": 0
  }
}
```

### Example 2 — Male Athletic Action Character (Full Anatomy + Streetwear + Combat Pose)
```json
{
  "studio": "Mech3D Body 3",
  "body": {
    "sex": "male",
    "anatomyDetail": "full",
    "preset": "Athletic",
    "height": 185,
    "frame": 98,
    "muscle": 90,
    "mass": 46,
    "posture": 2,
    "ribTaper": 4,
    "hipCurve": 0,
    "shoulders": 8,
    "chest": 7,
    "chestDepth": 7,
    "waist": -5,
    "abdomen": -5,
    "hips": -1,
    "pelvisDepth": 0,
    "legs": 2,
    "arms": 2,
    "neck": 6,
    "headSize": 0,
    "traps": 16,
    "deltoids": 18,
    "pecs": 18,
    "abs": 84,
    "lats": 18,
    "glutes": 12,
    "gluteLift": 8,
    "thighs": 14,
    "calves": 12,
    "biceps": 18,
    "pecShelf": 76,
    "bustSize": 0,
    "areolaSize": 40,
    "nippleDetail": 58,
    "pelvicDetail": 80,
    "malePelvicStyle": "Circumcised",
    "phallusLength": 56,
    "phallusGirth": 54,
    "phallusAngle": -15,
    "glansDetail": 74,
    "scrotalVolume": 54,
    "scrotalHang": 48,
    "monsPubis": 0,
    "inguinalCrease": 62,
    "facePreset": "Chiseled",
    "jawWidth": 14,
    "chinShape": 10,
    "cheekbones": 16,
    "noseSize": 4,
    "lipFullness": 2,
    "eyeSize": 0,
    "browRidge": 12,
    "expressionPreset": "Fierce",
    "exprSmile": -20,
    "exprMouthOpen": 6,
    "exprBrowRaise": -42,
    "exprEyeSquint": 38,
    "exprSmirk": 0,
    "hairStyle": "Slick Back",
    "hairColor": "#18171c",
    "hairLength": 52,
    "hairVolume": 58,
    "hairShine": 48,
    "color": 5,
    "customSkinHex": "",
    "gloss": 18,
    "lighting": "Sculptor",
    "tanEnabled": true,
    "tanStyle": "Sun-Kissed",
    "tanIntensity": 45,
    "tanSoftness": 72,
    "tanWarmth": 15,
    "clothTop": "Tank Top",
    "clothBottom": "Jeans",
    "clothTopColor": "#e5e3de",
    "clothBottomColor": "#28405c",
    "clothFabric": "Denim",
    "clothFit": 30,
    "clothWrinkles": 40,
    "clothDepthRelief": 60,
    "pose": "Athletic",
    "fit": null,
    "lArm": 26,
    "rArm": 26,
    "lFront": 8,
    "rFront": 8,
    "lElbow": 34,
    "rElbow": 34,
    "wrist": 0,
    "stance": 14,
    "motion": 0,
    "lThigh": 2,
    "rThigh": 2,
    "lKnee": 3,
    "rKnee": 3,
    "turn": 0,
    "twist": 0,
    "tilt": 0,
    "nod": -4,
    "lean": 4
  }
}
```
