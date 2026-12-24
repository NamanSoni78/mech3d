// Shared on-device Neural Depth engine for Body Studio (Image-to-Human)
// Supports:
//  - Depth Anything V3 Small (en970/depth-anything-v3-small-onnx, 28.9 MB q8 / 53 MB fp16)
//  - Apple Depth Pro 2 Small (christianengel/DepthPro2-S-ONNX, int8 / fp16 metric depth)
//  - Apple Depth Pro V1 (onnx-community/DepthPro-ONNX, q4 metric depth)

import {unpack} from './geometry.js'
const embedded = () => !!document.getElementById('depthModelWeights')
async function moduleURL(id) {
  return URL.createObjectURL(new Blob([await unpack(id)], {type:'text/javascript'}))
}
const ORT_CDN = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/ort.min.mjs'
const ORT_WASM_BASE = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/'
const TF_CDN = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2/dist/transformers.min.js'

const HF_URLS = {
  da3small_q8: 'https://huggingface.co/en970/depth-anything-v3-small-onnx/resolve/main/onnx/model_quantized.onnx',
  da3small_fp16: 'https://huggingface.co/en970/depth-anything-v3-small-onnx/resolve/main/onnx/model_fp16.onnx',
  depthpro2_int8: 'https://huggingface.co/christianengel/DepthPro2-S-ONNX/resolve/main/onnx/384x672/model_fp16.onnx',
  depthpro2_fp16: 'https://huggingface.co/christianengel/DepthPro2-S-ONNX/resolve/main/onnx/384x672/model_fp16.onnx',
}

let ortMod = null
let tfMod = null
const sessions = new Map()
const modelBuffers = new Map()

let startup
async function getOrt() {
  if (ortMod) return ortMod
  if (!startup) startup = (async () => {
    const runtime = await import(embedded() ? await moduleURL('onnxRuntime') : ORT_CDN)
    runtime.env.wasm.numThreads = 1
    if (embedded()) {
      runtime.env.wasm.wasmPaths = {
        mjs: await moduleURL('onnxLoader'),
        wasm: URL.createObjectURL(new Blob([await unpack('onnxWasm')],{type:'application/wasm'}))
      }
    } else runtime.env.wasm.wasmPaths = ORT_WASM_BASE
    return runtime
  })()
  try {
    ortMod = await startup
    return ortMod
  } catch (err) {
    startup = null
    throw err
  }
}

async function fetchWithProgress(url, label, onProgress) {
  if (modelBuffers.has(url)) return modelBuffers.get(url)
  onProgress?.(`Downloading ${label}…`)
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${label}`)
  const total = Number(res.headers.get('content-length') || 0)
  if (!res.body || !total) {
    const buf = new Uint8Array(await res.arrayBuffer())
    modelBuffers.set(url, buf)
    return buf
  }
  const reader = res.body.getReader()
  const chunks = []
  let loaded = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    loaded += value.byteLength
    onProgress?.(`Downloading ${label} (${Math.round((loaded / total) * 100)}%)…`)
  }
  const buf = new Uint8Array(loaded)
  let off = 0
  for (const c of chunks) {
    buf.set(c, off)
    off += c.byteLength
  }
  modelBuffers.set(url, buf)
  return buf
}

async function getOrtSession(key, url, label, onProgress) {
  if (sessions.has(key)) return sessions.get(key)
  const ort = await getOrt()
  const local = embedded() && key === 'da3small'
  if (local) onProgress?.('Preparing bundled depth model…')
  const bytes = local ? await unpack('depthModelWeights') : await fetchWithProgress(url, label, onProgress)
  onProgress?.(`Initializing ${label}…`)
  const providers = !embedded() && typeof navigator !== 'undefined' && navigator.gpu ? ['webgpu', 'wasm'] : ['wasm']
  let session = null
  let lastErr = null
  for (const ep of providers) {
    try {
      session = await ort.InferenceSession.create(bytes, { executionProviders: [ep] })
      session._ep = ep
      break
    } catch (e) {
      lastErr = e
    }
  }
  if (!session) throw lastErr || new Error(`Could not initialize ${label}`)
  sessions.set(key, session)
  return session
}

function resizeCanvas(srcCanvas, w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')
  ctx.drawImage(srcCanvas, 0, 0, w, h)
  return ctx.getImageData(0, 0, w, h).data
}

function normalizeDisparity(arr) {
  const sorted = Float32Array.from(arr).sort()
  const a = sorted[Math.floor(sorted.length * 0.02)]
  const b = sorted[Math.floor(sorted.length * 0.98)]
  const span = b - a
  const out = new Float32Array(arr.length)
  if (!(span > 1e-6)) return out
  for (let i = 0; i < arr.length; i++) {
    const t = (arr[i] - a) / span
    out[i] = t < 0 ? 0 : t > 1 ? 1 : t
  }
  return out
}

export async function estimateDepthMap(canvas, modelKey, onProgress) {
  if (!modelKey || modelKey === 'none') return null

  if (modelKey === 'da3small') {
    const ort = await getOrt()
    const session = await getOrtSession(
      'da3small',
      HF_URLS.da3small_q8,
      'Depth Anything V3 Small (29 MB)',
      onProgress,
    )
    const maxDim = 322
    const scale = maxDim / Math.max(canvas.width, canvas.height)
    const tw = Math.max(14, Math.round((canvas.width * scale) / 14) * 14)
    const th = Math.max(14, Math.round((canvas.height * scale) / 14) * 14)
    const rgba = resizeCanvas(canvas, tw, th)
    const input = new Float32Array(3 * tw * th)
    const mean = [0.485, 0.456, 0.406]
    const std = [0.229, 0.224, 0.225]
    const plane = tw * th
    for (let i = 0; i < plane; i++) {
      input[i] = (rgba[i * 4] / 255 - mean[0]) / std[0]
      input[plane + i] = (rgba[i * 4 + 1] / 255 - mean[1]) / std[1]
      input[plane * 2 + i] = (rgba[i * 4 + 2] / 255 - mean[2]) / std[2]
    }
    onProgress?.('Running Depth Anything V3 Small…')
    const inName = session.inputNames[0] || 'pixel_values'
    const feeds = { [inName]: new ort.Tensor('float32', input, [1, 1, 3, th, tw]) }
    const out = await session.run(feeds)
    const outTensor = out[session.outputNames[0]]
    const dims = outTensor.dims
    const oh = dims[dims.length - 2]
    const ow = dims[dims.length - 1]
    const raw = outTensor.data
    // DA3 outputs direct depth (larger = farther), invert to near = higher
    const inv = new Float32Array(ow * oh)
    for (let i = 0; i < inv.length; i++) {
      const v = raw[i]
      inv[i] = Number.isFinite(v) && v > 0.01 ? 1.0 / v : 0
    }
    return {
      width: ow,
      height: oh,
      data: normalizeDisparity(inv),
      model: 'Depth Anything V3 Small',
      backend: session._ep || 'wasm',
    }
  }

  if (modelKey === 'depthpro2') {
    const ort = await getOrt()
    const session = await getOrtSession(
      'depthpro2',
      HF_URLS.depthpro2_int8,
      'Apple Depth Pro 2 Small',
      onProgress,
    )
    const tw = 672,
      th = 384
    const rgba = resizeCanvas(canvas, tw, th)
    const input = new Float32Array(3 * tw * th)
    const plane = tw * th
    for (let i = 0; i < plane; i++) {
      input[i] = rgba[i * 4] / 255
      input[plane + i] = rgba[i * 4 + 1] / 255
      input[plane * 2 + i] = rgba[i * 4 + 2] / 255
    }
    onProgress?.('Running Apple Depth Pro 2 Small…')
    const feeds = {
      pixel_values: new ort.Tensor('float32', input, [1, 3, th, tw]),
      f_px: new ort.Tensor('float32', new Float32Array([672.0]), [1]),
    }
    const out = await session.run(feeds)
    const outTensor = out[session.outputNames[0]]
    const dims = outTensor.dims
    const oh = dims[dims.length - 2]
    const ow = dims[dims.length - 1]
    const raw = outTensor.data
    const inv = new Float32Array(ow * oh)
    for (let i = 0; i < inv.length; i++) {
      const v = raw[i]
      inv[i] = Number.isFinite(v) && v > 0.05 ? 1.0 / v : 0
    }
    return {
      width: ow,
      height: oh,
      data: normalizeDisparity(inv),
      model: 'Apple Depth Pro 2 Small',
      backend: session._ep || 'wasm',
    }
  }

  if (modelKey === 'depthpro') {
    onProgress?.('Loading Apple Depth Pro V1…')
    if (!tfMod) {
      tfMod = await import(/* @vite-ignore */ TF_CDN)
      tfMod.env.allowLocalModels = false
      if (tfMod.env.backends?.onnx?.wasm) tfMod.env.backends.onnx.wasm.numThreads = 1
    }
    let pipe = sessions.get('depthpro_v1')
    if (!pipe) {
      pipe = await tfMod.pipeline('depth-estimation', 'onnx-community/DepthPro-ONNX', {
        dtype: 'q4',
        progress_callback: (ev) => {
          if (ev?.status === 'progress' && typeof ev.progress === 'number') {
            onProgress?.(`Downloading Apple Depth Pro V1 (${Math.round(ev.progress)}%)…`)
          }
        },
      })
      sessions.set('depthpro_v1', pipe)
    }
    onProgress?.('Running Apple Depth Pro V1…')
    const ctx = canvas.getContext('2d')
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const rawImg = new tfMod.RawImage(new Uint8ClampedArray(imgData.data), canvas.width, canvas.height, 4)
    const res = await pipe(rawImg)
    const t = res.predicted_depth
    const dims = t.dims
    const oh = dims[dims.length - 2]
    const ow = dims[dims.length - 1]
    const inv = new Float32Array(ow * oh)
    for (let i = 0; i < inv.length; i++) {
      const v = t.data[i]
      inv[i] = Number.isFinite(v) && v > 0.05 ? 1.0 / v : 0
    }
    return {
      width: ow,
      height: oh,
      data: normalizeDisparity(inv),
      model: 'Apple Depth Pro V1',
      backend: 'wasm',
    }
  }

  return null
}

// Render a compact false-color (inferno-like) preview of a normalized depth map onto a canvas
export function drawDepthPreview(depthObj, targetCanvas) {
  const { width, height, data } = depthObj
  targetCanvas.width = width
  targetCanvas.height = height
  const ctx = targetCanvas.getContext('2d')
  const img = ctx.createImageData(width, height)
  const px = img.data
  for (let i = 0; i < data.length; i++) {
    const v = data[i]
    // Clean studio teal-gold-ivory ramp
    const r = Math.round(Math.min(255, Math.max(0, 20 + v * 235)))
    const g = Math.round(Math.min(255, Math.max(0, 28 + Math.sin(v * Math.PI * 0.85) * 210)))
    const b = Math.round(Math.min(255, Math.max(0, 48 + (1 - Math.abs(v - 0.35) * 1.8) * 175)))
    px[i * 4] = r
    px[i * 4 + 1] = g
    px[i * 4 + 2] = b
    px[i * 4 + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
}
