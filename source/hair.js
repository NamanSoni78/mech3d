import { Vector3 as V, BufferGeometry, BufferAttribute } from 'three'

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}
const bell = (x, s) => Math.exp((-x * x) / (2 * s * s))

export const HAIR_STYLES_FEMALE = [
  'None',
  'Long Wavy',
  'Sleek Straight',
  'High Ponytail',
  'Messy Bun',
  'Layered Bob',
  'Twin Braids',
  'Side Waves',
]

export const HAIR_STYLES_MALE = [
  'None',
  'Textured Crop',
  'Slick Back',
  'Messy Flow',
  'Buzz Cut',
  'Long Tied',
  'Curly Fade',
]

export const HAIR_COLORS = [
  { name: 'Jet Black', hex: '#141318' },
  { name: 'Espresso', hex: '#281b14' },
  { name: 'Chestnut', hex: '#4e2f1f' },
  { name: 'Auburn', hex: '#7a311e' },
  { name: 'Honey Blonde', hex: '#c89b56' },
  { name: 'Platinum', hex: '#e2dac8' },
  { name: 'Silver', hex: '#a9b0ba' },
  { name: 'Rose Copper', hex: '#a64a38' },
]

// Build a continuous, sculpted, watertight hair volume shell (zero spaghetti gaps!)
function addSculptedCap(verts, occs, uvs, indices, center, rx, ry, rz, opts = {}) {
  const {
    rings = 20,
    segs = 48,
    backDrop = 0.42,
    frontLine = 0.14,
    puff = 1.06,
    partOffset = 0.0,
    waveFreq = 18,
    waveAmp = 0.022,
    topLift = 0.04,
  } = opts
  const base = verts.length / 3
  for (let r = 0; r <= rings; r++) {
    const v = r / rings
    for (let s = 0; s <= segs; s++) {
      const u = s / segs
      const phi = u * Math.PI * 2 // 0 = +Z front, PI = -Z back
      const sinP = Math.sin(phi)
      const cosP = Math.cos(phi)
      const isBack = smoothstep(0.22, -0.45, cosP)
      const isSide = 1 - Math.abs(cosP)
      // Wrap smoothly down temples (front-side), curve gently over ear notch, and sweep all the way to nape in back!
      const earNotch = bell(cosP + 0.08, 0.24) * 0.065
      const frontArch = bell(sinP, 0.42) * smoothstep(0.25, 0.92, cosP) * 0.055
      const maxTheta = Math.PI * (0.36 + frontLine * (1 - isBack) * 0.14 + isBack * Math.max(backDrop, 0.44) + isSide * 0.20 - earNotch - frontArch)
      const th = v * maxTheta
      const sinT = Math.sin(th)
      const cosT = Math.cos(th)

      // Natural parting valley along crown + clean forehead clearance (zero jagged brow clipping!)
      const partGroove = bell(sinP - partOffset, 0.14) * smoothstep(0.0, 0.65, cosP + 0.5) * smoothstep(0.65, 0.05, v)
      const frontClear = smoothstep(0.20, 0.90, cosP) * smoothstep(0.30, 1.0, v) * 0.045
      const lift = 1 + (puff - 1) * Math.sin(v * Math.PI * 0.88) - partGroove * 0.055 + frontClear
      const ridge = 1 + waveAmp * Math.sin(phi * waveFreq + v * 3.5) * sinT * smoothstep(0.05, 0.35, v) * (1 - smoothstep(0.35, 0.90, cosP) * 0.72)

      const x = center.x + sinT * sinP * rx * lift * ridge
      const y = center.y + cosT * ry * lift * ridge + topLift * (1 - v) * (1 - partGroove) + frontClear * 0.25
      const z = center.z + sinT * cosP * rz * lift * ridge
      verts.push(x, y, z)
      const partAO = 1 - 0.28 * partGroove
      occs.push(clamp(Math.round(235 * partAO * (0.76 + 0.24 * cosT)), 95, 248))
      uvs.push(u * 4.0, v)
    }
  }
  const stride = segs + 1
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const a = base + r * stride + s
      const b = a + 1
      const c = a + stride + 1
      const d = a + stride
      indices.push(a, c, b, a, d, c)
    }
  }
}

// Build a continuous, lush, cascading sculpted hair curtain (inner + outer double-layered volume sheet!)
// Completely eliminates gaps/dreadlock look on Long Wavy, Sleek Straight, Layered Bob, and Side Waves.
function addHairCurtain(verts, occs, uvs, indices, center, rx, ry, rz, opts = {}) {
  const {
    dropLen = 3.0,
    vol = 1.0,
    waveAmp = 0.10,
    waveCycles = 2.4,
    bobCurl = 0.0,
    partAngle = 0.0, // 0 = center part, +0.35 = side part
    faceOpen = 0.64, // radians on each side of center front left open for face
    rings = 26,
    segs = 56,
    thickness = 0.085,
  } = opts

  // Build both outer and inner shell (connected at bottom tips) so hair has real sculpted 3D volume!
  for (const shell of [0, 1]) {
    const base = verts.length / 3
    const isOuter = shell === 0
    for (let r = 0; r <= rings; r++) {
      const v = r / rings // 0 = crown hairline, 1 = bottom tips
      for (let s = 0; s <= segs; s++) {
        const u = s / segs // 0 = right face edge, 0.5 = back center, 1 = left face edge
        const dynFaceOpen = faceOpen + 0.24 * Math.sin(v * Math.PI * 0.80) * smoothstep(0.0, 0.16, v)
        const phi = dynFaceOpen + partAngle * 0.25 + u * (Math.PI * 2 - dynFaceOpen * 2)
        const sinP = Math.sin(phi)
        const cosP = Math.cos(phi)

        // Salon-layered V-cut + feathered face-framing + organic wavy bottom tips (zero ruler-straight hem!)
        const edgeDist = Math.min(u, 1 - u)
        const frontFeather = smoothstep(0.0, 0.16, edgeDist)
        const vCut = bobCurl > 0 ? 1.0 : 1.0 - 0.16 * Math.pow(Math.abs(u - 0.5) * 2, 1.4)
        const tipLayer = 1.0 + 0.026 * Math.sin(phi * 7 + 0.6) + 0.014 * Math.sin(phi * 15)
        const localDrop = dropLen * (0.74 + 0.26 * frontFeather) * vCut * tipLayer

        // Smooth macro hair waves + layered lock undulations
        const macroWave = Math.sin(v * Math.PI * waveCycles + phi * 2.5) * waveAmp * smoothstep(0.28, 0.90, v)
        const lockFlute = Math.sin(phi * 16 + v * 2.4) * 0.028 * vol * smoothstep(0.18, 0.75, v)

        // Thickness tapers smoothly to a crisp soft tip at v=1
        const tipTaper = 1 - Math.pow(v, 2.2)
        const shellOff = (isOuter ? 1 : -0.35) * thickness * vol * (0.35 + 0.65 * tipTaper)
        const rimShellOff = (isOuter ? 1 : -0.35) * thickness * vol * (0.35 + 0.65 * (1 - Math.pow(0.26, 2.2)))

        let x, y, z
        const rimRad = 1.095 + 0.065 * vol * Math.sin(Math.PI * 0.8) + rimShellOff * 0.35
        if (v < 0.26) {
          // Smooth crown-to-temple wrap
          const kv = v / 0.26
          const th = 0.16 + kv * (Math.PI * 0.50 - 0.16)
          const radBoost = 1.095 + 0.065 * vol * Math.sin(kv * Math.PI * 0.8) + shellOff * 0.35
          x = center.x + Math.sin(th) * sinP * rx * radBoost
          y = center.y + Math.cos(th) * ry * (1.05 + 0.05 * vol)
          z = center.z + Math.sin(th) * cosP * rz * radBoost
        } else {
          // Cascading hair curtain starting 100% flush with crown rim (ZERO horizontal shelf!)
          const kv = (v - 0.26) / 0.74
          const rimX = center.x + Math.sin(Math.PI * 0.50) * sinP * rx * rimRad
          const rimY = center.y + Math.cos(Math.PI * 0.50) * ry * (1.05 + 0.05 * vol)
          const rimZ = center.z + Math.sin(Math.PI * 0.50) * cosP * rz * rimRad

          // Smooth tangential flare over shoulders (starts at 0 at kv=0!)
          const shoulderFlare = smoothstep(0.0, 0.55, kv) * (bobCurl > 0 ? 0.38 : 1.0)
          const outR = 0.34 * shoulderFlare * vol + macroWave + lockFlute + (shellOff - rimShellOff * 0.35) * smoothstep(0.0, 0.22, kv)
          const curlIn = bobCurl * smoothstep(0.48, 1.0, kv) * 0.26
          const sideSweep = partAngle * 0.32 * kv

          x = rimX + sinP * (outR - curlIn) + sideSweep
          y = rimY - kv * localDrop
          const zBias = (cosP < 0 ? cosP * 0.34 * shoulderFlare * vol : cosP * 0.06 * shoulderFlare - 0.07 * shoulderFlare)
          z = rimZ + zBias + cosP * (macroWave * 0.7 + lockFlute - curlIn)
        }

        verts.push(x, y, z)
        // Rich ambient occlusion: darker under-layers & roots, luminous mid-shaft sheen
        const aoVal = (isOuter ? 242 : 152) * (0.76 + 0.24 * smoothstep(0.0, 0.35, v)) * (0.90 + 0.10 * Math.sin(phi * 16 + v * 2.2))
        occs.push(clamp(Math.round(aoVal), 85, 250))
        uvs.push(u * 6.0, v)
      }
    }
    const stride = segs + 1
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < segs; s++) {
        const a = base + r * stride + s
        const b = a + 1
        const c = a + stride + 1
        const d = a + stride
        if (isOuter) indices.push(a, c, b, a, d, c)
        else indices.push(a, b, c, a, c, d)
      }
    }
  }
}

// Build a wide, flat, gently curved overlapping accent hair card along a 3D spine
function addHairCard(verts, occs, uvs, indices, spine, widthFn, thickFn, segs = 6, rootAO = 0.68) {
  const base = verts.length / 3
  const rings = spine.length
  const up = new V(0, 1, 0)
  const fwd = new V()
  const right = new V()
  const norm = new V()

  for (let r = 0; r < rings; r++) {
    const u = r / (rings - 1)
    const pt = spine[r]
    if (r === 0) fwd.subVectors(spine[1], spine[0]).normalize()
    else if (r === rings - 1) fwd.subVectors(spine[r], spine[r - 1]).normalize()
    else fwd.subVectors(spine[r + 1], spine[r - 1]).normalize()

    if (Math.abs(fwd.dot(up)) > 0.92) right.set(1, 0, 0).cross(fwd).normalize()
    else right.copy(up).cross(fwd).normalize()
    norm.copy(fwd).cross(right).normalize()

    const w = widthFn(u)
    const th = thickFn(u)
    const occVal = clamp(Math.round(248 * (rootAO + (1 - rootAO) * smoothstep(0, 0.32, u))), 95, 252)

    for (let s = 0; s < segs; s++) {
      const phi = (s / segs) * Math.PI * 2
      const cp = Math.cos(phi)
      const sp = Math.sin(phi)
      verts.push(
        pt.x + right.x * cp * w + norm.x * sp * th,
        pt.y + right.y * cp * w + norm.y * sp * th,
        pt.z + right.z * cp * w + norm.z * sp * th,
      )
      occs.push(clamp(Math.round(occVal * (0.86 + 0.14 * sp)), 90, 252))
      uvs.push(s / segs, u)
    }
  }
  for (let r = 0; r < rings - 1; r++) {
    for (let s = 0; s < segs; s++) {
      const sNext = (s + 1) % segs
      const a = base + r * segs + s
      const b = base + r * segs + sNext
      const c = base + (r + 1) * segs + sNext
      const d = base + (r + 1) * segs + s
      indices.push(a, b, c, a, c, d)
    }
  }
}

export function buildHairMesh(restPos, n, J, p, headMat, scale, floor, correction) {
  const style = p.hairStyle ?? 'None'
  if (!style || style === 'None') return null

  const headCenter = J.head.clone()
  const eyeY = J['l-eye'].y
  const eyeZ = J['l-eye'].z

  let topY = eyeY + 1.02
  let maxX = 0.80
  let backZ = headCenter.z - 0.85
  let frontZ = eyeZ + 0.20
  for (let i = 0; i < n; i++) {
    const x = restPos[i * 3],
      y = restPos[i * 3 + 1],
      z = restPos[i * 3 + 2]
    if (y > eyeY - 0.15) {
      if (y > topY) topY = y
      if (Math.abs(x) > maxX && y > eyeY + 0.05) maxX = Math.abs(x)
      if (z < backZ) backZ = z
    }
  }

  const vol = 0.72 + ((p.hairVolume ?? 55) / 100) * 0.56
  const len = 0.65 + ((p.hairLength ?? 58) / 100) * 0.75

  // True anatomical cranium center (covers temples, behind ears, and down to occiput/nape cleanly!)
  const skullCenter = new V(0, eyeY + 0.12, (backZ + frontZ) * 0.50 - 0.10)
  const rx = maxX * 1.075
  const ry = (topY - skullCenter.y) * 1.055
  const rz = ((frontZ - backZ) * 0.50) * 1.075

  const verts = []
  const occs = []
  const uvs = []
  const indices = []

  const skullPt = (theta, phi, radScale = 1.0) =>
    new V(
      skullCenter.x + Math.sin(theta) * Math.sin(phi) * rx * radScale,
      skullCenter.y + Math.cos(theta) * ry * radScale,
      skullCenter.z + Math.sin(theta) * Math.cos(phi) * rz * radScale,
    )

  if (style === 'Buzz Cut') {
    addSculptedCap(verts, occs, uvs, indices, skullCenter, rx * 1.015, ry * 1.015, rz * 1.015, {
      backDrop: 0.34,
      frontLine: 0.04,
      puff: 1.01,
      waveAmp: 0.006,
      topLift: 0.01,
    })
  } else if (style === 'Textured Crop') {
    addSculptedCap(verts, occs, uvs, indices, skullCenter, rx * 1.02, ry * 1.03, rz * 1.02, {
      backDrop: 0.30,
      frontLine: 0.06,
      puff: 1.04,
      waveAmp: 0.018,
      topLift: 0.05 * vol,
    })
    // Sculpted layered crown volume + textured forward fringe cards
    for (let i = 0; i < 28; i++) {
      const f = (i / 27) * 2 - 1
      const phi = f * 1.35
      const spine = []
      for (let k = 0; k <= 7; k++) {
        const u = k / 7
        const th = 0.08 + u * 0.72
        const pt = skullPt(th, phi * (1 - 0.15 * u), 1.04 + 0.14 * vol * Math.sin(u * Math.PI))
        pt.z += u * 0.14 * len
        spine.push(pt)
      }
      addHairCard(verts, occs, uvs, indices, spine, (u) => 0.18 * (1 - 0.65 * u * u) * vol, (u) => 0.055 * (1 - 0.5 * u) * vol)
    }
  } else if (style === 'Slick Back') {
    addSculptedCap(verts, occs, uvs, indices, skullCenter, rx * 1.02, ry * 1.03, rz * 1.02, {
      backDrop: 0.34,
      frontLine: 0.02,
      puff: 1.03,
      waveAmp: 0.015,
      topLift: 0.06 * vol,
    })
    // Sleek skull-hugging swept-back crown waves (zero floating visor!)
    for (let i = 0; i < 24; i++) {
      const sf = (i / 23) * 2 - 1
      const spine = []
      for (let k = 0; k <= 10; k++) {
        const u = k / 10
        const ang = -0.58 + u * 2.18
        const xScale = Math.sqrt(Math.max(0.05, 1 - sf * sf * 0.65))
        const x = skullCenter.x + sf * 0.78 * (1 - 0.18 * u) * rx * 1.02
        const puff = 1.01 + 0.075 * vol * Math.sin(u * Math.PI * 0.85) * (1 - Math.abs(sf) * 0.4)
        const y = skullCenter.y + Math.cos(ang) * ry * puff * xScale
        const z = skullCenter.z - Math.sin(ang) * rz * puff * xScale
        spine.push(new V(x, y, z))
      }
      addHairCard(verts, occs, uvs, indices, spine, (u) => 0.15 * (1 - 0.45 * u * u) * vol, (u) => 0.048 * (1 - 0.4 * u) * vol)
    }
  } else if (style === 'Messy Flow' || style === 'Curly Fade') {
    const isCurly = style === 'Curly Fade'
    addSculptedCap(verts, occs, uvs, indices, skullCenter, rx * 1.03, ry * 1.04, rz * 1.03, {
      backDrop: isCurly ? 0.24 : 0.38,
      frontLine: 0.08,
      puff: isCurly ? 1.12 * vol : 1.06 * vol,
      waveAmp: isCurly ? 0.045 : 0.026,
      waveFreq: isCurly ? 26 : 16,
      topLift: (isCurly ? 0.16 : 0.09) * vol,
    })
    const count = isCurly ? 44 : 30
    for (let i = 0; i < count; i++) {
      const golden = (i * 2.399963) % (Math.PI * 2)
      const ring = Math.sqrt((i + 0.5) / count)
      const th0 = ring * (isCurly ? 0.78 : 0.95)
      const spine = []
      for (let k = 0; k <= 8; k++) {
        const u = k / 8
        const th = th0 + u * (isCurly ? 0.28 : 0.65) * len
        const pt = skullPt(th, golden + u * 0.15, 1.06 + 0.14 * vol * Math.sin(u * Math.PI))
        if (isCurly) {
          pt.x += Math.cos(u * Math.PI * 3 + i) * 0.07 * vol
          pt.z += Math.sin(u * Math.PI * 3 + i) * 0.07 * vol
        } else {
          pt.y -= u * u * 0.28 * len
        }
        spine.push(pt)
      }
      addHairCard(verts, occs, uvs, indices, spine, (u) => (isCurly ? 0.13 : 0.18) * (1 - 0.6 * u * u) * vol, (u) => (isCurly ? 0.09 : 0.05) * vol)
    }
  } else if (style === 'Long Tied') {
    addSculptedCap(verts, occs, uvs, indices, skullCenter, rx * 1.03, ry * 1.04, rz * 1.03, { backDrop: 0.40, puff: 1.04 })
    const knot = new V(0, skullCenter.y + ry * 0.18, backZ - 0.16)
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2
      const spine = []
      for (let k = 0; k <= 10; k++) {
        const u = k / 10
        const r = 0.25 * vol * Math.sin(u * Math.PI)
        spine.push(new V(knot.x + Math.cos(a + u * 2.2) * r, knot.y + Math.sin(a + u * 2.2) * r * 0.85, knot.z - 0.10 - Math.sin(u * Math.PI) * 0.22 * vol))
      }
      addHairCard(verts, occs, uvs, indices, spine, () => 0.11 * vol, () => 0.06 * vol)
    }
    for (let i = 0; i < 12; i++) {
      const a = (i / 11 - 0.5) * 2.0
      const spine = []
      for (let k = 0; k <= 10; k++) {
        const u = k / 10
        spine.push(new V(knot.x + Math.sin(a) * (0.08 + u * 0.24), knot.y - u * 1.65 * len, knot.z - 0.18 - Math.sin(u * Math.PI * 0.65) * 0.20 + u * 0.08))
      }
      addHairCard(verts, occs, uvs, indices, spine, (u) => 0.16 * (1 - 0.72 * u * u) * vol, (u) => 0.06 * (1 - 0.6 * u) * vol)
    }
  } else if (style === 'Long Wavy' || style === 'Sleek Straight' || style === 'Layered Bob' || style === 'Side Waves') {
    const isBob = style === 'Layered Bob'
    const isStraight = style === 'Sleek Straight'
    const isSide = style === 'Side Waves'

    // 1. Continuous sculpted crown cap with realistic parting groove
    addSculptedCap(verts, occs, uvs, indices, skullCenter, rx * 1.035, ry * 1.045, rz * 1.035, {
      backDrop: 0.44,
      frontLine: -0.06,
      puff: 1.06 * Math.min(1.16, vol),
      partOffset: isSide ? 0.34 : 0.0,
      waveAmp: isStraight ? 0.010 : 0.022,
      topLift: 0.07 * vol,
    })

    // 2. Continuous double-shell sculpted hair curtain (lush, solid, zero gaps!)
    addHairCurtain(verts, occs, uvs, indices, skullCenter, rx, ry, rz, {
      dropLen: (isBob ? 1.55 : 3.20) * len,
      vol,
      waveAmp: isStraight ? 0.025 : isSide ? 0.13 : 0.095,
      waveCycles: isBob ? 1.2 : 2.6,
      bobCurl: isBob ? 1.0 : 0.0,
      partAngle: isSide ? 0.32 : 0.0,
      faceOpen: isSide ? 0.38 : 0.44,
      thickness: isStraight ? 0.07 : 0.095,
    })

    // 3. Soft face-framing layered curtain bangs & cheek-sweeping tendrils!
    for (const side of [-1, 1]) {
      for (let b = 0; b < 3; b++) {
        const spine = []
        const bLen = (0.95 + b * 0.38) * len * (isBob ? 0.75 : 1.0)
        for (let k = 0; k <= 10; k++) {
          const u = k / 10
          const phi = side * (0.14 + b * 0.14 + u * (isSide && side > 0 ? 0.45 : 0.38))
          const th = 0.18 + u * 0.46
          const pt = skullPt(th, phi, 1.07 + 0.04 * Math.sin(u * Math.PI))
          if (u > 0.35) {
            const ku = (u - 0.35) / 0.65
            pt.y -= ku * bLen
            pt.x += side * (0.06 + 0.14 * ku) * vol
            pt.z += 0.05 * Math.sin(ku * Math.PI)
          }
          spine.push(pt)
        }
        addHairCard(
          verts,
          occs,
          uvs,
          indices,
          spine,
          (u) => (0.14 + 0.04 * Math.sin(u * Math.PI)) * (1 - 0.72 * u * u) * vol,
          (u) => 0.036 * (1 - 0.55 * u) * vol,
        )
      }
    }
  } else if (style === 'High Ponytail') {
    addSculptedCap(verts, occs, uvs, indices, skullCenter, rx * 1.03, ry * 1.04, rz * 1.03, {
      backDrop: 0.38,
      frontLine: 0.06,
      puff: 1.04,
      waveAmp: 0.014,
      topLift: 0.04,
    })
    const tie = new V(0, skullCenter.y + ry * 0.66, backZ + 0.02)
    // Continuous sculpted conical ponytail volume + layered outer wave ribbons!
    const tailLen = 2.85 * len
    const rings = 22,
      segs = 28
    const base = verts.length / 3
    for (let r = 0; r <= rings; r++) {
      const v = r / rings
      const cx = tie.x
      const cy = tie.y + Math.sin(v * Math.PI * 0.45) * 0.34 - v * v * tailLen
      const cz = tie.z - 0.16 - Math.sin(v * Math.PI * 0.62) * 0.88 * vol - v * 0.16
      const rad = (0.13 + 0.24 * Math.sin(v * Math.PI * 0.85)) * (1 - 0.58 * Math.pow(v, 2.2)) * vol
      for (let s = 0; s <= segs; s++) {
        const u = s / segs
        const a = u * Math.PI * 2
        const flute = 1 + 0.08 * Math.sin(a * 10 + v * 5)
        verts.push(cx + Math.cos(a) * rad * flute, cy + Math.sin(a) * rad * 0.4, cz + Math.sin(a) * rad * 0.75 * flute)
        occs.push(clamp(Math.round(235 * (0.72 + 0.28 * smoothstep(0, 0.3, v))), 95, 248))
        uvs.push(u * 3.0, v)
      }
    }
    const st = segs + 1
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < segs; s++) {
        const a = base + r * st + s
        indices.push(a, a + st + 1, a + 1, a, a + st, a + st + 1)
      }
    }
    // Soft wispy side tendrils
    for (const side of [-1, 1]) {
      const spine = []
      for (let k = 0; k <= 8; k++) {
        const u = k / 8
        spine.push(new V(side * (rx * 0.84 + 0.05 * Math.sin(u * 3)), skullCenter.y + ry * 0.18 - u * 1.05 * len, skullCenter.z + rz * 0.48))
      }
      addHairCard(verts, occs, uvs, indices, spine, (u) => 0.09 * (1 - 0.72 * u), (u) => 0.03 * (1 - 0.6 * u))
    }
  } else if (style === 'Messy Bun') {
    addSculptedCap(verts, occs, uvs, indices, skullCenter, rx * 1.03, ry * 1.04, rz * 1.03, {
      backDrop: 0.38,
      frontLine: 0.06,
      puff: 1.05,
    })
    const bunCenter = new V(0, skullCenter.y + ry * 0.88, skullCenter.z - rz * 0.42)
    const bunR = 0.40 * vol
    for (let i = 0; i < 20; i++) {
      const a0 = (i / 20) * Math.PI * 2
      const spine = []
      for (let k = 0; k <= 12; k++) {
        const u = k / 12
        const a = a0 + u * Math.PI * 1.85
        const elev = ((i % 4) - 1.5) * 0.12 + Math.sin(u * Math.PI * 2) * 0.06
        const rad = bunR * (0.68 + 0.38 * Math.sin(u * Math.PI))
        spine.push(new V(bunCenter.x + Math.cos(a) * rad, bunCenter.y + elev + Math.sin(u * Math.PI) * 0.18 * vol, bunCenter.z + Math.sin(a) * rad * 0.92))
      }
      addHairCard(verts, occs, uvs, indices, spine, () => 0.14 * vol, () => 0.075 * vol)
    }
    for (const side of [-1, 1]) {
      const spine = []
      for (let k = 0; k <= 8; k++) {
        const u = k / 8
        spine.push(new V(side * (rx * 0.82 + 0.06 * Math.sin(u * 3)), skullCenter.y + ry * 0.22 - u * 1.15 * len, skullCenter.z + rz * 0.45 + 0.05 * Math.cos(u * 3)))
      }
      addHairCard(verts, occs, uvs, indices, spine, (u) => 0.085 * (1 - 0.72 * u), (u) => 0.032 * (1 - 0.6 * u))
    }
  } else if (style === 'Twin Braids') {
    addSculptedCap(verts, occs, uvs, indices, skullCenter, rx * 1.035, ry * 1.045, rz * 1.035, {
      backDrop: 0.40,
      partOffset: 0.0,
      puff: 1.05,
    })
    const braidLen = 3.1 * len
    for (const side of [-1, 1]) {
      const origin = new V(side * rx * 0.88, skullCenter.y - ry * 0.38, skullCenter.z - rz * 0.15)
      for (let plait = 0; plait < 3; plait++) {
        const phase = (plait / 3) * Math.PI * 2
        const spine = []
        for (let k = 0; k <= 22; k++) {
          const u = k / 22
          const twist = u * Math.PI * 9.5 + phase
          const braidRad = 0.095 * vol * (1 - 0.52 * u)
          const cx = origin.x + side * (0.14 * smoothstep(0, 0.4, u) + 0.05 * u)
          const cy = origin.y - u * braidLen
          const cz = origin.z + smoothstep(0.1, 0.6, u) * 0.42
          spine.push(new V(cx + Math.cos(twist) * braidRad, cy, cz + Math.sin(twist) * braidRad * 0.85))
        }
        addHairCard(verts, occs, uvs, indices, spine, (u) => 0.11 * (1 - 0.56 * u) * vol, (u) => 0.08 * (1 - 0.52 * u) * vol)
      }
    }
  }

  if (!verts.length) return null

  const v = new V()
  for (let i = 0; i < verts.length; i += 3) {
    v.set(verts[i], verts[i + 1], verts[i + 2]).applyMatrix4(headMat).multiplyScalar(scale)
    v.y -= floor
    v.multiplyScalar(correction)
    verts[i] = v.x
    verts[i + 1] = v.y
    verts[i + 2] = v.z
  }

  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(verts), 3))
  g.setAttribute('occlusion', new BufferAttribute(new Float32Array(occs), 1))
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}
