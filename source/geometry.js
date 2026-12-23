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

let quads, targets, bones, weights, ao, refine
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
  Natural: { grav: 0.42, upper: 0.05, lateral: 0.12, sep: 0.0, lift: 0.0 },
  Teardrop: { grav: 0.72, upper: -0.18, lateral: 0.18, sep: 0.08, lift: -0.06 },
  Perky: { grav: 0.14, upper: 0.24, lateral: 0.04, sep: -0.04, lift: 0.14 },
  Full: { grav: 0.35, upper: 0.38, lateral: 0.24, sep: -0.14, lift: 0.04 },
  Athletic: { grav: 0.18, upper: 0.10, lateral: -0.05, sep: 0.12, lift: 0.10 },
}

function blend(p) {
  const pos = new Float32Array(stride)
  const sex = clamp((p.frame ?? 50) / 100, 0, 1),
    muscle = signed(((p.muscle ?? 50) - 50) / 50),
    mass = signed(((p.mass ?? 50) - 50) / 50)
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
  const eyeX = pos[(n + 7) * 3],
    eyeY = pos[(n + 7) * 3 + 1],
    eyeZ = pos[(n + 7) * 3 + 2]
  const jawY = pos[(n + 9) * 3 + 1],
    jawZ = pos[(n + 9) * 3 + 2]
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
    const waistBand = bell(t - 0.34, 0.15) * torso
    const hipBand = bell(t - 0.01, 0.21) * torso
    const dx = (p.shoulders ?? 0) * 0.01

    // Core proportions
    let nx =
      x *
        (1 +
          0.01 * ((p.chest ?? 0) * chestBand + (p.waist ?? 0) * waistBand + (p.hips ?? 0) * hipBand) +
          dx * bell(t - 0.98, 0.14) * torso) +
      side * (arm * dx * shoulderX + leg * hipX * (p.hips ?? 0) * 0.01)
    let nz =
      z * (1 + 0.009 * ((p.chest ?? 0) * chestBand + (p.waist ?? 0) * waistBand + (p.hips ?? 0) * hipBand))

    // Female anatomical ribcage taper & hourglass iliac/trochanteric hip sweep
    if (!isJoint && ribTaperP !== 0) {
      const ribBand = bell(t - 0.50, 0.15) * torso
      nx *= 1 - ribTaperP * 0.14 * ribBand
      nz = pelvisZ + (nz - pelvisZ) * (1 - ribTaperP * 0.10 * ribBand)
    }
    if (!isJoint && hipCurveP !== 0) {
      // Smoothly fills hip-dip and rounds lateral pelvis & upper outer thigh
      const hipSweep = bell(t + 0.08, 0.16) * smoothstep(0.45, 1.35, ax) * (torso + leg * 0.75)
      nx += side * hipCurveP * 0.34 * hipSweep
      // Subtle lower-back curve into rounded iliac fullness
      nz -= hipCurveP * 0.12 * bell(t + 0.05, 0.15) * back * torso
    }

    // Front/back depth proportions
    nz += chestDepthP * 0.0085 * chestBand * (front * 1.15 + back * 0.35)
    nz += abdomenP * 0.011 * bell(t - 0.24, 0.16) * bell(ax, 1.05) * front * torso
    nz += pelvisDepthP * 0.008 * hipBand * (front * 0.65 + back * 1.0)

    // Posture S-curve (lumbar lordosis + thoracic poise)
    const naturalLordosis = postureP + femWeight * 4.5
    if (naturalLordosis !== 0) {
      const curve =
        naturalLordosis * 0.009 * (bell(t - 0.22, 0.18) - 0.78 * bell(t - 0.72, 0.22)) * (torso + arm * 0.5)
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

      // Gluteus maximus volume, upper-shelf lift & roundness
      if (glutesP !== 0 || gluteLiftP !== 0) {
        const gluteMask =
          bell(t + 0.05, 0.16) * bell(ax - 0.54, 0.58) * back * (torso + leg * 0.55)
        const upperGlute = bell(t - 0.04, 0.10) * bell(ax - 0.50, 0.52) * back * torso
        nz -= glutesP * 0.0125 * gluteMask + gluteLiftP * 0.008 * upperGlute
        y += (glutesP * 0.0025 + gluteLiftP * 0.0085) * gluteMask * smoothstep(pelvis - 1.0, pelvis + 0.1, y)
        nx += side * (glutesP * 0.0042 + gluteLiftP * 0.002) * gluteMask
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

      // Realistic Female Bust / Breast Anatomical Sculpting (aligned to exact MakeHuman bust apex x=0.96, t=0.755)
      const bustDelta = bustSizeP - 0.34 * femWeight
      const bustStrength = femWeight * 0.88 + 0.12
      if (
        (Math.abs(bustDelta) > 0.005 ||
          Math.abs(bustLiftP) > 0.005 ||
          Math.abs(bustSepP) > 0.005 ||
          Math.abs(bustUpperP) > 0.005 ||
          Math.abs(bustLateralP) > 0.005) &&
        front > 0.05 &&
        torso > 0.2
      ) {
        const cx = 0.94 + bustSepP * 0.24
        const cy = 0.755 + bustLiftP * 0.058 - Math.max(0, bustSizeP - 0.35) * 0.032 * bustGravityP
        const radX = 0.56 + Math.max(0, bustSizeP) * 0.20 + Math.max(0, bustLateralP) * 0.10
        const radY = 0.118 + Math.max(0, bustSizeP) * 0.042
        const dxB = (ax - cx) / radX
        const dyB = (t - cy) / radY
        const r2 = dxB * dxB + dyB * dyB
        if (r2 < 5.8) {
          const lobe = Math.exp(-0.5 * r2) * torso * front * smoothstep(0.04, 0.22, ax)
          // Teardrop anatomical profile: smooth upper-pole transition + fuller lower-pole teardrop belly
          const lowerFull = smoothstep(0.35, -0.72, dyB)
          const upperFull = smoothstep(-0.15, 0.85, dyB)
          const lateralFull = smoothstep(-0.2, 0.95, dxB)
          const medialCleavage = smoothstep(0.3, -0.85, dxB) * smoothstep(0.10, 0.28, ax)

          const proj =
            bustDelta *
            0.96 *
            bustStrength *
            lobe *
            (0.84 + 0.36 * lowerFull * bustGravityP + 0.14 * medialCleavage)
          nz +=
            proj +
            bustUpperP * 0.36 * lobe * upperFull * bustStrength +
            Math.max(0, bustSizeP) * 0.12 * medialCleavage * lobe * bustStrength

          // Realistic gravity hang vs lift
          y +=
            (-Math.max(0, bustDelta) * 0.42 * bustGravityP + bustLiftP * 0.44) * lobe * bustStrength

          // Natural lateral fullness & separation
          nx +=
            side *
            (bustSepP * 0.26 + bustLateralP * 0.28 * lateralFull + Math.max(0, bustDelta) * 0.16) *
            lobe *
            bustStrength
        }
      }

      // Mons pubis fullness
      if (monsP !== 0 && front > 0.1 && torso > 0.2) {
        const monsMask = bell(t + 0.10, 0.085) * bell(ax, 0.48) * front * torso
        nz += monsP * 0.28 * monsMask
      }

      // Face Shape & Facial Expressions (anchored to exact eye/jaw/head landmarks)
      if (head > 0.35 && y > neckY + 0.15) {
        const fFront = smoothstep(headZ - 0.15, eyeZ + 0.15, z)
        const dyEye = y - eyeY // nose ~ -0.33, mouth ~ -0.535, chin ~ -0.87

        // Jaw width & taper
        if (jawWidthP !== 0) {
          const jawMask = bell(dyEye + 0.68, 0.22) * smoothstep(0.18, 0.55, ax) * head
          nx += side * jawWidthP * 0.20 * jawMask
        }
        // Chin projection & length
        if (chinShapeP !== 0) {
          const chinMask = bell(dyEye + 0.86, 0.14) * bell(ax, 0.24) * fFront * head
          nz += chinShapeP * 0.14 * chinMask
          y -= chinShapeP * 0.08 * chinMask
        }
        // Cheekbones (zygomatic arch)
        if (cheekP !== 0) {
          const cheekMask = bell(dyEye + 0.22, 0.15) * bell(ax - 0.44, 0.18) * fFront * head
          nx += side * cheekP * 0.12 * cheekMask
          nz += cheekP * 0.10 * cheekMask
        }
        // Nose bridge & tip
        if (noseP !== 0) {
          const noseMask = bell(dyEye + 0.26, 0.16) * bell(ax, 0.15) * fFront * head
          nz += noseP * 0.14 * noseMask
          nx += side * noseP * 0.04 * bell(dyEye + 0.33, 0.09) * bell(ax - 0.09, 0.08) * fFront * head
        }
        // Lip fullness
        if (lipFullP !== 0) {
          const lipMask = bell(dyEye + 0.535, 0.075) * bell(ax, 0.22) * fFront * head
          nz += lipFullP * 0.095 * lipMask
          y += (dyEye > -0.535 ? 1 : -1) * lipFullP * 0.025 * lipMask
        }
        // Eye socket & brow ridge
        if (eyeSizeP !== 0) {
          const eyeMask = bell(dyEye, 0.10) * bell(ax - eyeX, 0.14) * fFront * head
          y += Math.sign(dyEye) * eyeSizeP * 0.032 * eyeMask
        }
        if (browRidgeP !== 0) {
          const browMask = bell(dyEye - 0.16, 0.09) * bell(ax - 0.24, 0.24) * fFront * head
          nz += browRidgeP * 0.085 * browMask
        }

        // EXPRESSIONS
        // 1. Smile / Frown + Asymmetric Smirk
        const sideSmile = exprSmile + exprSmirk * side
        if (Math.abs(sideSmile) > 0.01) {
          const cornerMask = bell(dyEye + 0.535, 0.10) * bell(ax - 0.21, 0.11) * fFront * head
          const cheekLift = bell(dyEye + 0.24, 0.16) * bell(ax - 0.36, 0.18) * fFront * head
          y += sideSmile * 0.095 * cornerMask + Math.max(0, sideSmile) * 0.048 * cheekLift
          nx += side * sideSmile * 0.055 * cornerMask
          nz -= sideSmile * 0.045 * cornerMask
          nz += Math.max(0, sideSmile) * 0.052 * cheekLift
        }
        // 2. Mouth Open (drops lower lip & jaw cleanly)
        if (exprMouthOpen > 0.01) {
          const lowerLip = smoothstep(-0.51, -0.57, dyEye) * smoothstep(-1.05, -0.68, dyEye) * bell(ax, 0.34) * fFront * head
          const jawDrop = smoothstep(-0.56, -0.82, dyEye) * bell(ax, 0.48) * fFront * head
          y -= exprMouthOpen * (0.14 * lowerLip + 0.11 * jawDrop)
          nz -= exprMouthOpen * 0.055 * jawDrop
        }
        // 3. Brow Raise (+) / Fierce Furrow (-)
        if (Math.abs(exprBrowRaise) > 0.01) {
          const innerBrow = bell(dyEye - 0.15, 0.09) * bell(ax - 0.14, 0.12) * fFront * head
          const outerBrow = bell(dyEye - 0.16, 0.09) * bell(ax - 0.34, 0.13) * fFront * head
          y += exprBrowRaise * (0.075 * innerBrow + 0.055 * outerBrow)
          if (exprBrowRaise < 0) {
            // Pull inner brows together for intense/fierce focus
            nx -= side * (-exprBrowRaise) * 0.032 * innerBrow
            nz += (-exprBrowRaise) * 0.035 * innerBrow
          }
        }
        // 4. Eye Squint / Wink softness
        if (Math.abs(exprEyeSquint) > 0.01) {
          const upperLid = bell(dyEye - 0.055, 0.055) * bell(ax - eyeX, 0.13) * fFront * head
          const lowerLid = bell(dyEye + 0.055, 0.055) * bell(ax - eyeX, 0.13) * fFront * head
          y -= exprEyeSquint * 0.036 * upperLid
          y += exprEyeSquint * 0.030 * lowerLid
        }
      }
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
  const nippleDetail = clamp((p.nippleDetail ?? 58) / 100, 0, 1)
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

  // Nipple coordinates aligned precisely to bust apex
  const nipX = femWeight > 0.5 ? 0.96 + bustSep * 0.24 + Math.max(0, bustSize - 0.35) * 0.14 : 0.94
  const nipT =
    femWeight > 0.5
      ? 0.745 + bustLift * 0.055 - Math.max(0, bustSize - 0.35) * 0.048 * bustGravity
      : 0.715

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

    // --- A. NATURAL ANATOMICAL MICRO-TONE (lips, cheeks, areolas, pelvic warmth) ---
    if (hMask > 0.35 && rz > headZ) {
      const dyEye = ry - eyeY
      const fFront = smoothstep(headZ, eyeZ + 0.12, rz)
      // Subtle natural lip rosy tint
      const lipT = bell(dyEye + 0.535, 0.052) * bell(ax, 0.18) * fFront * hMask
      if (lipT > 0.02) {
        tr *= 1 + 0.06 * lipT
        tg *= 1 - 0.14 * lipT
        tb *= 1 - 0.13 * lipT
      }
      // Very subtle cheek warmth
      const cheekT = bell(dyEye + 0.22, 0.16) * bell(ax - 0.38, 0.18) * fFront * hMask * (0.4 + 0.6 * femWeight)
      if (cheekT > 0.02) {
        tr *= 1 + 0.035 * cheekT
        tg *= 1 - 0.035 * cheekT
        tb *= 1 - 0.03 * cheekT
      }
    }

    // --- B. SUN-KISSED / UNDER-CLOTH TAN-LINE BODY GRADIENT ---
    if (tanOn && tanInt > 0.01) {
      let covered = 0 // 0 = sun-kissed exposed skin, 1 = lighter under-cloth skin
      const edgeW = 0.018 + tanSoft * 0.14
      if (tanStyle === 'Sun-Kissed') {
        // Organic sun-kissed gradient: upper shoulders, outer arms, back, face, shins warmer;
        // inner torso, under-arms, and pelvic zone softly lighter
        const pelSoft = smoothstep(0.28, -0.10, t) * bell(ax, 1.35) * (tMask + lMask * 0.3)
        const chestSoft = bell(t - 0.68, 0.18) * bell(ax, 1.1) * front * tMask * 0.55
        const innerLimb = (1 - smoothstep(0.6, 1.5, ax)) * (aMask * 0.4 + lMask * 0.35)
        covered = clamp(pelSoft * 0.85 + chestSoft + innerLimb * 0.4, 0, 1)
      } else if (tanStyle === 'Swimwear') {
        // Realistic bikini / swim-brief tan line with adjustable feathering
        const botTop = 0.04
        const botZone = smoothstep(botTop + edgeW, botTop - edgeW, t) * smoothstep(-0.36, -0.26, t) * (1 - smoothstep(0.65, 1.35, lMask))
        const highCut = front > 0.5 ? smoothstep(0.55 + (t + 0.28) * 3.4 + edgeW * 3, 0.55 + (t + 0.28) * 3.4 - edgeW * 3, ax) : 1
        let topZone = 0
        if (femWeight > 0.35) {
          const cupT = smoothstep(0.57 - edgeW, 0.57 + edgeW, t) * smoothstep(0.84 + edgeW, 0.84 - edgeW, t)
          const cupX = smoothstep(0.14 - edgeW * 2, 0.14 + edgeW * 2, ax) * smoothstep(1.48 + edgeW * 2, 1.48 - edgeW * 2, ax)
          const strap = smoothstep(0.80, 0.85, t) * smoothstep(1.03, 0.99, t) * bell(ax - 0.62, 0.11 + edgeW)
          const backBand = back * smoothstep(0.62 - edgeW, 0.62 + edgeW, t) * smoothstep(0.72 + edgeW, 0.72 - edgeW, t)
          topZone = clamp(Math.max(front * cupT * cupX, front * strap, backBand) * tMask, 0, 1)
        }
        covered = clamp(Math.max(botZone * highCut, topZone), 0, 1)
      } else if (tanStyle === 'Tank Top') {
        // Tank top + shorts tan line (arms, shoulders, neck, lower legs sun-kissed; torso & upper thighs lighter)
        const torsoCov = smoothstep(1.02 + edgeW, 1.02 - edgeW, t) * smoothstep(-0.46 - edgeW, -0.46 + edgeW, t) * (1 - smoothstep(0.22, 0.45, aMask))
        const neckScoop = front * smoothstep(0.85, 0.92, t) * smoothstep(0.68, 0.45, ax)
        covered = clamp(torsoCov * (1 - neckScoop), 0, 1)
      } else {
        // Crop & Shorts
        const cropCov = smoothstep(1.02, 0.98, t) * smoothstep(0.46 - edgeW, 0.46 + edgeW, t) * (1 - smoothstep(0.28, 0.5, aMask))
        const shortCov = smoothstep(0.16 + edgeW, 0.16 - edgeW, t) * smoothstep(-0.54 - edgeW, -0.54 + edgeW, t)
        covered = clamp(Math.max(cropCov, shortCov), 0, 1)
      }

      // Exposed skin gets warm golden sun-kissed tan; covered skin stays visibly lighter/softer!
      const exposed = 1 - covered
      const tanAmt = exposed * tanInt
      const paleLift = covered * tanInt * 0.14
      // Warm golden-bronze shift on exposed skin
      tr *= 1 - tanAmt * (0.14 - tanWarmth * 0.06) + paleLift * 1.02
      tg *= 1 - tanAmt * (0.24 - tanWarmth * 0.02) + paleLift * 1.04
      tb *= 1 - tanAmt * (0.34 + tanWarmth * 0.06) + paleLift * 1.06
    }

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
        // Sternal cleft / cleavage valley
        const sternal = bell(ax, 0.14) * bell(t - 0.73, 0.10) * front * tMask
        const cleftFactor = 0.35 * muscleNorm + 0.62 * bustSize * femWeight + 0.42 * pecShelf
        dz -= sternal * 0.085 * cleftFactor
        aoDelta -= sternal * 20 * cleftFactor

        // Inframammary crease (under-bust fold) or male lower pec shelf
        const creaseT =
          femWeight > 0.5
            ? 0.625 + bustLift * 0.045 - Math.max(0, bustSize - 0.32) * 0.048 * bustGravity
            : 0.645
        const creaseMask =
          bell(t - creaseT, 0.022) * bell(ax - 0.88, 0.48) * smoothstep(0.14, 0.38, ax) * front * tMask
        const creaseStr = femWeight > 0.5 ? 0.42 + bustSize * 1.15 : 0.25 + pecShelf * 0.88 + muscleNorm * 0.4
        dz -= creaseMask * 0.056 * creaseStr
        aoDelta -= creaseMask * 20 * creaseStr

        // Areola & Nipple sculpting + subtle natural rosy-warm pigment
        if (nippleDetail > 0.01) {
          const dNip = Math.hypot((ax - nipX) / (0.21 * areolaScale), (t - nipT) / (0.048 * areolaScale))
          if (dNip < 3.6) {
            const areola = Math.exp(-0.5 * dNip * dNip) * front * tMask
            const pap = Math.exp(-0.5 * (dNip * 2.05) * (dNip * 2.05)) * front * tMask
            const sz = femWeight > 0.5 ? 0.062 + bustSize * 0.028 : 0.038
            dz += (areola * 0.36 + pap * 0.64) * sz * nippleDetail
            aoDelta -= (areola - pap) * 9 * nippleDetail
            // Natural subtle pigment tint on areola
            const pig = clamp(areola * (0.45 + 0.45 * nippleDetail), 0, 0.85)
            tr *= 1 - 0.04 * pig
            tg *= 1 - 0.17 * pig
            tb *= 1 - 0.18 * pig
          }
        }
      }

      // 3. Rectus Abdominis (6-pack), Linea Alba & Navel
      if (t > 0.04 && t < 0.60 && front > 0.25) {
        basis = bSpine
        // Subtle anatomical navel (belly button) indentation
        const navel = bell(t - 0.245, 0.022) * bell(ax, 0.085) * front * tMask
        dz -= navel * 0.055
        aoDelta -= navel * 22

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
          dz += (bellies * 0.088 - lineaAlba * 0.062 - lineaSemilunaris * 0.052 - tendinous * 0.044) * absStrength
          aoDelta -= (lineaAlba * 20 + lineaSemilunaris * 18 + tendinous * 14) * absStrength
        }
      }

      // 4. Back Spinal Furrow, Sacral Dimples (Dimples of Venus) & Gluteal Cleft
      if (back > 0.22) {
        if (t > 0.04 && t < 0.94) {
          basis = t > 0.45 ? bTorso : bSpine
          const spineFurrow = bell(ax, 0.13) * smoothstep(0.04, 0.2, t) * smoothstep(0.96, 0.82, t) * back * tMask
          const erector = bell(ax - 0.38, 0.18) * bell(t - 0.42, 0.28) * back * tMask
          const spineStr = 0.45 + 0.55 * muscleNorm
          dz += (spineFurrow * 0.068 - erector * 0.048) * spineStr
          aoDelta -= spineFurrow * 22 * spineStr
        }
        // Sacral dimples (Dimples of Venus) on lower back
        if (t > 0.04 && t < 0.22) {
          basis = bPelvis
          const dimple = bell(ax - 0.38, 0.09) * bell(t - 0.12, 0.032) * back * tMask * (0.4 + 0.6 * femWeight)
          dz += dimple * 0.035
          aoDelta -= dimple * 14
        }
        // Gluteal cleft & infragluteal fold
        if (t > -0.28 && t < 0.10) {
          basis = bPelvis
          const gluteCleft = bell(ax, 0.105) * bell(t + 0.07, 0.105) * back * tMask
          const gluteFold = bell(t + 0.195, 0.025) * bell(ax - 0.56, 0.38) * back * tMask
          const gluteBoost = 1 + clamp((p.glutes ?? 0) / 40, -0.3, 0.6)
          dz += (gluteCleft * 0.088 + gluteFold * 0.062) * gluteBoost
          aoDelta -= (gluteCleft * 30 + gluteFold * 24) * gluteBoost
        }
      }

      // 5. Inguinal V-Crease (iliac crest down to pubic symphysis)
      if (inguinalCrease > 0.02 && t > -0.22 && t < 0.16 && front > 0.15) {
        basis = bPelvis
        const lineT = -0.20 + (ax - 0.22) * 0.34
        const ingMask =
          bell(t - lineT, 0.048) * smoothstep(0.22, 0.38, ax) * smoothstep(1.08, 0.80, ax) * front * tMask
        dz -= ingMask * 0.026 * inguinalCrease
        aoDelta -= ingMask * 9 * inguinalCrease
      }

      // 6. Female Pelvic / Intimate Anatomical Sculpting (Mons, Outer Labia Majora, Inner Labia, Pudendal Cleft)
      if (t > -0.35 && t < -0.02 && ax < 0.64 && rz > pelZ - 0.48 && (labiaOuter > 0.01 || cleftDepth > 0.01)) {
        basis = bPelvis
        const zone = smoothstep(-0.34, -0.26, t) * smoothstep(-0.04, -0.14, t) * tMask
        // Rounded bilateral outer labia majora framing the midline
        const outerMound = bell(ax - 0.125, 0.068) * smoothstep(0.025, 0.065, ax) * zone
        // Subtle inner labia contour right beside the cleft
        const innerRidge = bell(ax - 0.048, 0.024) * smoothstep(0.01, 0.03, ax) * smoothstep(-0.30, -0.22, t) * smoothstep(-0.10, -0.17, t) * tMask
        // Midline pudendal cleft
        const cleft = bell(ax, 0.036) * zone
        // Outer labiocrural fold (between labia and inner thigh)
        const outerFold = bell(ax - 0.23, 0.042) * zone

        const forwardBias = smoothstep(-0.25, 0.55, rz - pelZ)
        const downBias = 1 - forwardBias * 0.45

        dz +=
          (outerMound * 0.098 * labiaOuter + innerRidge * 0.038 * labiaInner - cleft * 0.112 * cleftDepth - outerFold * 0.028 * labiaOuter) *
          (0.32 + 0.68 * forwardBias)
        dy +=
          (-outerMound * 0.078 * labiaOuter - innerRidge * 0.032 * labiaInner + cleft * 0.095 * cleftDepth) *
          downBias
        aoDelta -= cleft * 48 * cleftDepth + outerFold * 18 * labiaOuter

        // Subtle warm natural mucosal tone inside inner cleft
        const cleftTint = clamp((cleft * 0.7 + innerRidge * 0.5) * cleftDepth, 0, 0.75)
        tr *= 1 - 0.02 * cleftTint
        tg *= 1 - 0.14 * cleftTint
        tb *= 1 - 0.15 * cleftTint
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

  // Sun-kissed tan match: under-cloth pelvic zone gets subtle matching tint
  const tanOn = !!p.tanEnabled
  const tanInt = clamp((p.tanIntensity ?? 52) / 100, 0, 1)
  const paleLift = tanOn ? tanInt * 0.14 : 0
  const baseTr = 1 + paleLift * 1.02
  const baseTg = 1 + paleLift * 1.04
  const baseTb = 1 + paleLift * 1.06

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

  // Apply high-resolution anatomical sculpting + per-vertex skin-tone & sun-kissed tan-line gradient
  applyHighResAnatomyAndSkin(
    P,
    occ,
    skinTint,
    restSmooth,
    torsoMaskSmooth,
    armMaskSmooth,
    legMaskSmooth,
    headMaskSmooth,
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

  geo.setAttribute('position', new BufferAttribute(P, 3))
  geo.setAttribute('occlusion', new BufferAttribute(occ, 1))
  geo.setAttribute('skinTint', new BufferAttribute(skinTint, 3))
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

  const eyes = ['l-eye', 'r-eye'].map((name) => {
    const center = jointPoint(name, 3)
    const source = new SphereGeometry(0.148 * scale * correction * (1 + (p.headSize ?? 0) * 0.01), 32, 20)
    source.deleteAttribute('uv')
    const g = mergeVertices(source)
    source.dispose()
    g.translate(...center.toArray())
    const vc = g.attributes.position.count
    g.setAttribute('occlusion', new BufferAttribute(new Float32Array(vc).fill(195), 1))
    // Subtle natural eye tint (clean sclera/iris studio neutral)
    const et = new Float32Array(vc * 3)
    for (let i = 0; i < vc * 3; i++) et[i] = 1.0
    g.setAttribute('skinTint', new BufferAttribute(et, 3))
    return g
  })

  const lines = new BufferGeometry()
  lines.setAttribute('position', geo.attributes.position)
  lines.setIndex(new BufferAttribute(refine.wire, 1))

  return { geo, eyes, pelvicGeo, hairGeo, clothMeshes, lines, rig }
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
