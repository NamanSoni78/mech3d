import {
  Vector3 as V,
  Quaternion as Q,
  Matrix4 as M,
  Euler,
  BufferGeometry,
  BufferAttribute,
  SphereGeometry,
} from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import meta from './body.json'
import { buildHairMesh } from './hair.js'
import { buildClothingMeshes } from './cloth.js'

const { n, q, joints } = meta,
  stride = (n + joints.length) * 3,
  rad = Math.PI / 180
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
export function bytes(id) {
  const str = atob(document.getElementById(id).textContent),
    out = new Uint8Array(str.length)
  for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i)
  return out
}
export async function unpack(id) {
  const stream = new Blob([bytes(id)]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).arrayBuffer()
}

let quads, targets, bones, weights, ao, refine, jawWeight, mouthBagMask
export async function initModel() {
  const data = await unpack('morphs')
  let off = 0
  function get(type, len) {
    const a = new type(data, off, len)
    off += a.byteLength
    return a
  }
  quads = get(Uint16Array, q * 4)
  targets = get(Int16Array, stride * 18)
  bones = get(Uint8Array, n * 4)
  weights = get(Uint8Array, n * 4)
  ao = get(Uint8Array, n)
  refine = subdivision()
  buildMouthTopologyMasks()
}

// Stable material coordinates on this topology. They stay attached to each lid and
// lip through changes in head scale, expression, pose and identity.
let faceReference, faceCoordinates
function buildMouthTopologyMasks() {
  const adj = Array.from({ length: n }, () => [])
  for (let i = 0; i < q; i++) {
    const k = i * 4
    for (let j = 0; j < 4; j++) {
      const a = quads[k + j], b = quads[k + ((j + 1) % 4)]
      if (!adj[a].includes(b)) adj[a].push(b)
      if (!adj[b].includes(a)) adj[b].push(a)
    }
  }
  const iEye = joints.indexOf('l-eye')
  const iHead = joints.indexOf('head')
  const basePos = (idx, c) => (targets[idx * 3 + c] + targets[stride * 4 + idx * 3 + c]) / 3000
  const eyeY = basePos(n + iEye, 1)
  const eyeZ = basePos(n + iEye, 2)
  const headZ = basePos(n + iHead, 2)

  faceReference = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    faceReference[i*3] = basePos(i,0)
    faceReference[i*3+1] = basePos(i,1) - eyeY
    faceReference[i*3+2] = basePos(i,2) - eyeZ
  }


  // Exact midline lower lip/chin/lower-bag vs upper lip/palate/nose vertex indices in body.gz
  const lowerSeeds = new Set([
    493, 494, 495, 496, 513, 523, 540, 557, 574, 591, 608, 724, 733, 5162,
    // Folded inner lip crosses above the upper lip in the neutral mesh.
    // Bind its two edge loops anatomically, independent of vertical order.
    475, 476, 481, 487, 517, 518, 519, 534, 535, 536,
    7230, 7231, 7236, 7242, 7264, 7265, 7266, 7279, 7280, 7281,
  ])
  const upperSeeds = new Set([474, 468, 467, 466, 455, 520, 537, 554, 571, 588, 605, 622, 302, 312])
  const fixed = new Float32Array(n).fill(-1)
  for (let i = 0; i < n; i++) {
    const x = basePos(i, 0), y = basePos(i, 1), z = basePos(i, 2)
    const dy = y - eyeY
    if (lowerSeeds.has(i)) fixed[i] = 1
    else if (upperSeeds.has(i)) fixed[i] = 0
    else if (dy > -0.51 || dy < -1.25 || z < headZ + 0.02 || Math.abs(x) > 0.62) fixed[i] = 0
    // Anchor both sides of the lip seam. Midline anchors alone pull
    // the middle of the mouth open and leave the lateral lips stuck.
    else if (Math.abs(x) < 0.155 && z-eyeZ > 0.195 && (dy > -0.614 || dy < -0.620))
      fixed[i] = dy < -0.620 ? 1 : 0
    else if (dy < -0.78 && z-eyeZ > -0.44)
      fixed[i] = smoothstep(0.62, 0.28, Math.abs(x)) * smoothstep(-1.25, -1.02, dy) * smoothstep(-0.50, 0.04, z-eyeZ)
  }
  let w = new Float32Array(n)
  for (let i = 0; i < n; i++) w[i] = fixed[i] >= 0 ? fixed[i] : 0.5
  let wn = new Float32Array(n)
  for (let it = 0; it < 42; it++) {
    for (let i = 0; i < n; i++) {
      if (fixed[i] >= 0) { wn[i] = fixed[i]; continue }
      const nb = adj[i]
      let s = 0
      for (let j = 0; j < nb.length; j++) s += w[nb[j]]
      wn[i] = nb.length ? s / nb.length : w[i]
    }
    const tmp = w; w = wn; wn = tmp
  }
  jawWeight = w

  // Traverse the occluded connected component all the way to the
  // throat. A radius cutoff leaves bright patches when the jaw opens.
  const bag = new Float32Array(n)
  const queue = [540]
  bag[540] = 1
  for (let j = 0; j < queue.length; j++) {
    for (const v of adj[queue[j]]) {
      if (bag[v] || ao[v] >= 90) continue
      bag[v] = 1
      queue.push(v)
    }
  }
  mouthBagMask = refine.smooth(bag, 1)
  const ref = refine.smooth(faceReference, 3)
  faceCoordinates = new Float32Array(mouthBagMask.length*4)
  for (let i = 0; i < mouthBagMask.length; i++) {
    faceCoordinates[i*4] = ref[i*3]
    faceCoordinates[i*4+1] = ref[i*3+1]
    faceCoordinates[i*4+2] = ref[i*3+2]
    faceCoordinates[i*4+3] = mouthBagMask[i]
  }
}

function subdivision() {
  const edges = [],
    map = new Map(),
    degree = new Uint8Array(n),
    faces = [],
    wire = []
  for (let i = 0; i < q; i++) {
    const mid = n + i,
      e = []
    for (let j = 0; j < 4; j++) {
      const a = quads[i * 4 + j],
        b = quads[i * 4 + ((j + 1) % 4)],
        key = Math.min(a, b) * n + Math.max(a, b)
      let k = map.get(key)
      if (k === undefined) {
        k = edges.length / 4
        map.set(key, k)
        edges.push(a, b, mid, 0)
        degree[a]++
        degree[b]++
      } else edges[4 * k + 3] = mid
      e.push(n + q + k)
    }
    for (let j = 0; j < 4; j++) {
      const p = quads[i * 4 + j]
      faces.push(p, e[j], mid, p, mid, e[(j + 3) % 4])
      wire.push(p, e[j], e[j], mid, e[j], quads[i * 4 + ((j + 1) % 4)])
    }
  }
  const count = n + q + edges.length / 4
  function smooth(data, size) {
    const out = new Float32Array(count * size)
    for (let c = 0; c < size; c++) {
      for (let i = 0; i < n; i++) out[i * size + c] = data[i * size + c] * (1 - 2 / degree[i])
      for (let i = 0; i < q; i++) {
        const k = i * 4
        out[(n + i) * size + c] =
          0.25 *
          (data[quads[k] * size + c] +
            data[quads[k + 1] * size + c] +
            data[quads[k + 2] * size + c] +
            data[quads[k + 3] * size + c])
      }
      for (let i = 0; i < edges.length; i += 4) {
        const a = edges[i],
          b = edges[i + 1],
          u = a * size + c,
          v = b * size + c
        const fc = 0.5 * (out[edges[i + 2] * size + c] + out[edges[i + 3] * size + c])
        out[(n + q + i / 4) * size + c] = 0.25 * (data[u] + data[v] + fc * 2)
        out[u] += (data[v] + fc) / degree[a] ** 2
        out[v] += (data[u] + fc) / degree[b] ** 2
      }
    }
    return out
  }
  return {
    count,
    smooth,
    faces: new Uint16Array(faces),
    wire: new Uint16Array(wire),
    occ: smooth(ao, 1),
  }
}

const bell = (x, s) => Math.exp((-x * x) / (2 * s * s))
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}
const signed = (a) => (a < 0 ? [-a, 1 + a, 0] : [0, 1 - a, a])

// Bust style modifiers for realistic female breast shaping
const BUST_TYPES = {
  Natural: { grav: 0.44, upper: 0.02, lateral: 0.14, sep: 0.02, lift: 0.0 },
  Teardrop: { grav: 0.78, upper: -0.22, lateral: 0.20, sep: 0.08, lift: -0.08 },
  Perky: { grav: 0.12, upper: 0.26, lateral: 0.04, sep: -0.06, lift: 0.16 },
  Full: { grav: 0.34, upper: 0.42, lateral: 0.26, sep: -0.16, lift: 0.05 },
  Athletic: { grav: 0.16, upper: 0.08, lateral: -0.06, sep: 0.14, lift: 0.12 },
}

function blend(p) {
  const pos = new Float32Array(stride)
  const sex = clamp((p.frame ?? 50) / 100, 0, 1)
  const femWeight0 = 1 - sex
  // Keep female muscle slider sleek & toned rather than inflating boxy male bulk
  const rawMuscle = ((p.muscle ?? 50) - 50) / 50
  const effMuscle = rawMuscle * (1 - (rawMuscle > 0 ? 0.38 : 0.16) * femWeight0)
  const muscle = signed(effMuscle)
  const rawMass = ((p.mass ?? 50) - 50) / 50
  const effMass = rawMass > 0 ? rawMass * (1 - femWeight0 * 0.18) : rawMass
  const mass = signed(effMass)
  for (let i = 0; i < stride; i++) pos[i] = targets[i] / 3000
  for (let k = 1; k < 18; k++) {
    const factor = ((k < 9 ? 1 - sex : sex) * muscle[Math.floor(k / 3) % 3] * mass[k % 3]) / 3000
    if (factor > 0) for (let i = 0; i < stride; i++) pos[i] += targets[stride * k + i] * factor
  }
  const pelvis = pos[3 * n + 1],
    pelvisZ = pos[3 * n + 2],
    shoulder = pos[3 * (n + 11) + 1],
    hipX = pos[3 * (n + 14)]
  const len = shoulder - pelvis
  const shoulderX = pos[(n + 11) * 3],
    shoulderZ = pos[(n + 11) * 3 + 2]
  const neckY = pos[(n + 5) * 3 + 1],
    headY = pos[(n + 6) * 3 + 1],
    headZ = pos[(n + 6) * 3 + 2]
  const iEye = joints.indexOf('l-eye')
  const eyeY = pos[(n + iEye) * 3 + 1]
  const lKneeY = pos[(n + 15) * 3 + 1],
    lAnkleY = pos[(n + 16) * 3 + 1],
    lUpperLegY = pos[(n + 14) * 3 + 1]
  const lElbowX = pos[(n + 12) * 3],
    lElbowY = pos[(n + 12) * 3 + 1]

  const chestDepthP = p.chestDepth ?? 0
  const abdomenP = p.abdomen ?? 0
  const pelvisDepthP = p.pelvisDepth ?? 0
  const neckP = p.neck ?? 0
  const postureP = p.posture ?? 0
  const trapsP = p.traps ?? 0
  const deltsP = p.deltoids ?? 0
  const pecsP = p.pecs ?? 0
  const latsP = p.lats ?? 0
  const glutesP = p.glutes ?? 0
  const gluteLiftP = p.gluteLift ?? 0
  const thighsP = p.thighs ?? 0
  const calvesP = p.calves ?? 0
  const bicepsP = p.biceps ?? 0

  // Female anatomical structure sliders
  const femWeight = clamp(1 - sex, 0, 1)
  const ribTaperP = (p.ribTaper ?? (p.sex === 'female' ? 12 : 0)) / 100
  const hipCurveP = (p.hipCurve ?? (p.sex === 'female' ? 18 : 0)) / 100
  const bustType = BUST_TYPES[p.bustType ?? 'Natural'] ?? BUST_TYPES.Natural
  const bustSizeP = (p.bustSize ?? (p.sex === 'female' ? 50 : 0)) / 100
  const bustGravityP = ((p.bustGravity ?? 38) / 100) * 0.75 + bustType.grav * 0.35
  const bustLiftP = (p.bustLift ?? 0) / 100 + bustType.lift
  const bustSepP = (p.bustSep ?? 0) / 100 + bustType.sep
  const bustUpperP = (p.bustUpper ?? 0) / 100 + bustType.upper
  const bustLateralP = (p.bustLateral ?? 0) / 100 + bustType.lateral
  const pecShelfP = (p.pecShelf ?? (p.sex === 'male' ? 35 : 0)) / 100
  const monsP = (p.monsPubis ?? 0) / 100

  // Face shape & expression sliders
  const jawWidthP = (p.jawWidth ?? 0) / 100
  const chinShapeP = (p.chinShape ?? 0) / 100
  const cheekP = (p.cheekbones ?? 0) / 100
  const noseP = (p.noseSize ?? 0) / 100
  const lipFullP = (p.lipFullness ?? 0) / 100
  const eyeSizeP = (p.eyeSize ?? 0) / 100
  const browRidgeP = (p.browRidge ?? 0) / 100

  const exprSmile = (p.exprSmile ?? 0) / 100
  const exprMouthOpen = (p.exprMouthOpen ?? 0) / 100
  const exprBrowRaise = (p.exprBrowRaise ?? 0) / 100
  const exprEyeSquint = (p.exprEyeSquint ?? 0) / 100
  const exprSmirk = (p.exprSmirk ?? 0) / 100

  const pucker = clamp((p.exprPucker ?? 0) / 100, 0, 1)
  const browTilt = clamp((p.exprBrowTilt ?? 0) / 100, -1, 1)

  // Local segment frames keep radial edits perpendicular to the bone, even
  // on the bent rest arm. Read joint positions before warp changes them.
  function segment(a,b) {
    const o=new V().fromArray(pos,(n+a)*3)
    const d=new V().fromArray(pos,(n+b)*3).sub(o), inv=1/d.lengthSq()
    return (x,y,z)=>{
      const u=x-o.x,v=y-o.y,w=z-o.z,t=(u*d.x+v*d.y+w*d.z)*inv
      return [t,u-d.x*t,v-d.y*t,w-d.z*t]
    }
  }
  const forearm=segment(12,13),shin=segment(15,16),thigh=segment(14,15)
  const sculpt=k=>clamp(p[k]??0,-20,20)/100
  function warp(i, arm, leg, head, isJoint = false) {
    const k = i * 3
    let x = pos[k],
      y = pos[k + 1],
      z = pos[k + 2]
    const ax = Math.abs(x),
      side = Math.sign(x),
      t = (y - pelvis) / len
    const torso = clamp(1 - arm - leg - head, 0, 1)
    const front = smoothstep(-0.15, 0.55, z - pelvisZ)
    const back = smoothstep(0.15, -0.55, z - pelvisZ)

    const chestBand = bell(t - 0.76, 0.18) * torso
    const waistBand = bell(t - 0.34 - (p.waistHeight ?? 0) * 0.0035, 0.173) * torso
    const hipBand = bell(t - 0.01, 0.21) * torso
    const dx = (p.shoulders ?? 0) * 0.01

    // Core proportions (leaner lateral scaling on female torso so sliders refine silhouette instead of bulking)
    const fLean = 1 - femWeight * 0.32
    const chestEff = (p.chest ?? 0) * ((p.chest ?? 0) > 0 ? fLean : 1)
    const shEff = dx * (dx > 0 ? fLean : 1)
    let nx =
      x *
        (1 +
          0.01 * (chestEff * chestBand + (p.waist ?? 0) * waistBand + (p.hips ?? 0) * hipBand) +
          shEff * bell(t - 0.98, 0.14) * torso) +
      side * (arm * shEff * shoulderX + leg * hipX * (p.hips ?? 0) * 0.01)
    const waistZScale = 0.003 * (1 - femWeight * 0.35)
    let nz =
      pelvisZ + (z - pelvisZ) * (1 + 0.0015 * (chestEff * chestBand + (p.hips ?? 0) * hipBand) + waistZScale * (p.waist ?? 0) * waistBand)

    // Female anatomical ribcage taper, graceful back contour & hourglass iliac/trochanteric hip sweep
    if (!isJoint && ribTaperP !== 0) {
      const ribBand = bell(t - 0.46, 0.16) * torso
      nx *= 1 - ribTaperP * 0.105 * ribBand
      nz = pelvisZ + (nz - pelvisZ) * (1 - ribTaperP * 0.020 * ribBand)
    }
    if (!isJoint && femWeight > 0) {
      // AAA Studio Female Skeletal & Soft-Tissue Silhouette (Balanced Supermodel / MetaHuman Proportions)
      // 1. Balanced, poised feminine shoulders (NOT over-narrowed — harmonizes 1:1 with hips!)
      const shSoft = bell(t - 0.96, 0.15) * smoothstep(0.62, 1.68, ax) * (torso + arm * 0.65)
      nx -= side * femWeight * 0.030 * shSoft
      const trapSoft = bell(t - 1.04, 0.11) * bell(ax - 0.66, 0.52) * (torso + arm * 0.30 + head * 0.12)
      y -= femWeight * 0.036 * trapSoft
      // Slender, graceful neck
      const neckSlim = bell((y - neckY) / len, 0.11) * (1 - arm - leg)
      nx *= 1 - femWeight * 0.055 * neckSlim
      nz = pelvisZ + (nz - pelvisZ) * (1 - femWeight * 0.040 * neckSlim)
      // High, sleek feminine waist (lateral X taper + subtle convex lower-belly curve!)
      const waistPinch = bell(t - 0.38, 0.15) * torso
      nx *= 1 - femWeight * 0.018 * waistPinch
      // Soft natural feminine lower-abdominal contour (t ~ 0.06..0.22, below navel)
      const lowerBellySoft = bell(t - 0.12, 0.10) * bell(ax, 0.68) * front * torso
      nz += femWeight * 0.042 * lowerBellySoft
      // High, rounded iliac hip sweep flowing smoothly into trochanter & long tapered thigh (zero pear bulge!)
      const highHip = bell(t + 0.02, 0.18) * smoothstep(0.45, 1.38, ax) * (torso + leg * 0.65)
      nx += side * femWeight * 0.034 * highHip
      // Sculpted female legs: graceful anterior quad, anatomical knee/patella & popliteal hollow, gastrocnemius calf, slender ankle
      if (leg > 0.2) {
        const thighT = (lUpperLegY - y) / Math.max(0.5, lUpperLegY - lKneeY)
        const quadSweep = bell(thighT - 0.42, 0.25) * leg * front
        const hamSweep = bell(thighT - 0.30, 0.26) * leg * back
        // Subtle patella (kneecap) forward definition + popliteal hollow behind knee
        const kneePatella = bell(thighT - 0.98, 0.09) * leg * front
        const kneeBack = bell(thighT - 0.98, 0.10) * leg * back
        nz += femWeight * (0.046 * quadSweep - 0.034 * hamSweep + 0.032 * kneePatella + 0.036 * kneeBack)
        // Gently streamline overly-wide MakeHuman upper-outer thigh saddlebag
        const saddleTrim = bell(thighT - 0.14, 0.16) * smoothstep(0.95, 1.55, ax) * leg
        nx -= side * femWeight * 0.035 * saddleTrim
        const shinT = (lKneeY - y) / Math.max(0.5, lKneeY - lAnkleY)
        const calfCurve = bell(shinT - 0.27, 0.19) * leg * back
        const ankleSlim = smoothstep(0.56, 0.96, shinT) * leg
        nz -= femWeight * 0.072 * calfCurve
        const legCx = side * (pos[(n + 15) * 3] + (pos[(n + 16) * 3] - pos[(n + 15) * 3]) * clamp(shinT, 0, 1))
        nx -= (nx - legCx) * femWeight * 0.082 * ankleSlim
      }
      // Delicate feminine forearm & wrist taper
      if (arm > 0.35) {
        const armSpan = Math.hypot(lElbowX - shoulderX, lElbowY - shoulder)
        const armT = clamp(Math.hypot(ax - shoulderX, y - shoulder) / Math.max(0.5, armSpan), 0, 2.0)
        const wristSlim = smoothstep(1.12, 1.85, armT) * arm
        const acx = side * (shoulderX + (lElbowX - shoulderX) * clamp(armT, 0, 1))
        nx -= (nx - acx) * femWeight * 0.085 * wristSlim
      }
      // Graceful upper-back taper, natural lumbar lordosis & heart-shaped rounded glutes
      const upperBackTaper = bell(t - 0.68, 0.18) * smoothstep(0.62, 1.48, ax) * back * torso
      nx -= side * femWeight * 0.038 * upperBackTaper
      const lumbarArch = bell(t - 0.24, 0.17) * bell(ax, 1.25) * back * torso
      nz += femWeight * 0.052 * lumbarArch
      // Heart-shaped female glutes: upper-outer gluteus medius shelf + full lower-central gluteus maximus
      const femGluteUpper = bell(t + 0.02, 0.14) * bell(ax - 0.62, 0.56) * back * torso
      const femGluteMain = bell(t + 0.11, 0.19) * bell(ax - 0.50, 0.58) * back * (torso + leg * 0.78)
      nz -= femWeight * (0.028 * femGluteUpper + 0.052 * femGluteMain)
    }
    if (!isJoint && hipCurveP !== 0) {
      // Smooth high-hip to trochanter hourglass sweep (no abrupt saddlebag!)
      const hipSweep = bell(t + 0.05, 0.20) * smoothstep(0.45, 1.38, ax) * (torso + leg * 0.72)
      nx += side * hipCurveP * 0.20 * hipSweep
      nz -= hipCurveP * 0.055 * bell(t + 0.08, 0.19) * back * (torso + leg * 0.55)
    }

    // Front/back depth proportions
    nz += chestDepthP * 0.0085 * chestBand * (front * 1.05 - back * 0.45)
    nz += abdomenP * 0.011 * bell(t - 0.24, 0.16) * bell(ax, 1.05) * front * torso
    nz += pelvisDepthP * 0.008 * hipBand * (front * 0.65 - back * 0.85)

    // Independently adjust front profile, iliac width and lumbar curvature.
    // Move the whole cross section for lordosis so it preserves torso depth.
    const lumbar = bell(t - 0.27, 0.195) * (torso + 0.3 * leg)
    nz += (p.lumbar ?? 0) * 0.008 * lumbar
    if (!isJoint) {
      nz += (p.lowerAbdomen ?? 0) * 0.008 * bell(t - 0.085, 0.104) * bell(ax, 0.75) * front * torso
      // Lower ribs arc up towards the sternum. Paired rectus columns
      // fade into the softer lower abdomen, not a row of separate bumps.
      const arch = .535 - .114 * smoothstep(.12,1.24,ax)
      const ribs = sculpt('costalArch') * torso * bell(t-arch,.079)
      nz += .32 * ribs * bell(ax-.74,.38) * front
      nx += .24 * ribs * side * smoothstep(.68,1.32,ax)
      const tone = sculpt('abdominalTone') * front * torso * bell(t-.307,.166)
      const column = bell(ax-.315,.205) - .28*bell(ax,.103) - .32*bell(ax-.69,.124)
      nz += tone * .30 * column * (1-.23*bell(t-.277,.033))
      const crest = bell(t - 0.065, 0.10) * smoothstep(0.48, 1.3, ax)
      nx += side * (p.iliacWidth ?? 0) * 0.007 * crest * (torso + leg * 0.4)
      // Slope rotates the outer shoulder around the collar, without widening it.
      y -= (p.shoulderSlope ?? 0) * 0.008 * smoothstep(0.52, 1.6, ax) * bell(t - 1, 0.135) * torso
    }

    // Posture S-curve (graceful natural lumbar lordosis + thoracic poise)
    const naturalLordosis = postureP + femWeight * 1.5
    if (naturalLordosis !== 0) {
      const curve =
        naturalLordosis * 0.0075 * (bell(t - 0.22, 0.20) - 0.65 * bell(t - 0.72, 0.24)) * (torso + arm * 0.5)
      nz += curve
    }

    // Neck thickness
    if (neckP !== 0) {
      const neckMask = bell((y - neckY) / len, 0.11) * (1 - arm - leg)
      nx *= 1 + neckP * 0.007 * neckMask
      nz = pelvisZ + (nz - pelvisZ) * (1 + neckP * 0.007 * neckMask)
    }

    if (!isJoint) {
      // Trapezius & clavicle slope
      if (trapsP !== 0) {
        const trapMask = bell(t - 1.06, 0.11) * bell(ax - 0.65, 0.52) * (torso + head * 0.2)
        y += trapsP * 0.0085 * trapMask
        nz -= trapsP * 0.003 * trapMask * back
      }

      // Lats (V-taper back & lateral ribcage)
      if (latsP !== 0) {
        const latMask = bell(t - 0.68, 0.17) * smoothstep(0.55, 1.25, ax) * torso
        nx += side * latsP * 0.0095 * latMask
        nz -= latsP * 0.0055 * latMask * back
      }

      // Deltoid cap
      if (deltsP !== 0 && arm > 0.15) {
        const dSh = Math.hypot(ax - shoulderX, y - shoulder, z - shoulderZ)
        const deltMask = bell(dSh, 0.72) * arm
        nx += side * deltsP * 0.0085 * deltMask
        y += deltsP * 0.0035 * deltMask * smoothstep(shoulder - 0.2, shoulder + 0.4, y)
        nz += (z - shoulderZ) * deltsP * 0.006 * deltMask
      }

      // Biceps & upper arm fullness
      if (bicepsP !== 0 && arm > 0.35) {
        const armSpan = Math.hypot(lElbowX - shoulderX, lElbowY - shoulder)
        const armT = clamp(Math.hypot(ax - shoulderX, y - shoulder) / Math.max(0.5, armSpan), 0, 1.8)
        const bicepMask = bell(armT - 0.52, 0.28) * arm
        const foreMask = bell(armT - 1.25, 0.28) * arm * 0.55
        const radial = (bicepMask + foreMask) * bicepsP * 0.0065
        const cx = side * (shoulderX + (lElbowX - shoulderX) * clamp(armT, 0, 1))
        const cy = shoulder + (lElbowY - shoulder) * clamp(armT, 0, 1)
        nx += (x - cx) * radial * 2.2
        y += (y - cy) * radial * 1.4
        nz += (z - shoulderZ) * radial * 2.2
      }

      // Gluteus maximus broad rounded volume, upper glute medius shelf & smooth hamstring blend
      if (glutesP !== 0 || gluteLiftP !== 0) {
        const gluteMask =
          bell(t + 0.09, 0.21) * bell(ax - 0.56, 0.64) * back * (torso + leg * 0.78)
        const lowerRound =
          bell(t + 0.16, 0.14) * bell(ax - 0.54, 0.58) * back * (torso + leg * 0.85)
        const upperGlute = bell(t - 0.01, 0.13) * bell(ax - 0.52, 0.56) * back * torso
        nz -= glutesP * (0.0064 * gluteMask + 0.0022 * lowerRound) + gluteLiftP * 0.0045 * (upperGlute - 0.83 * lowerRound)
        y += (glutesP * 0.0018 + gluteLiftP * 0.0055) * gluteMask * smoothstep(pelvis - 1.2, pelvis + 0.1, y)
        nx += side * glutesP * 0.0016 * gluteMask * smoothstep(0.25, 1.08, ax)
      }

      // Thighs (quadriceps, hamstrings & feminine inner/outer contour)
      if (thighsP !== 0 && leg > 0.2) {
        const thighT = (lUpperLegY - y) / Math.max(0.5, lUpperLegY - lKneeY)
        const thighMask = bell(thighT - 0.44, 0.26) * leg
        const cx = side * (hipX + (pos[(n + 15) * 3] - hipX) * clamp(thighT, 0, 1))
        const cz = pelvisZ + (pos[(n + 15) * 3 + 2] - pelvisZ) * clamp(thighT, 0, 1)
        nx += (x - cx) * thighsP * 0.0085 * thighMask
        nz += (z - cz) * thighsP * 0.0095 * thighMask
      }

      // Calves (gastrocnemius)
      if (calvesP !== 0 && leg > 0.2) {
        const shinT = (lKneeY - y) / Math.max(0.5, lKneeY - lAnkleY)
        const calfMask = bell(shinT - 0.34, 0.22) * leg
        const cx = side * (pos[(n + 15) * 3] + (pos[(n + 16) * 3] - pos[(n + 15) * 3]) * clamp(shinT, 0, 1))
        const cz = pos[(n + 15) * 3 + 2]
        nx += (x - cx) * calvesP * 0.009 * calfMask
        nz += (z - cz) * calvesP * 0.011 * calfMask * (z < cz ? 1.35 : 0.65)
      }

      // Male Pectoral macro fullness
      const pecAmount = (pecsP * 0.01 + pecShelfP * 0.34 * sex) * torso * front
      if (Math.abs(pecAmount) > 0.001) {
        const pecX = bell(ax - 0.72, 0.52) * smoothstep(0.04, 0.24, ax)
        const pecY = bell(t - 0.74, 0.105)
        const shelf = smoothstep(0.60, 0.69, t)
        nz += pecAmount * 0.44 * pecX * pecY * shelf
      }

      // Smooth deformation of the clothed chest. A compact C2 falloff
      // avoids the ring produced by a truncated spherical cap. Keep the
      // sternum fixed and distribute lift across the existing base mesh.
      if (femWeight > 0 && front > 0 && torso > 0) {
        const size = clamp(bustSizeP, 0, 1)
        const drop = bustGravityP * (0.32 + 0.68 * size)
        const cx = 0.83 + 0.30 * bustSepP
        const cy = 0.735 + 0.045 * bustLiftP - 0.035 * drop
        const dx = (ax - cx) / (0.90 + 0.22 * size + 0.19 * bustLateralP)
        const dy = (t - cy) / (0.175 + 0.036 * size)
        // Gravity loads the lower pole and lengthens the upper slope.
        // Spread the root towards the side, blending across the rib cage.
        const slope = smoothstep(-.48,.55,dy)
        const r2 = dx*dx*(1-.18*smoothstep(.12,1,dx)) + dy*dy*(1.24-.47*slope)
        const weight = Math.pow(Math.max(0, 1 - 0.47 * r2), 3) *
          front * torso * femWeight * smoothstep(0, 0.36, ax)
        const upper = smoothstep(-0.2, 0.86, dy)
        const outer = smoothstep(-0.12, 0.94, dx)
        nz += weight * ((size - 0.33) * 0.72 + 0.24 * bustUpperP * upper +
          0.14 * bustLateralP * outer - 0.12 * drop * dy)
        const root = front*torso*femWeight*bell(ax-.92,.52)*bell(t-.70,.133)*smoothstep(0,.48,ax)
        nz += root * (.115*size - .055*drop*dy)
        y += (.68*weight+.32*root) * (0.36 * bustLiftP - 0.27 * drop)
        nx += side * weight * (0.29 * bustSepP + 0.24 * bustLateralP * outer - 0.065)
      }

      // Mons pubis anatomical mound
      if (monsP !== 0 && front > 0.1 && torso > 0.2) {
        const monsMask = bell(t + 0.105, 0.082) * bell(ax, 0.44) * front * torso
        nz += monsP * 0.34 * monsMask
      }

      // Use neutral-space landmarks so the lower face tracks each morph.
      if (head > 0.35 && y > neckY + 0.15) {
        const ax = Math.abs(faceReference[k])
        const dyEye = faceReference[k+1]
        const eyeX = 0.284
        const fFront = smoothstep(-0.68, 0.08, faceReference[k+2])
        if (femWeight > 0.30) {
          const fw = femWeight
          // Smooth, recessed brow ridge & softly rounded forehead
          const fBrow = bell(dyEye - 0.14, 0.09) * bell(ax - 0.20, 0.28) * fFront * head
          nz -= fw * 0.038 * fBrow
          // Sleek V-oval jawline taper (higher gonial angle, zero heavy square jaw)
          const fJaw = bell(dyEye + 0.64, 0.23) * smoothstep(0.14, 0.54, ax) * head
          nx -= side * fw * 0.033 * fJaw
          // Delicate, slightly narrower & gently lifted chin
          const fChin = bell(dyEye + 0.82, 0.13) * bell(ax, 0.22) * fFront * head
          nx *= 1 - fw * 0.038 * fChin
          y += fw * 0.032 * fChin
          nz -= fw * 0.018 * fChin
          // High, softly sculpted cheekbones (zygomatic arch)
          const fCheek = bell(dyEye + 0.18, 0.14) * bell(ax - 0.39, 0.17) * fFront * head
          nx += side * fw * 0.022 * fCheek
          nz += fw * 0.034 * fCheek
          // Refined, narrower nose bridge & delicately upturned tip
          const fNose = bell(dyEye + 0.25, 0.15) * bell(ax, 0.12) * fFront * head
          nx *= 1 - fw * 0.125 * fNose
          nz -= fw * 0.030 * fNose
          const fNoseTip = bell(dyEye + 0.33, 0.065) * bell(ax, 0.085) * fFront * head
          y += fw * 0.020 * fNoseTip
          // Fuller, softly sculpted Cupid's-bow vermilion lips
          const fLip = bell(dyEye + 0.61, 0.075) * bell(ax, 0.18) * fFront * head
          nz += fw * 0.021 * fLip
        }

        // Isolate the lower facial third from the orbit and scalp.
        const mid=fFront*head
        const lowerFace=smoothstep(.08,.91,-dyEye)*smoothstep(-1.52,-1.05,dyEye)
        y-=sculpt('faceLength')*.54*lowerFace*head
        y-=sculpt('noseLength')*.38*bell(dyEye+.32,.117)*bell(ax,.135)*mid
        nx+=x*sculpt('mouthWidth')*bell(dyEye+.615,.114)*bell(ax,.29)*mid
        y+=sculpt('browHeight')*.25*bell(dyEye-.164,.063)*bell(ax-.26,.23)*mid
        nz+=sculpt('cheekVolume')*.34*bell(dyEye+.397,.164)*bell(ax-.40,.16)*mid
        // Jaw width & taper
        if (jawWidthP !== 0) {
          const jawMask = bell(dyEye + 0.66, 0.22) * smoothstep(0.16, 0.54, ax) * head
          nx += side * jawWidthP * 0.22 * jawMask
        }
        // Chin projection & length
        if (chinShapeP !== 0) {
          const chinMask = bell(dyEye + 0.88, 0.12) * bell(ax, 0.24) * fFront * head
          nz += chinShapeP * 0.16 * chinMask
          y -= chinShapeP * 0.09 * chinMask
        }
        // Cheekbones (zygomatic arch)
        if (cheekP !== 0) {
          const cheekMask = bell(dyEye + 0.20, 0.15) * bell(ax - 0.42, 0.18) * fFront * head
          nx += side * cheekP * 0.14 * cheekMask
          nz += cheekP * 0.12 * cheekMask
        }
        // Nose bridge & tip
        if (noseP !== 0) {
          const noseMask = bell(dyEye + 0.26, 0.16) * bell(ax, 0.14) * fFront * head
          nz += noseP * 0.16 * noseMask
          nx += side * noseP * 0.05 * bell(dyEye + 0.323, 0.09) * bell(ax - 0.09, 0.08) * fFront * head
        }
        // Lip fullness (distinct upper + lower vermilion plumpness)
        if (lipFullP !== 0) {
          const lipMask = bell(dyEye + 0.608, 0.078) * bell(ax, 0.21) * fFront * head
          nz += lipFullP * 0.12 * lipMask
          y += (dyEye + 0.614) * lipFullP * 0.58 * lipMask
        }
        // Eye aperture & brow ridge
        if (eyeSizeP !== 0) {
          const eyeMask = bell(dyEye + 0.005, 0.095) * bell(ax - eyeX, 0.14) * fFront * head
          y += Math.sign(dyEye + 0.005) * eyeSizeP * 0.042 * eyeMask
        }
        if (browRidgeP !== 0) {
          const browMask = bell(dyEye - 0.135, 0.085) * bell(ax - 0.25, 0.24) * fFront * head
          nz += browRidgeP * 0.095 * browMask
        }

        // Separate lip-corner pulls and cheek compression. Fade the
        // asymmetry across the midline to keep the philtrum continuous.
        const sideSmile = clamp(exprSmile + exprSmirk * side * smoothstep(0, 0.13, ax), -0.72, 1)
        const corner = bell(dyEye + 0.615, 0.183) * bell(ax - 0.237, 0.175) * fFront * head
        const smile = Math.max(0, sideSmile)
        const cheek = bell(dyEye + 0.253, 0.168) * bell(ax - 0.36, 0.182) * fFront * head
        const lips = bell(dyEye + 0.613, 0.113) * bell(ax, 0.217) * fFront * head
        const pull = smoothstep(0.035, 0.26, ax)
        y += sideSmile * (0.013 + 0.088 * pull) * corner + smile * 0.048 * cheek
        nx += side * (0.049 * sideSmile * smoothstep(0, 0.17, ax) * corner - ax * pucker * 0.43 * lips)
        nz += smile * (0.046 * cheek - 0.037 * corner) + pucker * 0.114 * lips
        if (exprMouthOpen > 0) {
          const jw = jawWeight[i]
          const pivotY = eyeY - 0.28, pivotZ = headZ - 0.08
          const ang = exprMouthOpen * 0.225 * jw
          const cA = Math.cos(ang), sA = Math.sin(ang)
          const ryJ = y - pivotY, rzJ = nz - pivotZ
          y = pivotY + ryJ * cA - rzJ * sA
          nz = pivotZ + ryJ * sA + rzJ * cA
          y += exprMouthOpen * (1-jw) * 0.028 * lips
        }
        const brow = bell(dyEye - 0.178, 0.135) * bell(ax - 0.261, 0.211) * fFront * head
        const inner = smoothstep(0.4,0.12,ax)
        const raise = exprBrowRaise * (exprBrowRaise < 0 ? 1.45*inner - 0.2 : 1) + browTilt * side * smoothstep(0,0.18,ax) * 0.72
        y += raise * 0.106 * brow * smoothstep(0.056, 0.161, dyEye)
        nx -= side * Math.max(0,-raise) * 0.046 * brow * inner * smoothstep(0,0.13,ax)
        nz += Math.max(0,-raise) * 0.045 * brow * inner
        // Eye aperture tracks the curved surface of the globe.
        const aperture = bell(ax-eyeX, 0.11) * fFront * head
        const upper = bell(dyEye - 0.048, 0.043) * aperture
        const lower = bell(dyEye + 0.048, 0.043) * aperture
        y += exprEyeSquint * (0.037 * lower - 0.042 * upper)
        nz += Math.max(0,exprEyeSquint) * 0.012 * (upper + lower)
      }
    }
    if (!isJoint) {
      if(arm>.001){
        const [u,rx,ry,rz]=forearm(ax,pos[k+1],z)
        const delta=arm*(sculpt('forearm')*bell(u-.37,.23)+sculpt('wristWidth')*bell(u-.96,.135))
        nx+=side*rx*delta; y+=ry*delta; nz+=rz*delta
      }
      if(leg>.001){
        const [u,rx,ry,rz]=shin(ax,pos[k+1],z)
        const ankle=leg*sculpt('ankleWidth')*bell(u-.89,.118)
        nx+=side*rx*ankle; nz+=rz*ankle; y+=ry*ankle
        // The medial calf belly ends lower than the lateral head.
        const a=leg*sculpt('calfPeak')*smoothstep(-.1,-.38,rz)
        nz-=a*.45*bell(u-.30+.067*Math.tanh(rx*6),.128)
        const [v,dx,dy,dz]=thigh(ax,pos[k+1],z)
        const sweep=sculpt('quadSweep')*leg*bell(v-.51,.235)*smoothstep(-.09,.36,dx)
        nx+=side*dx*sweep; nz+=dz*sweep; y+=dy*sweep
        nz+=leg*sculpt('kneeForm')*.34*bell(v-.99,.063)*bell(dx,.24)*smoothstep(.04,.31,dz)
      }
      const oblique=sculpt('obliques')*torso*bell(t-.37,.162)*smoothstep(.48,1.36,ax)
      nx+=side*oblique*.56; nz+=oblique*.22*front
      const collar=bell(t-.968+.019*Math.cos(ax*4),.025)*bell(ax-.83,.54)
      nz+=sculpt('clavicle')*.32*front*torso*collar
    }
    // Arm length, head size, leg length
    const armOffset = arm * (p.arms ?? 0) * 0.01,
      headOffset = head * (p.headSize ?? 0) * 0.01
    nx += armOffset * (x - side * shoulderX) + x * headOffset
    y += armOffset * (y - shoulder) + headOffset * (y - headY)
    nz += armOffset * (z - shoulderZ) + headOffset * (z - headZ)
    y += (p.legs ?? 0) * 0.01 * clamp(y - pelvis, -len * 1.8, 0)

    pos[k] = nx
    pos[k + 1] = y
    pos[k + 2] = nz
  }

  for (let i = 0; i < n; i++) {
    let a = 0,
      l = 0,
      h = 0
    for (let j = i * 4; j < i * 4 + 4; j++) {
      const b = bones[j],
        w = weights[j] / 255
      if (b === 3) h += w
      if (b >= 4) (b - 4) % 6 < 3 ? (a += w) : (l += w)
    }
    warp(i, a, l, h, false)
  }
  const J = {}
  joints.forEach((name, i) => {
    warp(
      i + n,
      +/shoulder|elbow|hand/.test(name),
      +/leg|knee|ankle|foot/.test(name),
      +/head|eye|jaw/.test(name),
      true,
    )
    J[name] = new V().fromArray(pos, (n + i) * 3)
  })
  let lo = Infinity,
    hi = -Infinity
  for (let i = 1; i < n * 3; i += 3) {
    lo = Math.min(lo, pos[i])
    hi = Math.max(hi, pos[i])
  }
  return { pos, J, scale: ((p.height ?? 175) * 0.01) / (hi - lo) }
}

// High-resolution anatomical micro-sculpting, dynamic AO & per-vertex skin-tone + sun-kissed/tan-line gradients
function applyHighResAnatomyAndSkin(
  P,
  occ,
  skinTint,
  restSmooth,
  torsoMaskSmooth,
  armMaskSmooth,
  legMaskSmooth,
  headMaskSmooth,
  mouthBagSmooth,
  J,
  p,
  mat,
  scale,
  correction,
) {
  const count = P.length / 3
  const sex = clamp((p.frame ?? 50) / 100, 0, 1)
  const femWeight = 1 - sex
  const fullAnatomy = (p.anatomyDetail ?? 'full') === 'full'

  const pelY = J.pelvis.y
  const pelZ = J.pelvis.z
  const shY = J['l-shoulder'].y
  const len = shY - pelY
  const sFactor = scale * correction
  const eyeX = J['l-eye'].x
  const eyeY = J['l-eye'].y
  const eyeZ = J['l-eye'].z
  const headZ = J.head.z

  const muscleNorm = clamp((p.muscle ?? 50) / 100, 0, 1)
  const absStrength = clamp((p.abs ?? Math.round(muscleNorm * 55)) / 100, 0, 1)
  const clavStrength = clamp(((p.traps ?? 0) + 22) / 50, 0, 1.4) * (0.45 + 0.55 * muscleNorm + 0.25 * femWeight)
  const nippleDetail = !fullAnatomy || p.clothTop && p.clothTop !== "None" ? 0 : clamp((p.nippleDetail ?? 58) / 100, 0, 1)
  const areolaScale = 0.72 + clamp((p.areolaSize ?? 50) / 100, 0, 1) * 0.62
  const pecShelf = clamp((p.pecShelf ?? (p.sex === 'male' ? 40 : 0)) / 100, 0, 1) * sex

  const bustType = BUST_TYPES[p.bustType ?? 'Natural'] ?? BUST_TYPES.Natural
  const bustSize = clamp((p.bustSize ?? (p.sex === 'female' ? 50 : 0)) / 100, 0, 1)
  const bustGravity = ((p.bustGravity ?? 38) / 100) * 0.75 + bustType.grav * 0.35
  const bustLift = (p.bustLift ?? 0) / 100 + bustType.lift
  const bustSep = (p.bustSep ?? 0) / 100 + bustType.sep

  // Female pelvic sliders & style presets
  const fStyle = p.femalePelvicStyle ?? 'Natural'
  const fStyleMul =
    fStyle === 'Defined' ? 1.25 : fStyle === 'Soft' ? 0.72 : fStyle === 'Athletic' ? 0.92 : 1.0
  const pelvicIntensity = fullAnatomy ? clamp((p.pelvicDetail ?? 75) / 100, 0, 1) * fStyleMul : 0
  const labiaOuter = clamp((p.labiaOuter ?? p.labiaContour ?? 62) / 100, 0, 1) * femWeight * pelvicIntensity
  const labiaInner = clamp((p.labiaInner ?? 45) / 100, 0, 1) * femWeight * pelvicIntensity
  const cleftDepth = clamp((p.cleftDepth ?? 68) / 100, 0, 1) * femWeight * pelvicIntensity
  const inguinalCrease = clamp((p.inguinalCrease ?? 52) / 100, 0, 1) * (fullAnatomy ? 1 : 0.35)

  // Sun-kissed / tan-line body gradient settings
  const tanOn = !!p.tanEnabled
  const tanStyle = p.tanStyle ?? 'Sun-Kissed'
  const tanInt = clamp((p.tanIntensity ?? 52) / 100, 0, 1)
  const tanSoft = clamp((p.tanSoftness ?? 55) / 100, 0.04, 1)
  const tanWarmth = clamp((p.tanWarmth ?? 15) / 50, -1, 1)

  const getBasis = (m) => {
    const e = m.elements
    return {
      rx: new V(e[0], e[1], e[2]).normalize(),
      ry: new V(e[4], e[5], e[6]).normalize(),
      rz: new V(e[8], e[9], e[10]).normalize(),
    }
  }
  const bPelvis = getBasis(mat[0])
  const bSpine = getBasis(mat[1])
  const bTorso = getBasis(mat[2])

  // Lock (nipX, nipT) directly to MakeHuman's EXACT native female nipple vertex cluster (v8453/8454/8455) in restSmooth!
  let nipX = 0.94
  let nipT = 0.715
  if (femWeight > 0.40 && count > 8455) {
    const nx0 = (Math.abs(restSmooth[8453 * 3]) + Math.abs(restSmooth[8454 * 3]) + Math.abs(restSmooth[8455 * 3])) / 3
    const ny0 = (restSmooth[8453 * 3 + 1] + restSmooth[8454 * 3 + 1] + restSmooth[8455 * 3 + 1]) / 3
    nipX = nx0
    nipT = (ny0 - pelY) / len
  }

  for (let i = 0; i < count; i++) {
    const k = i * 3
    const rx = restSmooth[k],
      ry = restSmooth[k + 1],
      rz = restSmooth[k + 2]
    const ax = Math.abs(rx)
    const t = (ry - pelY) / len
    const tMask = torsoMaskSmooth[i]
    const aMask = armMaskSmooth[i]
    const lMask = legMaskSmooth[i]
    const hMask = headMaskSmooth[i]
    const front = smoothstep(-0.08, 0.52, rz - pelZ)
    const back = smoothstep(0.08, -0.52, rz - pelZ)

    // Start per-vertex skinTint at neutral (1, 1, 1)
    let tr = 1.0,
      tg = 1.0,
      tb = 1.0

    // --- A. EXACT TOPOLOGICAL 3D INNER MOUTH BAG SHADING ---
    const bagW = mouthBagSmooth ? mouthBagSmooth[i] : 0
    // Normalize MakeHuman's overly dark baked vertex AO (crotch=70, under-glute=126, neutral lip seam=0!)
    // so clean 3D PBR lighting & micro-sculpted anatomy shine without muddy brown dirt patches!
    if (bagW < 0.08) {
      occ[i] = clamp(Math.round(186 + (occ[i] - 186) * 0.44), 148, 255)
    }
    if (bagW > 0.05) {
      const openScale = 0.42 + 0.58 * clamp((p.exprMouthOpen ?? 0) / 50, 0, 1)
      const b = clamp(bagW, 0, 1) * openScale
      tr *= 1 - 0.68 * b
      tg *= 1 - 0.84 * b
      tb *= 1 - 0.82 * b
      occ[i] = clamp(occ[i] - 108 * b, 38, 255)
    }

    // (4K per-pixel Sun-Kissed / Tan-Line gradients are now computed in view.js fragment shader)

    // --- C. HIGH-RES ANATOMICAL SCULPTING ---
    if (tMask >= 0.12) {
      let dz = 0,
        dy = 0,
        dx = 0,
        aoDelta = 0
      let basis = bSpine

      // 1. Clavicle & sternocleidomastoid collar ridge
      if (t > 0.86 && t < 1.12 && front > 0.15) {
        basis = bTorso
        const clavY = 0.97 + 0.045 * smoothstep(0.18, 1.35, ax)
        const ridge = bell(t - clavY, 0.024) * smoothstep(0.12, 0.32, ax) * smoothstep(1.65, 1.15, ax)
        const hollow = bell(t - (clavY + 0.038), 0.026) * smoothstep(0.18, 0.45, ax) * smoothstep(1.35, 0.95, ax)
        dz += (ridge * 0.072 - hollow * 0.048) * clavStrength * front * tMask
        aoDelta -= hollow * 16 * clavStrength * front * tMask
      }

      // 2. Chest / Cleavage / Inframammary Fold / Areola & Nipple Detail
      if (t > 0.50 && t < 0.88 && front > 0.25) {
        basis = bTorso
        // Soft sternal cleavage valley (natural, no harsh vertical ribcage trench)
        const sternal = bell(ax, 0.14) * bell(t - 0.75, 0.085) * front * tMask
        const cleftFactor = 0.30 * muscleNorm * (1 - femWeight * 0.6) + 0.35 * bustSize * femWeight + 0.38 * pecShelf
        dz -= sternal * 0.024 * cleftFactor
        aoDelta -= sternal * 4.5 * cleftFactor

        // Natural inframammary crease (under-bust fold) or male lower pec shelf
        const creaseT =
          femWeight > 0.5
            ? nipT - 0.132 - Math.max(0, bustSize - 0.35) * 0.020
            : 0.645
        const creaseX = femWeight > 0.5 ? nipX * 0.95 : 0.88
        const creaseMask =
          bell(t - creaseT, femWeight > 0.5 ? 0.032 : 0.024) * bell(ax - creaseX, 0.44) * smoothstep(0.14, 0.36, ax) * front * tMask
        const creaseStr = femWeight > 0.5 ? 0.14 + bustSize * 0.34 : 0.25 + pecShelf * 0.88 + muscleNorm * 0.4
        dz -= creaseMask * (femWeight > 0.5 ? 0.008 : 0.018) * creaseStr
        aoDelta -= creaseMask * (femWeight > 0.5 ? 1.8 : 4.5) * creaseStr

        // Areola & Nipple 3D sculpting locked dead-center to measured (nipX, nipT)
        if (nippleDetail > 0.01) {
          const dNip = Math.hypot((ax - nipX) / (0.175 * areolaScale), (t - nipT) / (0.040 * areolaScale))
          if (dNip < 3.4) {
            const areola = Math.exp(-0.5 * dNip * dNip) * front * tMask
            const pap = Math.exp(-0.5 * (dNip * 2.15) * (dNip * 2.15)) * front * tMask
            const sz = femWeight > 0.5 ? 0.052 + bustSize * 0.022 : 0.034
            dz += (areola * 0.30 + pap * 0.70) * sz * nippleDetail
            aoDelta -= (areola - pap) * 5 * nippleDetail
          }
        }
      }

      // 3. Rectus Abdominis (6-pack), Linea Alba & Navel
      if (t > 0.04 && t < 0.60 && front > 0.25) {
        basis = bSpine
        // AAA Sculpted Female Navel (crisp vertical-oval recession + delicate superior umbilical hood!)
        const navel = bell(t - 0.242, 0.026) * bell(ax, 0.072) * front * tMask
        const navelHood = bell(t - 0.272, 0.018) * bell(ax, 0.085) * front * tMask
        dz += -navel * 0.125 + navelHood * 0.032
        aoDelta -= navel * 32
        // Subtle anatomical costal arch (lower ribcage contour below bust) & ASIS iliac hip-bone highlights
        if (femWeight > 0.35) {
          const costalY = 0.56 - ax * 0.11
          const costal = bell(t - costalY, 0.038) * smoothstep(0.18, 0.45, ax) * smoothstep(1.15, 0.78, ax) * front * tMask
          dz += costal * 0.024 * femWeight
          const asis = bell(t - 0.02, 0.055) * bell(ax - 0.86, 0.18) * front * tMask
          dz += asis * 0.034 * femWeight
        }

        if (absStrength > 0.02) {
          const abEnvelope = bell(t - 0.34, 0.17) * bell(ax, 0.85) * front * tMask
          const lineaAlba = bell(ax, 0.095) * abEnvelope
          const lineaSemilunaris = bell(ax - 0.64, 0.11) * abEnvelope
          const bellies =
            (bell(t - 0.49, 0.044) + bell(t - 0.35, 0.046) + 0.85 * bell(t - 0.21, 0.052)) *
            bell(ax - 0.31, 0.19) *
            smoothstep(0.05, 0.17, ax) *
            front *
            tMask
          const tendinous =
            (bell(t - 0.42, 0.016) + bell(t - 0.28, 0.016)) * bell(ax - 0.31, 0.26) * front * tMask
          const fSoft = 1 - femWeight * 0.62
          const fBlock = 1 - femWeight * 0.92
          dz += (bellies * 0.082 * fSoft - lineaAlba * 0.052 * (0.45 + 0.55 * fSoft) - lineaSemilunaris * 0.048 * (0.55 + 0.45 * fSoft) - tendinous * 0.044 * fBlock) * absStrength
          aoDelta -= (lineaAlba * 14 * (0.45 + 0.55 * fSoft) + lineaSemilunaris * 14 * (0.55 + 0.45 * fSoft) + tendinous * 12 * fBlock) * absStrength
        }
      }

      // 4. AAA Back Anatomy: Scapulae, Spinal Furrow, Dimples of Venus, Glute Shelf & Curved Infragluteal Fold
      if (back > 0.20) {
        // Sculpted scapulae (shoulder blades) & inter-scapular contour
        if (t > 0.56 && t < 0.96) {
          basis = bTorso
          const raise = clamp((rx > 0 ? p.lArm : p.rArm) / 130, 0, 1)
          const bladeX = 0.68 + 0.21 * raise + (t - 0.76) * (1.1 - raise)
          const scapRidge = bell(ax - bladeX, 0.26) * bell(t - 0.77 - raise * 0.045, 0.088) * back * tMask *
            smoothstep(0.56, 0.64, t) * smoothstep(0.96, 0.9, t)
          const scapHollow = bell(ax, 0.22) * bell(t - 0.76, 0.11) * back * tMask
          const scapStr = 0.36 + 0.48 * muscleNorm + 0.012 * (p.scapula ?? 35)
          dz += (-scapRidge * 0.062 + scapHollow * 0.046) * scapStr
          aoDelta -= scapHollow * 16 * scapStr
        }
        // Continuous graceful spinal furrow & smooth erector spinae columns
        if (t > 0.02 && t < 0.95) {
          basis = t > 0.45 ? bTorso : bSpine
          const spineFurrow = bell(ax, 0.115) * smoothstep(0.02, 0.16, t) * smoothstep(0.96, 0.80, t) * back * tMask
          const erector = bell(ax - 0.34, 0.18) * bell(t - 0.36, 0.26) * back * tMask
          const spineStr = 0.65 + 0.50 * muscleNorm + 0.35 * femWeight
          dz += (spineFurrow * 0.062 - erector * 0.042) * spineStr
          aoDelta -= spineFurrow * 26 * spineStr
        }
        // Crisp, authentic Sacral Dimples (Dimples of Venus / PSIS) flanking the sacral triangle!
        if (t > 0.02 && t < 0.22) {
          basis = bPelvis
          const dimple = bell(ax - 0.35, 0.088) * bell(t - 0.105, 0.032) * back * tMask * (0.40 + 0.85 * femWeight)
          dz += dimple * 0.072
          aoDelta -= dimple * 24
        }
        // Clean anatomical gluteal cleft & gently upward-curving infragluteal fold
        if (t > -0.28 && t < 0.12) {
          basis = bPelvis
          const gluteCleft = bell(ax, 0.092) * bell(t + 0.08, 0.125) * back * tMask
          const foldCurveT = -0.210 + 0.022 * smoothstep(0.45, 1.05, ax)
          const gluteFold = bell(t - foldCurveT, 0.026) * bell(ax - 0.54, 0.40) * back * tMask
          const gluteBoost = 1 + clamp((p.glutes ?? 0) / 44, -0.25, 0.60)
          dz += (gluteCleft * 0.095 + gluteFold * 0.056) * gluteBoost
          aoDelta -= (gluteCleft * 18 + gluteFold * 7) * gluteBoost
        }
      }

      // 5. Inguinal V-Crease (iliac crest sweeping down to pubic symphysis)
      if (inguinalCrease > 0.02 && t > -0.24 && t < 0.16 && front > 0.15) {
        basis = bPelvis
        const lineT = -0.20 + (ax - 0.22) * 0.35
        const ingMask =
          bell(t - lineT, 0.044) * smoothstep(0.20, 0.36, ax) * smoothstep(1.08, 0.78, ax) * front * tMask
        dz -= ingMask * 0.042 * inguinalCrease
        aoDelta -= ingMask * 16 * inguinalCrease
      }

      // 6. AAA Female Pelvic / Intimate Anatomical Sculpting (Smooth Mons Pubis + Natural Under-Curving Labia)
      if (t > -0.36 && t < -0.05 && ax < 0.62 && rz > pelZ - 0.48 && (labiaOuter > 0.01 || cleftDepth > 0.01)) {
        basis = bPelvis
        const monsSmooth = bell(t + 0.135, 0.052) * bell(ax, 0.34) * front * tMask
        dz += monsSmooth * 0.055 * (0.4 + 0.6 * labiaOuter)
        const zone = smoothstep(-0.35, -0.26, t) * smoothstep(-0.155, -0.215, t) * tMask
        const outerMound = bell(ax - 0.112, 0.062) * smoothstep(0.020, 0.058, ax) * zone
        const innerRidge =
          bell(ax - 0.042, 0.020) *
          smoothstep(0.008, 0.026, ax) *
          smoothstep(-0.32, -0.24, t) *
          smoothstep(-0.18, -0.22, t) *
          tMask
        const cleft = bell(ax, 0.030) * zone
        const outerFold = bell(ax - 0.215, 0.038) * zone

        const forwardBias = smoothstep(-0.25, 0.55, rz - pelZ)
        const downBias = 1 - forwardBias * 0.35

        dz +=
          (outerMound * 0.112 * labiaOuter +
            innerRidge * 0.048 * labiaInner -
            cleft * 0.115 * cleftDepth -
            outerFold * 0.036 * labiaOuter) *
          (0.32 + 0.68 * forwardBias)
        dy +=
          (-outerMound * 0.092 * labiaOuter - innerRidge * 0.038 * labiaInner + cleft * 0.105 * cleftDepth) *
          downBias
        aoDelta -= cleft * 12 * cleftDepth + outerFold * 6 * labiaOuter
      }

      if (dx !== 0 || dy !== 0 || dz !== 0) {
        P[k] += (basis.rx.x * dx + basis.ry.x * dy + basis.rz.x * dz) * sFactor
        P[k + 1] += (basis.rx.y * dx + basis.ry.y * dy + basis.rz.y * dz) * sFactor
        P[k + 2] += (basis.rx.z * dx + basis.ry.z * dy + basis.rz.z * dz) * sFactor
      }
      if (aoDelta !== 0) {
        occ[i] = clamp(occ[i] + aoDelta, 55, 255)
      }
    }

    skinTint[k] = clamp(tr, 0.45, 1.35)
    skinTint[k + 1] = clamp(tg, 0.40, 1.35)
    skinTint[k + 2] = clamp(tb, 0.35, 1.35)
  }
  return { nipX, nipT }
}

// Completely rebuilt, flush-connected, anatomically sculpted Male Pelvic Mesh (ZERO cylinder look, ZERO gap!)
function buildMalePelvicMesh(restPos, J, p, pelvisMat, scale, floor, correction) {
  const sex = clamp((p.frame ?? 50) / 100, 0, 1)
  const fullAnatomy = (p.anatomyDetail ?? 'full') === 'full'
  const pelvicIntensity = clamp((p.pelvicDetail ?? 75) / 100, 0, 1)
  const maleFactor = fullAnatomy ? smoothstep(0.35, 0.72, sex) * pelvicIntensity : 0
  if (maleFactor < 0.05) return null

  const pelY = J.pelvis.y
  const pelZ = J.pelvis.z
  const shY = J['l-shoulder'].y
  const len = shY - pelY

  // Helper: sample exact midline surface Z at a specific vertical fraction tTarget
  function sampleMidlineZ(tTarget, band = 0.025) {
    let bestZ = -Infinity
    let found = false
    for (let i = 0; i < n; i++) {
      const x = restPos[i * 3],
        y = restPos[i * 3 + 1],
        z = restPos[i * 3 + 2]
      const t = (y - pelY) / len
      if (Math.abs(x) < 0.18 && Math.abs(t - tTarget) < band && z > pelZ - 0.1) {
        if (z > bestZ) {
          bestZ = z
          found = true
        }
      }
    }
    return found ? bestZ : pelZ + 0.78
  }

  // Exact surface Z right at shaft emergence (t=-0.165) and scrotal neck (t=-0.215)
  const surfZRoot = sampleMidlineZ(-0.165, 0.022)
  const surfZPerineum = sampleMidlineZ(-0.215, 0.025)

  // Tuck the shaft root SOLIDLY inside the pubic symphysis (-0.24 dm) so there is NEVER a gap from any angle!
  const anchorY = pelY - 0.165 * len
  const anchorZ = surfZRoot - 0.30

  const style = p.malePelvicStyle ?? 'Circumcised' // 'Circumcised' | 'Uncircumcised' | 'Compact'
  const compactMul = style === 'Compact' ? 0.78 : 1.0
  const isUncirc = style === 'Uncircumcised'

  const phLen = (0.72 + ((p.phallusLength ?? 52) / 100) * 0.86) * maleFactor * compactMul
  const phRad = (0.145 + ((p.phallusGirth ?? 52) / 100) * 0.115) * (0.68 + 0.32 * maleFactor) * compactMul
  const restAngleDeg = p.phallusAngle ?? -16 // -32 (relaxed hang) to +48 (elevated)
  const glansDetail = clamp((p.glansDetail ?? 68) / 100, 0, 1)
  const scrotalVol = (0.62 + ((p.scrotalVolume ?? 52) / 100) * 0.78) * maleFactor
  const scrotalHang = 0.65 + ((p.scrotalHang ?? 50) / 100) * 0.70

  const verts = []
  const occs = []
  const tints = []
  const indices = []

  const baseTr = 1.0
  const baseTg = 1.0
  const baseTb = 1.0

  function addLoft(rings, segs, pointFn, occFn, tintFn) {
    const baseIdx = verts.length / 3
    for (let r = 0; r <= rings; r++) {
      const u = r / rings
      for (let s = 0; s < segs; s++) {
        const phi = (s / segs) * Math.PI * 2 // 0=+X right, PI/2=+Y dorsal (top), PI=-X left, 3PI/2=-Y ventral (bottom)
        const pt = pointFn(u, phi)
        verts.push(pt[0], pt[1], pt[2])
        occs.push(occFn(u, phi))
        const tc = tintFn ? tintFn(u, phi) : [baseTr, baseTg, baseTb]
        tints.push(tc[0], tc[1], tc[2])
      }
    }
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < segs; s++) {
        const sNext = (s + 1) % segs
        const a = baseIdx + r * segs + s
        const b = baseIdx + r * segs + sNext
        const c = baseIdx + (r + 1) * segs + sNext
        const d = baseIdx + (r + 1) * segs + s
        indices.push(a, b, c, a, c, d)
      }
    }
  }

  // 1. Anatomically contoured Pubic Root Collar + Organic Curved Shaft + Coronal Sulcus + Corona + Glans
  const pitchRad = ((-48 + restAngleDeg) * Math.PI) / 180
  const droopWeight = smoothstep(30, -28, restAngleDeg)

  addLoft(
    36,
    28,
    (u, phi) => {
      const cosP = Math.cos(phi) // +1 right, -1 left
      const sinP = Math.sin(phi) // +1 dorsal (top), -1 ventral (bottom)

      // Smooth organic centerline with natural hanging gravity curve
      const dist = u * phLen
      const curveDroop = Math.pow(Math.max(0, u - 0.14), 2.15) * 0.28 * phLen * droopWeight
      const upwardArch = Math.sin(u * Math.PI) * 0.04 * phLen * (1 - droopWeight)
      const cx = 0
      const cy = anchorY + Math.sin(pitchRad) * dist - curveDroop + upwardArch
      const cz = anchorZ + Math.cos(pitchRad) * dist

      // Tangent frame along spine
      const ty = Math.sin(pitchRad) - 0.60 * Math.pow(Math.max(0, u - 0.14), 1.15) * droopWeight
      const tz = Math.cos(pitchRad)
      const tLen = Math.hypot(ty, tz) || 1
      const ny = tz / tLen
      const nz = -ty / tLen

      // Longitudinal anatomical profile (NOT a cylinder!)
      let rBase
      // Corona angles slightly further forward ventrally than dorsally (real anatomy!)
      const coronaU = 0.74 - 0.045 * sinP

      if (u < 0.16) {
        // Flared pubic root collar blending organically into the body wall & scrotal base
        const k = u / 0.16
        const flare = 1.16 - 0.12 * smoothstep(0, 1, k)
        // Smoothly close the hidden internal back cap at u=0
        const cap = smoothstep(0, 0.04, u)
        rBase = flare * (0.25 + 0.75 * cap)
        // Extra dorsal/ventral skin web blend into pubic pad and scrotum
        if (sinP < 0) rBase *= 1 + 0.25 * (1 - k) * (-sinP)
      } else if (u < coronaU - 0.06) {
        // Organic tapering shaft with subtle mid-shaft fullness
        const k = (u - 0.16) / Math.max(0.1, coronaU - 0.22)
        rBase = 1.04 - 0.08 * k + 0.04 * Math.sin(k * Math.PI)
      } else if (!isUncirc) {
        // Circumcised: coronal sulcus -> flared corona ridge -> smooth conical glans dome
        if (u < coronaU) {
          // Coronal sulcus (neck indentation right behind corona)
          const k = (u - (coronaU - 0.06)) / 0.06
          rBase = 0.98 - 0.10 * glansDetail * Math.sin(k * Math.PI)
        } else if (u < coronaU + 0.085) {
          // Distinct anatomical corona rim (flared dorsally/laterally, softer ventrally at frenulum)
          const k = (u - coronaU) / 0.085
          const dorsalRim = 0.65 + 0.35 * clamp(sinP + 0.3, 0, 1)
          rBase = 0.96 + 0.22 * glansDetail * dorsalRim * Math.sin(k * Math.PI)
        } else {
          // Smooth sculpted glans dome tapering to rounded tip (u=1)
          const k = clamp((u - (coronaU + 0.085)) / Math.max(0.05, 1 - (coronaU + 0.085)), 0, 1)
          // Slightly fuller rounded-conical tip
          rBase = 1.02 * Math.pow(Math.cos(k * (Math.PI / 2)), 0.78)
          // Subtle vertical urethral meatus groove right at the apex
          if (k > 0.82) rBase *= 1 - 0.12 * bell(cosP, 0.22) * smoothstep(0.82, 1, k)
        }
      } else {
        // Uncircumcised: smooth tapered prepuce/foreskin hood over glans
        if (u < 0.84) {
          const k = (u - (coronaU - 0.06)) / Math.max(0.05, 0.84 - (coronaU - 0.06))
          rBase = 0.98 + 0.06 * Math.sin(k * Math.PI)
        } else {
          const k = clamp((u - 0.84) / 0.16, 0, 1)
          const pleat = 1 + 0.04 * Math.sin(phi * 6) * smoothstep(0.3, 0.9, k)
          rBase = 1.0 * Math.pow(Math.cos(k * (Math.PI / 2)), 0.85) * pleat
        }
      }

      // Organic anatomical cross-section (slightly wider bilaterally from corpora cavernosa,
      // subtle ventral corpus spongiosum ridge, slight dorsal flattening — NOT a circle!)
      const corpora = 1 + 0.07 * (cosP * cosP - 0.5)
      const ventralRidge = sinP < -0.3 ? 0.075 * bell(cosP, 0.38) * (-sinP) * smoothstep(0.15, 0.72, u) : 0
      const dorsalFlat = sinP > 0.4 ? -0.045 * sinP * smoothstep(0.15, 0.75, u) : 0
      const rx = phRad * rBase * (corpora + 0.04)
      const ry = phRad * rBase * (0.94 + ventralRidge + dorsalFlat)

      return [cx + cosP * rx, cy + sinP * ry * ny, cz + sinP * ry * nz]
    },
    (u, phi) => {
      const rootAO = smoothstep(0.04, 0.24, u)
      const coronaU = 0.74 - 0.045 * Math.sin(phi)
      const sulcusAO = isUncirc ? 1 : 1 - 0.22 * glansDetail * bell(u - (coronaU - 0.02), 0.025)
      const underAO = 0.82 + 0.18 * Math.sin(phi)
      return clamp(Math.round(236 * (0.68 + 0.32 * rootAO) * sulcusAO * underAO), 105, 246)
    },
    (u, phi) => {
      // Subtle realistic warm-rosy mucosal tone on glans when circumcised
      const coronaU = 0.74 - 0.045 * Math.sin(phi)
      const glansMask = !isUncirc ? smoothstep(coronaU - 0.02, coronaU + 0.06, u) * glansDetail : 0
      return [
        baseTr * (1 + 0.03 * glansMask),
        baseTg * (1 - 0.14 * glansMask),
        baseTb * (1 - 0.13 * glansMask),
      ]
    },
  )

  // 2. Perineum-Anchored Bilobed Scrotal Sac (smoothly connected upward into shaft root & back into perineum!)
  const sacRx = 0.26 * scrotalVol
  const sacRy = 0.34 * scrotalVol * scrotalHang
  const sacRz = 0.26 * scrotalVol
  // Anchor top of scrotal neck right into the ventral base of the shaft & perineum
  const sacTopY = anchorY - 0.04
  const sacCenterY = sacTopY - sacRy * 0.88
  const sacCenterZ = Math.min(anchorZ + 0.20, surfZPerineum + 0.08)

  addLoft(
    24,
    28,
    (u, phi) => {
      // u=0 is top neck tucked inside ventral shaft base / perineum; u=1 is bottom of sac
      const theta = u * Math.PI
      const sinT = Math.sin(theta)
      const cosT = Math.cos(theta)
      const cosP = Math.cos(phi) // X
      const sinP = Math.sin(phi) // Z (+1 front, -1 back perineum)

      // Broad connected superior neck tapering gently then swelling into bilobed pear sac
      const neckBridge = 1.15 * (1 - smoothstep(0.0, 0.35, u)) + 0.72 * smoothstep(0.0, 0.35, u)
      const lowerSwell = 1 + 0.38 * smoothstep(0.32, 0.82, u)
      const profile = neckBridge * lowerSwell

      // Distinct bilobed (left/right) contour with natural median raphe groove
      const raphe = 1 - 0.16 * bell(cosP, 0.20) * smoothstep(0.22, 0.95, u) * sinT
      // Natural anatomical left-lower hang asymmetry
      const asymY = cosP > 0 ? -0.032 * scrotalVol * scrotalHang * sinT : 0
      // Extend posterior neck cleanly back into perineum so ZERO gap from side or underneath
      const backBridge = sinP < 0 ? -0.14 * (1 - u) * (-sinP) : 0

      const x = sinT * cosP * sacRx * profile * raphe
      const y = sacCenterY + cosT * sacRy + asymY
      const z = sacCenterZ + sinT * sinP * sacRz * profile * raphe + backBridge
      return [x, y, z]
    },
    (u, phi) => {
      const rapheAO = 1 - 0.20 * bell(Math.cos(phi), 0.18) * Math.sin(u * Math.PI)
      const topAO = 0.70 + 0.30 * Math.sin(u * Math.PI)
      return clamp(Math.round(224 * rapheAO * topAO), 100, 238)
    },
    () => [baseTr * 0.98, baseTg * 0.95, baseTb * 0.94],
  )

  const restVerts = new Float32Array(verts)
  const v = new V()
  for (let i = 0; i < verts.length; i += 3) {
    v.set(verts[i], verts[i + 1], verts[i + 2]).applyMatrix4(pelvisMat).multiplyScalar(scale)
    v.y -= floor
    v.multiplyScalar(correction)
    verts[i] = v.x
    verts[i + 1] = v.y
    verts[i + 2] = v.z
  }

  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(verts), 3))
  g.setAttribute('occlusion', new BufferAttribute(new Float32Array(occs), 1))
  g.setAttribute('skinTint', new BufferAttribute(new Float32Array(tints), 3))
  g.setAttribute('restPos', new BufferAttribute(restVerts, 3))
  g.setAttribute('limbMask', new BufferAttribute(new Float32Array((verts.length / 3) * 2), 2))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

const rot = (x, y, z) => new Q().setFromEuler(new Euler(x * rad, y * rad, z * rad, 'YXZ'))
const between = (a, b) => new Q().setFromUnitVectors(a.clone().normalize(), b.clone().normalize())
function pivot(point, rotation, parent) {
  const m = new M().makeRotationFromQuaternion(rotation)
  m.setPosition(point.clone().sub(point.clone().applyMatrix4(m)))
  return parent ? m.premultiply(parent) : m
}
function skeleton(J, p) {
  const matrices = [new M()],
    root = J.pelvis
  const twist = (p.twist ?? 0) + (p.motion || 0) * 0.25
  matrices[1] = pivot(root, rot((p.lean ?? 0) * 0.45, twist * 0.45, (p.tilt ?? 0) * 0.45))
  matrices[2] = pivot(J['spine-3'], rot((p.lean ?? 0) * 0.55, twist * 0.55, (p.tilt ?? 0) * 0.55), matrices[1])
  matrices[3] = pivot(J.neck, rot(p.nod ?? 0, p.turn ?? 0, 0), matrices[2])
  for (const s of [1, -1]) {
    const key = s === 1 ? 'l' : 'r',
      b = s === 1 ? 4 : 10
    const joint = (name) => J[key + '-' + name]
    const [A, B, C, D, E, F] = ['shoulder', 'elbow', 'hand', 'upper-leg', 'knee', 'ankle'].map(joint)
    const diff = (a, b) => b.clone().sub(a)
    function chain(k, a, b, c, u, v, base) {
      const q1 = between(diff(a, b), u)
      const m = (matrices[k] = pivot(a, q1, base))
      const q2 = between(diff(b, c), v.clone().applyQuaternion(q1.clone().invert()))
      matrices[k + 1] = pivot(b, q2, m)
      return q1.multiply(q2)
    }
    function down(out, forward) {
      return new V(0, -1, 0).applyEuler(new Euler(-forward * rad, 0, s * out * rad, 'ZXY'))
    }
    const limb = p.fit?.[key]
    const swing = (p.motion ?? 0) * s
    const lift = p[key + 'Arm'] ?? 15,
      flex = p[key + 'Elbow'] ?? 14
    const arm = limb ? new V(...limb.arm) : down(lift, (p[key + 'Front'] ?? -4) - swing * 0.75)
    const fore = limb
      ? new V(...limb.fore)
      : down(lift + clamp(14 - lift, -4, 2), (p[key + 'Front'] ?? -4) - swing * 0.75 + flex)
    // Rotate the elbow plane around the upper arm without changing flexion.
    const roll = p[key + 'Roll'] ?? 0
    if (!limb && roll) fore.applyAxisAngle(arm, s * roll * rad)
    chain(b, A, B, C, arm, fore, matrices[2])
    matrices[b + 2] = pivot(C, rot(0, s * (p.wrist ?? 0), 0), matrices[b + 1])
    const leg = limb ? new V(...limb.leg) : down(p.stance ?? 5, (p[key + 'Thigh'] ?? 2) + swing)
    const shin = limb
      ? new V(...limb.shin)
      : down(p.stance ?? 5, (p[key + 'Thigh'] ?? 2) + swing - (p[key + 'Knee'] ?? 3) - Math.max(0, -swing) * 0.32)
    const lq = chain(b + 3, D, E, F, leg, shin)
    matrices[b + 5] = pivot(
      F,
      lq
        .clone()
        .invert()
        .multiply(rot(Math.max(0, -swing) * 0.75, limb?.foot ?? s * 4, 0)),
      matrices[b + 4],
    )
  }
  return matrices
}

function dual(m) {
  const r = new Q().setFromRotationMatrix(m)
  const t = new Q(...new V().setFromMatrixPosition(m).multiplyScalar(0.5).toArray(), 0)
  return [r, t.multiply(r)]
}

// Upper incisors and canines follow the palate landmark. Each crown
// has a rounded cutting edge and its own width and height on the arch.
function upperTeeth(rest, p, head, scale, floor, correction) {
  if (!(p.exprMouthOpen > 0)) return null
  const size = 1 + (p.headSize ?? 0)*0.01
  const rowY = rest[520*3+1], rowZ = rest[520*3+2]
  const vertices = [], indices = [], colors = []
  const point = new V()
  const rows = [[-0.045,0.55],[-0.042,0.86],[-0.035,0.98],[-0.010,1],[0.033,0.87],[0.05,0.55]]
  const segments = 16
  const rounded = x => Math.sign(x)*Math.pow(Math.abs(x),0.55)
  for (const side of [-1,1]) {
    let offset = 0
    for (const [width,lift] of [[0.078,0],[0.065,0.008],[0.052,0.005],[0.042,0.012]]) {
      const center = side*(offset+width/2)
      const start = vertices.length/3
      for (let j=0; j<rows.length; j++) {
        const [height,radius] = rows[j]
        for (let k=0; k<segments; k++) {
          const a = 2*Math.PI*k/segments
          const x = center+rounded(Math.cos(a))*width*radius*0.498
          const z = -0.053-2.22*x*x+0.028*radius*rounded(Math.sin(a))
          point.set(x*size,rowY+(height+lift+0.33*x*x)*size,rowZ+z*size)
          point.applyMatrix4(head).multiplyScalar(scale)
          point.y -= floor
          point.multiplyScalar(correction)
          vertices.push(point.x,point.y,point.z)
          const shade = (0.67-0.38*Math.abs(x)-0.16*Math.abs(Math.cos(a))**6)*(1-0.53*smoothstep(-0.025,0.032,height))
          colors.push(shade,shade*0.88,shade*0.76)
          if (j>0) {
            const lo = start+(j-1)*segments
            const v=lo+k, next=lo+(k+1)%segments
            indices.push(v,v+segments,next,next,v+segments,next+segments)
          }
        }
      }
      const end = start+(rows.length-1)*segments
      for (let k=1;k<segments-1;k++) {
        indices.push(start,start+k,start+k+1,end,end+k+1,end+k)
      }
      offset += width
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position',new BufferAttribute(new Float32Array(vertices),3))
  g.setAttribute('color',new BufferAttribute(new Float32Array(colors),3))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

export function generate(p, clothImageData = null) {
  const { pos, J, scale } = blend(p),
    restCopy = new Float32Array(pos.subarray(0, n * 3)),
    mat = skeleton(J, p),
    pairs = mat.map(dual)

  // Compute limb/torso/head masks on base verts for anatomy, skin gradients & clothing
  const torsoMaskBase = new Float32Array(n)
  const armMaskBase = new Float32Array(n)
  const legMaskBase = new Float32Array(n)
  const headMaskBase = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    let torso = 0,
      arm = 0,
      leg = 0,
      head = 0
    for (let j = i * 4; j < i * 4 + 4 && weights[j]; j++) {
      const b = bones[j],
        w = weights[j] / 255
      if (b <= 2) torso += w
      else if (b === 3) head += w
      else if ((b - 4) % 6 < 3) arm += w
      else leg += w
    }
    torsoMaskBase[i] = torso
    armMaskBase[i] = arm
    legMaskBase[i] = leg
    headMaskBase[i] = head
  }

  const v = new V(),
    real = new Q(),
    d = new Q()
  for (let i = 0; i < n; i++) {
    real.set(0, 0, 0, 0)
    d.set(0, 0, 0, 0)
    const ref = pairs[bones[4 * i]][0]
    for (let j = 4 * i; j < 4 * i + 4 && weights[j]; j++) {
      const [r, t] = pairs[bones[j]],
        w = ref.dot(r) < 0 ? -weights[j] : weights[j]
      real.x += w * r.x
      real.y += w * r.y
      real.z += w * r.z
      real.w += w * r.w
      d.x += w * t.x
      d.y += w * t.y
      d.z += w * t.z
      d.w += w * t.w
    }
    const k = 2 / real.length()
    real.normalize()
    v.fromArray(pos, i * 3).applyQuaternion(real)
    d.multiply(real.conjugate())
    v.x += d.x * k
    v.y += d.y * k
    v.z += d.z * k
    v.multiplyScalar(scale).toArray(pos, i * 3)
  }

  const P = refine.smooth(pos, 3),
    restSmooth = refine.smooth(restCopy, 3),
    torsoMaskSmooth = refine.smooth(torsoMaskBase, 1),
    armMaskSmooth = refine.smooth(armMaskBase, 1),
    legMaskSmooth = refine.smooth(legMaskBase, 1),
    headMaskSmooth = refine.smooth(headMaskBase, 1),
    occ = new Float32Array(refine.occ),
    skinTint = new Float32Array(P.length),
    geo = new BufferGeometry()

  let floor = Infinity,
    top = -Infinity
  for (let i = 1; i < P.length; i += 3) {
    floor = Math.min(floor, P[i])
    top = Math.max(top, P[i])
  }
  const correction = p.pose === 'Relaxed' ? ((p.height ?? 175) * 0.01) / (top - floor) : 1
  for (let i = 0; i < P.length; i++) P[i] = (P[i] - (i % 3 === 1 ? floor : 0)) * correction

  // Apply high-resolution anatomical sculpting + micro-tint
  const mouthBagSmooth = mouthBagMask
  const { nipX, nipT } = applyHighResAnatomyAndSkin(
    P,
    occ,
    skinTint,
    restSmooth,
    torsoMaskSmooth,
    armMaskSmooth,
    legMaskSmooth,
    headMaskSmooth,
    mouthBagSmooth,
    J,
    p,
    mat,
    scale,
    correction,
  )

  const pelvicGeo = buildMalePelvicMesh(restCopy, J, p, mat[0], scale, floor, correction)
  const hairGeo = buildHairMesh(restCopy, n, J, p, mat[3], scale, floor, correction)

  function jointPoint(name, index) {
    const v = J[name].clone().applyMatrix4(mat[index]).multiplyScalar(scale)
    v.y -= floor
    return v.multiplyScalar(correction)
  }
  const limbNames = ['shoulder', 'elbow', 'hand', 'upper-leg', 'knee', 'ankle']
  const names = [
    'pelvis',
    'pelvis',
    'spine-3',
    'neck',
    ...limbNames.map((x) => 'l-' + x),
    ...limbNames.map((x) => 'r-' + x),
  ]
  const rig = names.map(jointPoint)
  rig[1] = jointPoint('spine-4', 1)

  const vCount = P.length / 3
  const limbMask = new Float32Array(vCount * 2)
  for (let i = 0; i < vCount; i++) {
    limbMask[i * 2] = armMaskSmooth[i]
    limbMask[i * 2 + 1] = legMaskSmooth[i]
  }

  geo.setAttribute('position', new BufferAttribute(P, 3))
  geo.setAttribute('occlusion', new BufferAttribute(occ, 1))
  geo.setAttribute('skinTint', new BufferAttribute(skinTint, 3))
  geo.setAttribute('restPos', new BufferAttribute(restSmooth, 3))
  geo.setAttribute('faceReference', new BufferAttribute(faceCoordinates, 4))
  geo.setAttribute('limbMask', new BufferAttribute(limbMask, 2))
  geo.setIndex(new BufferAttribute(refine.faces, 1))
  geo.computeVertexNormals()

  // Build body-conforming 3D clothing meshes using the exact posed body normals & optional Image-to-Cloth depth
  const clothMeshes = buildClothingMeshes(
    P,
    geo.attributes.normal.array,
    restSmooth,
    refine.faces,
    armMaskSmooth,
    legMaskSmooth,
    headMaskSmooth,
    J,
    p,
    mat[0],
    scale,
    floor,
    correction,
    clothImageData,
  )

  // Procedural Eye spheres rotated to match head orientation (so iris/pupil tracks head turn & nod!)
  const headRotMat = new M().extractRotation(mat[3])
  const eyes = ['l-eye', 'r-eye'].map((name) => {
    const center = jointPoint(name, 3)
    const source = new SphereGeometry(0.148 * scale * correction * (1 + (p.headSize ?? 0) * 0.01), 72, 48)
    source.deleteAttribute('uv')
    const g = mergeVertices(source)
    source.dispose()
    g.computeVertexNormals()
    const eyeDirArr = new Float32Array(g.attributes.normal.array)
    // Rotate the iris in head-local space, keeping the eye center fixed.
    const gaze = new Euler(-clamp(p.gazeY ?? 0,-100,100)*0.003, clamp(p.gazeX ?? 0,-100,100)*0.004, 0, 'YXZ')
    g.applyMatrix4(new M().makeRotationFromEuler(gaze))
    g.applyMatrix4(headRotMat)
    g.translate(...center.toArray())
    const vc = g.attributes.position.count
    g.setAttribute('eyeDir', new BufferAttribute(eyeDirArr, 3))
    g.setAttribute('occlusion', new BufferAttribute(new Float32Array(vc).fill(210), 1))
    const et = new Float32Array(vc * 3).fill(1.0)
    g.setAttribute('skinTint', new BufferAttribute(et, 3))
    return g
  })

  const lines = new BufferGeometry()
  lines.setAttribute('position', geo.attributes.position)
  lines.setIndex(new BufferAttribute(refine.wire, 1))

  const shaderMeta = {
    eyePos: J['l-eye'].clone(),
    pelvisPos: J.pelvis.clone(),
    torsoLen: J['l-shoulder'].y - J.pelvis.y,
    nipX,
    nipT,
  }

  const teeth = upperTeeth(restCopy,p,mat[3],scale,floor,correction)
  return { geo, eyes, teeth, pelvicGeo, hairGeo, clothMeshes, lines, rig, shaderMeta }
}

export function skinAttributes(count, eyeEndCount = null, pelvicEndCount = null) {
  const data = new Float32Array(n * 16)
  for (let i = 0; i < n; i++)
    for (let k = i * 4; k < i * 4 + 4; k++) data[i * 16 + bones[k]] += weights[k]
  const smooth = refine.smooth(data, 16)
  const indices = new Uint16Array(count * 4),
    factors = new Float32Array(count * 4)
  const ids = Array.from({ length: 16 }, (_, i) => i)
  const eyeLimit = eyeEndCount ?? count
  const pelLimit = pelvicEndCount ?? count
  for (let i = 0; i < count; i++) {
    if (i * 16 >= smooth.length) {
      // Eyes -> Head (3); Pelvic -> Hips (0); Hair -> Head (3)
      if (i < eyeLimit) indices[i * 4] = 3
      else if (i < pelLimit) indices[i * 4] = 0
      else indices[i * 4] = 3
      factors[i * 4] = 1
      continue
    }
    ids.sort((a, b) => smooth[i * 16 + b] - smooth[i * 16 + a])
    let sum = 0
    for (let j = 0; j < 4; j++) {
      indices[i * 4 + j] = smooth[i * 16 + ids[j]] > 0 ? ids[j] : 0
      sum += factors[i * 4 + j] = smooth[i * 16 + ids[j]]
    }
    for (let j = 0; j < 4; j++) factors[i * 4 + j] /= sum
  }
  return { skinIndex: new BufferAttribute(indices, 4), skinWeight: new BufferAttribute(factors, 4) }
}
