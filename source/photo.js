import { PoseLandmarker } from '@mediapipe/tasks-vision'
import { Vector3 as V } from 'three'
import { bytes, unpack, clamp } from './geometry.js'
import { estimateDepthMap, drawDepthPreview } from './depth.js'
import { buildClothTextureAtlas, detectImageForegroundBounds } from './cloth.js'

import {portrait,outfit} from './portrait.js'
let detector
async function loadDetector() {
  const files = await Promise.all(['loader', 'wasm'].map(unpack))
  const urls = files.map((f, i) =>
    URL.createObjectURL(new Blob([f], { type: i ? 'application/wasm' : 'text/javascript' })),
  )
  try {
    return await PoseLandmarker.createFromOptions(
      { wasmLoaderPath: urls[0], wasmBinaryPath: urls[1] },
      {
        baseOptions: { modelAssetBuffer: bytes('poseModel'), delegate: 'CPU' },
        runningMode: 'IMAGE',
        numPoses: 1,
        outputSegmentationMasks: true,
        minPoseDetectionConfidence: 0.4,
      },
    )
  } finally {
    urls.forEach((url) => URL.revokeObjectURL(url))
  }
}

const limit = (x, l, h) => Math.round(clamp(x, l, h))

const VIEW_MODES = {
  1: [{ id: 'front', label: 'Front', hint: 'Full standing front view' }],
  2: [
    { id: 'front', label: 'Front', hint: 'Full standing front view' },
    { id: 'right', label: 'Side Profile', hint: 'Full standing side view' },
  ],
  4: [
    { id: 'front', label: 'Front', hint: 'Front standing view' },
    { id: 'right', label: 'Right Side', hint: 'Right profile view' },
    { id: 'back', label: 'Back', hint: 'Back standing view' },
    { id: 'left', label: 'Left Side', hint: 'Left profile view' },
  ],
  6: [
    { id: 'front', label: 'Front', hint: 'Front standing view' },
    { id: 'right', label: 'Right Side', hint: 'Right profile view' },
    { id: 'back', label: 'Back', hint: 'Back standing view' },
    { id: 'left', label: 'Left Side', hint: 'Left profile view' },
    { id: 'top', label: 'Top', hint: 'Overhead shoulder/torso view' },
    { id: 'bottom', label: 'Bottom', hint: 'View from below' },
  ],
}

// Compute foreground silhouette bounding box and horizontal spans from either a MediaPipe mask or color background diff
function extractSilhouetteFallback(canvas) {
  const w = canvas.width,
    h = canvas.height
  const ctx = canvas.getContext('2d')
  const rgba = ctx.getImageData(0, 0, w, h).data
  // Estimate background color from 4 corners
  const corners = [0, (w - 1) * 4, (h - 1) * w * 4, (h * w - 1) * 4]
  let br = 0,
    bg = 0,
    bb = 0
  for (const c of corners) {
    br += rgba[c]
    bg += rgba[c + 1]
    bb += rgba[c + 2]
  }
  br /= 4
  bg /= 4
  bb /= 4
  const mask = new Float32Array(w * h)
  let minX = w,
    maxX = 0,
    minY = h,
    maxY = 0,
    fgCount = 0
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const k = (y * w + x) * 4
      const a = rgba[k + 3]
      const dist = Math.hypot(rgba[k] - br, rgba[k + 1] - bg, rgba[k + 2] - bb)
      const isFg = a > 40 && dist > 26
      if (isFg) {
        mask[y * w + x] = 1
        fgCount++
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (fgCount < w * h * 0.02) return null
  return { mask, w, h, minX, maxX, minY, maxY }
}

function drawOverlay(canvas, points, good, color = '#51efc1') {
  const { width: w, height: h } = canvas
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#080e1940'
  ctx.fillRect(0, 0, w, h)
  ctx.lineWidth = Math.max(2, h * 0.005)
  ctx.strokeStyle = color
  ctx.lineCap = 'round'
  ctx.fillStyle = '#fff'
  for (const path of [
    [15, 13, 11, 12, 14, 16],
    [11, 23, 24, 12],
    [23, 25, 27],
    [24, 26, 28],
  ]) {
    ctx.beginPath()
    let started = false
    for (const i of path) {
      if (good(i)) {
        if (!started) {
          ctx.moveTo(points[i].x, points[i].y)
          started = true
        } else ctx.lineTo(points[i].x, points[i].y)
      }
    }
    if (started) ctx.stroke()
  }
  for (const i of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
    if (good(i)) {
      ctx.beginPath()
      ctx.arc(points[i].x, points[i].y, Math.max(2.5, h * 0.007), 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

// Analyze a Front or Back view using MediaPipe Pose + Segmentation
function analyzeFrontOrBack(data, canvas, isBack = false) {
  const lm = data?.landmarks?.[0],
    world = data?.worldLandmarks?.[0],
    mask = data?.segmentationMasks?.[0]
  if (!lm || !world || !mask) return null
  const { width: w, height: h } = canvas
  const points = lm.map((a) => new V(a.x * w, a.y * h, 0))
  const good = (i) =>
    lm[i].visibility > 0.35 && lm[i].x >= 0 && lm[i].x <= 1 && lm[i].y >= 0 && lm[i].y <= 1
  if (![11, 12, 23, 24, 25, 26, 27, 28].every(good)) return null
  const dist = (a, b) => points[a].distanceTo(points[b])
  const mid = (i) => points[i].clone().lerp(points[i + 1], 0.5)
  const S = mid(11),
    H = mid(23),
    length = S.distanceTo(H)
  if (length < 0.07 * h || S.y > H.y) return null
  const lower = (dist(23, 25) + dist(25, 27) + dist(24, 26) + dist(26, 28)) * 0.5
  const A = mask.getAsFloat32Array()
  function confidence(x, y) {
    if (x < 0 || y < 0 || x >= w || y >= h) return 0
    return A[Math.floor((y / h) * mask.height) * mask.width + Math.floor((x / w) * mask.width)]
  }
  const side = new V(H.y - S.y, S.x - H.x, 0).normalize()
  function widthAt(t) {
    const samples = []
    for (let i = -3; i <= 3; i++) {
      const center = S.clone().lerp(H, t + i * 0.016)
      let span = 0
      for (const dir of [-1, 1]) {
        for (let d = 0; d < length * 0.7; d++) {
          if (confidence(center.x + d * dir * side.x, center.y + d * dir * side.y) < 0.45) break
          span++
        }
      }
      samples.push(span)
    }
    return samples.sort((a, b) => a - b)[2]
  }
  const approxHeight = clamp(lower + length * 1.62, length * 3, length * 3.85)
  const shoulder = dist(11, 12) / approxHeight
  let chest = widthAt(0.28) / approxHeight,
    waist = widthAt(0.61) / approxHeight,
    hips = widthAt(0.91) / approxHeight
  const down = [11, 12].filter(
    (i) => points[i + 2].y > S.y + 0.24 * length && Math.abs(points[i + 2].x - S.x) < 0.66 * length,
  ).length
  if (down) {
    chest -= 0.032 * down
    waist -= 0.024 * down
    hips -= 0.016 * down
  }
  chest = clamp(chest, 0.14, 0.265)
  waist = clamp(waist, 0.115, 0.245)
  hips = clamp(hips, 0.15, 0.28)

  const clothes=isBack?null:outfit(canvas,{points,length,S,H,good},confidence)
  // Carry person alpha separately; don't feed a cutout to the depth network.
  const cutout=document.createElement('canvas')
  cutout.width=w;cutout.height=h
  const ctx=cutout.getContext('2d'),rgba=canvas.getContext('2d').getImageData(0,0,w,h)
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) rgba.data[(y*w+x)*4+3]*=clamp((confidence(x,y)-.32)*3,0,1)
  ctx.putImageData(rgba,0,0)
  drawOverlay(canvas, points, good, isBack ? '#78adff' : '#51efc1')

  const result = {
    clothes,cutout,
    kind: isBack ? 'back' : 'front',
    shoulder,
    chest,
    waist,
    hips,
    lowerRatio: lower / length,
    approxHeight,
    S,
    H,
    length,
    points,
    good,
  }

  if (!isBack) {
    const fit = {}
    function segment(a, b) {
      const x = (points[b].x - points[a].x) / approxHeight,
        y = -(points[b].y - points[a].y) / approxHeight
      const z = clamp((world[a].z - world[b].z) / 1.72, -0.27, 0.27)
      return new V(x, y, z).normalize().toArray()
    }
    for (const [i, key] of [
      [0, 'l'],
      [1, 'r'],
    ]) {
      const arm = segment(11 + i, 13 + i)
      const foot =
        good(31 + i) && good(29 + i)
          ? limit(((points[31 + i].x - points[29 + i].x) / approxHeight) * 450, -69, 69)
          : i
            ? -4
            : 4
      fit[key] = {
        foot,
        arm: good(13 + i) ? arm : [i ? -0.22 : 0.22, -1, 0],
        fore: good(15 + i) && good(13 + i) ? segment(13 + i, 15 + i) : arm,
        leg: segment(23 + i, 25 + i),
        shin: segment(25 + i, 27 + i),
      }
    }
    const tilt = limit((Math.atan2(H.x - S.x, H.y - S.y) * 180) / Math.PI, -20, 20)
    for (const limb of Object.values(fit)) {
      for (const name of ['arm', 'fore'])
        limb[name] = new V(...limb[name]).applyAxisAngle(new V(0, 0, 1), (-tilt * Math.PI) / 180).toArray()
    }
    result.fit = fit
    result.tilt = tilt
    result.turn = good(0) && good(7) && good(8) ? limit(((points[0].x - mid(7).x) / length) * 270, -45, 45) : 0
  }
  return result
}

// Analyze a Side Profile (Left or Right) to measure anterior-posterior thickness (chest, abdomen, glutes, thighs, posture)
export function profileBand(mask,w,h,y,center,torso,scale,min,max){
  const spans=[]
  const rows=new Set(Array.from({length:7},(_,i)=>Math.floor((y+(i-3)*.013*torso)*h)))
  for(const row of rows){
    if(row<0||row>=h) continue
    let best=0,score=-Infinity
    for(let i=0;i<w;){
      if(!(mask[row*w+i]>.45)){i++;continue}
      const start=i
      while(i<w&&mask[row*w+i]>.45)i++
      if(start===0||i===w) continue
      const span=(i-start)/w*scale, offset=Math.abs((start+i)/(2*w)-center)*scale
      if(span<min||span>max||offset>.16)continue
      if(span-offset>score){score=span-offset;best=span}
    }
    if(best)spans.push(best)
  }
  if(spans.length<Math.max(3,Math.ceil(rows.size*.57)))return null
  spans.sort((a,b)=>a-b)
  const median=spans[spans.length>>1]
  return spans.filter(v=>Math.abs(v-median)<.021).length>=Math.ceil(.6*spans.length)?median:null
}

function analyzeSideProfile(data, canvas, sideId) {
  const { width: w, height: h } = canvas
  const lm = data?.landmarks?.[0]
  const mask = data?.segmentationMasks?.[0]
  let A = mask ? mask.getAsFloat32Array() : null
  let mw = mask ? mask.width : w,
    mh = mask ? mask.height : h

  // Fallback to foreground silhouette if MediaPipe mask unavailable
  if (!A) {
    const fb = extractSilhouetteFallback(canvas)
    if (!fb) return null
    A = fb.mask
    mw = fb.w
    mh = fb.h
  }

  let shY, hipY, kneeY, ankleY, shX, hipX
  if (lm && lm[11] && lm[23] && lm[27]) {
    const pick = (a, b) => ((lm[a].visibility ?? 0) >= (lm[b].visibility ?? 0) ? lm[a] : lm[b])
    const S = pick(11, 12),
      H = pick(23, 24),
      K = pick(25, 26),
      An = pick(27, 28)
    shY = S.y * h
    shX = S.x * w
    hipY = H.y * h
    hipX = H.x * w
    kneeY = K.y * h
    ankleY = An.y * h
    const pts = lm.map((a) => new V(a.x * w, a.y * h, 0))
    const good = (i) => (lm[i].visibility ?? 0) > 0.35
    drawOverlay(canvas, pts, good, '#f5c06b')
  } else {
    // Pure silhouette vertical anchors
    let minY = mh,
      maxY = 0
    for (let y = 0; y < mh; y++) {
      for (let x = 0; x < mw; x++) {
        if (A[y * mw + x] > 0.45) {
          if (y < minY) minY = y
          if (y > maxY) maxY = y
        }
      }
    }
    const span = ((maxY - minY) / mh) * h
    if (span < h * 0.25) return null
    const topY = (minY / mh) * h
    shY = topY + span * 0.19
    hipY = topY + span * 0.48
    kneeY = topY + span * 0.73
    ankleY = topY + span * 0.94
    shX = hipX = w * 0.5
  }

  const torsoLen = Math.max(20, hipY - shY)
  const approxHeight = Math.max(torsoLen * 3.1, ankleY - shY + torsoLen * 0.68)

  // Seven nearby slices; discard background islands, clipped runs, and
  // implausible spans rather than treating a missing row as a thin body.
  const depth = (y,min,max) => profileBand(A,mw,mh,y/h,(shX+(hipX-shX)*clamp((y-shY)/torsoLen,0,1))/w,
    torsoLen/h,w/approxHeight,min,max)
  const chestD=depth(shY+torsoLen*.28,.08,.22)
  const waistD=depth(shY+torsoLen*.62,.07,.21)
  const pelvisD=depth(shY+torsoLen*.94,.08,.24)
  if([chestD,waistD,pelvisD].includes(null)) return null
  const bellyD=depth(shY+torsoLen*.79,.07,.23)
  const thighD=depth(hipY+(kneeY-hipY)*.38,.05,.18)
  const calfD=depth(kneeY+(ankleY-kneeY)*.35,.035,.12)
  const leanDeg = clamp(((shX - hipX) / torsoLen) * 38 * (sideId === 'left' ? -1 : 1), -14, 18)

  return { kind: sideId, bellyD, chestD, waistD, pelvisD, thighD, calfD, leanDeg }
}

// Analyze Top or Bottom/3/4 silhouette for transverse oval ratio (depth/width)
function analyzeTopOrBottom(canvas, viewId) {
  const fb = extractSilhouetteFallback(canvas)
  if (!fb) return null
  const bw = Math.max(1, fb.maxX - fb.minX)
  const bh = Math.max(1, fb.maxY - fb.minY)
  const ctx = canvas.getContext('2d')
  ctx.strokeStyle = '#c4acdd'
  ctx.lineWidth = Math.max(2, canvas.height * 0.005)
  ctx.strokeRect(fb.minX, fb.minY, bw, bh)
  return { kind: viewId, aspect: clamp(bh / bw, 0.3, 1.4) }
}

// Extract 3D relief cues from neural depth map (DA3 Small / Depth Pro 2 / Depth Pro V1)
function analyzeNeuralDepth(depthObj, frontAnalysis, canvas) {
  if (!depthObj || !frontAnalysis) return null
  const { width: dw, height: dh, data } = depthObj
  const { S, H, length } = frontAnalysis
  const w = canvas.width,
    h = canvas.height

  function sampleBox(cx, cy, r) {
    let sum = 0,
      cnt = 0
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const px = clamp(Math.floor(((cx + dx) / w) * dw), 0, dw - 1)
        const py = clamp(Math.floor(((cy + dy) / h) * dh), 0, dh - 1)
        sum += data[py * dw + px]
        cnt++
      }
    }
    return cnt ? sum / cnt : 0.5
  }

  const chestPt = S.clone().lerp(H, 0.28)
  const waistPt = S.clone().lerp(H, 0.62)
  const pelvisPt = S.clone().lerp(H, 0.92)
  const r = Math.max(2, Math.round(length * 0.04))

  const dChest = sampleBox(chestPt.x, chestPt.y, r)
  const dWaist = sampleBox(waistPt.x, waistPt.y, r)
  const dPelvis = sampleBox(pelvisPt.x, pelvisPt.y, r)

  return {
    chestRelief: clamp((dChest - dWaist) * 180, -14, 18),
    abdomenRelief: clamp((dWaist - (dChest + dPelvis) * 0.5) * 160, -14, 16),
    pelvisRelief: clamp((dPelvis - dWaist) * 140, -12, 14),
  }
}

// Fuse 1, 2, 4, or 6 views + optional neural depth into Body Studio parameters
export function fuseViews(results, depthCue, current, keep=false) {
  const front = results.front
  const back = results.back
  const sides = [results.right, results.left].filter(Boolean)
  const top = results.top

  if (!front && !back && !sides.length) return null

  const primary = front || back
  // Fuse front + back widths when both exist
  let shoulder = primary ? primary.shoulder : 0.205
  let chest = primary ? primary.chest : 0.185
  let waist = primary ? primary.waist : 0.158
  let hips = primary ? primary.hips : 0.198
  let lowerRatio = primary ? primary.lowerRatio : 1.58

  if (front && back) {
    shoulder = front.shoulder * 0.58 + back.shoulder * 0.42
    chest = front.chest * 0.58 + back.chest * 0.42
    waist = front.waist * 0.58 + back.waist * 0.42
    hips = front.hips * 0.58 + back.hips * 0.42
    lowerRatio = front.lowerRatio * 0.55 + back.lowerRatio * 0.45
  }

  const frame = limit(50 + 820 * (shoulder - 0.204) + 390 * (chest - hips + 0.012), 0, 100)
  const estSex = keep ? current.sex : frame >= 50 ? 'male' : 'female'
  let mass = limit(48 + 490 * (waist - 0.158) + 225 * (hips - 0.198) + 160 * (chest - 0.184), 12, 93)
  let muscle = limit(54 + 285 * (chest - waist - 0.024), 25, 87)

  let {chestDepth=0, abdomen=0, lowerAbdomen=0, pelvisDepth=0, glutes=0, thighs=0, calves=0, posture=0}=current

  if (sides.length) {
    const avg = k => {
      const a=sides.map(s=>s[k]).filter(Number.isFinite)
      if(!a.length || (k!=='leanDeg' && Math.max(...a)-Math.min(...a)>.04))return null
      return a.reduce((s,v)=>s+v,0)/a.length
    }
    const cD = avg('chestD')
    const wD = avg('waistD')
    const pD = avg('pelvisD')
    const tD = avg('thighD')
    const caD = avg('calfD')
    const lean = avg('leanDeg')
    const bD=avg('bellyD')
    if(cD!=null)chestDepth = limit((cD - 0.135) * 260, -16, 18)
    if(wD!=null)abdomen = limit((wD - 0.122) * 290, -18, 22)
    if(pD!=null)pelvisDepth = limit((pD - 0.142) * 240, -16, 18)
    if(bD!=null && wD!=null && pD!=null)lowerAbdomen=limit((bD-.47*wD-.53*pD)*340,-14,14)
    if(pD!=null && wD!=null)glutes = limit((pD - wD - 0.018) * 360, -15, 28)
    if(tD!=null)thighs = limit((tD - 0.105) * 280, -15, 22)
    if(caD!=null)calves = limit((caD - 0.068) * 340, -15, 22)
    posture = limit(lean * 0.8, -16, 16)
    if(wD!=null)mass = limit(mass * 0.7 + (48 + (wD - 0.122) * 420) * 0.3, 12, 95)
  }

  if (top) {
    // Top-view depth/width ratio refines chest depth
    const topDepthAdj = limit((top.aspect - 0.62) * 35, -10, 12)
    chestDepth = limit(chestDepth * 0.65 + topDepthAdj * 0.35, -18, 20)
  }

  if (depthCue) {
    chestDepth = limit(chestDepth + depthCue.chestRelief * (sides.length ? 0.35 : 0.75), -18, 20)
    abdomen = limit(abdomen + depthCue.abdomenRelief * (sides.length ? 0.3 : 0.65), -18, 22)
    pelvisDepth = limit(pelvisDepth + depthCue.pelvisRelief * (sides.length ? 0.3 : 0.65), -16, 18)
  }

  return {
    sex: estSex,
    frame,
    mass,
    muscle,
    fit: front?.fit ?? null,
    tilt: front?.tilt ?? 0,
    turn: front?.turn ?? 0,
    legs: limit((lowerRatio - 1.58) * 30, -13, 13),
    shoulders: limit((shoulder - 0.187 - frame * 0.00032) * 260, -13, 13),
    chest: limit((chest - 0.18 - (mass - 50) * 0.0005) * 285, -13, 13),
    waist: limit((waist - 0.157 - (mass - 50) * 0.00076) * 320, -15, 15),
    hips: limit((hips - 0.195 - (mass - 50) * 0.00055) * 320, -12, 12),
    chestDepth: limit(chestDepth,-18,18),
    abdomen: limit(abdomen,-20,20),
    pelvisDepth, lowerAbdomen,
    glutes,
    thighs,
    calves,
    posture,
    bustSize: !sides.length && !depthCue ? current.bustSize : estSex === 'female' ? limit(42 + chestDepth * 1.4, 15, 85) : current.bustSize ?? 0,
    pecShelf: !sides.length && !depthCue ? current.pecShelf : estSex === 'male' ? limit(38 + muscle * 0.3 + chestDepth, 10, 85) : current.pecShelf ?? 0,
  }
}

export function photoDialog(dialog, initial, apply, current, upload) {
  dialog.classList.add('wide')
  const article = dialog.querySelector('article')
  article.innerHTML = `
  <p>Use a standing front view for proportions and clothing, or add a portrait alone to update just the face.</p>
  <div class="mv-bar">
    <span>View setup</span>
    <div class="choices mv-modes" id="mvModes">
      <button data-count="1" class="selected">1 Side</button>
      <button data-count="2">2 Sides</button>
      <button data-count="4">4 Sides</button>
      <button data-count="6">6 Sides</button>
    </div>
  </div>
  <div class="mv-grid cols-1" id="mvGrid"></div>
  <div class="portraitBar">
    <button id="pickFace" class="border">Add portrait</button><input id="portraitFile" type="file" accept="image/*" hidden>
    <span id="faceResult" role="status">Optional · front view, neutral light</span>
    <button id="clearFace" hidden>Remove</button>
  </div>
  <div class="portraitBar"><label><input id="matchFace" type="checkbox" checked> Match face & tone</label>
    <label><input id="matchExpr" type="checkbox"> Expression</label></div>
  <div id="depthPreviewRow" hidden style="display:flex;align-items:center;gap:10px;margin:8px 0;padding:8px;border:1px solid var(--border);border-radius:8px;background:#14171d">
    <canvas id="depthPrevCanvas" style="height:64px;border-radius:4px"></canvas>
    <div style="font-size:11.5px;color:var(--muted)"><strong style="color:var(--mint);display:block" id="depthPrevLabel">Neural Depth</strong><span id="depthPrevMeta"></span></div>
  </div>
  <p id="result" role="status" style="margin:8px 0 10px">Add at least a Front photo to begin.</p>
  <label class="row" style="margin-bottom:8px">Depth refinement
    <select id="depthModel" class="value">
      <option value="none">Pose + silhouette</option>
      <option value="da3small">Depth Anything V3 Small ${document.getElementById('depthModelWeights') ? '(offline)' : '(29 MB)'}</option>
      <option value="depthpro2">Apple Depth Pro 2 Small (Latest Metric)</option>
      <option value="depthpro">Apple Depth Pro V1 (Metric)</option>
    </select>
  </label>
  <label class="row" style="margin-bottom:8px">Anatomy basis
    <select id="basis" class="value">
      <option value="keep">Keep current (${current.sex === 'female' ? 'Female' : 'Male'})</option>
      <option value="fit">Estimate from photos</option>
    </select>
  </label>
  <label class="row" style="margin-bottom:8px">Project clothing from photos
    <select id="clothTransferMode" class="value">
      <option value="auto">Estimate outfit + project</option>
      <option value="none">Keep current outfit</option>
      <option value="palette">Estimate colors & cut only</option>
      <option value="custom">Project on current cut</option>
      <option value="dress">V-Neck + Midi Skirt</option>
      <option value="jacket">Jacket + Jeans</option>
      <option value="short">T-Shirt + Shorts</option>
      <option value="street">T-Shirt + Jeans</option>
      <option value="active">Crop Top + Leggings</option>
      <option value="long">Long Sleeve + Jeans</option>
      <option value="swim">Swimwear</option>
      <option value="suit">Full Bodysuit</option>
    </select>
  </label>
  <label class="row" style="margin-bottom:12px">Standing height
    <div class="value"><input type="number" id="fitHeight" min="145" max="210" value="${current.height}"><span>cm</span></div>
  </label>
  <div class="row">
    <button class="border" id="runDepthBtn" hidden>Run Depth Refinement</button>
    <button class="primary" id="apply" disabled>Apply to body</button>
  </div>`

  const $ = (sel) => article.querySelector(sel)
  const grid = $('#mvGrid')
  const status = $('#result')
  const btn = $('#apply')
  const depthSel = $('#depthModel')
  const runDepthBtn = $('#runDepthBtn')
  const depthPreviewRow = $('#depthPreviewRow')
  const depthPrevCanvas = $('#depthPrevCanvas')
  const input = $('#fitHeight')

  let sideCount = 1
  const slotCanvases = {}
  const slotResults = {}
  let depthCue = null
  let frontDepthObj = null
  let depthRevision = 0
  let depths = {}
  const busy = new Set()
  const activeSlots = () => VIEW_MODES[sideCount].map(s => s.id)
  function clearDepth() {
    depthRevision++
    depthCue = frontDepthObj = null
    depths = {}
    depthPreviewRow.hidden = true
    runDepthBtn.disabled = false
  }
  let fused = null
  const clothTransferSel = $('#clothTransferMode')
  let closed = false
  const slotRev = {}

  dialog.onclose = () => {
    closed = true
    dialog.classList.remove('wide')
  }

  let face=null,frontFace=null,faceTicket=0,reading=false
  const match=()=>$('#matchFace').checked && (face||frontFace)
  function faceValues(){
    const f=match()
    return f?{...f.values,...($('#matchExpr').checked?f.expression:{})}:{}
  }
  $('#matchFace').onchange=updateFusion
  $('#pickFace').onclick=()=>$('#portraitFile').click()
  $('#clearFace').onclick=()=>{
    faceTicket++;face=null;reading=false;$('#clearFace').hidden=true
    $('#faceResult').textContent=frontFace?.label||'Optional · front view, neutral light'
    updateFusion()
  }
  $('#portraitFile').onchange=async e=>{
    const file=e.target.files[0]; if(!file)return
    e.target.value=''
    const ticket=++faceTicket
    reading=true;face=null;$('#clearFace').hidden=false
    $('#faceResult').textContent='Measuring face…';updateFusion()
    let fit=null
    try{fit=await portrait(file)}catch{}
    if(closed||ticket!==faceTicket)return
    face=fit;reading=false
    $('#faceResult').textContent=fit?.label||(frontFace?'Portrait unclear · using front view':'No clear face · try a closer frontal portrait')
    if(fit)$('#matchFace').checked=true
    updateFusion()
  }
  $('#basis').onchange=updateFusion
  function updateFusion() {
    const results = Object.fromEntries(activeSlots().filter(k => slotResults[k]).map(k => [k,slotResults[k]]))
    fused = results.front && fuseViews(results, depthCue, current, $('#basis').value==='keep')
    const count = Object.keys(results).length
    if (fused) {
      const names = Object.keys(results)
        .map((k) => k[0].toUpperCase() + k.slice(1))
        .join(', ')
      status.textContent = `Fitted ${count} view${count > 1 ? 's' : ''} (${names})${depthCue ? ' + Neural Depth' : ''}. Ready to apply.`
      btn.disabled = false
    } else {
      status.textContent = count
        ? 'Could not detect full body clearly. Use well-lit standing views.'
        : 'Add at least a Front photo to begin.'
      btn.disabled = true
    }
    btn.textContent='Apply to body'
    if(!fused&&match()){
      status.textContent='Portrait only · body, pose and outfit unchanged.'
      btn.textContent='Apply face';btn.disabled=false
    }else if(fused&&['auto','palette'].includes(clothTransferSel.value)){
      const o=results.front.clothes
      status.textContent=`${count} view(s) · Estimated ${o.clothTop} + ${o.clothBottom}. Override below if needed.`
    }else if(!fused&&slotCanvases.front)status.textContent='Unclear body · include head, hands and feet.'
    if(fused){
      const profiles=[results.right,results.left].filter(Boolean)
      const conflict=profiles.length===2&&['chestD','waistD','pelvisD'].some(k=>Math.abs(profiles[0][k]-profiles[1][k])>.04)
      status.textContent+=conflict?' Profiles disagree · check depth manually.':profiles.length?
        ` Profile · chest ${fused.chestDepth}, abdomen ${fused.abdomen}, lower ${fused.lowerAbdomen}.`:
        depthCue?' Relative depth only.':' Add a side view for torso depth.'
    }
    if (reading||activeSlots().some(k => busy.has(k)) || runDepthBtn.disabled) btn.disabled = true
    runDepthBtn.hidden = !fused || depthSel.value === 'none' || !slotCanvases.front
  }

  async function processSlot(slotId, file, cardEl) {
    if (!file) return
    const ticket = (slotRev[slotId] = (slotRev[slotId] || 0) + 1)
    clearDepth()
    busy.add(slotId)
    btn.disabled = true
    runDepthBtn.hidden = true
    if(slotId==='front'){
      frontFace=null
      if(!reading&&!face)$('#faceResult').textContent='Checking front view…'
    }
    delete slotResults[slotId]
    delete slotCanvases[slotId]
    const badge = cardEl.querySelector('.mv-badge')
    const box = cardEl.querySelector('.mv-thumb')
    badge.textContent = 'Analyzing…'
    badge.className = 'mv-badge busy'
    status.textContent = `Analyzing ${slotId} view…`
    let data
    try {
      const img = await createImageBitmap(file)
      if (closed || ticket !== slotRev[slotId]) {
        img.close()
        return
      }
      const c = document.createElement('canvas'),
        ratio = Math.min(1, 960 / Math.max(img.width, img.height))
      c.width = Math.round(img.width * ratio)
      c.height = Math.round(img.height * ratio)
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      img.close()

      // Keep clean copy for neural depth before drawing skeleton overlay
      const cleanCopy = document.createElement('canvas')
      cleanCopy.width = c.width
      cleanCopy.height = c.height
      cleanCopy.getContext('2d').drawImage(c, 0, 0)
      slotCanvases[slotId] = cleanCopy

      box.replaceChildren(c)
      cardEl.classList.add('has-img')

      let res = null
      if (slotId === 'top' || slotId === 'bottom') {
        res = analyzeTopOrBottom(c, slotId)
      } else {
        detector ??= loadDetector().catch((err) => {
          detector = null
          throw err
        })
        const engine = await detector
        await new Promise((r) => setTimeout(r, 25))
        if (closed || ticket !== slotRev[slotId]) return
        data = engine.detect(c)
        if (slotId === 'front' || slotId === 'back') {
          res = analyzeFrontOrBack(data, c, slotId === 'back')
        } else {
          res = analyzeSideProfile(data, c, slotId)
        }
      }

      if(slotId==='front'){
        let found=null
        try{found=await portrait(res?cleanCopy:file,res)}catch{}
        if(closed||ticket!==slotRev[slotId])return
        frontFace=found
        if(!face&&!reading)$('#faceResult').textContent=found?.label||'Face unclear · add a closer portrait'
      }
      busy.delete(slotId)
      if (res) {
        slotResults[slotId] = res
        badge.textContent = slotId === 'top' || slotId === 'bottom' ? 'Silhouette' : 'Detected'
        badge.className = 'mv-badge ok'
      } else {
        delete slotResults[slotId]
        badge.textContent = 'Unclear'
        badge.className = 'mv-badge warn'
      }
      updateFusion()
    } catch (err) {
      if (closed || ticket !== slotRev[slotId]) return
      busy.delete(slotId)
      updateFusion()
      if(slotId==='front'&&!face&&!reading)$('#faceResult').textContent='No front face available'
      badge.textContent = 'Error'
      badge.className = 'mv-badge warn'
      status.textContent = 'Could not read image or start pose engine.'
    } finally {
      data?.close()
    }
  }

  function renderGrid() {
    const slots = VIEW_MODES[sideCount]
    grid.className = `mv-grid cols-${sideCount === 1 ? 1 : sideCount === 2 ? 2 : sideCount === 4 ? 2 : 3}`
    grid.innerHTML = ''
    for (const s of slots) {
      const card = document.createElement('div')
      card.className = 'mv-card' + (slotCanvases[s.id] ? ' has-img' : '')
      card.dataset.slot = s.id
      card.innerHTML = `
        <div class="mv-card-head"><span>${s.label}</span><em class="mv-badge ${slotResults[s.id] ? 'ok' : ''}">${slotResults[s.id] ? 'Ready' : s.id === 'front' ? 'Required' : 'Optional'}</em></div>
        <div class="mv-thumb"><div class="mv-placeholder">${upload}<span>${s.hint}</span></div></div>
        <input type="file" accept="image/*" hidden>`
      const fileInput = card.querySelector('input')
      const thumb = card.querySelector('.mv-thumb')
      if (slotCanvases[s.id]) {
        const prev = document.createElement('canvas')
        prev.width = slotCanvases[s.id].width
        prev.height = slotCanvases[s.id].height
        prev.getContext('2d').drawImage(slotCanvases[s.id], 0, 0)
        thumb.replaceChildren(prev)
      }
      thumb.onclick = () => fileInput.click()
      fileInput.onchange = () => {
        processSlot(s.id, fileInput.files[0], card)
        fileInput.value = ''
      }
      card.ondragover = (e) => {
        e.preventDefault()
        card.classList.add('drag')
      }
      card.ondragleave = () => card.classList.remove('drag')
      card.ondrop = (e) => {
        e.preventDefault()
        card.classList.remove('drag')
        processSlot(s.id, e.dataTransfer.files[0], card)
      }
      grid.append(card)
    }
  }

  article.querySelectorAll('#mvModes button').forEach((b) => {
    b.onclick = () => {
      if(busy.size)return
      clearDepth()
      sideCount = +b.dataset.count
      article.querySelectorAll('#mvModes button').forEach((x) => x.classList.toggle('selected', x === b))
      renderGrid()
      updateFusion()
    }
  })

  clothTransferSel.onchange = depthSel.onchange = () => {
    clearDepth()
    updateFusion()
  }

  runDepthBtn.onclick = async () => {
    if (!slotCanvases.front || depthSel.value === 'none') return
    clearDepth()
    const rev = depthRevision
    const valid = () => !closed && rev === depthRevision
    runDepthBtn.disabled = btn.disabled = true
    const skipped = []
    try {
      for (const name of activeSlots()) {
        if (!slotCanvases[name] || (name !== 'front' && clothTransferSel.value === 'none')) continue
        try {
          const map = await estimateDepthMap(slotCanvases[name], depthSel.value, (msg) => {
            if (valid()) status.textContent = name + ' · ' + msg
          })
          if (!valid()) return
          if (!map) throw Error('No depth map')
          depths[name] = map
        } catch (e) {
          if (!valid()) return
          if (name === 'front') throw e
          skipped.push(name)
        }
      }
      frontDepthObj = depths.front
      drawDepthPreview(frontDepthObj, depthPrevCanvas)
      $('#depthPrevLabel').textContent = frontDepthObj.model
      $('#depthPrevMeta').textContent = Object.keys(depths).join(', ') +
        (skipped.length ? ' · Color only on ' + skipped.join(', ') : '')
      depthPreviewRow.hidden = false
      depthCue = analyzeNeuralDepth(frontDepthObj, slotResults.front, slotCanvases.front)
      runDepthBtn.disabled = false
      updateFusion()
    } catch (err) {
      if (valid()) {
        clearDepth()
        updateFusion()
        status.textContent = 'Depth unavailable. You can still apply the silhouette fit. ' + err.message
      }
    }
  }

  btn.onclick = () => {
    if(btn.disabled)return
    if (!fused && match()) {dialog.close();apply(faceValues(),null,true);return}
    if (!fused || !input.value || !input.reportValidity()) return
    dialog.close()
    const keep = $('#basis').value === 'keep'
    const cMode = clothTransferSel.value
    const clothMap = {
      auto:slotResults.front.clothes,palette:slotResults.front.clothes,
      dress:{clothTop:'V-Neck',clothBottom:'Midi Skirt'},
      jacket:{clothTop:'Jacket',clothBottom:'Jeans'},
      short:{clothTop:'T-Shirt',clothBottom:'Shorts'},
      street: { clothTop: 'T-Shirt', clothBottom: 'Jeans' },
      active: { clothTop: 'Crop Top', clothBottom: 'Leggings' },
      long: { clothTop: 'Long Sleeve', clothBottom: 'Jeans' },
      swim: { clothTop: 'Bikini Top', clothBottom: 'Bikini Bottom' },
      suit: { clothTop: 'Bodysuit', clothBottom: 'None' },
    }
    let clothTransfer = null
    if (!['none','palette'].includes(cMode) && slotCanvases.front) {
      const bounds = detectImageForegroundBounds(slotCanvases.front)
      const atlasCanvas = buildClothTextureAtlas(slotResults.front.cutout, sideCount >= 4 ? slotResults.back?.cutout : null, bounds, {
        right: sideCount > 1 && slotResults.right && slotCanvases.right,
        left: sideCount >= 4 && slotResults.left && slotCanvases.left,
        top: sideCount === 6 && slotCanvases.top,
        bottom: sideCount === 6 && slotCanvases.bottom,
      }, true)
      clothTransfer = {
        atlasCanvas,
        frontCanvas: slotCanvases.front,
        backCanvas: sideCount >= 4 ? slotCanvases.back : null,
        frontDepth: frontDepthObj,
        backDepth: depths.back, depths,
        bounds,
        isFullBody: true,
        sourceLabel: `${activeSlots().filter(k => slotCanvases[k]).length}-view photo${frontDepthObj ? ' + ' + frontDepthObj.model : ''}`,
      }
    }
    apply(
      {
        ...fused,
        ...faceValues(),
        ...(clothMap[cMode] || {clothTop: current.clothTop, clothBottom: current.clothBottom}),
        sex: keep ? current.sex : fused.sex,
        frame: keep ? current.frame : fused.frame,
        height: limit(+input.value, 145, 210),
      },
      clothTransfer, false, cMode==='palette',
    )
  }

  renderGrid()
  if (initial) {
    const firstCard = grid.querySelector('[data-slot="front"]')
    if (firstCard) processSlot('front', initial, firstCard)
  }
}
