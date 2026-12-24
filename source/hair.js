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
  'French Bob',
  'Butterfly Layers',
  'Pixie Sweep',
  'Low Chignon',
]

export const HAIR_STYLES_MALE = [
  'None',
  'Textured Crop',
  'Slick Back',
  'Messy Flow',
  'Buzz Cut',
  'Long Tied',
  'Curly Fade',
  'Side Part',
  'Curtains',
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

// Build a wide, flat, gently curved overlapping accent hair card along a 3D spine
function addHairCard(flowDirs, verts, occs, uvs, indices, spine, widthFn, thickFn, segs = 6, rootAO = 0.68) {
  const base = verts.length / 3
  const rings = spine.length
  const axis = new V(1, 0, 0)
  const fwd = new V()
  const right = new V()
  const norm = new V()

  const band = 0.24 + 0.05 * Math.sin(base)
  for (let r = 0; r < rings; r++) {
    const u = r / (rings - 1)
    const pt = spine[r]
    if (r === 0) fwd.subVectors(spine[1], spine[0]).normalize()
    else if (r === rings - 1) fwd.subVectors(spine[r], spine[r - 1]).normalize()
    else fwd.subVectors(spine[r + 1], spine[r - 1]).normalize()

    // Transport the cross-section so a bend cannot flip the strand.
    if (r === 0) {
      right.crossVectors(fwd, spine[0])
      if (right.lengthSq() < 1e-4) right.crossVectors(fwd, axis)
      if (right.lengthSq() < 1e-4) right.set(0, 0, 1)
    }
    right.addScaledVector(fwd, -right.dot(fwd)).normalize()
    norm.copy(fwd).cross(right).normalize()

    const taper = 1 - 0.985 * smoothstep(0.81, 1, u)
    const w = widthFn(u) * taper
    const th = thickFn(u) * taper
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
      flowDirs.push(fwd.x,fwd.y,fwd.z)
      uvs.push(band * s / segs + (base % 103) * 0.021, u)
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

let lastGroom

// Scalp coordinates are relative to the eye plane. Fit to the morphed cranium,
// excluding ears when measuring width. Work in head radii until final skinning.
export function buildHairMesh(restPos, n, J, p, headMat, scale, floor, correction) {
  const style = p.hairStyle
  if (!style || style === 'None') return null
  const eye = J['l-eye']
  let top = eye.y, rear = eye.z, front = eye.z, width = 0
  for (let i = 0; i < n * 3; i += 3) {
    const x = Math.abs(restPos[i]), y = restPos[i + 1], z = restPos[i + 2]
    if (y <= eye.y + 0.15) continue
    width = Math.max(width, x)
    rear = Math.min(rear, z)
    front = Math.max(front, z)
    top = Math.max(top, y)
  }
  const h = top - eye.y
  const center = new V(0, eye.y + h * 0.19, (front + rear) * 0.5)
  const radii = new V(width, h * 0.81, (front - rear) * 0.5)
  const vol = 0.67 + 0.006 * clamp(p.hairVolume ?? 55, 0, 100)
  const len = 0.61 + 0.007 * clamp(p.hairLength ?? 58, 0, 100)
  // Only the style and its two shape controls affect the normalized groom.
  // Reuse it while posing and adjusting identity, but allocate fresh geometry
  // because each viewport update disposes its previous GPU buffers.
  if (lastGroom?.style !== style || lastGroom.vol !== vol || lastGroom.len !== len) {
    lastGroom = createGroom(style, vol, len)
  }
  const { verts, occs, uvs, indices, flowDirs } = lastGroom
  const positions = new Float32Array(verts.length), directions = new Float32Array(verts.length)
  const point = new V()
  for (let i = 0; i < verts.length; i += 3) {
    point.fromArray(verts, i).multiply(radii).add(center).applyMatrix4(headMat).multiplyScalar(scale)
    point.y -= floor
    point.multiplyScalar(correction).toArray(positions, i)
    point.fromArray(flowDirs,i).multiply(radii).transformDirection(headMat).toArray(directions,i)
  }
  const g = new BufferGeometry()
  g.setAttribute('strandFlow', new BufferAttribute(directions,3))
  g.setAttribute('position', new BufferAttribute(positions, 3))
  g.setAttribute('occlusion', new BufferAttribute(new Float32Array(occs), 1))
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

function createGroom(style, vol, len) {
  const flowDirs = [], verts = [], occs = [], uvs = [], indices = []
  const { PI, sin, cos, abs, sqrt } = Math
  const tau = PI * 2
  const noise = i => (sin(i * 78.233 + 0.45) + sin(i * 19.711)) / 2
  const bob = style === 'Layered Bob' || style === 'French Bob'
  const straight = style === 'Sleek Straight' || style === 'French Bob'
  const layers = style === 'Butterfly Layers'
  const loose = bob || straight || layers || style === 'Long Wavy' || style === 'Side Waves'
  const buzz = style === 'Buzz Cut'
  const curly = style === 'Curly Fade'
  const offset = style === 'Side Waves' ? 0.35 : layers ? -0.12 : style === 'Long Wavy' ? -0.092 : 0

  // A rounded superellipsoid accommodates the flatter forehead and occiput.
  function scalp(th, phi, lift) {
    const x = sin(th) * sin(phi), y = cos(th), z = sin(th) * cos(phi)
    const r = (1 + lift) * (abs(x)**2.32 + abs(y)**2.32 + abs(z)**2.32)**(-1 / 2.32)
    return new V(x * r, y * r, z * r - 0.10 * Math.max(0, y))
  }
  function hairline(phi) {
    const c = cos(phi)
    return 1.12 + 0.54 * smoothstep(0.89, 0.28, c) + 0.74 * smoothstep(-0.05, -0.84, c)
      - 0.14 * bell(c + 0.04, 0.15) + 0.16 * bell(c - 0.30, 0.08)
      + 0.065 * bell(sin(phi) - offset, 0.15) + 0.014 * sin(phi * 19)
  }
  const puff = buzz ? 0.025 * len : loose ? 0.006 : 0.026
  const cols = 112, rows = 24
  for (let j = 0; j <= rows; j++) {
    const t = j / rows
    for (let i = 0; i <= cols; i++) {
      const u = i / cols, phi = u * tau
      const lift = 0.04 + puff * vol * (0.92 + 0.08 * sin(phi * 25 + 4 * t) * t)
      const point = scalp(t * hairline(phi), phi, lift - (lift + 0.09) * smoothstep(0.88, 1, t))
      verts.push(...point.toArray())
      occs.push((buzz ? 235 : 180) - 40 * t * t + 12 * sin(37 * phi + t * 7))
      const theta = t * hairline(phi)
      flowDirs.push(cos(theta)*sin(phi),-sin(theta),cos(theta)*cos(phi))
      uvs.push(u * 5, t)
      if (i && j) {
        const a = j * (cols + 1) + i
        indices.push(a - cols - 2, a, a - cols - 1, a - cols - 2, a - 1, a)
      }
    }
  }
  function lock(count, width, depth, path, sides = 6, ao = 0.7) {
    let points = Array.from({length:count + 1}, (_, i) => path(i / count))
    // Smooth the junction between skull-following roots and hanging lengths.
    if (loose && count >= 30) {
      for (let k = 0; k < 4; k++) points = points.map((pt, i) =>
        i === 0 || i === count ? pt :
          pt.clone().multiplyScalar(0.5).addScaledVector(points[i-1], 0.25).addScaledVector(points[i+1], 0.25))
    }
    addHairCard(flowDirs, verts, occs, uvs, indices, points,
      u => width * (0.56 + 0.44 * smoothstep(0, 0.25, u)),
      u => depth * (0.44 + 0.56 * sin(PI * Math.min(0.82, u))), sides, ao)
  }
  // Fine face-framing flyaways follow the larger locks with independent
  // length and curvature. Keep the roots seated inside the cap.
  if (loose && style !== 'French Bob') {
    for (const side of [-1,1]) for(let i=0;i<24;i++){
      const q=noise(73*side+i), q2=noise(i*3.1), a=i/24
      lock(28,.005+.002*q,.003,u=>{
        const phi = offset*(1-u)+side*(.045+.82*u+.17*a+.047*sin(5*u+q))
        const th = .89+.25*a+.39*u + (.15+.085*q)*sin(PI*u)
        const point=scalp(th,phi,.035+.17*vol*sin(PI*u)+.034*q2)
        const drop=smoothstep(.59,1,u)
        point.y-=drop*(.42+.31*q)*len
        point.x+=side*drop*(.058+.065*q2)
        return point
      },4,.92)
    }
  }
  if (loose) {
    // Individual overlapping locks run from the part over the temples, then
    // separate into front and back sections as they clear the shoulders.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 64; i++) {
        const fine = i >= 42
        const a = fine ? (i - 42) / 22 : i / 41
        const q = noise(i + 73 * side)
        const phi = side * (0.93 + a * (PI - 0.93) + 0.036 * q)
        const partZ = 0.924 - 1.34 * a
        const start = new V(offset*(1-a) + 0.018*sin(14*a) + side * (0.004 + 0.026*q), sqrt(1 - partZ**2), partZ).normalize()
        const end = new V(sin(phi), 0, cos(phi))
        const root = (fine ? 0.156 : 0.09) + q * 0.05
        const fac = smoothstep(0, layers ? 0.5 : 0.23, a)
        const drop = (bob ? 1.38 : layers ? 3.23 : 3.64) * len *
          ((bob ? 1.12 : 0.49) + (bob ? -0.13 : 0.51) * fac) *
          (1 + 0.105 * q - (fine ? 0.1 : 0) - (layers && i % 3 === 0 ? 0.24 : 0))
        const wave = straight ? 0.022 : bob ? 0.05 : layers ? 0.18 : 0.15
        const amplitude = wave * (1 + 0.3 * q) * vol
        lock(35, fine ? 0.025 : 0.182, fine ? 0.011 : 0.065, u => {
          if (u <= 0.4) {
            const f = u / 0.4
            const dir = start.clone().multiplyScalar(cos(f * PI / 2)).addScaledVector(end, sin(f * PI / 2)).normalize()
            const lift = 0.054 + smoothstep(0, 0.34, f) * (root + 0.086 * sin(PI * f)) * vol
            return scalp(Math.acos(dir.y), Math.atan2(dir.x,dir.z), lift)
          }
          const t = (u - 0.4) / 0.6
          const d = t * drop
          const wavePhase = d * 3.85 + 3 * phi + 0.92 * q
          const curl = bob ? 0.27 * smoothstep(0.46, 1, t) : 0
          const spread = smoothstep(0.05, 1.7, d)
          const swing = amplitude * smoothstep(0, 0.85, d)
          const pt = scalp(PI / 2, phi, 0.045 + root * vol)
          pt.y -= d
          pt.x += sin(phi) * (spread * 0.29 * vol - curl) + swing * sin(wavePhase)
          pt.z += spread * (cos(phi) * 0.20 - 0.08) + swing * cos(wavePhase)
          pt.z += smoothstep(0.8, 2.5, d) * (0.86 * smoothstep(0.01, 0.55, cos(phi)) - 0.48)
          return pt
        }, fine ? 4 : 7)
      }
    }
  }
  if (loose && style !== 'French Bob') {
    // Tapered strands soften the geometric boundary between scalp and fringe.
    for (const side of [-1,1]) {
      for (let i=0;i<35;i++){
        const a=(i+.5)/35, q=noise(i+113*side)
        lock(16, .007+.003*q, .004, u=>{
          const phi=offset*(1-u)+side*(a*.56 + (.40+.24*a)*u)
          const angle=hairline(phi) - .24*(1-u)**2 + (.045+.065*q)*sin(PI*u)
          return scalp(angle,phi,.037 + .036*sin(PI*u) + .018*q)
        },4,.82)
      }
    }
    for (const side of [-1, 1]) {
      for (let i = 0; i < 14; i++) {
        const q = noise(14 * side + i), f = i / 14
        // Fringe skims the outside of the brow and cheek instead of dropping
        // straight from the temple.
        lock(30, i < 7 ? 0.042 : 0.015, 0.021, u => {
          const t = smoothstep(0, 0.66, u)
          const phi = offset * (1-t) + side * (0.012 + (0.82 + f * 0.24 + q * 0.085) * t)
          const th = 1.16 - 0.44 * f - sin(t * PI) * 0.08 + t * (0.385 + 0.44 * f)
          const point = scalp(th, phi, 0.033 + (0.13 + 0.06 * q) * vol * sin(u * 3.4))
          const d = Math.max(0, (u-0.54) / 0.46)
          point.y -= d * (bob ? 1.06 : 1.56) * len * (0.83 + 0.3 * q + 0.2 * f)
          point.x += side * d * (0.15 + 0.098 * sin(d * 6 + q))
          point.z += d * 0.071 * sin(d * 5 + q)
          return point
        }, 5)
      }
    }
  }
  if (style === 'French Bob') {
    for (let i = 0; i < 32; i++) {
      const f = i / 15.5 - 1
      lock(14, 0.078, 0.042, u => scalp(0.41 + u * (1.02 + 0.18 * f*f + 0.08 * noise(i)),
        f * (0.52 + u * 0.38), 0.07 + vol * (0.096 + 0.062 * sin(PI * u) + 0.022 * noise(i))))
    }
  }

  // Short styles and gathered roots.
  const crop = style === 'Textured Crop'
  const flow = style === 'Messy Flow'
  const swept = style === 'Pixie Sweep' || style === 'Side Part'
  const curtain = style === 'Curtains'
  const pulled = style === 'Slick Back' || style === 'High Ponytail' || style === 'Long Tied' || style === 'Messy Bun' || style === 'Low Chignon' || style === 'Twin Braids'
  if (pulled || swept || curtain || flow || crop) {
    // Run gathered styles along the same flow from the hairline and
    // nape towards the tie, including the lower back of the head.
    if (pulled) for (const side of [-1, 1]) {
      const target = style === 'High Ponytail' ? 0.96 : style === 'Messy Bun' ? 0.63 :
        style === 'Slick Back' ? 2.04 : 1.92
      for (let i = 0; i < 67; i++) {
        const f = i / 67, q = noise(i + 8*side), phi = f * PI
        const root = scalp(hairline(phi) - 0.085, phi, 0).normalize()
        const tie = scalp(target + (f - 0.5) * 0.36, PI - 0.16*sin(PI*f), 0).normalize()
        lock(24, 0.094, 0.031, u => {
          const dir = root.clone().multiplyScalar(1-u).addScaledVector(tie, u)
          dir.x += 0.24 * sin(PI * u) * sin(PI * f)
          dir.y += (1 - f) * 0.46 * sin(PI * u)
          dir.normalize()
          const lift = (0.057 + 0.024*q + (style === 'Slick Back' ? 0.24*(1-f)**3 : 0)) * vol
          return scalp(Math.acos(dir.y), side * Math.atan2(dir.x, dir.z), 0.042 + lift * sin(PI * u))
        }, 6)
      }
    }
    else for (let i = 0; i < 68; i++) {
      const f = i / 33.5 - 1
      const q = noise(i)
      const side = Math.sign(f)
      const lean = swept ? -0.48 : 0
      lock(18, 0.10 + 0.02 * q, 0.042, u => {
        const v = u
        const x = clamp(f * (0.91 + 0.06 * v) + (1-f*f) *
          (lean * (v * 1.6 - 1) + (curtain ? side * (0.54 * v - 0.17) : 0) + 0.06 * q * v), -0.98, 0.98)
        const reach = crop ? 1.28 : flow ? 1.38 : curtain ? 1.63 : swept ? 1.38 : 1.09
        const slant = (len - 1) * 0.32 + q * 0.12
        const ang = -1.69 + (1.69 + reach + slant + 0.11 * abs(f)) * v
        const r = sqrt(1 - x*x)
        const lift = flow ? 0.28 : 0.20
        const puff = (lift + 0.045*q) * (1 - f*f * 0.55) * vol * sin(PI * v * 0.96)
        return scalp(Math.acos(r * cos(ang)), Math.atan2(x, r * sin(ang)), 0.059 + puff + 0.064 * v)
      })
    }
  }
  if (swept || curtain || crop) {
    const pixie = style === 'Pixie Sweep'
    for (let i = 0; i < 30; i++) {
      const f = i / 14.5 - 1, q = noise(i)
      const swing = curtain ? -Math.sign(f)*0.63 : swept ? 0.94 : 0.26
      lock(16, 0.092, 0.043, u => {
        const tip = curtain ? 1.78 : pixie ? 1.55 : crop ? 1.30 : 1.32
        const th = 0.39 + (tip + 0.09*q + 0.24 * (len-1) - 0.39)*u
        const phi = f * 0.93 + swing * (0.88 - 1.13 * u) + q * 0.08
        const lift = (0.19 + 0.045*q) * sin(PI * u * 0.90) * vol
        return scalp(th, phi, 0.035 + lift + 0.052 * smoothstep(0,0.58,u))
      })
    }
  }
  if (curly || flow) {
    for (let i = 0; i < (curly ? 150 : 52); i++) {
      const angle = i * 2.399963
      const r = sqrt((i + 0.5) / (curly ? 150 : 52))
      lock(14, curly ? 0.094 : 0.135, 0.064, u => {
        const point = scalp(1.03*r + u * 0.32 * len, angle + u * 0.39, 0.072 + (0.21 + noise(i)*0.07)*vol*sin(u*2.9))
        if (curly) {
          const curl = i + tau * u * (1.45 + noise(i) * 0.32)
          point.x += sin(curl) * 0.089 * vol
          point.y += cos(curl) * 0.074 * vol * sin(i)
          point.z += cos(curl) * 0.089 * vol * cos(i)
        } else point.y -= u*u*0.37*len
        return point
      })
    }
  }
  if (style === 'High Ponytail' || style === 'Long Tied') {
    const high = style === 'High Ponytail'
    const y = high ? 0.65 : -0.31
    const reach = (high ? 3.46 : 2.0) * len
    for (let i = 0; i < 42; i++) {
      const phi = i * 2.399963, r = sqrt(i / 42), q = noise(i)
      lock(24, 0.097, 0.073, u => {
        const a = phi + u * 1.86
        const radius = (0.11 + 0.38 * sin(u * PI * 0.91)) * vol * r
        const turn = smoothstep(0, 0.45, u)
        return new V(cos(a) * radius + 0.081 * sin(u * 7.5) * turn,
          y + sin(a) * radius * (1-turn) + sin(u * 3) * 0.36 - u*u * reach * (1 + q * 0.12),
          -0.74 - (high ? 1.21 : 0.95) * sin(u * 2.16) + sin(a) * radius * turn)
      })
    }
  }
  if (style === 'Messy Bun' || style === 'Low Chignon') {
    const low = style === 'Low Chignon'
    for (let i = 0; i < 26; i++) {
      const q = noise(i)
      const phase = tau * i / 26
      lock(20, 0.14 * vol, 0.086 * vol, u => {
        const a = phase + u * PI * 1.62
        const r = (0.16 + (0.34 + q * 0.06) * sin(u * PI)) * vol * sqrt(len)
        const depth = (0.16 + 0.18 * q + 0.13 * sin(u * 6)) * vol
        return low ? new V(cos(a) * r * 1.18, -0.55 + sin(a) * r * 0.86, -0.91 - depth)
          : new V(cos(a)*r, 0.92 + depth, -0.52 + sin(a) * r)
      })
    }
  }
  if (style === 'Twin Braids') {
    for (const side of [-1,1]) {
      for (let i = 0; i < 3; i++) {
        lock(66, 0.122 * vol, 0.10 * vol, u => {
          const phase = tau * (u * 4 * len + i / 3)
          const r = 0.147 * vol * (1 - 0.6 * u)
          const d = u * 3.5 * len
          return new V(side * (0.87 + 0.36 * smoothstep(0,1,d)) + r * cos(phase),
            -0.16 - d, -0.28 + 1.5 * smoothstep(0.08, 2.04, d) + r * sin(2 * phase) * 0.56)
        }, 8)
      }
    }
  }
  if (pulled && style !== 'Slick Back') {
    for (const side of [-1,1]) {
      for (let i = 0; i < 5; i++) {
        const q = noise(i + side * 12)
        lock(15, i ? 0.018 : 0.051, 0.017, u => {
          const pt = scalp(0.95 + Math.min(1, u * 2.5) * 0.59, side * (0.77 + 0.21 * u + 0.08 * q), 0.084)
          pt.y -= smoothstep(0.24,1,u) * len * (1.14 + q * 0.32)
          pt.x += side * 0.084 * sin(u * 8 + q)
          pt.z += 0.10 * sin(PI * u)
          return pt
        }, 5)
      }
    }
  }
  return { style, vol, len, verts, occs, uvs, indices, flowDirs }
}
