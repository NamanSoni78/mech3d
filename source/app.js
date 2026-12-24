import {
  createElement,
  PersonStanding,
  Images,
  Undo2,
  Redo2,
  CircleHelp,
  ScanLine,
  Download,
  ChevronDown,
  Box,
  Mouse,
  RotateCcw,
  SlidersHorizontal,
  Accessibility,
  Layers,
  Dices,
  X,
  Orbit,
  Hand,
  ZoomIn,
  ZoomOut,
  Scan,
  Grid3x3,
  Ruler,
  Rotate3d,
  Check,
  Upload,
} from 'lucide'
import { initModel, clamp, bytes } from './geometry.js'
import { viewport, colors, colorNames, EYE_COLORS } from './view.js'
import { photoDialog } from './photo.js'
import { save } from './export.js'
import { HAIR_STYLES_FEMALE, HAIR_STYLES_MALE, HAIR_COLORS } from './hair.js'
import {
  CLOTH_TOPS,
  CLOTH_BOTTOMS,
  CLOTH_FABRICS,
  CLOTH_OUTFIT_PRESETS,
  buildClothTextureAtlas,
  detectImageForegroundBounds,
} from './cloth.js'
import { estimateDepthMap } from './depth.js'

const $ = (id) => document.getElementById(id)
function icon(name) {
  return createElement([
    'svg',
    {
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    },
    {
      PersonStanding,
      Images,
      Undo2,
      Redo2,
      CircleHelp,
      ScanLine,
      Download,
      ChevronDown,
      Box,
      Mouse,
      RotateCcw,
      SlidersHorizontal,
      Accessibility,
      Layers,
      Dices,
      X,
      Orbit,
      Hand,
      ZoomIn,
      ZoomOut,
      Scan,
      Grid3x3,
      Ruler,
      Rotate3d,
      Check,
      Upload,
    }[name],
  ]).outerHTML
}
document.querySelectorAll('[data-icon]').forEach((el) => (el.outerHTML = icon(el.dataset.icon)))

const FACE_PRESETS = {
  Classic: { jawWidth: 0, chinShape: 0, cheekbones: 4, noseSize: 0, lipFullness: 6, eyeSize: 4, browRidge: 0 },
  Runway: { jawWidth: -10, chinShape: 6, cheekbones: 18, noseSize: -6, lipFullness: 16, eyeSize: 10, browRidge: -4 },
  Soft: { jawWidth: -14, chinShape: -8, cheekbones: 6, noseSize: -8, lipFullness: 14, eyeSize: 14, browRidge: -8 },
  Chiseled: { jawWidth: 14, chinShape: 10, cheekbones: 16, noseSize: 4, lipFullness: 2, eyeSize: 0, browRidge: 12 },
  Heroic: { jawWidth: 18, chinShape: 14, cheekbones: 12, noseSize: 8, lipFullness: 0, eyeSize: -2, browRidge: 16 },
}

function facialPose(exprSmile, exprMouthOpen, exprBrowRaise, exprEyeSquint, exprSmirk = 0, exprPucker = 0, exprBrowTilt = 0) {
  return { exprSmile, exprMouthOpen, exprBrowRaise, exprEyeSquint, exprSmirk, exprPucker, exprBrowTilt }
}

const EXPRESSION_PRESETS = {
  Neutral: facialPose(0, 0, 0, 0),
  Smile: facialPose(67, 15, 10, 12),
  Smirk: facialPose(26, 0, 5, 19, 46, 0, 52),
  Surprised: facialPose(0, 74, 88, -20, 0, 56),
  Fierce: facialPose(-30, 10, -50, 50),
  Thoughtful: facialPose(-8, 0, 10, 18, -10, 26, -43),
  Playful: facialPose(58, 17, 22, 27, 28, 0, 32),
  Laugh: facialPose(98, 58, 12, 64),
  Doubt: facialPose(-18, 0, -6, 22, 16, 17, 87),
  Whistle: facialPose(0, 21, 20, 12, 0, 97),
  Concern: facialPose(-40, 16, 36, 5, 0, 0, -22),
}

const malePresets = {
  Classic: {
    sex: 'male',
    height: 178,
    frame: 88,
    muscle: 58,
    mass: 48,
    shoulders: 2,
    waist: 0,
    hips: 0,
    chest: 2,
    chestDepth: 2,
    abdomen: 0,
    pelvisDepth: 0,
    ribTaper: 0,
    hipCurve: 0,
    legs: 0,
    traps: 6,
    deltoids: 6,
    pecs: 8,
    abs: 40,
    lats: 6,
    glutes: 4,
    gluteLift: 2,
    thighs: 4,
    calves: 4,
    biceps: 6,
    pecShelf: 44,
    bustSize: 0,
    areolaSize: 42,
    nippleDetail: 55,
    pelvicDetail: 78,
    malePelvicStyle: 'Circumcised',
    phallusLength: 52,
    phallusGirth: 52,
    phallusAngle: -16,
    glansDetail: 70,
    scrotalVolume: 52,
    scrotalHang: 50,
    monsPubis: 0,
    hairStyle: 'Textured Crop',
    hairColor: '#2e2019',
  },
  Athletic: {
    sex: 'male',
    height: 184,
    frame: 98,
    muscle: 90,
    mass: 44,
    shoulders: 7,
    waist: -5,
    hips: -1,
    chest: 6,
    chestDepth: 6,
    abdomen: -5,
    pelvisDepth: 0,
    ribTaper: 4,
    hipCurve: 0,
    legs: 2,
    traps: 14,
    deltoids: 16,
    pecs: 16,
    abs: 82,
    lats: 16,
    glutes: 10,
    gluteLift: 6,
    thighs: 12,
    calves: 12,
    biceps: 16,
    pecShelf: 74,
    bustSize: 0,
    areolaSize: 40,
    nippleDetail: 60,
    pelvicDetail: 80,
    malePelvicStyle: 'Circumcised',
    phallusLength: 56,
    phallusGirth: 54,
    phallusAngle: -14,
    glansDetail: 72,
    scrotalVolume: 54,
    scrotalHang: 48,
    monsPubis: 0,
    hairStyle: 'Slick Back',
    hairColor: '#2e2019',
  },
  Lean: {
    sex: 'male',
    height: 176,
    frame: 78,
    muscle: 62,
    mass: 28,
    shoulders: 0,
    waist: -6,
    hips: -2,
    chest: -2,
    chestDepth: -2,
    abdomen: -6,
    pelvisDepth: -2,
    ribTaper: 4,
    hipCurve: 0,
    legs: 4,
    traps: 4,
    deltoids: 5,
    pecs: 4,
    abs: 64,
    lats: 6,
    glutes: 2,
    gluteLift: 2,
    thighs: 0,
    calves: 4,
    biceps: 4,
    pecShelf: 36,
    bustSize: 0,
    areolaSize: 38,
    nippleDetail: 50,
    pelvicDetail: 75,
    malePelvicStyle: 'Uncircumcised',
    phallusLength: 52,
    phallusGirth: 48,
    phallusAngle: -18,
    glansDetail: 65,
    scrotalVolume: 48,
    scrotalHang: 52,
    monsPubis: 0,
    hairStyle: 'Messy Flow',
    hairColor: '#543524',
  },
  Broad: {
    sex: 'male',
    height: 182,
    frame: 94,
    muscle: 78,
    mass: 82,
    shoulders: 8,
    waist: 5,
    hips: 4,
    chest: 7,
    chestDepth: 8,
    abdomen: 6,
    pelvisDepth: 4,
    ribTaper: -4,
    hipCurve: 0,
    legs: 0,
    traps: 18,
    deltoids: 16,
    pecs: 14,
    abs: 30,
    lats: 14,
    glutes: 12,
    gluteLift: 4,
    thighs: 14,
    calves: 14,
    biceps: 18,
    pecShelf: 60,
    bustSize: 0,
    areolaSize: 44,
    nippleDetail: 55,
    pelvicDetail: 78,
    malePelvicStyle: 'Circumcised',
    phallusLength: 54,
    phallusGirth: 58,
    phallusAngle: -12,
    glansDetail: 70,
    scrotalVolume: 56,
    scrotalHang: 54,
    monsPubis: 4,
    hairStyle: 'Buzz Cut',
    hairColor: '#18171c',
  },
}

const femalePresets = {
  'Game Heroine': {
    sex: 'female',
    height: 170,
    frame: 2,
    muscle: 56,
    mass: 44,
    shoulders: 2,
    waist: -11,
    hips: 4,
    chest: 2,
    chestDepth: 3,
    abdomen: -3,
    pelvisDepth: 5,
    ribTaper: 20,
    hipCurve: 18,
    legs: 6,
    traps: 0,
    deltoids: 2,
    pecs: 0,
    abs: 28,
    lats: 0,
    glutes: 22,
    gluteLift: 18,
    thighs: 3,
    calves: 4,
    biceps: 0,
    bustType: 'Perky',
    bustSize: 66,
    bustGravity: 24,
    bustLift: 12,
    bustSep: -4,
    bustUpper: 12,
    bustLateral: 8,
    areolaSize: 52,
    nippleDetail: 65,
    pelvicDetail: 82,
    femalePelvicStyle: 'Defined',
    monsPubis: 10,
    labiaOuter: 68,
    labiaInner: 52,
    cleftDepth: 72,
    inguinalCrease: 58,
    hairStyle: 'Long Wavy',
    hairColor: '#2e2019',
    ...FACE_PRESETS.Runway,
  },
  Classic: {
    sex: 'female',
    height: 166,
    frame: 6,
    muscle: 46,
    mass: 44,
    shoulders: -2,
    waist: -5,
    hips: 5,
    chest: 0,
    chestDepth: 2,
    abdomen: -2,
    pelvisDepth: 4,
    ribTaper: 16,
    hipCurve: 20,
    legs: 2,
    traps: 0,
    deltoids: 0,
    pecs: 0,
    abs: 20,
    lats: 0,
    glutes: 14,
    gluteLift: 10,
    thighs: 5,
    calves: 2,
    biceps: 0,
    bustType: 'Natural',
    bustSize: 52,
    bustGravity: 38,
    bustLift: 4,
    bustSep: 0,
    bustUpper: 4,
    bustLateral: 6,
    areolaSize: 50,
    nippleDetail: 60,
    pelvicDetail: 78,
    femalePelvicStyle: 'Natural',
    monsPubis: 8,
    labiaOuter: 62,
    labiaInner: 46,
    cleftDepth: 66,
    inguinalCrease: 50,
    hairStyle: 'Layered Bob',
    hairColor: '#543524',
    ...FACE_PRESETS.Classic,
  },
  Hourglass: {
    sex: 'female',
    height: 168,
    frame: 0,
    muscle: 46,
    mass: 46,
    shoulders: 2,
    waist: -11,
    hips: 5,
    chest: 3,
    chestDepth: 4,
    abdomen: -2,
    pelvisDepth: 6,
    ribTaper: 18,
    hipCurve: 18,
    legs: 6,
    traps: 0,
    deltoids: 1,
    pecs: 0,
    abs: 14,
    lats: 0,
    glutes: 26,
    gluteLift: 20,
    thighs: 4,
    calves: 4,
    biceps: 0,
    bustType: 'Full',
    bustSize: 78,
    bustGravity: 36,
    bustLift: 8,
    bustSep: -6,
    bustUpper: 16,
    bustLateral: 14,
    areolaSize: 56,
    nippleDetail: 66,
    pelvicDetail: 82,
    femalePelvicStyle: 'Defined',
    monsPubis: 12,
    labiaOuter: 70,
    labiaInner: 54,
    cleftDepth: 72,
    inguinalCrease: 56,
    hairStyle: 'Side Waves',
    hairColor: '#c79c5b',
    ...FACE_PRESETS.Runway,
  },
  Athletic: {
    sex: 'female',
    height: 172,
    frame: 12,
    muscle: 80,
    mass: 38,
    shoulders: 2,
    waist: -8,
    hips: 4,
    chest: 2,
    chestDepth: 2,
    abdomen: -6,
    pelvisDepth: 3,
    ribTaper: 18,
    hipCurve: 18,
    legs: 5,
    traps: 4,
    deltoids: 8,
    pecs: 4,
    abs: 68,
    lats: 6,
    glutes: 20,
    gluteLift: 22,
    thighs: 11,
    calves: 10,
    biceps: 6,
    bustType: 'Athletic',
    bustSize: 44,
    bustGravity: 18,
    bustLift: 16,
    bustSep: 4,
    bustUpper: 6,
    bustLateral: 0,
    areolaSize: 46,
    nippleDetail: 58,
    pelvicDetail: 76,
    femalePelvicStyle: 'Athletic',
    monsPubis: 4,
    labiaOuter: 58,
    labiaInner: 42,
    cleftDepth: 62,
    inguinalCrease: 66,
    hairStyle: 'High Ponytail',
    hairColor: '#18171c',
    ...FACE_PRESETS.Classic,
  },
  Curvy: {
    sex: 'female',
    height: 165,
    frame: 2,
    muscle: 38,
    mass: 64,
    shoulders: 2,
    waist: -6,
    hips: 7,
    chest: 4,
    chestDepth: 5,
    abdomen: 2,
    pelvisDepth: 7,
    ribTaper: 14,
    hipCurve: 22,
    legs: 2,
    traps: 0,
    deltoids: 0,
    pecs: 0,
    abs: 6,
    lats: 0,
    glutes: 30,
    gluteLift: 14,
    thighs: 8,
    calves: 6,
    biceps: 2,
    bustType: 'Teardrop',
    bustSize: 86,
    bustGravity: 58,
    bustLift: -4,
    bustSep: 4,
    bustUpper: 10,
    bustLateral: 18,
    areolaSize: 60,
    nippleDetail: 64,
    pelvicDetail: 82,
    femalePelvicStyle: 'Natural',
    monsPubis: 16,
    labiaOuter: 74,
    labiaInner: 52,
    cleftDepth: 70,
    inguinalCrease: 44,
    hairStyle: 'Long Wavy',
    hairColor: '#7c3420',
    ...FACE_PRESETS.Soft,
  },
}

const poseBase = {
  lArm: 15,
  rArm: 15,
  lFront: -4,
  rFront: -4,
  lElbow: 14,
  rElbow: 14,
  wrist: 0,
  lRoll: 0, rRoll: 0,
  stance: 5,
  motion: 0,
  lThigh: 2,
  rThigh: 2,
  lKnee: 3,
  rKnee: 3,
  turn: 0,
  twist: 0,
  tilt: 0,
  nod: 0,
  lean: 0,
  fit: null,
}

const poses = {
  Relaxed: { turn: -6 },
  'A-pose': { lArm: 42, rArm: 42, lFront: 0, rFront: 0, lElbow: 5, rElbow: 5, stance: 7 },
  'T-pose': { lArm: 90, rArm: 90, lFront: 0, rFront: 0, lElbow: 0, rElbow: 0, stance: 2 },
  Contrapposto: { tilt: 6, twist: -8, turn: 10, lArm: 16, rArm: 22, lElbow: 22, rElbow: 10, stance: 6, lThigh: 8, lKnee: 14, rThigh: -2, rKnee: 2 },
  Runway: { tilt: -7, twist: 14, turn: -16, nod: 4, lArm: 18, rArm: 26, lFront: -8, rFront: 6, lElbow: 24, rElbow: 38, stance: 2, motion: 12, lKnee: 8 },
  Athletic: { lArm: 26, rArm: 26, lFront: 8, rFront: 8, lElbow: 34, rElbow: 34, stance: 14, lean: 4, nod: -4 },
  'Hands Hips': { lArm: 44, rArm: 44, lFront: -12, rFront: -12, lElbow: 88, rElbow: 88, stance: 9, tilt: 4, turn: -8 },
  Crossed: { lArm: 18, rArm: 18, lFront: 36, rFront: 32, lElbow: 92, rElbow: 86, stance: 7, twist: 8, turn: -10 },
  Stride: { lArm: 12, rArm: 12, motion: 24, lElbow: 18, rElbow: 26, turn: -9, stance: 2 },
  Combat: { lArm: 34, rArm: 28, lFront: 54, rFront: 38, lElbow: 78, rElbow: 94, stance: 16, motion: 18, twist: 22, turn: -20, lean: 10, lKnee: 24, rKnee: 18 },
  Glamour: { tilt: 8, twist: -18, turn: 22, nod: -6, lArm: 22, rArm: 48, lFront: -6, rFront: 14, lElbow: 26, rElbow: 74, stance: 4, lThigh: 12, lKnee: 18 },
  Pivot: { twist: 32, turn: 28, tilt: -4, stance: 11, lArm: 24, rArm: 14, lFront: 20, rFront: -20, lElbow: 32 },
  Balance: { lArm: 84, rArm: 74, tilt: -6, stance: 9, rThigh: 46, rKnee: 80, turn: -18 },
  Sprint: { lean: 18, nod: -10, twist: -13, lFront: 49, rFront: -33, lElbow: 61, rElbow: 82, rThigh: 54, lThigh: -18, lKnee: 62, rKnee: 46 },
  Stretch: { lArm: 145, rArm: 143, lElbow: 18, rElbow: 15, tilt: 10, stance: 13, nod: -12 },
  Wave: { rArm: 77, rElbow: 95, rRoll: -80, rFront: 6, tilt: -5, turn: -12, lArm: 13, lElbow: 16 },
  'Half squat': { stance: 20, lean: 24, lThigh: 43, rThigh: 43, lKnee: 72, rKnee: 72, lFront: 63, rFront: 63, nod: -12 },
  Reach: { lArm: 130, rArm: 24, tilt: 7, turn: 22, nod: -17, stance: 11, lElbow: 9 },
}

const poseDrawings = [
  'M9 8 6 17M15 8 18 17 M11 16 9 27M13 16 15 27',
  'M9 8 3 15M15 8 21 15 M11 16 8 27M13 16 16 27',
  'M1 8H23 M11 16 10 27M13 16 14 27',
  'M9 8 6 16M15 8 18 15 M11 16 10 27M13 16 16 22 15 27',
  'M9 8 6 16M15 8 19 13 16 16 M11 16 12 27M13 16 11 22 14 27',
  'M9 8 5 14 7 18M15 8 19 14 17 18 M11 16 7 27M13 16 17 27',
  'M9 8 5 12 9 16M15 8 19 12 15 16 M11 16 9 27M13 16 15 27',
  'M9 8 7 13 15 13M15 8 17 13 9 14 M11 16 9 27M13 16 15 27',
  'M9 8 7 13 3 16 M15 8 18 13 22 11M11 16 10 22 5 26 M13 16 18 21 20 27',
  'M9 8 6 12 11 10M15 8 19 11 14 9 M11 16 8 22 6 27M13 16 17 22 19 27',
  'M9 8 6 15M15 8 19 10 16 6 M11 16 10 27M13 16 16 22 13 27',
  'M9 8 4 14 8 16 M15 8 20 18 M10 16 7 27 M14 16 18 27',
  'M9 8 1 7 M15 8 23 9 M10 16 10 27 M14 16 19 19 14 22',
  'M9 8 6 13 2 10 M15 8 22 12 19 16 M10 16 5 19 10 26 M14 16 18 22 22 18',
  'M9 8 4 1 M15 8 20 1 M10 16 6 27 M14 16 18 27',
  'M9 8 5 17 M15 8 21 8 22 2 M10 16 8 27 M14 16 16 27',
  'M9 8 1 13 M15 8 23 13 M10 16 4 19 5 25 M14 16 20 19 19 25',
  'M9 8 4 16 M15 8 21 1 M11 16 6 27M13 16 18 27',
]

const defaults = {
  sex: 'male',
  anatomyDetail: 'mannequin',
  faceLength:0, noseLength:0, mouthWidth:0, browHeight:0, cheekVolume:0, lipColor:'',
  forearm:0, wristWidth:0, ankleWidth:0, calfPeak:5, quadSweep:4, kneeForm:5, clavicle:6, obliques:0,
  clothWeight:50,
  arms: 0,
  headSize: 0,
  neck: 0,
  posture: 0,
  chestDepth: 0,
  abdomen: 0,
  pelvisDepth: 0,
  ribTaper: 26,
  hipCurve: 32,
  traps: 0,
  deltoids: 0,
  pecs: 0,
  abs: 36,
  lats: 0,
  glutes: 24,
  gluteLift: 20,
  thighs: 8,
  calves: 4,
  biceps: 0,
  bustType: 'Perky',
  bustSize: 66,
  bustGravity: 24,
  bustLift: 12,
  bustSep: -4,
  bustUpper: 12,
  bustLateral: 8,
  areolaSize: 52,
  pecShelf: 0,
  nippleDetail: 65,
  pelvicDetail: 82,
  malePelvicStyle: 'Circumcised',
  phallusLength: 52,
  phallusGirth: 52,
  phallusAngle: -16,
  glansDetail: 70,
  scrotalVolume: 52,
  scrotalHang: 50,
  femalePelvicStyle: 'Defined',
  monsPubis: 10,
  labiaOuter: 68,
  labiaInner: 52,
  cleftDepth: 72,
  inguinalCrease: 58,
  facePreset: 'Runway',
  ...FACE_PRESETS.Runway,
  expressionPreset: 'Neutral',
  ...EXPRESSION_PRESETS.Neutral,
  gazeX: 0,
  gazeY: 0,
  hairStyle: 'Long Wavy',
  hairColor: '#2e2019',
  hairLength: 58,
  hairVolume: 55,
  hairShine: 50,
  ...malePresets.Athletic,
  ...poseBase,
  ...poses.Relaxed,
  preset: 'Athletic',
  pose: 'Relaxed',
  eyeColor: '#7a5c38',
  color: 2, // Warm Peach realistic skin
  customSkinHex: '',
  skinDetail: 78, skinScatter: 55, skinFlush: 48, costalArch: 4, abdominalTone: 4,
  freckles: 18, undertone: 0, mottle: 38,
  waistHeight: 0, lumbar: 0, shoulderSlope: 0, lowerAbdomen: 0, iliacWidth: 0, scapula: 35,
  gloss: 18,
  lighting: 'Studio',
  tanEnabled: false,
  tanStyle: 'Sun-Kissed',
  tanIntensity: 55,
  tanSoftness: 55,
  tanWarmth: 18,
  clothTop: 'T-Shirt',
  clothBottom: 'Jeans',
  clothTopColor: '#286665',
  clothBottomColor: '#354158',
  clothFabric: 'Cotton',
  clothFit: 28,
  clothWrinkles: 36,
  clothDepthRelief: 60,
  clothTrim: 45,
  clothHem: 0,
  clothFlare: 35,
}

let p = { ...defaults },
  tab = 'Shape',
  view,
  prior = [],
  later = [],
  pending = null,
  frame = 0,
  toastTimer,
  clothTarget = 'Top',
  clothDepthModel = 'none',
  clothStatusText = 'Upload a garment or outfit photo to project texture + 3D depth relief onto the model.'

const hist = () => {
  $('undo').disabled = !prior.length
  $('redo').disabled = !later.length
}
function render() {
  cancelAnimationFrame(frame)
  frame = 0
  view.update(p)
  document
    .querySelectorAll('[data-pose]')
    .forEach((b) => b.classList.toggle('active', b.dataset.pose === p.pose))
}
function refresh() {
  render()
  panel()
  hist()
}
function snapshot(){return {body:{...p},image:view.getClothImage(),status:clothStatusText}}
function remember() {
  prior.push(snapshot())
  // Keep no more than two older texture sets, even after many slider changes.
  const seen=new Set()
  for(let i=prior.length-1;i>=0;i--){
    if(prior[i].image)seen.add(prior[i].image)
    if(seen.size>2){prior.splice(0,i+1);break}
  }
  if (prior.length > 60) prior.shift()
  later = []
  hist()
}
function change(values) {
  pending = null
  remember()
  Object.assign(p, values)
  refresh()
}
function undo(from, to) {
  if (!from.length) return
  pending=null;clothRequest++
  to.push(snapshot())
  const past=from.pop()
  p=past.body;clothStatusText=past.status
  cancelAnimationFrame(frame);frame=0
  view.update(p,past.image,past.image!==view.getClothImage())
  panel();hist()
  document.querySelectorAll('[data-pose]').forEach(b=>b.classList.toggle('active',b.dataset.pose===p.pose))
}
function toast(s) {
  clearTimeout(toastTimer)
  $('toast').textContent = s
  $('toast').hidden = false
  toastTimer = setTimeout(() => ($('toast').hidden = true), 3200)
}

import thumbs from './previews.json'

function panel() {
  const el = $('controls')
  el.innerHTML = ''
  const add = (s) => el.insertAdjacentHTML('beforeend', s)
  const title = (s) => add('<h2>' + s + '</h2>')

  function pills(items, activeVal, onSelect) {
    const wrap = document.createElement('div')
    wrap.className = 'pills'
    items.forEach((item) => {
      const b = document.createElement('button')
      b.textContent = item
      if (item === activeVal) b.className = 'selected'
      b.onclick = () => onSelect(item)
      wrap.append(b)
    })
    el.append(wrap)
  }

  function slider(key, label, min = 0, max = 100, unit = '%') {
    const curVal = clamp(p[key] ?? 0,min,max)
    const row = document.createElement('div')
    row.className = 'slider'
    row.innerHTML = `<div class="row"><label for="${key}">${label}</label><div class="value"><input type="number" aria-label="${label} value" min="${min}" max="${max}" value="${curVal}"><span>${unit}</span></div></div><input type="range" min="${min}" max="${max}" value="${curVal}" id="${key}">`
    const [num, range] = row.querySelectorAll('input')
    function paint() {
      range.style.setProperty('--pct', (100 * (+range.value - min)) / (max - min) + '%')
    }
    const reset = document.createElement('button')
    reset.className = 'restoreValue'
    reset.textContent = '↺'
    reset.title = 'Reset ' + label
    reset.setAttribute('aria-label', reset.title)
    row.querySelector('.value').before(reset)
    const restore = () => {
      const base = p.sex === 'female' ? femalePresets['Game Heroine'] : malePresets.Athletic
      adjust(clamp(base?.[key] ?? defaults[key] ?? 0,min,max))
      pending = null
    }
    reset.onclick = restore
    range.ondblclick = restore
    paint()
    function adjust(val) {
      if (p[key] === val) return
      if (pending !== key) {
        remember()
        pending = key
      }
      p[key] = val
      if (key.startsWith('expr')) {
        p.expressionPreset = 'Custom'
        el.querySelector('#expressionPresets .selected')?.classList.remove('selected')
      }
      num.value = range.value = val
      paint()
      if (tab === 'Pose') p.pose = p.fit ? 'Photo' : 'Custom'
      if (tab === 'Shape' && !key.startsWith('expr') && !key.startsWith('gaze') && !key.startsWith('hair')) {
        p.preset = 'Custom'
        el.querySelector('.presets .active')?.classList.remove('active')
      }
      if (!frame) frame = requestAnimationFrame(render)
    }
    range.oninput = () => adjust(+range.value)
    range.onchange = () => (pending = null)
    num.onchange = () => {
      const val = num.value === '' ? p[key] : clamp(Math.round(+num.value), min, max)
      num.value = val
      adjust(val)
      pending = null
    }
    el.append(row)
  }
  const angle = (k, l, min, max) => slider(k, l, min, max, '°')

  if (tab === 'Shape') {
    add('<div class="jump"><button data-jump="Torso">Torso</button><button data-jump="Face shape">Face</button><button data-jump="Face expressions">Expression</button><button data-jump="Hairstyle">Hair</button></div>')
    title('Anatomy')
    add(
      `<div class="choices" id="sexSwitch"><button data-sex="male" class="${p.sex === 'male' ? 'selected' : ''}">Male</button><button data-sex="female" class="${p.sex === 'female' ? 'selected' : ''}">Female</button></div>`,
    )
    el.querySelectorAll('#sexSwitch button').forEach(
      (b) =>
        (b.onclick = () => {
          const nextSex = b.dataset.sex
          if (nextSex === p.sex) return
          const basePreset = nextSex === 'female' ? femalePresets['Game Heroine'] : malePresets.Athletic
          change({
            arms: 0,
            headSize: 0,
            neck: 0,
            posture: 0,
            ...basePreset,
            sex: nextSex,
            preset: nextSex === 'female' ? 'Game Heroine' : 'Athletic',
          })
        }),
    )

    add(
      `<div class="choices" id="detailSwitch" style="margin-top:8px"><button data-detail="full" class="${p.anatomyDetail === 'full' ? 'selected' : ''}">Full Anatomy</button><button data-detail="mannequin" class="${p.anatomyDetail === 'mannequin' ? 'selected' : ''}">Mannequin</button></div>`,
    )
    el.querySelectorAll('#detailSwitch button').forEach(
      (b) => (b.onclick = () => change({ anatomyDetail: b.dataset.detail })),
    )

    const activePresets = p.sex === 'female' ? femalePresets : malePresets
    const activeThumbs = thumbs[p.sex]
    title(p.sex === 'female' ? 'Female presets' : 'Male presets')
    add(
      '<div class="presets">' +
        Object.keys(activePresets)
          .map(
            (name) =>
              `<button class="${name === p.preset ? 'active' : ''}" data-preset="${name}"><div><img alt="" src="${activeThumbs[name]}"></div>${name}</button>`,
          )
          .join('') +
        '</div>',
    )
    el.querySelectorAll('[data-preset]').forEach(
      (b) =>
        (b.onclick = () =>
          change({
            arms: 0,
            headSize: 0,
            neck: 0,
            posture: 0,
            ...activePresets[b.dataset.preset],
            preset: b.dataset.preset,
          })),
    )

    title('Build & silhouette')
    slider('height', 'Height', 145, 210, 'cm')
    slider('frame', 'Body frame (F ↔ M)', 0, 100)
    slider('muscle', 'Muscle definition', 0, 100)
    slider('mass', 'Body mass', 0, 100)
    slider('posture', 'Posture S-curve', -20, 25)
    slider('ribTaper', 'Ribcage & waist taper', -15, 45)
    slider('hipCurve', 'Hip curve / trochanter', -15, 50)

    title('Torso contours')
    slider('shoulderSlope', 'Shoulder slope', -20, 20)
    slider('scapula', 'Shoulder blade definition')
    slider('lumbar', 'Lumbar curve', -20, 20)
    slider('waistHeight', 'Waist height', -20, 20)
    slider('costalArch', 'Lower rib contour', -20, 20)
    slider('abdominalTone', 'Abdominal definition', -20, 20)
    slider('lowerAbdomen', 'Lower abdomen', -20, 20)
    slider('iliacWidth', 'Upper hip width', -20, 20)
    slider('clavicle','Collarbone relief',-20,20)
    slider('obliques','Side waist fullness',-20,20)
    title('Proportions')
    for (const [k, l, a] of [
      ['shoulders', 'Shoulder width', 16],
      ['chest', 'Chest width', 16],
      ['chestDepth', 'Chest depth', 18],
      ['waist', 'Waist width', 20],
      ['abdomen', 'Abdomen / belly', 20],
      ['hips', 'Hip width', 18],
      ['pelvisDepth', 'Pelvis depth', 18],
      ['legs', 'Leg length', 15],
      ['arms', 'Arm length', 15],
      ['neck', 'Neck thickness', 16],
      ['headSize', 'Head size', 12],
    ])
      slider(k, l, -a, a)

    title('Musculature & curves')
    slider('traps', 'Clavicle & traps', -15, 30)
    slider('deltoids', 'Deltoids', -15, 30)
    slider('pecs', 'Pectorals', -20, 30)
    slider('abs', 'Abdominals (6-pack)', 0, 100)
    slider('lats', 'Lats (V-taper)', -15, 30)
    slider('glutes', 'Glutes volume', -20, 40)
    slider('gluteLift', 'Glutes lift / perkiness', -20, 35)
    slider('thighs', 'Thighs & quads', -20, 32)
    slider('calves', 'Calves', -20, 30)
    slider('biceps', 'Biceps & arms', -20, 30)
    slider('forearm','Forearm volume',-20,20)
    slider('wristWidth','Wrist width',-20,20)
    slider('quadSweep','Outer thigh sweep',-20,20)
    slider('kneeForm','Kneecap relief',-20,20)
    slider('calfPeak','Calf peak',-20,20)
    slider('ankleWidth','Ankle width',-20,20)

    if (p.sex === 'female' || p.frame < 50) {
      title('Bust anatomy')
      pills(['Natural', 'Teardrop', 'Perky', 'Full', 'Athletic'], p.bustType ?? 'Natural', (v) =>
        change({ bustType: v }),
      )
      slider('bustSize', 'Breast size', 0, 100)
      slider('bustGravity', 'Teardrop / gravity', 0, 100)
      slider('bustLift', 'Lift / firmness', -30, 30)
      slider('bustSep', 'Cleavage / separation', -25, 25)
      slider('bustUpper', 'Upper fullness', -20, 30)
      slider('bustLateral', 'Lateral fullness', -20, 30)
      if (p.anatomyDetail === 'full' && p.clothTop === 'None') slider('areolaSize', 'Areola size', 0, 100)
      if (p.anatomyDetail === 'full' && p.clothTop === 'None') slider('nippleDetail', 'Nipple projection', 0, 100)
    } else {
      title('Chest anatomy')
      slider('pecShelf', 'Pectoral shelf', 0, 100)
      if (p.anatomyDetail === 'full' && p.clothTop === 'None') slider('areolaSize', 'Areola size', 0, 100)
      if (p.anatomyDetail === 'full' && p.clothTop === 'None') slider('nippleDetail', 'Nipple detail', 0, 100)
    }

    if (p.anatomyDetail === 'full') {
      if (p.sex === 'male' || p.frame >= 55) {
        title('Male pelvic anatomy')
        pills(['Circumcised', 'Uncircumcised', 'Compact'], p.malePelvicStyle ?? 'Circumcised', (v) =>
          change({ malePelvicStyle: v }),
        )
        slider('pelvicDetail', 'Anatomy detail', 0, 100)
        slider('phallusLength', 'Length', 0, 100)
        slider('phallusGirth', 'Girth', 0, 100)
        angle('phallusAngle', 'Resting angle', -32, 48)
        slider('glansDetail', 'Glans & corona detail', 0, 100)
        slider('scrotalVolume', 'Scrotal volume', 0, 100)
        slider('scrotalHang', 'Scrotal hang', 0, 100)
        slider('monsPubis', 'Pubic mound', -20, 30)
        slider('inguinalCrease', 'Inguinal crease', 0, 100)
      } else {
        title('Female pelvic anatomy')
        pills(['Natural', 'Defined', 'Soft', 'Athletic'], p.femalePelvicStyle ?? 'Natural', (v) =>
          change({ femalePelvicStyle: v }),
        )
        slider('pelvicDetail', 'Anatomy detail', 0, 100)
        slider('monsPubis', 'Mons pubis fullness', -20, 35)
        slider('labiaOuter', 'Outer labia fullness', 0, 100)
        slider('labiaInner', 'Inner labia detail', 0, 100)
        slider('cleftDepth', 'Pudendal cleft depth', 0, 100)
        slider('inguinalCrease', 'Inguinal hip crease', 0, 100)
      }
    }

    title('Face shape & identity')
    pills(Object.keys(FACE_PRESETS), p.facePreset ?? 'Classic', (v) =>
      change({ facePreset: v, ...FACE_PRESETS[v] }),
    )
    slider('faceLength','Lower face length',-20,20)
    slider('cheekVolume','Cheek fullness',-20,20)
    slider('noseLength','Nose length',-20,20)
    slider('mouthWidth','Mouth width',-20,20)
    slider('browHeight','Brow height',-20,20)
    add(`<div class="color-row"><span>Lip tint</span><input type="color" aria-label="Lip tint" id="lipPick" value="${p.lipColor||'#a85451'}"><button id="lipReset" class="border">Natural</button></div>`)
    el.querySelector('#lipPick').onchange=e=>change({lipColor:e.target.value})
    el.querySelector('#lipReset').onclick=()=>change({lipColor:''})
    slider('jawWidth', 'Jaw width', -25, 25)
    slider('chinShape', 'Chin projection', -25, 25)
    slider('cheekbones', 'Cheekbones', -25, 25)
    slider('noseSize', 'Nose bridge & width', -25, 25)
    slider('lipFullness', 'Lip fullness', -20, 35)
    slider('eyeSize', 'Eye size', -20, 25)
    slider('browRidge', 'Brow ridge', -20, 25)
    add(
      '<div class="hair-swatches" id="eyeSwatches" style="margin-top:6px">' +
        EYE_COLORS.map(
          (ec) =>
            `<button style="--color:${ec.hex}" title="${ec.name} eyes" class="${(p.eyeColor || '#7a5c38').toLowerCase() === ec.hex.toLowerCase() ? 'active' : ''}"></button>`,
        ).join('') +
        '</div>',
    )
    el.querySelectorAll('#eyeSwatches button').forEach(
      (b, i) => (b.onclick = () => change({ eyeColor: EYE_COLORS[i].hex })),
    )

    title('Face expressions')
    pills(Object.keys(EXPRESSION_PRESETS), p.expressionPreset ?? 'Neutral', (v) =>
      change({ expressionPreset: v, ...EXPRESSION_PRESETS[v] }),
    )
    el.lastElementChild.id = 'expressionPresets'
    slider('exprSmile', 'Smile / frown', -40, 100)
    slider('exprMouthOpen', 'Mouth open', 0, 100)
    slider('exprBrowRaise', 'Brow raise / furrow', -50, 100)
    slider('exprEyeSquint', 'Eye squint', -20, 100)
    slider('exprSmirk', 'Asymmetric smirk', -50, 50)

    slider('exprPucker', 'Lip purse', 0, 100)
    slider('exprBrowTilt', 'One-sided brow lift', -100, 100)
    slider('gazeX', 'Gaze left / right', -100, 100)
    slider('gazeY', 'Gaze down / up', -100, 100)

    title('Hairstyle & color')
    const hairList = p.sex === 'female' ? HAIR_STYLES_FEMALE : HAIR_STYLES_MALE
    pills(hairList, p.hairStyle ?? 'None', (v) => change({ hairStyle: v }))
    add(
      '<div class="hair-swatches">' +
        HAIR_COLORS.map(
          (hc) =>
            `<button style="--color:${hc.hex}" title="${hc.name}" class="${(p.hairColor || '').toLowerCase() === hc.hex.toLowerCase() ? 'active' : ''}"></button>`,
        ).join('') +
        '</div>',
    )
    el.querySelectorAll('.hair-swatches:not(#eyeSwatches) button').forEach(
      (b, i) => (b.onclick = () => change({ hairColor: HAIR_COLORS[i].hex })),
    )
    add(
      `<div class="color-row"><span>Custom hair color</span><input type="color" id="hairColorPick" value="${p.hairColor || '#2e2019'}"></div>`,
    )
    el.querySelector('#hairColorPick').onchange = (e) => change({ hairColor: e.target.value })
    slider('hairLength', 'Hair length', 0, 100)
    slider('hairVolume', 'Hair volume', 0, 100)
    slider('hairShine', 'Hair sheen', 0, 100)

    add('<button id="loadSaved" class="border" style="margin-top:8px">' + icon('Upload') + 'Load body settings</button>')
    $('loadSaved').onclick = () => $('saved').click()
  } else if (tab === 'Pose') {
    if (p.fit) {
      add(
        '<p>The limbs follow the imported photo. Switch to manual posing to adjust each arm and leg.</p><button class="border" id="manual">Use manual pose</button>',
      )
      $('manual').onclick = () => change({ fit: null, pose: 'Custom' })
    }
    title('Pose library')
    pills(Object.keys(poses), p.pose, (name) => change({ ...poseBase, ...poses[name], pose: name }))

    title('Head & torso')
    angle('turn', 'Head turn', -55, 55)
    angle('nod', 'Head pitch', -30, 30)
    angle('twist', 'Torso rotation', -38, 38)
    angle('tilt', 'Side bend', -20, 20)
    angle('lean', 'Forward lean', -20, 40)
    if (!p.fit) {
      title('Stance')
      angle('wrist', 'Wrist rotation', -45, 45)
      angle('stance', 'Leg spread', 0, 32)
      angle('motion', 'Stride', -32, 32)
      for (const [k, l] of [
        ['l', 'Left'],
        ['r', 'Right'],
      ]) {
        title(l + ' arm')
        angle(k + 'Arm', 'Arm lift', 6, 145)
        angle(k + 'Front', 'Swing forward', -36, 94)
        angle(k + 'Elbow', 'Elbow bend', 0, 120)
        angle(k + 'Roll', 'Elbow plane', -110, 110)
        title(l + ' leg')
        angle(k + 'Thigh', 'Hip flexion', -25, 84)
        angle(k + 'Knee', 'Knee bend', 0, 110)
      }
    }
  } else {
    add('<div class="jump"><button data-jump="Sculpt">Skin</button><button data-jump="Body skin">Tan</button><button data-jump="Clothing">Clothes</button><button data-jump="Finish">Finish</button></div>')
    title('Sculpt & skin tone')
    add(
      '<div class="swatches">' +
        colors
          .map(
            (color, i) =>
              `<button style="--color:${color}" title="${colorNames[i]}" class="${!p.customSkinHex && p.color === i ? 'active' : ''}"></button>`,
          )
          .join('') +
        '</div>',
    )
    el.querySelectorAll('.swatches button').forEach(
      (b, i) =>
        (b.onclick = () => {
          change({ color: i, customSkinHex: '' })
          selectShade('Solid')
        }),
    )
    add(
      `<div class="color-row"><span>Custom skin tone</span><input type="color" id="customSkinPick" value="${p.customSkinHex || colors[p.color] || '#e4be9f'}"></div>`,
    )
    el.querySelector('#customSkinPick').onchange = (e) => {
      change({ customSkinHex: e.target.value })
      selectShade('Solid')
    }

    title('Body skin gradient (Sun-kissed / Tan-line)')
    add(
      `<label class="toggle-row"><span>Sun-kissed & under-cloth gradient</span><input type="checkbox" id="tanToggle" ${p.tanEnabled ? 'checked' : ''}></label>`,
    )
    el.querySelector('#tanToggle').onchange = (e) => change({ tanEnabled: e.target.checked })
    if (p.tanEnabled) {
      pills(['Sun-Kissed', 'Swimwear', 'Tank Top', 'Crop & Shorts'], p.tanStyle ?? 'Sun-Kissed', (v) =>
        change({ tanStyle: v }),
      )
      slider('tanIntensity', 'Sun-kissed intensity', 0, 100)
      slider('tanSoftness', 'Gradient blend softness', 0, 100)
      slider('tanWarmth', 'Warmth / golden shift', -50, 50)
    }

    title('Clothing & Image-to-Cloth')
    pills(Object.keys(CLOTH_OUTFIT_PRESETS), '', (name) => change({ ...CLOTH_OUTFIT_PRESETS[name] }))
    add(
      `<div class="color-row"><span>Top garment</span><select id="clothTopSel">${CLOTH_TOPS.map((c) => `<option value="${c}" ${p.clothTop === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>`,
    )
    el.querySelector('#clothTopSel').onchange = (e) => change({ clothTop: e.target.value })
    add(
      `<div class="color-row"><span>Bottom garment</span><select id="clothBotSel">${CLOTH_BOTTOMS.map((c) => `<option value="${c}" ${p.clothBottom === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>`,
    )
    el.querySelector('#clothBotSel').onchange = (e) => change({ clothBottom: e.target.value })
    add(
      `<div class="color-row"><span>Top / Bottom colors</span><div style="display:flex;gap:6px"><input type="color" id="clothTopCol" value="${p.clothTopColor || '#232936'}" title="Top color"><input type="color" id="clothBotCol" value="${p.clothBottomColor || '#1d2533'}" title="Bottom color"></div></div>`,
    )
    el.querySelector('#clothTopCol').onchange = (e) => change({ clothTopColor: e.target.value })
    el.querySelector('#clothBotCol').onchange = (e) => change({ clothBottomColor: e.target.value })

    pills(Object.keys(CLOTH_FABRICS), p.clothFabric ?? 'Cotton', (v) => change({ clothFabric: v }))
    slider('clothFit', 'Garment looseness / fit', 0, 100)
    slider('clothWeight','Fabric weight',0,100)
    slider('clothWrinkles', 'Fabric folds & wrinkles', 0, 100)

    slider('clothTrim', 'Binding & stitch contrast', 0, 100)
    if (['Bermuda','Jeans','Leggings','Shorts'].includes(p.clothBottom) || p.clothBottom.endsWith('Skirt'))
      slider('clothHem', 'Bottom length', -20, 20)
    if (p.clothBottom.endsWith('Skirt')) slider('clothFlare', 'Skirt flare', 0, 100)

    const activeImg = view?.getClothImage?.()
    add(`
      <div class="cloth-card">
        <div class="color-row" style="margin:0 0 6px">
          <span>Apply to</span>
          <select id="clothTarget">${['Top','Bottom','Outfit','Full body'].map(t => `<option ${clothTarget === t ? 'selected' : ''}>${t}</option>`).join('')}</select>
        </div>
        <div class="color-row">
          <span>Depth</span>
          <select id="clothDepthSel">
            <option value="depthpro2" ${clothDepthModel === 'depthpro2' ? 'selected' : ''}>Apple Depth Pro 2 Small</option>
            <option value="da3small" ${clothDepthModel === 'da3small' ? 'selected' : ''}>Depth Anything V3 Small ${document.getElementById('depthModelWeights') ? '(offline)' : ''}</option>
            <option value="depthpro" ${clothDepthModel === 'depthpro' ? 'selected' : ''}>Apple Depth Pro V1</option>
            <option value="none" ${clothDepthModel === 'none' ? 'selected' : ''}>Texture Only (Instant)</option>
          </select>
        </div>
        <p class="cloth-status">Use 1 photo or select 2, 4 or 6 together. Name files front + back, then left + right, then top + bottom. Choose Full body for a person wearing the outfit.</p>
        <div class="cloth-actions">
          <button class="primary" id="uploadClothImgBtn">${icon('Upload')} Add photos</button>
          <button class="border" id="clearClothImgBtn" ${activeImg ? '' : 'disabled'}>Clear</button>
        </div>
        <p class="cloth-status" id="clothStatusMsg">${activeImg ? `Active: ${activeImg.sourceLabel || 'Uploaded cloth image'}` : clothStatusText}</p>
      </div>`)
    el.querySelector('#clothTarget').onchange = e => { clothTarget = e.target.value }
    el.querySelector('#clothDepthSel').onchange = (e) => (clothDepthModel = e.target.value)
    el.querySelector('#uploadClothImgBtn').onclick = () => $('clothImgInput').click()
    el.querySelector('#clearClothImgBtn').onclick = () => {
      clothRequest++
      remember()
      view.setClothImage(null)
      clothStatusText = 'Cloth image cleared.'
      panel()
      toast('Cloth image removed')
    }
    slider('clothDepthRelief', 'Cloth 3D depth relief', 0, 100)

    title('Finish & lighting')
    slider('skinDetail', 'Pore detail', 0, 100)
    slider('freckles', 'Freckles')
    slider('undertone', 'Undertone · cool to warm', -50, 50)
    slider('mottle', 'Skin color variation')
    slider('skinFlush', 'Cheek & nose warmth')
    slider('skinScatter', 'Light diffusion')
    slider('gloss', 'Skin specular highlight')
    add(
      '<div class="choices" id="lightMode">' +
        ['Studio', 'Sculptor', 'Anatomy']
          .map((s) => `<button class="${(p.lighting || 'Studio') === s ? 'selected' : ''}">${s}</button>`)
          .join('') +
        '</div>',
    )
    el.querySelectorAll('#lightMode button').forEach((b) => {
      b.onclick = () => change({ lighting: b.textContent })
    })

    title('Display mode')
    add(
      '<div class="choices" id="shadeMode">' +
        ['Solid', 'Wireframe', 'Normals'].map((s) => `<button>${s}</button>`).join('') +
        '</div>',
    )
    el.querySelectorAll('#shadeMode button').forEach((b) => {
      b.onclick = () => selectShade(b.textContent)
      b.classList.toggle('selected', b.textContent === $('shading').textContent.trim())
    })
  }
  el.querySelectorAll('[data-jump]').forEach(btn => {
    btn.onclick = () => {
      const label = btn.dataset.jump
      const heading = [...el.querySelectorAll('h2')].find(h => h.textContent.startsWith(label))
      if (heading) heading.scrollIntoView({block:'start'})
      if (tab === 'Shape') view.view(label === 'Torso' ? 'Torso' : label === 'Hairstyle' ? 'Hair' : 'Portrait')
      if (label === 'Clothing') view.view('Home')
    }
  })
}

let clothRequest = 0
async function applyClothImageFile(files, depthMode = clothDepthModel, target = clothTarget) {
  const list = Array.isArray(files) ? files : [files]
  if (!list[0]) return
  const token = ++clothRequest
  const setStatus = (msg) => {
    if (token !== clothRequest) return
    clothStatusText = msg
    const status = $('clothStatusMsg')
    if (status) status.textContent = msg
  }
  try {
    const order = ['front', 'back', 'left', 'right', 'top', 'bottom']
    if (![1,2,4,6].includes(list.length)) throw Error('Choose 1, 2, 4 or 6 images.')
    const slots = {}
    for (const f of list) {
      const name = list.length === 1 ? 'front' : f.name.toLowerCase()
        .replace(/\.[^.]*$/, '').split(/[^a-z]+/).reverse().find(x => order.includes(x))
      if (!name || slots[name]) throw Error('Use one file per view, named front, back, left, right, top or bottom.')
      slots[name] = f
    }
    if (order.slice(0,list.length).some(name => !slots[name]))
      throw Error('Supply front + back first, then left + right, then top + bottom.')
    const canvases = {}, depths = {}
    let offline = false
    for (const [name,file] of Object.entries(slots)) {
      setStatus('Reading ' + name + '…')
      const bmp = await createImageBitmap(file)
      const c = document.createElement('canvas')
      const ratio = Math.min(1, 1800 / Math.max(bmp.width, bmp.height))
      c.width = Math.max(1, Math.round(bmp.width * ratio))
      c.height = Math.max(1, Math.round(bmp.height * ratio))
      c.getContext('2d', { willReadFrequently: true }).drawImage(bmp, 0, 0, c.width, c.height)
      bmp.close()
      if (token !== clothRequest) return
      canvases[name] = c
      if (!offline && depthMode && depthMode !== 'none') {
        try {
          depths[name] = await estimateDepthMap(c, depthMode, m => setStatus(name + ' · ' + m))
        } catch (err) {
          console.warn('Depth unavailable, continuing with color projection', err)
          offline = true
        }
      }
      if (token !== clothRequest) return
    }
    const bounds = detectImageForegroundBounds(canvases.front)
    const atlasCanvas = buildClothTextureAtlas(canvases.front, canvases.back, bounds, canvases, target === 'Full body')
    const n = Object.keys(depths).length
    const imgData = {
      atlasCanvas, depths, bounds, target, isFullBody: target === 'Full body',
      frontCanvas: canvases.front, backCanvas: canvases.back,
      frontDepth: depths.front, backDepth: depths.back,
      sourceLabel: target + ' · ' + list.length + ' view(s) · ' +
        (n ? n + ' depth map(s)' : 'texture only') + (offline ? ' · depth unavailable' : ''),
    }
    const changes = {}
    if (target !== 'Bottom' && p.clothTop === 'None') changes.clothTop = 'T-Shirt'
    if (target !== 'Top' && p.clothBottom === 'None') changes.clothBottom = 'Jeans'
    remember()
    if (Object.keys(changes).length) {
      Object.assign(p, changes)
    }
    view.setClothImage(imgData)
    setStatus(imgData.sourceLabel)
    panel()
    toast('Image-to-Cloth applied')
    return imgData
  } catch (err) {
    setStatus(err.message || 'Could not project cloth image')
    toast('Check the clothing image instructions')
  }
}

function menu(btn, items, onSelect) {
  const m = $('menu'),
    r = btn.getBoundingClientRect()
  if (m.owner === btn && !m.hidden) {
    m.hidden = true
    return
  }
  m.owner = btn
  m.innerHTML = ''
  items.forEach((s) => {
    const b = document.createElement('button')
    b.textContent = s
    if (s === btn.textContent.trim()) {
      b.className = 'active'
      b.innerHTML += icon('Check')
    }
    b.onclick = () => {
      m.hidden = true
      onSelect(s)
    }
    m.append(b)
  })
  m.hidden = false
  m.style.left = Math.min(innerWidth - m.offsetWidth - 10, r.left) + 'px'
  m.style.top = r.bottom + 6 + 'px'
}
document.addEventListener('pointerdown', (e) => {
  const m = $('menu')
  if (!m.contains(e.target) && !m.owner?.contains(e.target)) m.hidden = true
})
function selectShade(s) {
  $('shading').querySelector('span').textContent = s
  view.shading(s)
  document
    .querySelectorAll('#shadeMode button')
    .forEach((b) => b.classList.toggle('selected', b.textContent === s))
}
function modal(name, html) {
  const d = $('dialog')
  d.querySelector('h1').textContent = name
  d.querySelector('article').innerHTML = html
  d.showModal()
  return d
}
function photo(file) {
  const d = modal('Image to Human Studio', '')
  photoDialog(
    d,
    file,
    (values, clothTransfer, onlyFace, clearMap) => {
      if (onlyFace) {
        change(values)
        view.view('Portrait')
        toast('Portrait fitted · Shape → Face to refine')
        return
      }
      const merged = {
        ...p,
        ...poseBase,
        ...values,
        anatomyDetail: p.anatomyDetail,
        pose: values.fit ? 'Photo' : 'Relaxed',
        preset: 'Photo',
        color: p.color,
        customSkinHex: values.customSkinHex ?? p.customSkinHex,
        gloss: p.gloss,
        lighting: p.lighting,
        hairStyle: p.hairStyle,
        hairColor: p.hairColor,
      }
      remember()
      Object.assign(p, merged)
      clothRequest++
      if(clearMap){view.setClothImage(null);clothStatusText='Estimated fabric palette · no projection'}
      if (clothTransfer) {
        view.setClothImage(clothTransfer)
        clothStatusText = `Projected from ${clothTransfer.sourceLabel}`
      } else {
        render()
      }
      panel()
      hist()
      view.view('Front')
      $('studio').click()
      toast(clothTransfer ? 'Image-to-Human + 3D Cloth applied' : 'Image-to-Human fit applied')
    },
    p,
    icon('Upload'),
  )
}

function loadBodyJson(data) {
  if (!data || !['Mech3D Body 1', 'Mech3D Body 2', 'Mech3D Body 3', 'Mech3D Body 4'].includes(data.studio) || !data.body) {
    throw Error('Unsupported schema')
  }
  const d = data.body
  if (typeof d !== 'object' || Array.isArray(d)) throw Error('Expected body settings')
  if (d.fit != null && !['l','r'].every(side =>
    ['arm','fore','leg','shin'].every(part => {
      const vector = d.fit?.[side]?.[part]
      return Array.isArray(vector) && vector.length === 3 && vector.every(Number.isFinite)
    }))) throw Error('Invalid pose vectors')
  const shapes = d.sex === 'female' ? femalePresets : malePresets
  const v = { ...defaults, ...(d.sex === 'female' ? femalePresets['Game Heroine'] : {}),
    ...shapes[d.preset], ...FACE_PRESETS[d.facePreset], ...EXPRESSION_PRESETS[d.expressionPreset],
    ...poseBase, ...poses[d.pose ?? 'Relaxed'] }
  if (d.sex === 'female' && !d.preset) v.preset = 'Game Heroine'
  for (const [k, defVal] of Object.entries(defaults)) {
    if (data.body[k] === undefined) continue
    const incoming = data.body[k]
    if (defVal !== null && typeof defVal !== typeof incoming) continue
    if (typeof defVal === 'number' && (!Number.isFinite(incoming) || Math.abs(incoming) > 250)) continue
    if (typeof incoming === 'string' && /[<>"&]/.test(incoming)) continue
    if (k === 'sex' && !['male','female'].includes(incoming)) continue
    if (k === 'color' && !colors[incoming]) continue
    if (k === 'height' && (incoming < 145 || incoming > 210)) continue
    if (['lipColor','hairColor','eyeColor','customSkinHex','clothTopColor','clothBottomColor'].includes(k) &&
        incoming && !/^#[0-9a-f]{6}$/i.test(incoming)) continue
    if (['skinFlush','skinScatter'].includes(k) && (incoming<0 || incoming>100)) continue
    if (['costalArch','abdominalTone'].includes(k) && Math.abs(incoming)>20) continue
    v[k] = incoming
  }
  if (!CLOTH_TOPS.includes(v.clothTop) || !CLOTH_BOTTOMS.includes(v.clothBottom)) throw Error('Unknown garment')
  clothRequest++
  change(v)
  if(view.getClothImage()){
    view.setClothImage(null);clothStatusText='Reattach the garment photos for these settings.';panel()
  }
  return v
}

function studio(on) {
  if (!on) {
    view?.stop()
    if (!$('old').srcdoc) $('old').srcdoc = new TextDecoder().decode(bytes('legacyCode'))
  }
  $('bodyStudio').hidden = !on
  $('old').hidden = on
  $('studio').classList.toggle('active', on)
  $('legacy').classList.toggle('active', !on)
  document.querySelector('.actions').hidden = !on
  if (on && view) {
    requestAnimationFrame(() => view.resize())
  }
}

function wire() {
  $('undo').onclick = () => undo(prior, later)
  $('redo').onclick = () => undo(later, prior)
  $('reset').onclick = () => {
    clothRequest++
    remember()
    Object.assign(p,defaults)
    view.setClothImage(null)
    clothStatusText='Add photos to project a garment or an outfit.'
    refresh()
    view.view('Home')
    selectShade('Solid')
  }
  $('random').onclick = () => {
    const rng = (a, b) => Math.round(a + Math.random() * (b - a))
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)]
    const isFem = p.sex === 'female'
    change({
      height: isFem ? rng(154, 182) : rng(166, 200),
      frame: isFem ? rng(0, 22) : rng(76, 100),
      mass: rng(24, 78),
      muscle: rng(28, 88),
      shoulders: rng(-6, 9),
      chest: rng(-5, 8),
      chestDepth: rng(-5, 9),
      waist: isFem ? rng(-14, 2) : rng(-6, 10),
      abdomen: rng(-6, 8),
      hips: isFem ? rng(2, 14) : rng(-4, 8),
      pelvisDepth: rng(-4, 9),
      ribTaper: isFem ? rng(10, 32) : rng(-4, 8),
      hipCurve: isFem ? rng(14, 40) : 0,
      arms: rng(-5, 5),
      headSize: rng(-3, 3),
      legs: rng(-4, 10),
      traps: rng(0, 16),
      deltoids: rng(0, 16),
      pecs: rng(0, 16),
      abs: rng(15, 80),
      lats: rng(0, 14),
      glutes: rng(4, 30),
      gluteLift: rng(4, 24),
      thighs: rng(-2, 16),
      calves: rng(-2, 14),
      biceps: rng(0, 14),
      bustSize: isFem ? rng(32, 86) : 0,
      bustLift: isFem ? rng(-10, 18) : 0,
      bustType: isFem ? pick(['Natural', 'Teardrop', 'Perky', 'Full', 'Athletic']) : 'Natural',
      hairStyle: pick(isFem ? HAIR_STYLES_FEMALE.slice(1) : HAIR_STYLES_MALE.slice(1)),
      hairColor: pick(HAIR_COLORS).hex,
      preset: 'Custom',
    })
  }
  $('projection').onclick = (e) =>
    menu(
      e.currentTarget,
      ['Perspective', 'Orthographic', 'Front', 'Right', 'Back', 'Left', 'Top', 'Home'],
      (s) => {
        view.view(s)
        if (s === 'Orthographic' || s === 'Perspective')
          $('projection').querySelector('span').textContent = s
      },
    )
  $('shading').onclick = (e) => menu(e.currentTarget, ['Solid', 'Wireframe', 'Normals'], selectShade)
  $('export').onclick = (e) =>
    menu(
      e.currentTarget,
      [
        'GLB · Color model',
        'GLB · Rigged body',
        'OBJ · Geometry',
        'STL · Millimeters',
        'JSON · Body settings',
        'PNG · 3840 px still',
      ],
      async (s) => {
        try {
          if (s.startsWith('PNG')) return await view.exportStill()
          await save(s.split(' ')[0], view.group(), p, s.includes('Rigged'))
        } catch (err) {
          console.error(err)
          toast('Export failed. Try a different format.')
        }
      },
    )
  $('close').onclick = () => $('dialog').close()
  $('help').onclick = () =>
    modal(
      'Body Studio guide',
      `<p><strong>Anatomy, Face & Hair</strong> supports full Male & Female sculpting with realistic bust/pelvic controls, face shape & expressions, and customizable procedural hairstyles.</p><p><strong>Skin Gradients & Clothing</strong> includes 19 skin tones, Sun-Kissed / Tan-Line body gradients, built-in 3D outfits, and <strong>Image-to-Cloth</strong> with Apple Depth Pro 2 Small & Depth Anything V3 Small relief.</p><p><strong>Image to Human</strong> fits proportions and pose from standing photos. Add a frontal portrait for editable facial proportions, colors and optional expression. Estimated outfits use existing cuts; use Surface to refine fit, folds and weight.</p><p><strong>Export</strong> as GLB (static or 16-bone rigged), OBJ, STL, PNG (3840 px long edge), or JSON v3 (see <code>ADDING_BODY.md</code> for AI JSON generation). <button id="credits">View licenses</button></p>`,
    )
  $('dialog').addEventListener('close', () => {
    $('dialog').querySelector('article').ondrop = null
  })
  $('dialog').addEventListener('click', (e) => {
    if (e.target.id === 'credits') {
      const d = modal(
        'Credits & licenses',
        '<pre style="font:11px/1.5 monospace;white-space:pre-wrap"></pre>',
      )
      d.querySelector('pre').textContent = new TextDecoder().decode(bytes('licenses'))
    }
  })
  $('import').onclick = () => photo()
  $('viewport').ondragover = (e) => e.preventDefault()
  $('viewport').ondrop = (e) => {
    e.preventDefault()
    openFile(e.dataTransfer.files[0])
  }
  $('saved').onchange = (e) => {
    openFile(e.target.files[0])
    e.target.value = ''
  }
  $('clothImgInput').multiple = true
  $('clothImgInput').onchange = (e) => {
    const f = Array.from(e.target.files)
    e.target.value = ''
    if (f) applyClothImageFile(f)
  }
  async function openFile(f) {
    if (!f) return
    if (f.name.endsWith('.json')) {
      try {
        loadBodyJson(JSON.parse(await f.text()))
        toast('Body settings restored')
      } catch {
        toast('Invalid body settings file')
      }
    } else photo(f)
  }
  $('studio').onclick = () => studio(true)
  $('legacy').onclick = () => studio(false)
  document.querySelectorAll('[data-tab]').forEach(
    (b) =>
      (b.onclick = () => {
        tab = b.dataset.tab
        document.querySelector('.tabs .selected').classList.remove('selected')
        b.classList.add('selected')
        panel()
        $('controls').scrollTop = 0
        document.querySelector('aside').scrollTop = 0
      }),
  )
  const tools = [
    ['orbit', 'Orbit', 'Orbit'],
    ['pan', 'Hand', 'Pan'],
    null,
    ['plus', 'ZoomIn', 'Zoom in'],
    ['minus', 'ZoomOut', 'Zoom out'],
    ['focus', 'Scan', 'Reset view'],
    null,
    ['grid', 'Grid3x3', 'Floor grid'],
    ['measure', 'Ruler', 'Height guide'],
    ['spin', 'Rotate3d', 'Turntable'],
  ]
  for (const item of tools) {
    if (!item) {
      $('tools').append(document.createElement('hr'))
      continue
    }
    const [id, ic, title] = item,
      b = document.createElement('button')
    b.id = id
    b.title = title
    b.innerHTML = icon(ic)
    $('tools').append(b)
    if (['orbit', 'grid', 'measure'].includes(id)) b.className = 'on'
    b.onclick = () => {
      if (id === 'orbit' || id === 'pan')
        for (const k of ['orbit', 'pan']) $(k).classList.toggle('on', k === id)
      if (['grid', 'measure'].includes(id)) b.classList.toggle('on')
      view.tool(id)
    }
  }
  Object.keys(poses).forEach((name, i) => {
    const b = document.createElement('button')
    b.dataset.pose = name
    b.innerHTML = `<svg viewBox="-3 0 30 30" fill="currentColor"><circle cx="12" cy="3.5" r="2.65"/><path d="M8 7Q12 6 16 7L14 17H10Z"/><path d="${poseDrawings[i] || poseDrawings[0]}" fill="none" stroke="currentColor" stroke-width="2.55" stroke-linecap="round" stroke-linejoin="round"/></svg>${name}`
    b.onclick = () => change({ ...poseBase, ...poses[name], pose: name })
    $('poses').append(b)
  })
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') $('menu').hidden = true
    if ($('dialog').open || $('bodyStudio').hidden || e.target.tagName === 'INPUT') return
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      $(e.shiftKey ? 'redo' : 'undo').click()
    }
  })
}

async function init() {
  wire()
  studio(location.hash !== '#legacy')
  await initModel()
  view = viewport($('viewport'))
  if (!Object.keys(thumbs.male).length) {
    for (const [name, shape] of Object.entries(malePresets))
      thumbs.male[name] = view.thumbnail({ ...defaults, ...shape })
    for (const [name, shape] of Object.entries(femalePresets))
      thumbs.female[name] = view.thumbnail({ ...defaults, ...shape })
  }
  view.resize()
  refresh()
  $('loading').hidden = true
  window.__mech3d = {
    getParams: () => ({ ...p }),
    setParams: (v) => change(v),
    loadBodyJson,
    applyClothImageFile,
    view: (s) => view.view(s),
    setCamera: (o) => view.setCamera(o),
    selectShade,
    openImageToHuman: () => photo(),
    switchLegacy: () => $('legacy').click(),
    switchStudio: () => $('studio').click(),
  }
}
init().catch((err) => {
  console.error(err)
  $('loading').textContent = 'Body Studio needs a modern browser with WebGL 2 enabled.'
})
