import { Vector3 as V, BufferGeometry, BufferAttribute } from 'three'

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}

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
  { name: 'Jet Black', hex: '#18171c' },
  { name: 'Espresso', hex: '#2e2019' },
  { name: 'Chestnut', hex: '#543524' },
  { name: 'Auburn', hex: '#7c3420' },
  { name: 'Honey Blonde', hex: '#c79c5b' },
  { name: 'Platinum', hex: '#ded7c8' },
  { name: 'Silver', hex: '#a6acb5' },
  { name: 'Rose Copper', hex: '#a84f3d' },
]

// Build a tapered organic 3D hair strand/ribbon along a 3D spine curve
function addStrand(verts, occs, uvs, indices, spine, widthFn, thickFn, segs = 6, rootAO = 0.65) {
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

    // Pick stable binormal
    if (Math.abs(fwd.dot(up)) > 0.92) right.set(1, 0, 0).cross(fwd).normalize()
    else right.copy(up).cross(fwd).normalize()
    norm.copy(fwd).cross(right).normalize()

    const w = widthFn(u)
    const th = thickFn(u)
    const occVal = clamp(Math.round(255 * (rootAO + (1 - rootAO) * smoothstep(0, 0.35, u))), 100, 252)

    for (let s = 0; s < segs; s++) {
      const phi = (s / segs) * Math.PI * 2
      const cp = Math.cos(phi)
      const sp = Math.sin(phi)
      const vx = pt.x + right.x * cp * w + norm.x * sp * th
      const vy = pt.y + right.y * cp * w + norm.y * sp * th
      const vz = pt.z + right.z * cp * w + norm.z * sp * th
      verts.push(vx, vy, vz)
      // Slight under-strand shading for layered depth
      occs.push(clamp(Math.round(occVal * (0.86 + 0.14 * sp)), 90, 255))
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

// Build a skull-hugging scalp cap so there are never bald gaps between strands
function addScalpCap(verts, occs, uvs, indices, center, rx, ry, rz, backDrop = 0.35, frontLine = 0.25, puff = 1.0) {
  const base = verts.length / 3
  const rings = 14
  const segs = 28
  for (let r = 0; r <= rings; r++) {
    const v = r / rings // 0 = crown top, 1 = hairline edge
    const theta = v * Math.PI * 0.62
    for (let s = 0; s < segs; s++) {
      const phi = (s / segs) * Math.PI * 2 // 0 = +Z front, PI = -Z back
      const sinP = Math.sin(phi) // X
      const cosP = Math.cos(phi) // Z
      // Higher hairline in front (forehead), lower in back (nape)
      const isBack = smoothstep(0.15, -0.55, cosP)
      const isSide = 1 - Math.abs(cosP)
      const maxTheta = Math.PI * (0.38 + frontLine * (1 - isBack) * 0.18 + isBack * backDrop + isSide * 0.08)
      const th = v * maxTheta
      const sinT = Math.sin(th)
      const cosT = Math.cos(th)
      const lift = (1 + (puff - 1) * Math.sin(v * Math.PI))
      // Subtle sculpted hair ridges along scalp
      const ridge = 1 + 0.018 * Math.sin(phi * 14 + v * 2.5) * sinT
      const x = center.x + sinT * sinP * rx * lift * ridge
      const y = center.y + cosT * ry * lift * ridge
      const z = center.z + sinT * cosP * rz * lift * ridge
      verts.push(x, y, z)
      occs.push(clamp(Math.round(180 + 55 * (1 - v * 0.35) * (0.85 + 0.15 * cosT)), 110, 245))
      uvs.push(s / segs, v)
    }
  }
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const sNext = (s + 1) % segs
      const a = base + r * segs + s
      const b = base + r * segs + sNext
      const c = base + (r + 1) * segs + sNext
      const d = base + (r + 1) * segs + s
      indices.push(a, c, b, a, d, c)
    }
  }
}

export function buildHairMesh(restPos, n, J, p, headMat, scale, floor, correction) {
  const style = p.hairStyle ?? 'None'
  if (!style || style === 'None') return null

  const headCenter = J.head.clone()
  const eyeY = J['l-eye'].y
  const eyeZ = J['l-eye'].z
  const neckY = J.neck.y

  // Measure exact skull bounding box in rest space so hair fits any headSize/sex cleanly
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

  const headSizeScale = 1 + ((p.headSize ?? 0) * 0.01)
  const volFactor = 0.72 + ((p.hairVolume ?? 50) / 100) * 0.58 // 0.72 .. 1.30
  const lenFactor = 0.65 + ((p.hairLength ?? 55) / 100) * 0.75 // 0.65 .. 1.40

  const skullCenter = new V(0, (eyeY + topY) * 0.5 + 0.04, (backZ + frontZ) * 0.48 - 0.05)
  const rx = maxX * 1.045
  const ry = (topY - skullCenter.y) * 1.055
  const rz = ((frontZ - backZ) * 0.5) * 1.04

  const verts = []
  const occs = []
  const uvs = []
  const indices = []

  // Helper to get point on skull surface
  const skullPt = (theta, phi, radScale = 1.0) =>
    new V(
      skullCenter.x + Math.sin(theta) * Math.sin(phi) * rx * radScale,
      skullCenter.y + Math.cos(theta) * ry * radScale,
      skullCenter.z + Math.sin(theta) * Math.cos(phi) * rz * radScale,
    )

  if (style === 'Buzz Cut') {
    addScalpCap(verts, occs, uvs, indices, skullCenter, rx * 1.015, ry * 1.015, rz * 1.015, 0.34, 0.05, 1.0)
  } else if (style === 'Textured Crop') {
    addScalpCap(verts, occs, uvs, indices, skullCenter, rx * 1.025, ry * 1.03, rz * 1.025, 0.30, 0.08, 1.03)
    // Short forward-swept textured locks on top & crown
    for (let i = 0; i < 38; i++) {
      const seed = Math.sin(i * 12.9898) * 43758.5453
      const frac = seed - Math.floor(seed)
      const phi = (i / 38) * Math.PI * 2 + frac * 0.2
      const isFront = Math.cos(phi) > -0.15
      const theta0 = 0.10 + (i % 4) * 0.22
      const spine = []
      const steps = 6
      const lockLen = (isFront ? 0.42 : 0.28) * lenFactor * (0.85 + 0.3 * frac)
      for (let k = 0; k <= steps; k++) {
        const u = k / steps
        const th = theta0 + u * (isFront ? 0.55 : 0.42) * lockLen
        const lift = 1.02 + Math.sin(u * Math.PI) * 0.14 * volFactor * (isFront ? 1.2 : 0.8)
        const pt = skullPt(th, phi + Math.sin(u * 2.5 + i) * 0.08, lift)
        if (isFront) pt.z += u * 0.16 * lenFactor
        spine.push(pt)
      }
      addStrand(
        verts,
        occs,
        uvs,
        indices,
        spine,
        (u) => (0.14 + 0.05 * Math.sin(u * Math.PI)) * (1 - 0.72 * u * u) * volFactor,
        (u) => 0.065 * (1 - 0.65 * u) * volFactor,
        6,
      )
    }
  } else if (style === 'Slick Back') {
    addScalpCap(verts, occs, uvs, indices, skullCenter, rx * 1.02, ry * 1.03, rz * 1.02, 0.32, 0.02, 1.02)
    // Sweeping pompadour / slick-back ribbons flowing from forehead to nape
    for (let i = 0; i < 34; i++) {
      const sideFrac = (i / 33) * 2 - 1 // -1 .. +1
      const spine = []
      const steps = 10
      for (let k = 0; k <= steps; k++) {
        const u = k / steps
        const angle = -0.35 + u * 2.15 // sweeps from forehead over crown to back
        const lat = sideFrac * 0.82 * (1 - 0.18 * u)
        const x = skullCenter.x + lat * rx * (1.03 + 0.06 * Math.sin(u * Math.PI))
        const puff = 1.04 + 0.16 * volFactor * Math.sin(u * Math.PI * 0.85) * (1 - Math.abs(sideFrac) * 0.55)
        const y = skullCenter.y + Math.cos(angle) * ry * puff + (1 - u) * 0.08 * volFactor
        const z = skullCenter.z - Math.sin(angle) * rz * puff
        spine.push(new V(x, y, z))
      }
      addStrand(
        verts,
        occs,
        uvs,
        indices,
        spine,
        (u) => 0.13 * (1 - 0.55 * u * u) * volFactor,
        (u) => 0.065 * (1 - 0.45 * u) * volFactor,
        6,
      )
    }
  } else if (style === 'Messy Flow' || style === 'Curly Fade') {
    const isCurly = style === 'Curly Fade'
    addScalpCap(verts, occs, uvs, indices, skullCenter, rx * 1.03, ry * 1.04, rz * 1.03, isCurly ? 0.25 : 0.38, 0.1, 1.04)
    const count = isCurly ? 56 : 44
    for (let i = 0; i < count; i++) {
      const golden = (i * 2.399963) % (Math.PI * 2)
      const ring = Math.sqrt((i + 0.5) / count)
      const th0 = ring * (isCurly ? 0.88 : 1.05)
      const spine = []
      const steps = isCurly ? 9 : 8
      for (let k = 0; k <= steps; k++) {
        const u = k / steps
        const th = th0 + u * (isCurly ? 0.35 : 0.72) * lenFactor
        const curlX = isCurly ? Math.cos(u * Math.PI * 3.5 + i) * 0.09 * volFactor : Math.sin(u * 4 + i) * 0.07
        const curlZ = isCurly ? Math.sin(u * Math.PI * 3.5 + i) * 0.09 * volFactor : Math.cos(u * 3 + i) * 0.05
        const pt = skullPt(th, golden + u * 0.18 * (i % 2 ? 1 : -1), 1.04 + 0.14 * volFactor * Math.sin(u * Math.PI))
        pt.x += curlX
        pt.z += curlZ
        if (!isCurly) pt.y -= u * u * 0.35 * lenFactor
        spine.push(pt)
      }
      addStrand(
        verts,
        occs,
        uvs,
        indices,
        spine,
        (u) => (isCurly ? 0.11 : 0.15) * (1 - 0.65 * u * u) * volFactor,
        (u) => (isCurly ? 0.09 : 0.06) * (1 - 0.5 * u) * volFactor,
        6,
      )
    }
  } else if (style === 'Long Tied') {
    addScalpCap(verts, occs, uvs, indices, skullCenter, rx * 1.03, ry * 1.04, rz * 1.03, 0.40, 0.05, 1.04)
    // Back knot/bun + trailing warrior/samurai tail
    const knot = new V(0, skullCenter.y + ry * 0.18, backZ - 0.16)
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2
      const spine = []
      for (let k = 0; k <= 10; k++) {
        const u = k / 10
        const r = 0.24 * volFactor * Math.sin(u * Math.PI)
        spine.push(
          new V(
            knot.x + Math.cos(a + u * 2.2) * r,
            knot.y + Math.sin(a + u * 2.2) * r * 0.85,
            knot.z - 0.10 - Math.sin(u * Math.PI) * 0.22 * volFactor,
          ),
        )
      }
      addStrand(verts, occs, uvs, indices, spine, (u) => 0.09 * volFactor, (u) => 0.06 * volFactor, 6)
    }
    // Trailing tail locks
    for (let i = 0; i < 14; i++) {
      const a = ((i / 14) - 0.5) * 2.4
      const spine = []
      const tailLen = 1.65 * lenFactor
      for (let k = 0; k <= 10; k++) {
        const u = k / 10
        spine.push(
          new V(
            knot.x + Math.sin(a) * (0.08 + u * 0.28) + Math.sin(u * 5 + i) * 0.05,
            knot.y - u * tailLen,
            knot.z - 0.18 - Math.sin(u * Math.PI * 0.65) * 0.22 + u * 0.08,
          ),
        )
      }
      addStrand(
        verts,
        occs,
        uvs,
        indices,
        spine,
        (u) => 0.12 * (1 - 0.72 * u * u) * volFactor,
        (u) => 0.06 * (1 - 0.65 * u) * volFactor,
        6,
      )
    }
  } else if (style === 'Long Wavy' || style === 'Sleek Straight' || style === 'Layered Bob' || style === 'Side Waves') {
    const isBob = style === 'Layered Bob'
    const isStraight = style === 'Sleek Straight'
    const isSide = style === 'Side Waves'
    const dropLen = (isBob ? 1.55 : 3.25) * lenFactor
    const waveAmp = isStraight ? 0.03 : isSide ? 0.14 : 0.11

    addScalpCap(verts, occs, uvs, indices, skullCenter, rx * 1.035, ry * 1.045, rz * 1.035, 0.42, 0.12, 1.05 * Math.min(1.15, volFactor))

    // Layered flowing curtain of hair ribbons around sides & back, with soft face-framing bangs
    const layers = 2
    const strandsPerLayer = 34
    for (let layer = 0; layer < layers; layer++) {
      const layerLift = 1.04 + layer * 0.085 * volFactor
      for (let i = 0; i < strandsPerLayer; i++) {
        // Angle around head: avoid directly covering center of face (-0.34 .. +0.34 rad around phi=0)
        const tFrac = i / (strandsPerLayer - 1)
        const phi = 0.34 + tFrac * (Math.PI * 2 - 0.68)
        const sinP = Math.sin(phi)
        const cosP = Math.cos(phi)
        const isFrontEdge = Math.abs(phi - Math.PI) > 2.2
        const sideShift = isSide ? 0.22 : 0
        const spine = []
        const steps = 14
        const startTh = layer === 0 ? 0.22 : 0.10
        const startPt = skullPt(startTh, phi, layerLift)
        const rimPt = skullPt(Math.PI * 0.56, phi, layerLift * 1.05)

        // Face-framing taper: front strands slightly shorter on bob/wavy
        const strandDrop = dropLen * (isFrontEdge ? 0.78 : 1.0) * (layer === 1 ? 0.92 : 1.0)
        for (let k = 0; k <= steps; k++) {
          const u = k / steps
          let pt
          if (u < 0.28) {
            const k0 = u / 0.28
            pt = skullPt(startTh + k0 * (Math.PI * 0.54 - startTh), phi, layerLift * (1 + 0.04 * Math.sin(k0 * Math.PI)))
          } else {
            const k1 = (u - 0.28) / 0.72
            const waveX = Math.sin(k1 * Math.PI * (isBob ? 1.4 : 2.6) + i * 0.26) * waveAmp * (0.35 + 0.65 * k1)
            const waveZ = Math.cos(k1 * Math.PI * (isBob ? 1.4 : 2.4) + i * 0.24) * waveAmp * 0.75 * (0.35 + 0.65 * k1)
            // Drape cleanly over shoulders & upper back without clipping into chest/neck
            const shoulderClear = smoothstep(0.15, 0.65, k1)
            const outwardX = sinP * (0.16 + 0.26 * shoulderClear * (isBob ? 0.45 : 1.0)) * volFactor
            const outwardZ = (cosP < 0 ? cosP * (0.18 + 0.22 * shoulderClear) : cosP * 0.08 - 0.14 * shoulderClear) * volFactor
            // Bob curves gently inward at the tips
            const bobCurl = isBob ? -smoothstep(0.55, 1.0, k1) * 0.14 : 0
            pt = new V(
              rimPt.x + outwardX + sinP * bobCurl + waveX + sideShift * k1,
              rimPt.y - k1 * strandDrop,
              rimPt.z + outwardZ + cosP * bobCurl + waveZ,
            )
          }
          spine.push(pt)
        }
        addStrand(
          verts,
          occs,
          uvs,
          indices,
          spine,
          (u) => (0.28 + 0.07 * Math.sin(u * Math.PI)) * (1 - 0.52 * Math.pow(u, 2.4)) * volFactor,
          (u) => 0.046 * (1 - 0.45 * u) * volFactor,
          6,
        )
      }
    }

    // Soft side-swept forehead bangs for Side Waves / Layered Bob
    if (isSide || isBob) {
      for (let i = 0; i < 8; i++) {
        const f = i / 7
        const spine = []
        for (let k = 0; k <= 8; k++) {
          const u = k / 8
          const phi = -0.35 + f * 0.75 + u * (isSide ? 0.55 : 0.22)
          const th = 0.20 + u * 0.62
          const pt = skullPt(th, phi, 1.07 + 0.04 * Math.sin(u * Math.PI))
          pt.z += 0.05 * Math.sin(u * Math.PI)
          spine.push(pt)
        }
        addStrand(verts, occs, uvs, indices, spine, (u) => 0.11 * (1 - 0.7 * u) * volFactor, (u) => 0.045 * volFactor, 6)
      }
    }
  } else if (style === 'High Ponytail') {
    addScalpCap(verts, occs, uvs, indices, skullCenter, rx * 1.03, ry * 1.04, rz * 1.03, 0.36, 0.08, 1.03)
    const tie = new V(0, skullCenter.y + ry * 0.62, backZ + 0.02)
    // Sleek pulled-back surface strands converging to ponytail tie
    for (let i = 0; i < 20; i++) {
      const phi = (i / 20) * Math.PI * 2
      const p0 = skullPt(0.45, phi, 1.04)
      const mid = skullPt(0.28, phi * 0.5 + Math.PI * 0.5, 1.07)
      addStrand(verts, occs, uvs, indices, [p0, mid, tie], () => 0.11, () => 0.04, 5)
    }
    // Cascading high ponytail strands
    const tailLen = 2.85 * lenFactor
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2
      const ringR = 0.08 + (i % 3) * 0.045
      const spine = []
      for (let k = 0; k <= 14; k++) {
        const u = k / 14
        const arcZ = -0.18 - Math.sin(u * Math.PI * 0.62) * 0.85 * volFactor - u * 0.18
        const arcY = Math.sin(u * Math.PI * 0.45) * 0.32 - u * u * tailLen
        const spread = 1 + u * 1.9 * volFactor
        const wave = Math.sin(u * Math.PI * 3.2 + i) * 0.09 * u
        spine.push(
          new V(
            tie.x + Math.cos(a) * ringR * spread + wave,
            tie.y + arcY + Math.sin(a) * ringR * 0.6,
            tie.z + arcZ + Math.sin(a) * ringR * spread * 0.5,
          ),
        )
      }
      addStrand(
        verts,
        occs,
        uvs,
        indices,
        spine,
        (u) => 0.14 * (1 - 0.72 * u * u) * volFactor,
        (u) => 0.065 * (1 - 0.65 * u) * volFactor,
        6,
      )
    }
  } else if (style === 'Messy Bun') {
    addScalpCap(verts, occs, uvs, indices, skullCenter, rx * 1.03, ry * 1.04, rz * 1.03, 0.36, 0.08, 1.04)
    const bunCenter = new V(0, skullCenter.y + ry * 0.86, skullCenter.z - rz * 0.45)
    const bunR = 0.38 * volFactor
    for (let i = 0; i < 24; i++) {
      const a0 = (i / 24) * Math.PI * 2
      const spine = []
      for (let k = 0; k <= 12; k++) {
        const u = k / 12
        const a = a0 + u * Math.PI * 1.8
        const elev = (i % 4 - 1.5) * 0.14 + Math.sin(u * Math.PI * 2) * 0.08
        const rad = bunR * (0.65 + 0.45 * Math.sin(u * Math.PI))
        spine.push(
          new V(
            bunCenter.x + Math.cos(a) * rad,
            bunCenter.y + elev + Math.sin(u * Math.PI) * 0.18 * volFactor,
            bunCenter.z + Math.sin(a) * rad * 0.92,
          ),
        )
      }
      addStrand(verts, occs, uvs, indices, spine, (u) => 0.12 * volFactor, (u) => 0.075 * volFactor, 6)
    }
    // Two soft loose face-framing tendrils
    for (const side of [-1, 1]) {
      const spine = []
      for (let k = 0; k <= 8; k++) {
        const u = k / 8
        spine.push(
          new V(
            side * (rx * 0.82 + 0.06 * Math.sin(u * 3)),
            skullCenter.y + ry * 0.22 - u * 1.15 * lenFactor,
            skullCenter.z + rz * 0.45 + 0.06 * Math.cos(u * 3),
          ),
        )
      }
      addStrand(verts, occs, uvs, indices, spine, (u) => 0.075 * (1 - 0.7 * u), (u) => 0.035 * (1 - 0.6 * u), 5)
    }
  } else if (style === 'Twin Braids') {
    addScalpCap(verts, occs, uvs, indices, skullCenter, rx * 1.035, ry * 1.045, rz * 1.035, 0.38, 0.10, 1.04)
    const braidLen = 3.1 * lenFactor
    for (const side of [-1, 1]) {
      const origin = new V(side * rx * 0.88, skullCenter.y - ry * 0.38, skullCenter.z - rz * 0.15)
      // 3 interwoven helical strands per braid!
      for (let plait = 0; plait < 3; plait++) {
        const phase = (plait / 3) * Math.PI * 2
        const spine = []
        const steps = 22
        for (let k = 0; k <= steps; k++) {
          const u = k / steps
          const twist = u * Math.PI * 9.5 + phase
          const braidRad = 0.095 * volFactor * (1 - 0.55 * u)
          const cx = origin.x + side * (0.14 * smoothstep(0, 0.4, u) + 0.05 * u)
          const cy = origin.y - u * braidLen
          const cz = origin.z + smoothstep(0.1, 0.6, u) * 0.42 // drapes forward over shoulders
          spine.push(new V(cx + Math.cos(twist) * braidRad, cy, cz + Math.sin(twist) * braidRad * 0.85))
        }
        addStrand(
          verts,
          occs,
          uvs,
          indices,
          spine,
          (u) => 0.095 * (1 - 0.58 * u) * volFactor,
          (u) => 0.075 * (1 - 0.55 * u) * volFactor,
          6,
        )
      }
    }
  }

  if (!verts.length) return null

  // Transform all hair vertices by headMat, scale, floor & correction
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
