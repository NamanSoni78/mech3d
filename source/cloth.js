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
  'V-Neck',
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
  'Bermuda',
  'Pleated Skirt',
  'Mini Skirt',
  'Midi Skirt',
  'Maxi Skirt',
]

export const CLOTH_FABRICS = {
  Cotton: { roughness: 0.88, metalness: 0.0, sheen: 0.12 },
  Spandex: { roughness: 0.42, metalness: 0.04, sheen: 0.35 },
  Denim: { roughness: 0.94, metalness: 0.0, sheen: 0.06 },
  Leather: { roughness: 0.28, metalness: 0.12, sheen: 0.55 },
  Silk: { roughness: 0.24, metalness: 0.06, sheen: 0.65 },
}

export const CLOTH_OUTFIT_PRESETS = {
  'Day dress': { clothTop: 'V-Neck', clothBottom: 'Midi Skirt', clothTopColor: '#487973', clothBottomColor: '#487973', clothFabric: 'Cotton', clothTrim: 40, clothHem: 0, clothFlare: 40 },
  'Column dress': { clothTop: 'Tank Top', clothBottom: 'Maxi Skirt', clothTopColor: '#622941', clothBottomColor: '#622941', clothFabric: 'Silk', clothTrim: 20, clothHem: -6, clothFlare: 8 },
  'Skater dress': { clothTop: 'Long Sleeve', clothBottom: 'Pleated Skirt', clothTopColor: '#34405b', clothBottomColor: '#34405b', clothFabric: 'Cotton', clothTrim: 34, clothHem: 7, clothFlare: 60 },
  Tennis: { clothTop: 'V-Neck', clothBottom: 'Pleated Skirt', clothTopColor: '#eee9df', clothBottomColor: '#26584b', clothFabric: 'Cotton', clothTrim: 75 },
  Explorer: { clothTop: 'Jacket', clothBottom: 'Bermuda', clothTopColor: '#b26438', clothBottomColor: '#344643', clothFabric: 'Cotton', clothTrim: 80 },
  Evening: { clothTop: 'Tank Top', clothBottom: 'Midi Skirt', clothTopColor: '#853148', clothBottomColor: '#853148', clothFabric: 'Silk', clothTrim: 24 },
  Commuter: { clothTop: 'Jacket', clothBottom: 'Jeans', clothTopColor: '#3a4956', clothBottomColor: '#25354e', clothFabric: 'Denim', clothTrim: 70 },
  None: { clothTop: 'None', clothBottom: 'None' },
  Underwear: { clothTop: 'Sports Bra', clothBottom: 'Briefs', clothFabric: 'Cotton', clothTopColor: '#232732', clothBottomColor: '#232732' },
  Swimwear: { clothTop: 'Bikini Top', clothBottom: 'Bikini Bottom', clothFabric: 'Spandex', clothTopColor: '#1f6f8b', clothBottomColor: '#1f6f8b' },
  Activewear: { clothTop: 'Crop Top', clothBottom: 'Leggings', clothFabric: 'Spandex', clothTopColor: '#2d3748', clothBottomColor: '#1a202c' },
  Streetwear: { clothTop: 'T-Shirt', clothBottom: 'Jeans', clothFabric: 'Cotton', clothTopColor: '#e8e6e1', clothBottomColor: '#2b4566' },
  Bodysuit: { clothTop: 'Bodysuit', clothBottom: 'None', clothFabric: 'Leather', clothTopColor: '#1b1d24', clothBottomColor: '#1b1d24' },
}

// Compute foreground bounding box of an image canvas (for accurate garment UV alignment)
export function detectImageForegroundBounds(canvas, fullBody = false) {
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
  const occupied = []
  const step = Math.max(1, Math.floor(Math.min(w, h) / 160))
  for (let y = 0; y < h; y += step) {
    let left=w, right=0, count=0
    for (let x = 0; x < w; x += step) {
      const k = (y * w + x) * 4
      const a = data[k + 3]
      const dist = Math.hypot(data[k] - br, data[k + 1] - bg, data[k + 2] - bb)
      if (a > 40 && (dist > 22 || data[3] < 40)) {
        left=Math.min(left,x); right=Math.max(right,x); count++
        fg++
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
    if (count*step > w*.022) occupied.push({y,left,right,count})
  }
  // Ground lines, shadows and framing marks should not determine the
  // width of a person. Measure the sustained silhouette above the knees.
  if (fullBody && occupied.length > 12) {
    const first=occupied[0].y, last=occupied.at(-1).y
    const trunk=occupied.filter(row=>row.y>first+.18*(last-first) && row.y<first+.62*(last-first))
    if (trunk.length) {
      const percentile=(key,t)=>trunk.map(r=>r[key]).sort((a,b)=>a-b)[Math.floor(t*trunk.length)]
      minX=percentile('left',.08)
      maxX=percentile('right',.92)
      minY=first
      const base=occupied.filter(r=>r.right-r.left < (maxX-minX)*1.32)
      maxY=base.at(-1)?.y ?? last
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

// Sample normalized depth [0..1] from a neural depth map at normalized garment UV (u in [0..1], v in [0..1], v=0 top)
function sampleDepthRelief(depthObj, u, v, bounds) {
  if (!depthObj?.data) return 0
  const b = bounds || { minX: 0.08, maxX: 0.92, minY: 0.05, maxY: 0.95 }
  const nx = clamp(b.minX + u * (b.maxX - b.minX), 0, 1)
  const ny = clamp(b.minY + v * (b.maxY - b.minY), 0, 1)
  const px = clamp(Math.floor(nx * (depthObj.width - 1)), 0, depthObj.width - 1)
  const py = clamp(Math.floor(ny * (depthObj.height - 1)), 0, depthObj.height - 1)
  const center = depthObj.data[py * depthObj.width + px]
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
    sum += depthObj.data[qy * depthObj.width + qx]
    cnt++
  }
  const localAvg = sum / cnt
  // Combine global depth thickness + local high-pass relief
  return clamp((center - 0.35) * 0.45 + (center - localAvg) * 2.4, -0.35, 1.0)
}

// Independent projection planes. Duplicate UVs at panel seams after computing
// normals on the welded mesh so seams never interpolate across other photos.
const views = ['front', 'back', 'left', 'right', 'top', 'bottom']
export function buildClothTextureAtlas(front, back = null, bounds = null, extra = {}, fullBody = false) {
  const images = { ...extra, front, back: back || front }
  const names = views.filter(name => images[name])
  const cols = names.length > 4 ? 3 : 2
  const rows = Math.ceil(names.length / cols)
  const atlas = document.createElement('canvas')
  const size = 1024
  atlas.width = cols * size
  atlas.height = rows * size
  const ctx = atlas.getContext('2d', { willReadFrequently: true })
  atlas.panels = {}
  let frontPixels
  // In full-body references a forearm often hides the side seam. Only
  // replace a strong color outlier if both edges agree with the front
  // fabric at the same height. Leave isolated garment panels untouched.
  function cleanProfile(pixels) {
    const dist=(a,b)=>Math.abs((a&255)-(b&255))+Math.abs(((a>>8)&255)-((b>>8)&255))+Math.abs(((a>>16)&255)-((b>>16)&255))
    for(let y=0;y<size;y++) {
      const start=y*size
      const left=pixels[start+140],right=pixels[start+880]
      const ref=frontPixels[start+375]
      const wristZone=y>.41*size && y<.615*size
      // At hand height the photographed limb can touch one profile edge.
      // Use the matching edge alone when the opposite one is occluded.
      if (wristZone) {
        // Include the side of the far trouser leg when the fingers cover
        // both profile edges. Avoid replacing details on a patterned front.
        const opposite = frontPixels[start+649]
        if (dist(ref,opposite)<90) {
          const edge=dist(left,ref)<dist(right,ref)?left:right
          const match=dist(edge,ref)<85 ? edge : ref
          for(let k=start;k<start+size;k++) {
            if(Math.min(dist(pixels[k],ref),dist(pixels[k],match))>92) pixels[k]=match
          }
          continue
        }
      }
      if(dist(left,ref)>145 || dist(right,ref)>145 || dist(left,right)>115) continue
      for(let x=0;x<size;x++){
        const k=start+x, color=pixels[k]
        if(Math.min(dist(color,left),dist(color,right),dist(color,ref))>109)
          pixels[k]=x<512?left:right
      }
    }
  }
  names.forEach((name, i) => {
    const canvas = images[name]
    const standing = fullBody && name !== 'top' && name !== 'bottom'
    const b = standing ? detectImageForegroundBounds(canvas,true) :
      (canvas === front && bounds) || detectImageForegroundBounds(canvas)
    const x = i % cols, y = Math.floor(i / cols)
    const mirror = name === 'back' && !back
    atlas.panels[name] = { x, y, cols, rows, bounds: b, mirror }
    ctx.save()
    ctx.translate(size * (x + Number(mirror)), size * y)
    if (mirror) ctx.scale(-1, 1)
    ctx.drawImage(canvas, b.minX * canvas.width, b.minY * canvas.height,
      (b.maxX - b.minX) * canvas.width, (b.maxY - b.minY) * canvas.height,
      0, 0, size, size)
    ctx.restore()

    // Expand the nearest opaque row colors beyond the silhouette to stop
    // edge bleed on transparent and evenly lit flat-lay backgrounds.
    const img = ctx.getImageData(x * size, y * size, size, size)
    const data = img.data, pixels = new Uint32Array(data.buffer)
    const src = canvas.getContext('2d')
    const bg = src.getImageData(0, 0, 1, 1).data
    function outside(i) {
      const k = i * 4
      return data[k + 3] < 64 || (bg[3] > 245 &&
        Math.abs(data[k] - bg[0]) + Math.abs(data[k+1] - bg[1]) + Math.abs(data[k+2] - bg[2]) < 31)
    }
    let last = -1
    for (let row = 0; row < size; row++) {
      const start = row * size, end = start + size
      let a = start, b = end - 1
      while (a <= b && outside(a)) a++
      while (b >= a && outside(b)) b--
      if (a > b) continue
      // Restrict a standing front/back reference to the torso between
      // the underarm gaps. Extend the garment color across the gaps so
      // stray hands and background cannot print on the fitted surface.
      if (standing && row > .25*size && row < .59*size && (name==='front'||name==='back')) {
        const mid=start+size/2
        if (!outside(mid)) {
          let l=mid,r=mid
          while(l>a&&!outside(l-1)) l--
          while(r<b&&!outside(r+1)) r++
          if(r-l>size*.23) { a=l; b=r }
        }
      }
      pixels.fill(pixels[a], start, a)
      pixels.fill(pixels[b], b + 1, end)
      for (let j = a + 1; j < b; j++) if (data[j * 4 + 3] < 64 || (standing && outside(j))) pixels[j] = pixels[j-1]
      for (let j = last + 1; j < row; j++) pixels.copyWithin(j * size, start, end)
      last = row
    }
    if (last >= 0) for (let j = last + 1; j < size; j++)
      pixels.copyWithin(j * size, last * size, (last + 1) * size)
    if (fullBody && name==='front') frontPixels=pixels
    if (fullBody && (name==='left'||name==='right')) cleanProfile(pixels)
    ctx.putImageData(img, x * size, y * size)
  })
  return atlas
}

// Paper-pattern coordinates are evaluated before skinning. The projected
// logo, trim and fabric grain stay attached as the model changes pose.
function finishGarment(verts, indices, pattern, details, image, relief, scale) {
  if (!indices.length) return null
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(verts), 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  // Turn a facing inward on each open cut. Keep separate rim vertices so
  // smoothing the facing does not roll normals across the pattern edge.
  function bindEdges(geometry) {
    const edge=new Map(), idx=geometry.index.array,attrs=geometry.attributes
    const N=attrs.position.count, ix=Array.from(idx)
    // Pair by original vertex, not atlas vertex, to ignore UV splits.
    const original=indices
    for(let j=0;j<idx.length;j++){
      const k=j%3===2?j-2:j+1,a=original[j],b=original[k]
      if(!edge.delete(b*N+a))edge.set(a*N+b,[idx[j],idx[k]])
    }
    const data=Object.fromEntries(Object.entries(attrs).map(([k,a])=>[k,Array.from(a.array)]))
    const pairs=new Map()
    function rim(i){
      if(pairs.has(i))return pairs.get(i)
      const v=data.position.length/3
      for(const [key,a] of Object.entries(attrs)){
        for(let layer=0;layer<2;layer++)for(let k=0;k<a.itemSize;k++){
          let val=a.array[i*a.itemSize+k]
          if(key==='position')val-=layer*scale*.023*attrs.normal.array[3*i+k]
          data[key].push(val)
        }
      }
      pairs.set(i,v);return v
    }
    for(const [a,b] of edge.values()){
      const u=rim(a),v=rim(b)
      ix.push(v,u,u+1,v,u+1,v+1)
    }
    const originalNormals=attrs.normal.array
    for(const [key,values] of Object.entries(data)) geometry.setAttribute(key,new BufferAttribute(new Float32Array(values),attrs[key].itemSize))
    geometry.setIndex(ix);geometry.computeVertexNormals()
    geometry.attributes.normal.array.set(originalNormals)
    return geometry
  }
  const panels = image?.atlasCanvas?.panels
  const uv = []
  if (!panels) {
    for (let i = 0; i < pattern.length; i += 3) uv.push(pattern[i], pattern[i + 1])
    g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
    g.setAttribute('tailoring', new BufferAttribute(new Float32Array(details), 3))
    return bindEdges(g)
  }
  const copy = [], normals = [], trim = [], out = [], cache = new Map()
  const normal = g.attributes.normal.array
  const R = new V(), S = new V(), T = new V()
  function project(i, name) {
    const k = i * 3, x = pattern[k], y = pattern[k+1], z = pattern[k+2]
    let u = x, v = y
    if (name === 'back') u = 1 - x
    if (name === 'left') u = 1 - z
    if (name === 'right') u = z
    if (name === 'top') v = z
    if (name === 'bottom') v = 1 - z
    if (image.isFullBody && name !== 'top' && name !== 'bottom') {
      // Compress toward the garment interior near exposed wrists and neck.
      const profile=name==='left'||name==='right'
      const inset = profile ? .76 : .85
      u=.5+(u-.5)*inset
      if(v<.26) v=.26+(v-.26)*.43
      if(v>.84) v=.84+(v-.84)*.46
    }
    return [clamp(u, .008, .992), clamp(v, .008, .992)]
  }
  const displaced = new Set()
  function add(i, name, standing) {
    const id = i * 12 + views.indexOf(name) + (standing==='back'?6:0)
    if (cache.has(id)) return cache.get(id)
    const k = i * 3, index = copy.length / 3
    const [u,v] = project(i, name), panel = panels[name]
    // One displacement per shared point, including UV seam vertices.
    if (relief > 0 && !displaced.has(i)) {
      const depth = image.depths?.[name] || (name === 'front' || panel.mirror
        ? image.frontDepth : name === 'back' ? image.backDepth : null)
      const d = clamp(sampleDepthRelief(depth, panel.mirror ? 1-u : u, v, panel.bounds), -.09, .65)
      for (let j = 0; j < 3; j++) verts[k+j] += normal[k+j] * d * relief * scale * .14
      displaced.add(i)
    }
    for (let j = 0; j < 3; j++) {
      copy.push(verts[k+j])
      normals.push(normal[k+j])
      trim.push(details[k+j])
    }
    // Overhead full-body photos usually show hair or shoe soles.
    // Use their depth and retain the standing view for fabric color.
    const [cu,cv]=standing===name ? [u,v] : project(i,standing)
    const tile=panels[standing]
    uv.push((tile.x + cu) / tile.cols, 1 - (tile.y + cv) / tile.rows)
    cache.set(id, index)
    return index
  }
  for (let f = 0; f < indices.length; f += 3) {
    const a = indices[f], b = indices[f+1], c = indices[f+2]
    R.fromArray(pattern, a * 3)
    S.fromArray(pattern, b * 3).sub(R)
    T.fromArray(pattern, c * 3).sub(R)
    // Y increases downward in the reference photos. Unscale the
    // projection coordinates before evaluating the face direction.
    S.y *= -1.6; T.y *= -1.6
    S.z *= .68; T.z *= .68
    const n = S.cross(T)
    let name = n.z >= 0 ? 'front' : 'back'
    const side = n.x > 0 ? 'left' : 'right'
    const end = n.y > 0 ? 'top' : 'bottom'
    if (panels[side] && Math.abs(n.x) > Math.abs(n.z) * 1.12) name = side
    if (panels[end] && (!image.isFullBody || (end==='top' ? R.y < .21 : R.y > .81)) && Math.abs(n.y) > Math.max(Math.abs(n.x), Math.abs(n.z)) * 1.2) name = end
    const standing = image.isFullBody && (name==='top'||name==='bottom')
      ? (n.z>=0?'front':'back') : name
    out.push(add(a,name,standing),add(b,name,standing),add(c,name,standing))
  }
  g.setIndex(out)
  for (const [name, data, size] of [['position', copy, 3], ['normal', normals, 3], ['uv', uv, 2], ['tailoring', trim, 3]])
    g.setAttribute(name, new BufferAttribute(new Float32Array(data), size))
  return bindEdges(g)
}

// Use the envelope of posed hips and legs at each level. Smooth the
// envelope downwards so the shell bridges the thighs instead of tracing them.
function skirtLength(kind, p, J, len) {
  const maxDrop = J.pelvis.y + .245 * len - J['l-ankle'].y
  const ratio = {'Mini Skirt':.73, 'Pleated Skirt':.89, 'Midi Skirt':1.25, 'Maxi Skirt':maxDrop / len - .1}
  return Math.min(maxDrop, len * (ratio[kind] + (p.clothHem ?? 0) / 100))
}

function skirt(ctx, kind, image) {
  const { P, rest, arm, p, len, J, unit, floor, correction, bounds } = ctx
  const weight=clamp((p.clothWeight??50)/100,0,1)
  const pleated = kind === 'Pleated Skirt'
  const top = J.pelvis.y + .245 * len
  const drop = skirtLength(kind,p,J,len)
  const y0 = top * unit - floor * correction
  const count = 42, columns = 128
  const rings = Array.from({ length: count + 1 }, () => ({ x: 0, f: -Infinity, b: Infinity }))
  for (let i = 0; i < arm.length; i++) {
    if (arm[i] > .18 || rest[i*3+1] > top + .5) continue
    const row = Math.round(count * (y0 - P[i*3+1]) / (drop * unit))
    for (let j = Math.max(0,row - 1); j <= Math.min(count,row + 1); j++) {
      const r = rings[j]
      r.x = Math.max(r.x, Math.abs(P[i*3]))
      r.f = Math.max(r.f, P[i*3+2])
      r.b = Math.min(r.b, P[i*3+2])
    }
  }
  const verts = [], pattern = [], indices = [], details = []
  let width = 0, front = 0, back = 0
  for (let i = 0; i <= count; i++) {
    const t = i / count, y = y0 - t * drop * unit
    const r = rings[i]
    width = Math.max(width, r.x, 1.15 * unit)
    front = Math.max(front, r.f, .85 * unit)
    back = Math.min(back, r.b, -.85 * unit)
    const flare = (.22 + (p.clothFlare ?? 35) * .018) * Math.pow(t, 1.65)
    for (let j = 0; j < columns; j++) {
      const a = j * Math.PI * 2 / columns
      const wave=a*(pleated?16:8)+(pleated?0:t*1.2+.36*Math.sin(3*a+t))
      const fold=(Math.sin(wave)+.23*Math.sin(2*wave+.68))*smoothstep(.07,.83,t)*(1.25-.53*weight)
      const extra = unit * (.12 + flare + (p.clothFit ?? 28) * .001 +
        fold * (pleated ? .12 : .03) * (.3 + (p.clothWrinkles ?? 36) / 70))
      const curve = x => Math.sign(x) * Math.pow(Math.abs(x), .80)
      const x = (width + extra) * curve(Math.sin(a))
      const z = (front + back) / 2 + ((front - back) / 2 + extra) * curve(Math.cos(a))
      verts.push(x, y+unit*.022*fold*t*t, z)
      pattern.push(.5 + x / (2 * (width + extra)), bounds(t, top - t * drop), .5 + .5 * Math.cos(a))
      details.push(Math.min(t, 1-t) * drop, x / unit, t * drop)
      if (i) {
        const k = i*columns + j, next = i*columns + (j+1)%columns
        indices.push(k-columns, k, next-columns, next-columns, k, next)
      }
    }
  }
  return finishGarment(verts, indices, pattern, details, image, (p.clothDepthRelief ?? 60)/100, unit)
}

// Relax fabric over small concavities in the posed surface. The tangent
// plane at each skin contact limits inward motion. Keep the cut fixed.
function relaxFabric(verts, indices, details, normals, unit, iterations) {
  const original = new Float32Array(verts)
  const sums = new Float32Array(verts.length), weights = new Uint16Array(verts.length / 3)
  for (const i of indices) weights[i] += 2
  for (let pass = 0; pass < iterations; pass++) {
    sums.fill(0)
    for (let f = 0; f < indices.length; f += 3) {
      const a = 3*indices[f], b = 3*indices[f+1], c = 3*indices[f+2]
      for (let j = 0; j < 3; j++) {
        sums[a+j] += verts[b+j] + verts[c+j]
        sums[b+j] += verts[a+j] + verts[c+j]
        sums[c+j] += verts[a+j] + verts[b+j]
      }
    }
    for (let i = 0; i < verts.length; i += 3) {
      if (!details[i]) continue
      const weight = 1 / weights[i / 3]
      let dot = 0
      for (let j = i; j < i + 3; j++) {
        verts[j] = .28 * verts[j] + .72 * sums[j] * weight
        dot += normals[j] * (verts[j] - original[j])
      }
      const shift = Math.max(0, -.023 * unit - dot)
      for (let j = i; j < i + 3; j++) verts[j] += normals[j] * shift
    }
  }
}

// A signed distance to the nearest hem allows triangle clipping between
// vertices. This preserves continuous cuffs and necklines at any mesh density.
function garment(ctx, kind, isTop, image) {
  const { P, normal, rest, faces, arm, leg, head, J, p, len, unit, bounds } = ctx
  const { y: py, z: pz } = J.pelvis
  const shoulder = J['l-shoulder'], elbow = J['l-elbow'], wrist = J['l-hand']
  const upper = J['l-upper-leg'].y
  const legLength = upper - J['l-ankle'].y
  const hem = (p.clothHem ?? 0) / 100 * len
  const fit = (p.clothFit ?? 28) / 100, folds = (p.clothWrinkles ?? 36) / 100
  const weight=clamp((p.clothWeight??50)/100,0,1)
  const stiffness=clamp(weight*.63+({Denim:.32,Leather:.36,Silk:.03,Cotton:.19,Spandex:.08}[p.clothFabric]??.2),0,1)
  const jacket = kind === 'Jacket', suit = kind === 'Bodysuit'
  const cropped = kind === 'Crop Top', tank = kind === 'Tank Top'
  const sport = kind === 'Sports Bra' || kind === 'Bikini Top'
  const fullSleeve = kind === 'Long Sleeve' || jacket || suit
  const fitted = sport || suit || kind === 'Leggings' || kind === 'Briefs' || kind === 'Bikini Bottom'
  const tucked = isTop && p.clothBottom?.endsWith('Skirt') && !cropped && !sport
  const low = py + len * (tucked ? .216 : cropped ? .46 : sport ? .51 : jacket ? .015 : suit ? -.34 : .085)
  const high = py + len * (fitted && kind !== 'Leggings' ? .13 : .22)
  const end = upper - legLength * (kind === 'Shorts' ? .34 : kind === 'Bermuda' ? .5 :
    kind === 'Jeans' || kind === 'Leggings' ? .96 : .18) - hem
  // Estimate the front support of the cloth in narrow horizontal strips.
  // Tension spans the center line and carries volume down to the hem.
  const envelope = new Float32Array(64)
  const row = y => clamp(Math.round((y - py) / len * 56), 0, 63)
  const drape = isTop && !fitted
  const yaw = ((p.twist ?? 0) + (p.motion ?? 0)*.25) * Math.PI/180
  const lean = (p.lean ?? 0) * Math.PI/180
  const mask = new Float32Array(arm.length)
  let minY = Infinity, maxY = -Infinity, width = .5, depth = .5
  for (let i = 0; i < arm.length; i++) {
    const k = 3*i, x = Math.abs(rest[k]), y = rest[k+1], z = rest[k+2] - pz
    let d
    if (isTop) {
      const front = smoothstep(-.7, .4, z)
      const cut = kind === 'V-Neck' ? .80 + .32 * x :
        (tank || sport ? .94 - .107 * front : 1.015 - .084 * front) + .22 * x*x
      const neck = Math.max((cut-1)*len + shoulder.y-y, x - (tank ? .84 : .72))
      d = Math.min(neck, y-low, (.42-head[i])*len)
      if (tank || sport) {
        d = Math.min(d, (.29 - arm[i])*1.7)
        if (sport) d = Math.min(d, 1.18 + Math.max(0, shoulder.y-y-.43)*1.15 - x)
      } else if (arm[i] > .1) {
        const A = fullSleeve ? elbow : shoulder, B = fullSleeve ? wrist : elbow
        const dx = B.x-A.x, dy = B.y-A.y, dz = B.z-A.z
        const length = Math.hypot(dx,dy,dz)
        const along = ((x-A.x)*dx + (y-A.y)*dy + (rest[k+2]-A.z)*dz) / length
        d = Math.min(d, (fullSleeve ? .93 : cropped ? .38 : .58) * length - along)
        if (fullSleeve) d = Math.max(d, Math.min((arm[i]-.42)*len, .93*length-along))
      }
    } else {
      const opening = kind === 'Briefs' || kind === 'Bikini Bottom'
        ? py - .33*len + x * (kind === 'Briefs' ? .36 : .54) : Math.max(end, J['l-ankle'].y)
      d = Math.min(high-y, y-opening, (.15-arm[i])*len)
    }
    if (drape && d > 0 && arm[i] < .15 && x < 1.14) {
      const j = row(y)
      envelope[j] = Math.max(envelope[j], z)
    }
    mask[i] = d
    if (d >= 0) {
      minY = Math.min(minY,y); maxY = Math.max(maxY,y)
      if (arm[i] < .4) width = Math.max(width, x)
      depth = Math.max(depth,Math.abs(z))
    }
  }
  const verts = [], pattern = [], indices = [], details = []
  if (drape) {
    const limit = (.62 - .29 * fit - .20*stiffness) * len / 56
    for (let j=62; j>=0; j--) envelope[j] = Math.max(envelope[j], envelope[j+1]-limit)
    for (let j=1; j<64; j++) envelope[j] = Math.max(envelope[j], envelope[j-1]-len/46)
    for (let pass=0; pass<4; pass++) {
      const copy = envelope.slice()
      for (let j=1; j<63; j++) envelope[j] = (copy[j-1]+2*copy[j]+copy[j+1])*.25
    }
  }
  const contact = []
  const vertex = new Int32Array(arm.length).fill(-1)
  const edges = new Map()
  function point(i, j = i) {
    if (i === j && vertex[i] >= 0) return vertex[i]
    const id = Math.min(i,j) * arm.length + Math.max(i,j)
    if (i !== j && edges.has(id)) return edges.get(id)
    const t = i === j ? 0 : mask[i] / (mask[i] - mask[j])
    const mix = (array, k) => array[3*i+k] * (1-t) + array[3*j+k] * t
    const x = mix(rest,0), y = mix(rest,1), z = mix(rest,2)-pz
    const dist = i === j ? mask[i] : 0
    const v = (maxY-y) / Math.max(.01,maxY-minY)
    const gather = isTop ? bell(y-py-.95,.55) + arm[i]*bell(y-elbow.y,.48) :
      bell(y-J['l-knee'].y,.6) + bell(y-end,.35) + bell(y-py+.62,.4)
    const phase=y*(12-5*stiffness)+Math.sin(x*2.2+z)*2.6
    const side=Math.abs(x), waist=(y-py)/len
    const fall=isTop?smoothstep(.76,.16,waist)*(1-arm[i]):bell(y-end,.78)
    const sweep=Math.sin(8*x+1.3*z+.48*y+Math.sin(y*1.7+x))
    const crease=Math.sin(phase)+.27*Math.sin(phase*2+.9)
    // Bias folds run from a loaded side seam towards the free fabric.
    // On the inside of a flexed joint the cloth buckles in shorter waves.
    const left=x>0
    const bend=clamp((isTop?(left?p.lElbow:p.rElbow):(left?p.lKnee:p.rKnee))??0,0,120)/120
    const hinge=isTop?arm[i]*bell(y-elbow.y,.49):leg[i]*bell(y-J['l-knee'].y,.56)
    const buckle=hinge*bend*(.4+.6*smoothstep(-.36,.32,isTop?z:-z))*Math.sin(phase*1.34+side)
    const diagonal=isTop?waist-.39-.19*(side-.68):waist+.22+.12*(side-.84)
    const tension=bell(diagonal,.154)*bell(side-.81,.52)*(isTop?1-arm[i]:1)*
      Math.sin(diagonal*(47-18*stiffness)+1.4*z+.48*x)
    const ripple=folds*(1-.48*stiffness)*(fitted?.36:1)*(.73+.56*fit)*smoothstep(.01,.22,dist)*(
      (.046*tension+.081*buckle)*(1.28-.72*stiffness)+
      (.009+.046*gather)*crease+fall*(.048+.038*fit)*sweep+
      .028*bell(side-1,.48)*Math.sin(5*y+4*side+z))
    // Tops sit outside the waistband. Reduce offset on opposing inner-leg
    // surfaces to prevent inverted faces on a close stance.
    const layer = isTop && !suit && !cropped && !sport ? .08 * (1-smoothstep(.2,.48,(y-py)/len)) : 0
    const thickness = fitted ? .037 + fit*.042 : (.065+.05*weight+fit*.155)*(jacket?1.48:1)
    const slack = drape ? (1-arm[i])*bell(waist-.31,.23)*(.045+.19*fit)*smoothstep(.6,1.45,side) : 0
    const ease = !isTop && leg[i] > .25 ? .52 + .48*smoothstep(0,.43,Math.abs(x)) : 1
    const tuck = tucked ? smoothstep(.23,.31,(y-py)/len) : 1
    const binding=(.023+.033*stiffness)*bell(dist,.053)-.009*bell(dist-.114,.036)
    const offset = Math.max(.024, (thickness + slack + layer + ripple + binding)*tuck) * unit * ease
    const index = verts.length/3
    for (let k=0;k<3;k++) {
      contact.push(mix(normal,k))
      verts.push(mix(P,k) + mix(normal,k)*offset)
    }
    if (drape && z > .1 && arm[i] < .4) {
      const h = (y-py)/len
      const weight = smoothstep(.1,.56,z) * (1-smoothstep(.96,1.62,Math.abs(x))) *
        smoothstep(.045,.26,h) * (1-smoothstep(.77,.93,h)) * (1-smoothstep(.08,.4,arm[i]))
      const s=clamp((y-py)/len*56,0,62.999),row0=Math.floor(s)
      const target=envelope[row0]+(envelope[row0+1]-envelope[row0])*(s-row0)-.108*x*x+.042
      const span = Math.max(0,target-z) * unit * weight * (.84 + .16*fit)
      const angle = yaw * smoothstep(.06,.63,h)
      verts[3*index] += Math.sin(angle) * span
      verts[3*index+1] -= Math.sin(lean) * span
      verts[3*index+2] += Math.cos(angle) * Math.cos(lean) * span
    }
    if(!isTop&&!fitted&&z>.1){
      const bridge=bell(x,.42)*bell(waist+.085,.122)*smoothstep(.1,.6,z)
      verts[3*index+2]+=unit*bridge*(.14+.16*fit)
    }
    const aspect = image?.isFullBody ? 2.65 : isTop && !tank && !sport ? 2.48 : 2.08
    pattern.push(.5 + x/(width*aspect), bounds(v,y), .5 + z/(depth*2.02))
    details.push(dist, x, jacket && z < 0 ? -(y-py) : y-py)
    if (i === j) vertex[i] = index
    else edges.set(id,index)
    return index
  }
  for (let f = 0; f < faces.length; f += 3) {
    const a = faces[f], b = faces[f+1], c = faces[f+2]
    const count = Number(mask[a]>=0) + Number(mask[b]>=0) + Number(mask[c]>=0)
    if (count === 3) indices.push(point(a),point(b),point(c))
    else if (count) {
      const poly = []
      for (let j = 0; j < 3; j++) {
        const from = faces[f+j], to = faces[f+(j+1)%3]
        if (mask[from]>=0) poly.push(point(from))
        if ((mask[from]>=0) !== (mask[to]>=0)) poly.push(point(from,to))
      }
      indices.push(poly[0],poly[1],poly[2])
      if (poly.length === 4) indices.push(poly[0],poly[2],poly[3])
    }
  }
  relaxFabric(verts, indices, details, contact, unit, fitted ? 3 : Math.round((isTop?8:6)+stiffness*8))
  return finishGarment(verts, indices, pattern, details, image, (p.clothDepthRelief ?? 60)/100, unit)
}

export function buildClothingMeshes(P, normal, rest, faces, arm, leg, head, J, p, pelvisMat,
  scale, floor, correction, image = null) {
  const len = J['l-shoulder'].y - J.pelvis.y
  const meshes = []
  const full = image?.isFullBody, target = image?.target
  const y0 = full ? J['head-2'].y : J['l-shoulder'].y + .23
  // Match the reference crop to the actual hem, including short outfits.
  const ankle = J['l-ankle'].y, hip = J['l-upper-leg'].y
  const length = {Shorts:.34,Bermuda:.5,Jeans:.96,Leggings:.96}[p.clothBottom] ?? .18
  const y1 = full ? ankle - .65 : p.clothBottom?.endsWith('Skirt')
    ? J.pelvis.y + .245 * len - skirtLength(p.clothBottom,p,J,len)
    : Math.max(ankle, hip - (hip - ankle)*length - (p.clothHem ?? 0)*len/100)
  function bounds(v,y) {
    return full || target === 'Outfit' ? (y0-y)/(y0-y1) : v
  }
  const ctx = { P, normal, rest, faces, arm, leg, head, J, p, len, floor, correction, unit: scale*correction, bounds }
  for (const part of ['Top','Bottom']) {
    const kind = p['cloth'+part]
    if (!kind || kind === 'None') continue
    const img = target && ['Top','Bottom'].includes(target) && target !== part ? null : image
    const geo = kind.endsWith('Skirt') ? skirt(ctx,kind,img) : garment(ctx,kind,part==='Top',img)
    if (geo) meshes.push({ name: 'Cloth_'+part, kind, geo,
      color: p['cloth'+part+'Color'] ?? '#2a3342', useTexture: !!img?.atlasCanvas })
  }
  return meshes
}
