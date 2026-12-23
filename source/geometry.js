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
// Cache Catmull-Clark connectivity once. Each edge of the body has two adjacent faces.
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
  const lKneeY = pos[(n + 15) * 3 + 1],
    lAnkleY = pos[(n + 16) * 3 + 1],
    lUpperLegY = pos[(n + 14) * 3 + 1]
  const lElbowX = pos[(n + 12) * 3],
    lElbowY = pos[(n + 12) * 3 + 1],
    lHandX = pos[(n + 13) * 3],
    lHandY = pos[(n + 13) * 3 + 1]

  // Anatomical parameters with safe defaults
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
  const thighsP = p.thighs ?? 0
  const calvesP = p.calves ?? 0
  const bicepsP = p.biceps ?? 0

  // Sex-aware breast & pectoral macro sculpting
  const femWeight = clamp(1 - sex, 0, 1)
  const bustSizeP = (p.bustSize ?? (p.sex === 'female' ? 45 : 0)) / 100
  const bustLiftP = (p.bustLift ?? 0) / 100
  const bustSepP = (p.bustSep ?? 0) / 100
  const bustUpperP = (p.bustUpper ?? 0) / 100
  const pecShelfP = (p.pecShelf ?? (p.sex === 'male' ? 35 : 0)) / 100
  const monsP = (p.monsPubis ?? 0) / 100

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
    const waistBand = bell(t - 0.34, 0.16) * torso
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

    // Front/back depth proportions
    nz += chestDepthP * 0.0085 * chestBand * (front * 1.15 + back * 0.35)
    nz += abdomenP * 0.011 * bell(t - 0.24, 0.16) * bell(ax, 1.05) * front * torso
    nz += pelvisDepthP * 0.008 * hipBand * (front * 0.65 + back * 1.0)

    // Posture S-curve (lumbar lordosis + thoracic kyphosis)
    if (postureP !== 0) {
      const curve =
        postureP * 0.009 * (bell(t - 0.22, 0.18) - 0.8 * bell(t - 0.72, 0.22)) * (torso + arm * 0.5)
      nz += curve
    }

    // Neck thickness
    if (neckP !== 0) {
      const neckMask = bell((y - neckY) / len, 0.11) * (1 - arm - leg)
      nx *= 1 + neckP * 0.007 * neckMask
      nz = pelvisZ + (nz - pelvisZ) * (1 + neckP * 0.007 * neckMask)
    }

    // Musculature macro sculpting (skip joints so skeleton stays anatomically centered)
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

      // Gluteus maximus volume & lift
      if (glutesP !== 0) {
        const gluteMask =
          bell(t + 0.04, 0.16) * bell(ax - 0.52, 0.55) * back * (torso + leg * 0.55)
        nz -= glutesP * 0.0115 * gluteMask
        y += glutesP * 0.003 * gluteMask * smoothstep(pelvis - 0.9, pelvis, y)
        nx += side * glutesP * 0.0035 * gluteMask
      }

      // Thighs (quadriceps & hamstrings)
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
      const pecAmount = (pecsP * 0.01 + pecShelfP * 0.32 * sex) * torso * front
      if (Math.abs(pecAmount) > 0.001) {
        const pecX = bell(ax - 0.72, 0.52) * smoothstep(0.04, 0.24, ax)
        const pecY = bell(t - 0.74, 0.105)
        const shelf = smoothstep(0.60, 0.69, t)
        nz += pecAmount * 0.42 * pecX * pecY * shelf
      }

      // Female Bust / Breast anatomical sculpting (teardrop gravity + lift + separation + upper fullness)
      const bustDelta = bustSizeP - 0.36 * femWeight
      const bustStrength = femWeight * 0.85 + 0.15
      if (
        (Math.abs(bustDelta) > 0.005 || Math.abs(bustLiftP) > 0.005 || Math.abs(bustSepP) > 0.005 || Math.abs(bustUpperP) > 0.005) &&
        front > 0.05 &&
        torso > 0.2
      ) {
        const cx = 0.88 + bustSepP * 0.28
        const cy = 0.725 + bustLiftP * 0.065
        const radX = 0.54 + Math.max(0, bustSizeP) * 0.16
        const radY = 0.115 + Math.max(0, bustSizeP) * 0.032
        const dxB = (ax - cx) / radX
        const dyB = (t - cy) / radY
        const r2 = dxB * dxB + dyB * dyB
        if (r2 < 5.2) {
          const lobe = Math.exp(-0.5 * r2) * torso * front * smoothstep(0.05, 0.24, ax)
          // Teardrop natural gravity curve: fuller inferiorly unless high lift
          const gravityFactor = 1 - bustLiftP * 0.55
          const lowerFull = smoothstep(0.35, -0.65, dyB)
          const upperFull = smoothstep(-0.2, 0.85, dyB)
          const proj = bustDelta * 0.88 * bustStrength * lobe * (0.85 + 0.32 * lowerFull * gravityFactor)
          nz += proj + bustUpperP * 0.34 * lobe * upperFull * bustStrength
          // Natural gravity droop with size, counteracted by lift
          y += (-Math.max(0, bustDelta) * 0.32 * gravityFactor + bustLiftP * 0.42) * lobe * bustStrength
          // Separation lateral shift
          nx += side * (bustSepP * 0.28 + Math.max(0, bustDelta) * 0.14) * lobe * bustStrength
        }
      }

      // Mons pubis fullness
      if (monsP !== 0 && front > 0.1 && torso > 0.2) {
        const monsMask = bell(t + 0.10, 0.08) * bell(ax, 0.46) * front * torso
        nz += monsP * 0.26 * monsMask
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

// High-resolution anatomical micro-sculpting & cavity occlusion on the 53.5k-vertex subdivided mesh
// (run in rest pose BEFORE skinning? No — we sculpt in rest pose on subdivided positions, or even better:
//  we compute rest-pose anatomical offsets + dynamic AO on the subdivided mesh BEFORE posing?
//  Wait: skinning is done on base 13,380 verts and then Catmull-Clark subdivided, which is super fast!
//  Even better: we compute subdivided rest-pose coordinates (u = (x, y, z) in anatomical rest space)
//  OR apply fine anatomical displacements directly in rest space on base+subdivided?
//  WAIT: If we compute anatomical micro-detail on the subdivided mesh in rest-space and transform by
//  the interpolated skinning, or compute it in rest-space? Let's check speed:
//  subdividing 13,380 -> 53,514 takes ~6ms. Doing rest-pose sculpting on base (already done) +
//  subdivided micro-sculpting in rest-space then applying simple rigid/DQ skinning? Wait: we only have
//  bone weights on base verts, and smooth(pos) runs AFTER skinning in the original code.
//  Can we compute anatomical coordinates (t, ax, front, back, torso) from base verts and interpolate via
//  refine.smooth? YES!! Passing rest-space (rx, ry, rz) or just applying rest-pose anatomical detail
//  in local frame via tangent/normal displacement on P using smoothed rest coords!)
function applyHighResAnatomy(P, occ, restSmooth, torsoMaskSmooth, J, p, mat, scale, floor, correction) {
  const count = P.length / 3
  const sex = clamp((p.frame ?? 50) / 100, 0, 1)
  const femWeight = 1 - sex
  const fullAnatomy = (p.anatomyDetail ?? 'full') === 'full'

  const pelY = J.pelvis.y
  const pelZ = J.pelvis.z
  const shY = J['l-shoulder'].y
  const len = shY - pelY
  const sFactor = scale * correction

  const muscleNorm = clamp((p.muscle ?? 50) / 100, 0, 1)
  const absStrength = clamp((p.abs ?? Math.round(muscleNorm * 55)) / 100, 0, 1)
  const clavStrength = clamp(((p.traps ?? 0) + 20) / 50, 0, 1.4) * (0.4 + 0.6 * muscleNorm)
  const nippleDetail = clamp((p.nippleDetail ?? 55) / 100, 0, 1)
  const pecShelf = clamp((p.pecShelf ?? (p.sex === 'male' ? 40 : 0)) / 100, 0, 1) * sex
  const bustSize = clamp((p.bustSize ?? (p.sex === 'female' ? 45 : 0)) / 100, 0, 1)
  const bustLift = (p.bustLift ?? 0) / 100
  const bustSep = (p.bustSep ?? 0) / 100

  // Female pelvic sliders
  const pelvicIntensity = fullAnatomy ? clamp((p.pelvicDetail ?? 70) / 100, 0, 1) : 0
  const labiaContour = clamp((p.labiaContour ?? 55) / 100, 0, 1) * femWeight * pelvicIntensity
  const cleftDepth = clamp((p.cleftDepth ?? 60) / 100, 0, 1) * femWeight * pelvicIntensity
  const inguinalCrease = clamp((p.inguinalCrease ?? 45) / 100, 0, 1) * (fullAnatomy ? 1 : 0.35)

  // Local torso/pelvis basis vectors from skeleton matrices so displacements follow the posed body!
  const torsoMat = mat[2] // upper torso / chest
  const spineMat = mat[1] // mid torso / abs
  const pelvisMat = mat[0] // pelvis / groin

  // Extract forward (+Z) and up (+Y) and right (+X) unit vectors for each bone
  const getBasis = (m) => {
    const e = m.elements
    return {
      rx: new V(e[0], e[1], e[2]).normalize(),
      ry: new V(e[4], e[5], e[6]).normalize(),
      rz: new V(e[8], e[9], e[10]).normalize(),
    }
  }
  const bPelvis = getBasis(pelvisMat)
  const bSpine = getBasis(spineMat)
  const bTorso = getBasis(torsoMat)

  // Nipple coordinates in rest space
  const nipX = femWeight > 0.5 ? 0.92 + bustSep * 0.28 + Math.max(0, bustSize - 0.35) * 0.14 : 0.94
  const nipT = femWeight > 0.5 ? 0.715 + bustLift * 0.065 - Math.max(0, bustSize - 0.35) * 0.045 : 0.71

  for (let i = 0; i < count; i++) {
    const tMask = torsoMaskSmooth[i]
    if (tMask < 0.12) continue

    const k = i * 3
    const rx = restSmooth[k],
      ry = restSmooth[k + 1],
      rz = restSmooth[k + 2]
    const ax = Math.abs(rx)
    const side = Math.sign(rx)
    const t = (ry - pelY) / len
    const front = smoothstep(-0.08, 0.52, rz - pelZ)
    const back = smoothstep(0.08, -0.52, rz - pelZ)

    let dz = 0,
      dy = 0,
      dx = 0,
      aoDelta = 0
    let basis = bSpine

    // 1. Clavicle & sternocleidomastoid collar ridge (upper chest)
    if (t > 0.86 && t < 1.12 && front > 0.15) {
      basis = bTorso
      const clavY = 0.97 + 0.045 * smoothstep(0.18, 1.35, ax)
      const ridge = bell(t - clavY, 0.024) * smoothstep(0.12, 0.32, ax) * smoothstep(1.65, 1.15, ax)
      const hollow = bell(t - (clavY + 0.038), 0.026) * smoothstep(0.18, 0.45, ax) * smoothstep(1.35, 0.95, ax)
      dz += (ridge * 0.068 - hollow * 0.045) * clavStrength * front * tMask
      aoDelta -= hollow * 16 * clavStrength * front * tMask
    }

    // 2. Chest / Pectoral crease / Inframammary fold / Areola & Nipple detail
    if (t > 0.52 && t < 0.88 && front > 0.25) {
      basis = bTorso
      // Sternal cleft (centerline between pecs/breasts)
      const sternal = bell(ax, 0.14) * bell(t - 0.73, 0.095) * front * tMask
      const cleftFactor = 0.35 * muscleNorm + 0.45 * bustSize * femWeight + 0.4 * pecShelf
      dz -= sternal * 0.075 * cleftFactor
      aoDelta -= sternal * 16 * cleftFactor

      // Lower pectoral / inframammary crease
      const creaseT = femWeight > 0.5 ? 0.615 + bustLift * 0.045 - Math.max(0, bustSize - 0.35) * 0.04 : 0.645
      const creaseMask = bell(t - creaseT, 0.022) * bell(ax - 0.84, 0.46) * smoothstep(0.15, 0.38, ax) * front * tMask
      const creaseStr = femWeight > 0.5 ? 0.35 + bustSize * 0.95 : 0.25 + pecShelf * 0.85 + muscleNorm * 0.4
      dz -= creaseMask * 0.048 * creaseStr
      aoDelta -= creaseMask * 16 * creaseStr

      // Areola & Nipple subtle sculptural bossing
      if (nippleDetail > 0.01) {
        const dNip = Math.hypot((ax - nipX) / 0.21, (t - nipT) / 0.048)
        if (dNip < 3.5) {
          const areola = Math.exp(-0.5 * dNip * dNip) * front * tMask
          const pap = Math.exp(-0.5 * (dNip * 1.85) * (dNip * 1.85)) * front * tMask
          const sz = femWeight > 0.5 ? 0.052 + bustSize * 0.022 : 0.036
          dz += (areola * 0.38 + pap * 0.58) * sz * nippleDetail
          aoDelta -= (areola - pap) * 8 * nippleDetail
        }
      }
    }

    // 3. Rectus Abdominis (6-pack), Linea Alba & External Obliques
    if (t > 0.06 && t < 0.60 && front > 0.25 && absStrength > 0.02) {
      basis = bSpine
      const abEnvelope = bell(t - 0.34, 0.17) * bell(ax, 0.85) * front * tMask
      const lineaAlba = bell(ax, 0.095) * abEnvelope
      const lineaSemilunaris = bell(ax - 0.64, 0.11) * abEnvelope
      // Three pairs of abdominal bellies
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

    // 4. Back Spinal Furrow (Erector Spinae) & Gluteal Cleft
    if (back > 0.22) {
      if (t > 0.06 && t < 0.94) {
        basis = t > 0.45 ? bTorso : bSpine
        const spineFurrow = bell(ax, 0.13) * smoothstep(0.04, 0.2, t) * smoothstep(0.96, 0.82, t) * back * tMask
        const erector = bell(ax - 0.38, 0.18) * bell(t - 0.42, 0.28) * back * tMask
        const spineStr = 0.45 + 0.55 * muscleNorm
        dz += (spineFurrow * 0.068 - erector * 0.048) * spineStr
        aoDelta -= spineFurrow * 22 * spineStr
      }
      // Gluteal cleft & inferior gluteal fold
      if (t > -0.26 && t < 0.10) {
        basis = bPelvis
        const gluteCleft = bell(ax, 0.11) * bell(t + 0.06, 0.10) * back * tMask
        const gluteFold = bell(t + 0.19, 0.025) * bell(ax - 0.56, 0.38) * back * tMask
        dz += (gluteCleft * 0.08 + gluteFold * 0.055)
        aoDelta -= (gluteCleft * 28 + gluteFold * 22)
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

    // 6. Female Pelvic / Intimate Anatomical Sculpting (Mons, Labia Majora, Pudendal Cleft)
    if (t > -0.34 && t < -0.02 && ax < 0.62 && rz > pelZ - 0.45 && (labiaContour > 0.01 || cleftDepth > 0.01)) {
      basis = bPelvis
      const zone = smoothstep(-0.33, -0.26, t) * smoothstep(-0.04, -0.14, t) * tMask
      // Bilateral labia majora smooth anatomical contour
      const labiaRidge = bell(ax - 0.115, 0.068) * smoothstep(0.02, 0.06, ax) * zone
      // Midline pudendal cleft
      const cleft = bell(ax, 0.042) * zone
      const forwardBias = smoothstep(-0.25, 0.55, rz - pelZ)
      const downBias = 1 - forwardBias * 0.5
      dz += (labiaRidge * 0.085 * labiaContour - cleft * 0.095 * cleftDepth) * (0.35 + 0.65 * forwardBias)
      dy += (-labiaRidge * 0.065 * labiaContour + cleft * 0.085 * cleftDepth) * downBias
      aoDelta -= cleft * 42 * cleftDepth + bell(ax - 0.21, 0.04) * zone * 16 * labiaContour
    }

    if (dx !== 0 || dy !== 0 || dz !== 0) {
      P[k] += (basis.rx.x * dx + basis.ry.x * dy + basis.rz.x * dz) * sFactor
      P[k + 1] += (basis.rx.y * dx + basis.ry.y * dy + basis.rz.y * dz) * sFactor
      P[k + 2] += (basis.rx.z * dx + basis.ry.z * dy + basis.rz.z * dz) * sFactor
    }
    if (aoDelta !== 0) {
      occ[i] = clamp(occ[i] + aoDelta, 60, 255)
    }
  }
}

// Smooth, watertight, anatomically sculpted male pelvic anatomy mesh (bound to Pelvis bone 0)
function buildMalePelvicMesh(restPos, J, p, pelvisMat, scale, floor, correction) {
  const sex = clamp((p.frame ?? 50) / 100, 0, 1)
  const fullAnatomy = (p.anatomyDetail ?? 'full') === 'full'
  const pelvicIntensity = clamp((p.pelvicDetail ?? 70) / 100, 0, 1)
  // Activate when full anatomy is enabled and male frame / male mode is active
  const maleFactor = fullAnatomy ? smoothstep(0.35, 0.72, sex) * pelvicIntensity : 0
  if (maleFactor < 0.05) return null

  const pelY = J.pelvis.y
  const shY = J['l-shoulder'].y
  const len = shY - pelY

  // Locate exact front pubic surface on the deformed mesh so anchor is always flush
  let anchorZ = J.pelvis.z + 0.82
  let maxZ = -Infinity
  for (let i = 0; i < n; i++) {
    const x = restPos[i * 3],
      y = restPos[i * 3 + 1],
      z = restPos[i * 3 + 2]
    const t = (y - pelY) / len
    if (Math.abs(x) < 0.22 && t > -0.22 && t < -0.10 && z > maxZ) maxZ = z
  }
  if (Number.isFinite(maxZ)) anchorZ = maxZ - 0.08

  const anchorY = pelY - 0.168 * len
  const phLen = (0.62 + ((p.phallusLength ?? 50) / 100) * 0.78) * maleFactor
  const phRad = (0.145 + ((p.phallusGirth ?? 50) / 100) * 0.115) * (0.65 + 0.35 * maleFactor)
  const restAngleDeg = p.phallusAngle ?? -12 // -30 (hanging down) to +45 (elevated)
  const scrotalVol = (0.65 + ((p.scrotalVolume ?? 50) / 100) * 0.75) * maleFactor

  const verts = []
  const occs = []
  const indices = []

  // Helper: build a smooth organic lofted capsule with closed hemispherical caps
  function addLoft(rings, segs, pointFn, occFn) {
    const baseIdx = verts.length / 3
    for (let r = 0; r <= rings; r++) {
      const u = r / rings
      for (let s = 0; s < segs; s++) {
        const phi = (s / segs) * Math.PI * 2
        const pt = pointFn(u, phi)
        verts.push(pt[0], pt[1], pt[2])
        occs.push(occFn(u, phi))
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

  // 1. Anatomically contoured shaft + corona + glans
  const pitchRad = ((-52 + restAngleDeg) * Math.PI) / 180 // default resting downward/forward curve
  addLoft(
    24,
    24,
    (u, phi) => {
      // Smooth root flare into pubic pad -> cylindrical shaft -> subtle coronal ridge -> tapered glans dome
      let rScale
      if (u < 0.08) {
        // Root flare tucked slightly inside pubic mound
        rScale = Math.sin((u / 0.08) * (Math.PI / 2)) * 1.18
      } else if (u < 0.72) {
        const k = (u - 0.08) / 0.64
        rScale = 1.18 - 0.16 * smoothstep(0, 0.25, k) + 0.03 * Math.sin(k * Math.PI)
      } else if (u < 0.80) {
        // Subtle anatomical coronal ridge
        const k = (u - 0.72) / 0.08
        rScale = 1.02 + 0.10 * Math.sin(k * Math.PI)
      } else {
        // Smooth rounded glans dome closing to 0 at u=1
        const k = (u - 0.80) / 0.20
        rScale = 1.04 * Math.cos(k * (Math.PI / 2))
      }
      const rx = phRad * rScale * (1 - 0.06 * Math.cos(2 * phi))
      const ry = phRad * rScale * 0.94

      // Natural slight downward gravity droop along length when hanging
      const dist = (u - 0.08) * phLen
      const droop = Math.max(0, u - 0.12) ** 2 * 0.22 * phLen * smoothstep(25, -25, restAngleDeg)
      const cx = 0
      const cy = anchorY + Math.sin(pitchRad) * dist - droop
      const cz = anchorZ + Math.cos(pitchRad) * dist

      // Local frame tangent
      const tx = 0
      const ty = Math.sin(pitchRad) - 0.35 * Math.max(0, u - 0.12) * smoothstep(25, -25, restAngleDeg)
      const tz = Math.cos(pitchRad)
      const tLen = Math.hypot(tx, ty, tz) || 1
      const ny = tz / tLen
      const nz = -ty / tLen

      const cosP = Math.cos(phi),
        sinP = Math.sin(phi)
      return [cx + cosP * rx, cy + sinP * ry * ny, cz + sinP * ry * nz]
    },
    (u, phi) => {
      // Subtle ambient occlusion near root and coronal sulcus
      const rootAO = smoothstep(0.0, 0.22, u)
      const sulcusAO = 1 - 0.14 * bell(u - 0.73, 0.028)
      const underAO = 0.86 + 0.14 * Math.sin(phi)
      return clamp(Math.round(235 * (0.72 + 0.28 * rootAO) * sulcusAO * underAO), 120, 245)
    },
  )

  // 2. Anatomically contoured paired scrotal sac with subtle median raphe & natural slight asymmetry
  const sacRx = 0.24 * scrotalVol
  const sacRy = 0.31 * scrotalVol
  const sacRz = 0.23 * scrotalVol
  const sacY = anchorY - 0.29 - 0.15 * scrotalVol
  const sacZ = anchorZ + 0.02

  addLoft(
    20,
    24,
    (u, phi) => {
      const theta = u * Math.PI
      const sinT = Math.sin(theta),
        cosT = Math.cos(theta)
      const cosP = Math.cos(phi),
        sinP = Math.sin(phi)
      // Pear-shaped profile: narrower at superior neck, fuller inferiorly
      const pear = 0.76 + 0.32 * smoothstep(0.0, 0.85, u)
      // Subtle median raphe groove along x=0 (cosP=0)
      const raphe = 1 - 0.12 * bell(cosP, 0.22) * sinT
      // Slight natural left-lower anatomical asymmetry
      const asymY = cosP > 0 ? -0.025 * scrotalVol * sinT : 0
      const x = sinT * cosP * sacRx * pear * raphe
      const y = sacY + cosT * sacRy + asymY
      const z = sacZ + sinT * sinP * sacRz * pear * raphe
      return [x, y, z]
    },
    (u, phi) => {
      const rapheAO = 1 - 0.18 * bell(Math.cos(phi), 0.2) * Math.sin(u * Math.PI)
      const topAO = 0.76 + 0.24 * Math.sin(u * Math.PI)
      return clamp(Math.round(220 * rapheAO * topAO), 110, 235)
    },
  )

  // Transform all vertices by pelvis matrix, scale, floor & correction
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
// Blend rigid transforms in dual quaternion form to keep volume around bent joints.
function dual(m) {
  const r = new Q().setFromRotationMatrix(m)
  const t = new Q(...new V().setFromMatrixPosition(m).multiplyScalar(0.5).toArray(), 0)
  return [r, t.multiply(r)]
}
export function generate(p) {
  const { pos, J, scale } = blend(p),
    restCopy = new Float32Array(pos.subarray(0, n * 3)),
    mat = skeleton(J, p),
    pairs = mat.map(dual)

  // Compute torso mask on base verts for high-res anatomical sculpting
  const torsoMaskBase = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    let torso = 0
    for (let j = i * 4; j < i * 4 + 4 && weights[j]; j++) {
      if (bones[j] <= 2) torso += weights[j] / 255
    }
    torsoMaskBase[i] = torso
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
    occ = new Float32Array(refine.occ),
    geo = new BufferGeometry()

  let floor = Infinity,
    top = -Infinity
  for (let i = 1; i < P.length; i += 3) {
    floor = Math.min(floor, P[i])
    top = Math.max(top, P[i])
  }
  const correction = p.pose === 'Relaxed' ? ((p.height ?? 175) * 0.01) / (top - floor) : 1
  for (let i = 0; i < P.length; i++) P[i] = (P[i] - (i % 3 === 1 ? floor : 0)) * correction

  // Apply high-resolution anatomical detailing & crevice AO on the subdivided mesh
  applyHighResAnatomy(P, occ, restSmooth, torsoMaskSmooth, J, p, mat, scale, floor, correction)

  // Optional male external pelvic anatomy mesh (smoothly anchored to pelvis bone 0)
  const pelvicGeo = buildMalePelvicMesh(restCopy, J, p, mat[0], scale, floor, correction)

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
  geo.setIndex(new BufferAttribute(refine.faces, 1))
  geo.computeVertexNormals()
  const eyes = ['l-eye', 'r-eye'].map((name) => {
    const center = jointPoint(name, 3)
    const source = new SphereGeometry(0.148 * scale * correction * (1 + (p.headSize ?? 0) * 0.01), 32, 20)
    source.deleteAttribute('uv')
    const g = mergeVertices(source)
    source.dispose()
    g.translate(...center.toArray())
    g.setAttribute(
      'occlusion',
      new BufferAttribute(new Float32Array(g.attributes.position.count).fill(181), 1),
    )
    return g
  })
  const lines = new BufferGeometry()
  lines.setAttribute('position', geo.attributes.position)
  lines.setIndex(new BufferAttribute(refine.wire, 1))
  return { geo, eyes, pelvicGeo, lines, rig }
}

// Subdivide the skin weights with the same stencil as the positions, then
// retain the four strongest influences per vertex for portable glTF playback.
export function skinAttributes(count, eyeEndCount = null) {
  const data = new Float32Array(n * 16)
  for (let i = 0; i < n; i++)
    for (let k = i * 4; k < i * 4 + 4; k++) data[i * 16 + bones[k]] += weights[k]
  const smooth = refine.smooth(data, 16)
  const indices = new Uint16Array(count * 4),
    factors = new Float32Array(count * 4)
  const ids = Array.from({ length: 16 }, (_, i) => i)
  const eyeLimit = eyeEndCount ?? count
  for (let i = 0; i < count; i++) {
    if (i * 16 >= smooth.length) {
      // Eyes bind to Head (bone 3); pelvic detail mesh binds to Hips (bone 0)
      indices[i * 4] = i < eyeLimit ? 3 : 0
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
