import { Vector3 as V, BufferGeometry, BufferAttribute } from 'three'

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}
const bell = (x, s) => Math.exp((-x * x) / (2 * s * s))

export const CLOTH_TOPS = [
  'None',
  'T-Shirt',
  'Tank Top',
  'Crop Top',
  'Sports Bra',
  'Bikini Top',
  'Long Sleeve',
  'Bodysuit',
  'Jacket',
]

export const CLOTH_BOTTOMS = [
  'None',
  'Briefs',
  'Bikini Bottom',
  'Shorts',
  'Leggings',
  'Jeans',
  'Mini Skirt',
  'Midi Skirt',
]

export const CLOTH_FABRICS = {
  Cotton: { roughness: 0.88, metalness: 0.0, sheen: 0.12 },
  Spandex: { roughness: 0.42, metalness: 0.04, sheen: 0.35 },
  Denim: { roughness: 0.94, metalness: 0.0, sheen: 0.06 },
  Leather: { roughness: 0.28, metalness: 0.12, sheen: 0.55 },
  Silk: { roughness: 0.24, metalness: 0.06, sheen: 0.65 },
}

export const CLOTH_OUTFIT_PRESETS = {
  None: { clothTop: 'None', clothBottom: 'None' },
  Underwear: { clothTop: 'Sports Bra', clothBottom: 'Briefs', clothFabric: 'Cotton', clothTopColor: '#232732', clothBottomColor: '#232732' },
  Swimwear: { clothTop: 'Bikini Top', clothBottom: 'Bikini Bottom', clothFabric: 'Spandex', clothTopColor: '#1f6f8b', clothBottomColor: '#1f6f8b' },
  Activewear: { clothTop: 'Crop Top', clothBottom: 'Leggings', clothFabric: 'Spandex', clothTopColor: '#2d3748', clothBottomColor: '#1a202c' },
  Streetwear: { clothTop: 'T-Shirt', clothBottom: 'Jeans', clothFabric: 'Cotton', clothTopColor: '#e8e6e1', clothBottomColor: '#2b4566' },
  Bodysuit: { clothTop: 'Bodysuit', clothBottom: 'None', clothFabric: 'Leather', clothTopColor: '#1b1d24', clothBottomColor: '#1b1d24' },
}

// Compute foreground bounding box of an image canvas (for accurate garment UV alignment)
export function detectImageForegroundBounds(canvas) {
  const w = canvas.width,
    h = canvas.height
  const ctx = canvas.getContext('2d')
  const data = ctx.getImageData(0, 0, w, h).data
  // Sample corners for background color
  const corners = [0, (w - 1) * 4, (h - 1) * w * 4, (h * w - 1) * 4]
  let br = 0,
    bg = 0,
    bb = 0
  for (const c of corners) {
    br += data[c]
    bg += data[c + 1]
    bb += data[c + 2]
  }
  br /= 4
  bg /= 4
  bb /= 4
  let minX = w,
    maxX = 0,
    minY = h,
    maxY = 0,
    fg = 0
  const step = Math.max(1, Math.floor(Math.min(w, h) / 160))
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const k = (y * w + x) * 4
      const a = data[k + 3]
      const dist = Math.hypot(data[k] - br, data[k + 1] - bg, data[k + 2] - bb)
      if (a > 40 && dist > 22) {
        fg++
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (fg < 20 || maxX - minX < w * 0.1 || maxY - minY < h * 0.1) {
    return { minX: 0.08, maxX: 0.92, minY: 0.05, maxY: 0.95 }
  }
  return {
    minX: clamp(minX / w, 0, 0.45),
    maxX: clamp(maxX / w, 0.55, 1),
    minY: clamp(minY / h, 0, 0.45),
    maxY: clamp(maxY / h, 0.55, 1),
  }
}

// Build a clean 2-panel (Front left half [0..0.5], Back right half [0.5..1.0]) cloth texture atlas
export function buildClothTextureAtlas(frontCanvas, backCanvas = null, bounds = null) {
  const b = bounds || detectImageForegroundBounds(frontCanvas)
  const atlasW = 1024,
    atlasH = 1024
  const c = document.createElement('canvas')
  c.width = atlasW
  c.height = atlasH
  const ctx = c.getContext('2d')

  // Crop to foreground bounds so background margins never bleed onto the 3D garment
  const sx = Math.round(b.minX * frontCanvas.width)
  const sy = Math.round(b.minY * frontCanvas.height)
  const sw = Math.max(16, Math.round((b.maxX - b.minX) * frontCanvas.width))
  const sh = Math.max(16, Math.round((b.maxY - b.minY) * frontCanvas.height))

  // Left half: Front projection
  ctx.drawImage(frontCanvas, sx, sy, sw, sh, 0, 0, 512, 1024)

  // Right half: Back projection (use actual backCanvas if provided, else cleanly mirrored front)
  if (backCanvas) {
    const bb = detectImageForegroundBounds(backCanvas)
    const bsx = Math.round(bb.minX * backCanvas.width)
    const bsy = Math.round(bb.minY * backCanvas.height)
    const bsw = Math.max(16, Math.round((bb.maxX - bb.minX) * backCanvas.width))
    const bsh = Math.max(16, Math.round((bb.maxY - bb.minY) * backCanvas.height))
    ctx.drawImage(backCanvas, bsx, bsy, bsw, bsh, 512, 0, 512, 1024)
  } else {
    ctx.save()
    ctx.translate(1024, 0)
    ctx.scale(-1, 1)
    ctx.drawImage(frontCanvas, sx, sy, sw, sh, 0, 0, 512, 1024)
    ctx.restore()
  }
  return c
}

// Sample normalized depth [0..1] from a neural depth map at normalized garment UV (u in [0..1], v in [0..1], v=0 top)
function sampleDepthRelief(depthObj, u, v, bounds) {
  if (!depthObj || !depthObj.depth) return 0
  const b = bounds || { minX: 0.08, maxX: 0.92, minY: 0.05, maxY: 0.95 }
  const nx = clamp(b.minX + u * (b.maxX - b.minX), 0, 1)
  const ny = clamp(b.minY + v * (b.maxY - b.minY), 0, 1)
  const px = clamp(Math.floor(nx * (depthObj.width - 1)), 0, depthObj.width - 1)
  const py = clamp(Math.floor(ny * (depthObj.height - 1)), 0, depthObj.height - 1)
  const center = depthObj.depth[py * depthObj.width + px]
  // Compute high-pass local relief relative to neighborhood so seams, collars, lapels & folds stand out cleanly
  const r = Math.max(2, Math.round(depthObj.width * 0.03))
  let sum = 0,
    cnt = 0
  for (const [dx, dy] of [
    [-r, 0],
    [r, 0],
    [0, -r],
    [0, r],
  ]) {
    const qx = clamp(px + dx, 0, depthObj.width - 1)
    const qy = clamp(py + dy, 0, depthObj.height - 1)
    sum += depthObj.depth[qy * depthObj.width + qx]
    cnt++
  }
  const localAvg = sum / cnt
  // Combine global depth thickness + local high-pass relief
  return clamp((center - 0.35) * 0.45 + (center - localAvg) * 2.4, -0.35, 1.0)
}

// Build a flared skirt shell anchored around the waist & draping naturally past hips/thighs
function buildSkirtMesh(P, restSmooth, armMaskSmooth, J, p, pelvisMat, scale, floor, correction, style, clothImageData) {
  const isMini = style === 'Mini Skirt'
  const pelY = J.pelvis.y
  const pelZ = J.pelvis.z
  const shY = J['l-shoulder'].y
  const len = shY - pelY
  const kneeY = J['l-knee'].y

  // Measure waist and hip cross-section radii from restSmooth
  const topY = pelY + 0.25 * len
  const botY = isMini ? pelY - 0.46 * len : pelY - 0.88 * (pelY - kneeY)
  const fit = (p.clothFit ?? 30) / 100
  const wrinkles = (p.clothWrinkles ?? 35) / 100
  const depthReliefAmt = (p.clothDepthRelief ?? 55) / 100

  // Sample exact body contour radius at 36 angles around waist & hip levels
  const segs = 48
  const rings = 22
  const waistRad = new Float32Array(segs).fill(1.2)
  const hipRad = new Float32Array(segs).fill(1.6)
  const count = restSmooth.length / 3
  for (let i = 0; i < count; i++) {
    if (armMaskSmooth[i] > 0.2) continue
    const rx = restSmooth[i * 3],
      ry = restSmooth[i * 3 + 1],
      rz = restSmooth[i * 3 + 2] - pelZ
    const t = (ry - pelY) / len
    if (Math.abs(t - 0.25) < 0.06 || Math.abs(t + 0.04) < 0.08) {
      const ang = Math.atan2(rx, rz) // 0 = +Z front
      const bin = ((Math.round(((ang / (Math.PI * 2)) + 1) * segs) % segs) + segs) % segs
      const r = Math.hypot(rx, rz)
      if (Math.abs(t - 0.25) < 0.06 && r > waistRad[bin]) waistRad[bin] = r
      if (Math.abs(t + 0.04) < 0.08 && r > hipRad[bin]) hipRad[bin] = r
    }
  }
  // Smooth circular radii
  const smoothRing = (arr) => {
    const out = new Float32Array(segs)
    for (let s = 0; s < segs; s++) {
      out[s] =
        (arr[(s - 2 + segs) % segs] * 0.1 +
          arr[(s - 1 + segs) % segs] * 0.25 +
          arr[s] * 0.3 +
          arr[(s + 1) % segs] * 0.25 +
          arr[(s + 2) % segs] * 0.1)
    }
    return out
  }
  const wR = smoothRing(waistRad)
  const hR = smoothRing(hipRad)

  const verts = []
  const uvs = []
  const indices = []
  const v = new V()

  for (let r = 0; r <= rings; r++) {
    const vf = r / rings // 0 = waist top, 1 = bottom hem
    const y = topY + (botY - topY) * vf
    const flare = (isMini ? 0.34 : 0.62) * Math.pow(vf, 1.15) * (1 + fit * 0.85)
    for (let s = 0; s <= segs; s++) {
      const sb = s % segs
      const ang = (sb / segs) * Math.PI * 2 // 0 = front (+Z)
      const sinA = Math.sin(ang),
        cosA = Math.cos(ang)
      // Blend from waist contour to hip contour then flare outward
      const baseR = wR[sb] * (1 - smoothstep(0, 0.42, vf)) + hR[sb] * smoothstep(0, 0.42, vf)
      const pleat = Math.sin(ang * 10 + vf * 1.4) * 0.045 * wrinkles * smoothstep(0.08, 0.9, vf)
      const waistBand = r === 0 ? -0.02 : r === 1 ? 0.025 : 0
      let rad = baseR + 0.14 + fit * 0.09 + flare + pleat + waistBand

      // UV mapping (front vs back panel for Image-to-Cloth)
      const isFront = cosA >= 0
      const uPanel = isFront ? clamp(0.5 + sinA * 0.48, 0.02, 0.98) : clamp(0.5 - sinA * 0.48, 0.02, 0.98)
      const uAtlas = isFront ? uPanel * 0.5 : 0.5 + uPanel * 0.5
      const vAtlas = clamp(0.45 + vf * (isMini ? 0.25 : 0.42), 0.02, 0.98)

      if (clothImageData?.frontDepth && depthReliefAmt > 0.01) {
        const dObj = !isFront && clothImageData.backDepth ? clothImageData.backDepth : clothImageData.frontDepth
        rad += sampleDepthRelief(dObj, uPanel, vAtlas, clothImageData.bounds) * 0.14 * depthReliefAmt
      }

      v.set(sinA * rad, y, pelZ + cosA * rad).applyMatrix4(pelvisMat).multiplyScalar(scale)
      v.y -= floor
      v.multiplyScalar(correction)
      verts.push(v.x, v.y, v.z)
      uvs.push(uAtlas, 1 - vAtlas)
    }
  }

  const rowStride = segs + 1
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * rowStride + s
      const b = a + 1
      const c = a + rowStride + 1
      const d = a + rowStride
      indices.push(a, d, c, a, c, b)
    }
  }

  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(verts), 3))
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

// Evaluate whether a body vertex belongs to a specific top or bottom garment
function garmentMask(kind, rx, ry, rz, pelY, pelZ, len, lUpperLegY, lKneeY, lAnkleY, shX, elbowX, handX, armM, legM, headM, femWeight) {
  if (headM > 0.35) return 0
  const ax = Math.abs(rx)
  const t = (ry - pelY) / len
  const front = smoothstep(-0.15, 0.45, rz - pelZ)
  const back = 1 - front
  const armFrac = armM > 0.2 ? clamp((ax - shX * 0.92) / Math.max(0.5, Math.abs(handX - shX)), 0, 1.2) : 0
  const legFrac = legM > 0.15 ? clamp((lUpperLegY - ry) / Math.max(0.5, lUpperLegY - lAnkleY), 0, 1.1) : 0

  if (kind === 'T-Shirt') {
    const neckCut = t > 0.95 && ax < 0.58 ? 0 : 1
    if (armM > 0.45 && armFrac > 0.36) return 0
    if (t < 0.08 || t > 1.06) return 0
    return neckCut
  }
  if (kind === 'Long Sleeve' || kind === 'Jacket') {
    const neckCut = t > 0.97 && ax < (kind === 'Jacket' ? 0.52 : 0.56) ? 0 : 1
    if (armM > 0.35 && armFrac > 0.80) return 0
    if (t < (kind === 'Jacket' ? 0.02 : 0.07) || t > 1.08) return 0
    return neckCut
  }
  if (kind === 'Tank Top') {
    if (armM > 0.28) return 0
    if (t < 0.10 || t > 1.04) return 0
    // Scoop neckline
    if (front > 0.5 && t > 0.85 && ax < 0.65) return 0
    if (back > 0.5 && t > 0.92 && ax < 0.52) return 0
    return 1
  }
  if (kind === 'Crop Top') {
    if (armM > 0.42 && armFrac > 0.26) return 0
    if (t < 0.46 || t > 1.04) return 0
    if (front > 0.5 && t > 0.88 && ax < 0.62) return 0
    return 1
  }
  if (kind === 'Sports Bra') {
    if (armM > 0.25) return 0
    if (t < 0.56 || t > 1.02) return 0
    // Straps over shoulders (ax between 0.52 and 0.95)
    if (t > 0.83) {
      if (front > 0.5) return ax > 0.52 && ax < 0.96 ? 1 : 0
      return ax > 0.22 && ax < 0.78 ? 1 : 0 // racerback
    }
    return 1
  }
  if (kind === 'Bikini Top') {
    if (armM > 0.22) return 0
    if (t < 0.57 || t > 1.03) return 0
    if (front > 0.4) {
      // Triangular cups centered on breasts + neck halter straps
      const cup = t >= 0.58 && t <= 0.84 && ax > 0.16 && ax < 1.52
      const strap = t > 0.82 && ax > 0.46 && ax < 0.78
      return cup || strap ? 1 : 0
    }
    // Thin back band + strap
    const band = t >= 0.63 && t <= 0.72
    return band ? 1 : 0
  }
  if (kind === 'Bodysuit') {
    if (armM > 0.35 && armFrac > 0.80) return 0
    if (legM > 0.45 && legFrac > 0.08) return 0
    if (t < -0.32 || t > 1.06) return 0
    if (front > 0.5 && t > 0.90 && ax < 0.56) return 0
    return 1
  }
  if (kind === 'Briefs') {
    if (armM > 0.15) return 0
    if (legM > 0.5 && legFrac > 0.11) return 0
    if (t > 0.12 || t < -0.33) return 0
    return 1
  }
  if (kind === 'Bikini Bottom') {
    if (armM > 0.15) return 0
    if (legM > 0.45 && legFrac > 0.06) return 0
    if (t > 0.06 || t < -0.33) return 0
    // High-cut V sides on front
    const highCut = front > 0.5 && t < -0.05 && ax > 0.55 + (t + 0.28) * 3.8
    return highCut ? 0 : 1
  }
  if (kind === 'Shorts') {
    if (armM > 0.15) return 0
    if (t > 0.18) return 0
    if (legM > 0.25 && legFrac > 0.34) return 0
    if (t < -0.58) return 0
    return 1
  }
  if (kind === 'Leggings' || kind === 'Jeans') {
    if (armM > 0.15) return 0
    if (t > 0.22) return 0
    if (legM > 0.25 && legFrac > 0.95) return 0
    return 1
  }
  return 0
}

function extractBodyGarment(
  kind,
  P,
  bodyNormals,
  restSmooth,
  faces,
  armMaskSmooth,
  legMaskSmooth,
  headMaskSmooth,
  J,
  p,
  scale,
  correction,
  clothImageData,
  isTop,
) {
  const pelY = J.pelvis.y
  const pelZ = J.pelvis.z
  const shY = J['l-shoulder'].y
  const len = shY - pelY
  const lUpperLegY = J['l-upper-leg'].y
  const lKneeY = J['l-knee'].y
  const lAnkleY = J['l-ankle'].y
  const shX = Math.abs(J['l-shoulder'].x)
  const elbowX = Math.abs(J['l-elbow'].x)
  const handX = Math.abs(J['l-hand'].x)
  const femWeight = clamp(1 - (p.frame ?? 50) / 100, 0, 1)

  const count = P.length / 3
  const mask = new Uint8Array(count)
  let minY = Infinity,
    maxY = -Infinity,
    maxAbsX = 0.5

  for (let i = 0; i < count; i++) {
    const k = i * 3
    const rx = restSmooth[k],
      ry = restSmooth[k + 1],
      rz = restSmooth[k + 2]
    const m = garmentMask(
      kind,
      rx,
      ry,
      rz,
      pelY,
      pelZ,
      len,
      lUpperLegY,
      lKneeY,
      lAnkleY,
      shX,
      elbowX,
      handX,
      armMaskSmooth[i],
      legMaskSmooth[i],
      headMaskSmooth[i],
      femWeight,
    )
    mask[i] = m
    if (m) {
      if (ry < minY) minY = ry
      if (ry > maxY) maxY = ry
      if (Math.abs(rx) > maxAbsX && armMaskSmooth[i] < 0.4) maxAbsX = Math.abs(rx)
    }
  }

  // Collect all triangles where at least 2 vertices are inside the garment mask (prevents jagged holes)
  const vertMap = new Int32Array(count).fill(-1)
  const subVerts = []
  const subUvs = []
  const subIdx = []

  const fit = (p.clothFit ?? 30) / 100
  const wrinkles = (p.clothWrinkles ?? 35) / 100
  const depthReliefAmt = (p.clothDepthRelief ?? 55) / 100
  const sFactor = scale * correction

  const baseThickness =
    kind === 'Jacket'
      ? 0.095 + fit * 0.085
      : kind === 'Jeans'
        ? 0.065 + fit * 0.065
        : kind === 'T-Shirt' || kind === 'Long Sleeve' || kind === 'Shorts'
          ? 0.055 + fit * 0.07
          : 0.032 + fit * 0.035

  const ySpan = Math.max(0.5, maxY - minY)
  // Full-body vertical span in rest space for mapping full-body photos accurately
  const bodyTopY = J.head.y + 1.0
  const bodyBotY = J['l-ankle'].y - 0.6
  const bodySpanY = Math.max(1, bodyTopY - bodyBotY)

  function getOrAddVert(origIdx) {
    let idx = vertMap[origIdx]
    if (idx !== -1) return idx
    idx = subVerts.length / 3
    vertMap[origIdx] = idx

    const k = origIdx * 3
    const px = P[k],
      py = P[k + 1],
      pz = P[k + 2]
    const nx = bodyNormals[k],
      ny = bodyNormals[k + 1],
      nz = bodyNormals[k + 2]
    const rx = restSmooth[k],
      ry = restSmooth[k + 1],
      rz = restSmooth[k + 2]

    const isFront = rz >= pelZ - 0.05
    // UV coordinates: if image is a full-body photo (from Image-to-Human), map by full-body Y;
    // if standalone garment image, map by garment bounding Y
    const isFullBodyImg = clothImageData?.isFullBody ?? false
    const uPanel = clamp(0.5 + (isFront ? rx : -rx) / (maxAbsX * (isFullBodyImg ? 2.45 : 2.15)), 0.02, 0.98)
    const vPanel = isFullBodyImg
      ? clamp((bodyTopY - ry) / bodySpanY, 0.02, 0.98)
      : clamp((maxY - ry) / ySpan, 0.02, 0.98)
    const uAtlas = isFront ? uPanel * 0.5 : 0.5 + uPanel * 0.5

    // Subtle organic fabric wrinkle & hem bevel
    const wrinkleWave =
      (Math.sin(ry * 5.2 + rx * 2.1) * 0.5 + Math.cos(ry * 9.5 - rx * 3.4) * 0.35) * 0.018 * wrinkles
    const edgeRim = mask[origIdx] === 0 ? -0.012 : 0 // slight tuck at boundary seam for crisp hem

    let offset = baseThickness + wrinkleWave + edgeRim
    if (clothImageData?.frontDepth && depthReliefAmt > 0.01) {
      const dObj = !isFront && clothImageData.backDepth ? clothImageData.backDepth : clothImageData.frontDepth
      offset += sampleDepthRelief(dObj, uPanel, vPanel, clothImageData.bounds) * 0.14 * depthReliefAmt
    }

    subVerts.push(px + nx * offset * sFactor, py + ny * offset * sFactor, pz + nz * offset * sFactor)
    subUvs.push(uAtlas, 1 - vPanel)
    return idx
  }

  for (let f = 0; f < faces.length; f += 3) {
    const a = faces[f],
      b = faces[f + 1],
      c = faces[f + 2]
    const sum = mask[a] + mask[b] + mask[c]
    if (sum >= 2) {
      subIdx.push(getOrAddVert(a), getOrAddVert(b), getOrAddVert(c))
    }
  }

  if (!subIdx.length) return null

  // Smooth garment boundary edges (2-pass Taubin-style border smoothing) so necklines & hems are crisp
  const vLen = subVerts.length / 3
  const edgeCount = new Map()
  const adj = Array.from({ length: vLen }, () => [])
  const addEdge = (u, v) => {
    const key = u < v ? u * vLen + v : v * vLen + u
    edgeCount.set(key, (edgeCount.get(key) || 0) + 1)
    adj[u].push(v)
    adj[v].push(u)
  }
  for (let f = 0; f < subIdx.length; f += 3) {
    addEdge(subIdx[f], subIdx[f + 1])
    addEdge(subIdx[f + 1], subIdx[f + 2])
    addEdge(subIdx[f + 2], subIdx[f])
  }
  const isBorder = new Uint8Array(vLen)
  const borderNbrs = Array.from({ length: vLen }, () => [])
  for (const [key, cnt] of edgeCount.entries()) {
    if (cnt === 1) {
      const u = Math.floor(key / vLen)
      const v = key - u * vLen
      isBorder[u] = 1
      isBorder[v] = 1
      borderNbrs[u].push(v)
      borderNbrs[v].push(u)
    }
  }
  for (let pass = 0; pass < 3; pass++) {
    const copy = subVerts.slice()
    for (let i = 0; i < vLen; i++) {
      if (!isBorder[i] || borderNbrs[i].length < 2) continue
      let ax = 0, ay = 0, az = 0
      const ns = borderNbrs[i]
      for (const nb of ns) {
        ax += copy[nb * 3]
        ay += copy[nb * 3 + 1]
        az += copy[nb * 3 + 2]
      }
      ax /= ns.length; ay /= ns.length; az /= ns.length
      subVerts[i * 3] = copy[i * 3] * 0.45 + ax * 0.55
      subVerts[i * 3 + 1] = copy[i * 3 + 1] * 0.45 + ay * 0.55
      subVerts[i * 3 + 2] = copy[i * 3 + 2] * 0.45 + az * 0.55
    }
  }

  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(subVerts), 3))
  g.setAttribute('uv', new BufferAttribute(new Float32Array(subUvs), 2))
  g.setIndex(subIdx)
  g.computeVertexNormals()
  return g
}

export function buildClothingMeshes(
  P,
  bodyNormals,
  restSmooth,
  faces,
  armMaskSmooth,
  legMaskSmooth,
  headMaskSmooth,
  J,
  p,
  pelvisMat,
  scale,
  floor,
  correction,
  clothImageData = null,
) {
  const meshes = []
  const topKind = p.clothTop ?? 'None'
  const botKind = p.clothBottom ?? 'None'

  if (topKind && topKind !== 'None') {
    const geo = extractBodyGarment(
      topKind,
      P,
      bodyNormals,
      restSmooth,
      faces,
      armMaskSmooth,
      legMaskSmooth,
      headMaskSmooth,
      J,
      p,
      scale,
      correction,
      clothImageData,
      true,
    )
    if (geo) meshes.push({ name: 'Cloth_Top', kind: topKind, geo, color: p.clothTopColor ?? '#2a3342', useTexture: !!clothImageData?.atlasCanvas })
  }

  if (botKind && botKind !== 'None') {
    let geo
    if (botKind === 'Mini Skirt' || botKind === 'Midi Skirt') {
      geo = buildSkirtMesh(P, restSmooth, armMaskSmooth, J, p, pelvisMat, scale, floor, correction, botKind, clothImageData)
    } else {
      geo = extractBodyGarment(
        botKind,
        P,
        bodyNormals,
        restSmooth,
        faces,
        armMaskSmooth,
        legMaskSmooth,
        headMaskSmooth,
        J,
        p,
        scale,
        correction,
        clothImageData,
        false,
      )
    }
    if (geo) meshes.push({ name: 'Cloth_Bottom', kind: botKind, geo, color: p.clothBottomColor ?? '#1e2838', useTexture: !!clothImageData?.atlasCanvas })
  }

  return meshes
}
