import { PoseLandmarker } from '@mediapipe/tasks-vision'
import { Vector3 as V } from 'three'
import { bytes, unpack, clamp } from './geometry.js'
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
        minPoseDetectionConfidence: 0.45,
      },
    )
  } finally {
    urls.forEach((url) => URL.revokeObjectURL(url))
  }
}
const limit = (x, l, h) => Math.round(clamp(x, l, h))
// Work in image pixels for the projection and use world coordinates only for foreshortening.
function fitBody(data, canvas) {
  const lm = data.landmarks[0],
    world = data.worldLandmarks[0],
    mask = data.segmentationMasks?.[0]
  if (!lm || !world || !mask) return null
  const { width: w, height: h } = canvas
  const points = lm.map((a) => new V(a.x * w, a.y * h, 0))
  const good = (i) =>
    lm[i].visibility > 0.42 && lm[i].x >= 0 && lm[i].x <= 1 && lm[i].y >= 0 && lm[i].y <= 1
  if (![0, 11, 12, 23, 24, 25, 26, 27, 28].every(good)) return null
  const dist = (a, b) => points[a].distanceTo(points[b])
  const mid = (i) => points[i].clone().lerp(points[i + 1], 0.5)
  const S = mid(11),
    H = mid(23),
    length = S.distanceTo(H)
  if (length < 0.08 * h || S.y > H.y || points[11].x < points[12].x) return null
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
      for (let dir of [-1, 1]) {
        for (let d = 0; d < length * 0.65; d++) {
          if (confidence(center.x + d * dir * side.x, center.y + d * dir * side.y) < 0.45) break
          span++
        }
      }
      samples.push(span)
    }
    return samples.sort((a, b) => a - b)[2]
  }
  // Scale-free anthropometric priors suppress exaggerated estimates from loose clothing.
  const approxHeight = clamp(lower + length * 1.62, length * 3, length * 3.8)
  const shoulder = dist(11, 12) / approxHeight
  let chest = widthAt(0.28) / approxHeight,
    waist = widthAt(0.61) / approxHeight,
    hips = widthAt(0.91) / approxHeight
  const down = [11, 12].filter(
    (i) => points[i + 2].y > S.y + 0.24 * length && Math.abs(points[i + 2].x - S.x) < 0.66 * length,
  ).length
  if (down) {
    chest -= 0.035 * down
    waist -= 0.026 * down
    hips -= 0.018 * down
  }
  chest = clamp(chest, 0.145, 0.255)
  waist = clamp(waist, 0.12, 0.24)
  hips = clamp(hips, 0.155, 0.27)
  const frame = limit(50 + 820 * (shoulder - 0.204) + 390 * (chest - hips + 0.012), 0, 100)
  const mass = limit(48 + 490 * (waist - 0.158) + 225 * (hips - 0.198) + 160 * (chest - 0.184), 12, 93)
  const muscle = limit(54 + 285 * (chest - waist - 0.024), 25, 87)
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
  // The shoulder transform already applies torso roll to both arm segments.
  for (const limb of Object.values(fit)) {
    for (const name of ['arm', 'fore'])
      limb[name] = new V(...limb[name]).applyAxisAngle(new V(0, 0, 1), (-tilt * Math.PI) / 180).toArray()
  }
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#080e1940'
  ctx.fillRect(0, 0, w, h)
  ctx.lineWidth = Math.max(2, h * 0.005)
  ctx.strokeStyle = '#51efc1'
  ctx.lineCap = 'round'
  ctx.fillStyle = '#fff'
  for (const path of [
    [15, 13, 11, 12, 14, 16],
    [11, 23, 24, 12],
    [23, 25, 27],
    [24, 26, 28],
  ]) {
    ctx.beginPath()
    for (const i of path) if (good(i)) ctx.lineTo(points[i].x, points[i].y)
    ctx.stroke()
  }
  for (const i of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28])
    if (good(i)) {
      ctx.beginPath()
      ctx.arc(points[i].x, points[i].y, h * 0.007, 0, Math.PI * 2)
      ctx.fill()
    }
  return {
    frame,
    mass,
    muscle,
    fit,
    tilt,
    legs: limit((lower / length - 1.58) * 30, -13, 13),
    shoulders: limit((shoulder - 0.187 - frame * 0.00032) * 260, -13, 13),
    chest: limit((chest - 0.18 - (mass - 50) * 0.0005) * 285, -13, 13),
    waist: limit((waist - 0.157 - (mass - 50) * 0.00076) * 320, -15, 15),
    hips: limit((hips - 0.195 - (mass - 50) * 0.00055) * 320, -12, 12),
    turn: limit(((points[0].x - mid(7).x) / length) * 270, -45, 45),
  }
}
export function photoDialog(dialog, initial, apply, current, upload) {
  const article = dialog.querySelector('article')
  article.innerHTML = `<p>Use a front-facing photo of one standing adult, head to feet, with arms clear of the torso. Processing stays on this device.</p>
 <input type="file" accept="image/*" hidden><button id="drop">${upload}Choose or drop a photo</button>
 <div id="photoBox"></div><p id="result" role="status"></p>
 <label class="row" style="margin-bottom:10px">Body frame<select id="basis" class="value"><option value="keep">Current model</option><option value="fit">Estimate from photo</option></select></label>
 <label class="row">Standing height<div class="value"><input type="number" min="145" max="210" value="${current.height}"><span>cm</span></div></label>
 <p style="font-size:12px;margin-top:12px">The mesh estimates pose and proportions. Clothing, facial identity and exact measurements aren't reconstructed.</p>
 <div class="row"><button class="border" id="other" hidden>Replace photo</button><button class="primary" id="apply" disabled>Apply to body</button></div>`
  const $ = (sel) => article.querySelector(sel),
    file = $('[type=file]'),
    drop = $('#drop'),
    btn = $('#apply'),
    box = $('#photoBox'),
    other = $('#other'),
    status = $('#result'),
    input = $('[type=number]')
  let values,
    revision = 0
  dialog.onclose = () => {
    revision++
    box.replaceChildren()
    file.value = ''
  }
  async function load(f) {
    if (!f) return
    const ticket = ++revision
    btn.disabled = true
    status.textContent = 'Reading image…'
    drop.hidden = true
    other.hidden = false
    box.replaceChildren()
    let data
    try {
      const img = await createImageBitmap(f)
      if (ticket !== revision) {
        img.close()
        return
      }
      const c = document.createElement('canvas'),
        ratio = Math.min(1, 1024 / Math.max(img.width, img.height))
      c.width = Math.round(img.width * ratio)
      c.height = Math.round(img.height * ratio)
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      img.close()
      box.append(c)
      status.textContent = 'Locating joints and fitting the silhouette…'
      detector ??= loadDetector().catch((err) => {
        detector = null
        throw err
      })
      const engine = await detector
      await new Promise((r) => setTimeout(r, 35))
      if (ticket !== revision) return
      data = engine.detect(c)
      values = fitBody(data, c)
      status.textContent = values
        ? 'Pose detected. Check the joint overlay and set the height.'
        : 'Full body unclear. Try a brighter, front-facing view with both ankles visible.'
      btn.disabled = !values
    } catch (error) {
      console.error(error)
      if (ticket === revision)
        status.textContent = box.firstChild
          ? 'Pose estimation could not start. Use a current browser with WebAssembly SIMD support.'
          : 'Could not read this image. Try a JPEG or PNG.'
    } finally {
      data?.close()
    }
  }
  drop.onclick = other.onclick = () => file.click()
  file.onchange = () => {
    load(file.files[0])
    file.value = ''
  }
  article.ondragover = (e) => e.preventDefault()
  article.ondrop = (e) => {
    e.preventDefault()
    load(e.dataTransfer.files[0])
  }
  btn.onclick = () => {
    if (!input.value || !input.reportValidity()) return
    dialog.close()
    apply({
      ...values,
      frame: $('#basis').value === 'keep' ? current.frame : values.frame,
      height: limit(+input.value, 145, 210),
    })
  }
  if (initial) load(initial)
}
