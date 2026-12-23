import {
  createElement,
  PersonStanding,
  Images,
  Undo2,
  Redo2,
  CircleHelp,
  ScanLine,
  Download,
  ChevronDown,
  Box,
  Mouse,
  RotateCcw,
  SlidersHorizontal,
  Accessibility,
  Layers,
  Dices,
  X,
  Orbit,
  Hand,
  ZoomIn,
  ZoomOut,
  Scan,
  Grid3x3,
  Ruler,
  Rotate3d,
  Check,
  Upload,
} from 'lucide'
import { initModel, clamp, bytes } from './geometry.js'
import { viewport, colors } from './view.js'
import { photoDialog } from './photo.js'
import { save } from './export.js'
const $ = (id) => document.getElementById(id)
function icon(name) {
  return createElement([
    'svg',
    {
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    },
    {
      PersonStanding,
      Images,
      Undo2,
      Redo2,
      CircleHelp,
      ScanLine,
      Download,
      ChevronDown,
      Box,
      Mouse,
      RotateCcw,
      SlidersHorizontal,
      Accessibility,
      Layers,
      Dices,
      X,
      Orbit,
      Hand,
      ZoomIn,
      ZoomOut,
      Scan,
      Grid3x3,
      Ruler,
      Rotate3d,
      Check,
      Upload,
    }[name],
  ]).outerHTML
}
document.querySelectorAll('[data-icon]').forEach((el) => (el.outerHTML = icon(el.dataset.icon)))
const presets = {
  Classic: {
    height: 175,
    frame: 66,
    muscle: 51,
    mass: 46,
    shoulders: 0,
    waist: 0,
    hips: 0,
    chest: 0,
    legs: 0,
  },
  Athletic: {
    height: 182,
    frame: 98,
    muscle: 93,
    mass: 44,
    shoulders: 4,
    waist: -3,
    hips: 0,
    chest: 4,
    legs: 2,
  },
  Slim: {
    height: 168,
    frame: 2,
    muscle: 55,
    mass: 32,
    shoulders: 0,
    waist: -4,
    hips: 3,
    chest: 0,
    legs: 4,
  },
  Broad: {
    height: 178,
    frame: 88,
    muscle: 73,
    mass: 83,
    shoulders: 5,
    waist: 3,
    hips: 2,
    chest: 3,
    legs: 0,
  },
}
const poseBase = {
  lArm: 15,
  rArm: 15,
  lFront: -4,
  rFront: -4,
  lElbow: 14,
  rElbow: 14,
  wrist: 0,
  stance: 5,
  motion: 0,
  lThigh: 2,
  rThigh: 2,
  lKnee: 3,
  rKnee: 3,
  turn: 0,
  twist: 0,
  tilt: 0,
  nod: 0,
  lean: 0,
  fit: null,
}
const poses = {
  Relaxed: { turn: -6 },
  'A-pose': { lArm: 43, rArm: 43, lFront: 0, rFront: 0, lElbow: 5, rElbow: 5, stance: 7 },
  'T-pose': { lArm: 90, rArm: 90, lFront: 0, rFront: 0, lElbow: 0, rElbow: 0, stance: 2 },
  Stride: { lArm: 10, rArm: 10, motion: 24, lElbow: 18, rElbow: 24, turn: -9, stance: 1 },
  Reach: { lArm: 130, rArm: 25, tilt: 7, turn: 22, nod: -17, stance: 11, lElbow: 9 },
}
const poseDrawings = [
  'M9 8 6 17M15 8 18 17 M11 16 9 27M13 16 15 27',
  'M9 8 3 15M15 8 21 15 M11 16 8 27M13 16 16 27',
  'M1 8H23 M11 16 10 27M13 16 14 27',
  'M9 8 7 13 3 16 M15 8 18 13 22 11M11 16 10 22 5 26 M13 16 18 21 20 27',
  'M9 8 4 16 M15 8 21 1 M11 16 6 27M13 16 18 27',
]
const defaults = {
  arms: 0,
  headSize: 0,
  ...presets.Athletic,
  ...poseBase,
  ...poses.Relaxed,
  preset: 'Athletic',
  pose: 'Relaxed',
  color: 0,
  gloss: 12,
}
let p = { ...defaults },
  tab = 'Shape',
  view,
  prior = [],
  later = [],
  pending = null,
  frame = 0,
  toastTimer
const hist = () => {
  $('undo').disabled = !prior.length
  $('redo').disabled = !later.length
}
function render() {
  cancelAnimationFrame(frame)
  frame = 0
  view.update(p)
  document
    .querySelectorAll('[data-pose]')
    .forEach((b) => b.classList.toggle('active', b.dataset.pose === p.pose))
}
function refresh() {
  render()
  panel()
  hist()
}
function remember() {
  prior.push({ ...p })
  if (prior.length > 60) prior.shift()
  later = []
  hist()
}
function change(values) {
  pending = null
  remember()
  Object.assign(p, values)
  refresh()
}
function undo(from, to) {
  if (!from.length) return
  to.push(p)
  p = from.pop()
  refresh()
}
function toast(s) {
  clearTimeout(toastTimer)
  $('toast').textContent = s
  $('toast').hidden = false
  toastTimer = setTimeout(() => ($('toast').hidden = true), 3000)
}
const thumbs = {}
function panel() {
  const el = $('controls')
  el.innerHTML = ''
  const add = (s) => el.insertAdjacentHTML('beforeend', s)
  const title = (s) => add('<h2>' + s + '</h2>')
  function slider(key, label, min = 0, max = 100, unit = '%') {
    const row = document.createElement('div')
    row.className = 'slider'
    row.innerHTML = `<div class="row"><label for="${key}">${label}</label><div class="value"><input type="number" aria-label="${label} value" min="${min}" max="${max}" value="${p[key]}"><span>${unit}</span></div></div><input type="range" min="${min}" max="${max}" value="${p[key]}" id="${key}">`
    const [num, range] = row.querySelectorAll('input')
    function paint() {
      range.style.setProperty('--pct', (100 * (+range.value - min)) / (max - min) + '%')
    }
    paint()
    function adjust(val) {
      if (p[key] === val) return
      if (pending !== key) {
        remember()
        pending = key
      }
      p[key] = val
      num.value = range.value = val
      paint()
      if (tab === 'Pose') p.pose = p.fit ? 'Photo' : 'Custom'
      if (tab === 'Shape') {
        p.preset = 'Custom'
        el.querySelector('.presets .active')?.classList.remove('active')
      }
      if (!frame) frame = requestAnimationFrame(render)
    }
    range.oninput = () => adjust(+range.value)
    range.onchange = () => (pending = null)
    num.onchange = () => {
      const val = num.value === '' ? p[key] : clamp(Math.round(+num.value), min, max)
      num.value = val
      adjust(val)
      pending = null
    }
    el.append(row)
  }
  const angle = (k, l, min, max) => slider(k, l, min, max, '°')
  if (tab === 'Shape') {
    title('Body presets')
    add(
      '<div class="presets">' +
        Object.keys(presets)
          .map(
            (name) =>
              `<button class="${name === p.preset ? 'active' : ''}" data-preset="${name}"><div><img alt="" src="${thumbs[name]}"></div>${name}</button>`,
          )
          .join('') +
        '</div>',
    )
    el.querySelectorAll('[data-preset]').forEach(
      (b) =>
        (b.onclick = () =>
          change({ arms: 0, headSize: 0, ...presets[b.dataset.preset], preset: b.dataset.preset })),
    )
    title('Build')
    slider('height', 'Height', 145, 210, 'cm')
    slider('frame', 'Masculine frame')
    slider('muscle', 'Muscle definition')
    slider('mass', 'Body mass')
    title('Proportions')
    for (const [k, l, a] of [
      ['shoulders', 'Shoulder width', 16],
      ['chest', 'Chest', 16],
      ['waist', 'Waist', 20],
      ['hips', 'Hip width', 15],
      ['legs', 'Leg length', 15],
      ['arms', 'Arm length', 15],
      ['headSize', 'Head size', 12],
    ])
      slider(k, l, -a, a)
    add('<button id="loadSaved" class="border">' + icon('Upload') + 'Load body settings</button>')
    $('loadSaved').onclick = () => $('saved').click()
  } else if (tab === 'Pose') {
    if (p.fit) {
      add(
        '<p>The limbs follow the imported photo. Switch to manual posing to adjust each arm and leg.</p><button class="border" id="manual">Use manual pose</button>',
      )
      $('manual').onclick = () => change({ fit: null, pose: 'Custom' })
    }
    title('Head & torso')
    angle('turn', 'Head turn', -55, 55)
    angle('nod', 'Head pitch', -30, 30)
    angle('twist', 'Torso rotation', -38, 38)
    angle('tilt', 'Side bend', -20, 20)
    angle('lean', 'Forward lean', -20, 40)
    if (!p.fit) {
      title('Stance')
      angle('stance', 'Leg spread', 0, 32)
      angle('motion', 'Stride', -32, 32)
      for (const [k, l] of [
        ['l', 'Left'],
        ['r', 'Right'],
      ]) {
        title(l + ' arm')
        angle(k + 'Arm', 'Arm lift', 6, 145)
        angle(k + 'Front', 'Swing forward', -36, 94)
        angle(k + 'Elbow', 'Elbow bend', 0, 120)
        title(l + ' leg')
        angle(k + 'Thigh', 'Hip flexion', -25, 84)
        angle(k + 'Knee', 'Knee bend', 0, 110)
      }
    }
  } else {
    title('Sculpt color')
    const names = [
      'Porcelain',
      'Sandstone',
      'Terracotta',
      'Umber',
      'Graphite',
      'Jade',
      'Glacier',
      'Lilac',
    ]
    add(
      '<div class="swatches">' +
        colors
          .map(
            (color, i) =>
              `<button style="--color:${color}" title="${names[i]}" class="${p.color === i ? 'active' : ''}"></button>`,
          )
          .join('') +
        '</div>',
    )
    el.querySelectorAll('.swatches button').forEach(
      (b, i) =>
        (b.onclick = () => {
          change({ color: i })
          selectShade('Solid')
        }),
    )
    title('Finish')
    slider('gloss', 'Specular highlight')
    title('Display mode')
    add(
      '<div class="choices">' +
        ['Solid', 'Wireframe', 'Normals'].map((s) => `<button>${s}</button>`).join('') +
        '</div>',
    )
    el.querySelectorAll('.choices button').forEach((b) => {
      b.onclick = () => selectShade(b.textContent)
      b.classList.toggle('selected', b.textContent === $('shading').textContent.trim())
    })
    add(
      '<p>GLB preserves the sculpt color. Display modes and studio lighting only affect the preview.</p>',
    )
  }
}
function menu(btn, items, onSelect) {
  const m = $('menu'),
    r = btn.getBoundingClientRect()
  if (m.owner === btn && !m.hidden) {
    m.hidden = true
    return
  }
  m.owner = btn
  m.innerHTML = ''
  items.forEach((s) => {
    const b = document.createElement('button')
    b.textContent = s
    if (s === btn.textContent.trim()) {
      b.className = 'active'
      b.innerHTML += icon('Check')
    }
    b.onclick = () => {
      m.hidden = true
      onSelect(s)
    }
    m.append(b)
  })
  m.hidden = false
  m.style.left = Math.min(innerWidth - m.offsetWidth - 10, r.left) + 'px'
  m.style.top = r.bottom + 6 + 'px'
}
document.addEventListener('pointerdown', (e) => {
  const m = $('menu')
  if (!m.contains(e.target) && !m.owner?.contains(e.target)) m.hidden = true
})
function selectShade(s) {
  $('shading').querySelector('span').textContent = s
  view.shading(s)
  document
    .querySelectorAll('.choices button')
    .forEach((b) => b.classList.toggle('selected', b.textContent === s))
}
function modal(name, html) {
  const d = $('dialog')
  d.querySelector('h1').textContent = name
  d.querySelector('article').innerHTML = html
  d.showModal()
  return d
}
function photo(file) {
  const d = modal('Fit from photo', '')
  photoDialog(
    d,
    file,
    (values) => {
      change({ ...defaults, ...values, pose: 'Photo', preset: 'Photo', color: p.color, gloss: p.gloss })
      view.view('Front')
      $('studio').click()
      toast('Photo fit applied')
    },
    p,
    icon('Upload'),
  )
}
function wire() {
  $('undo').onclick = () => undo(prior, later)
  $('redo').onclick = () => undo(later, prior)
  $('reset').onclick = () => {
    change(defaults)
    view.view('Home')
    selectShade('Solid')
  }
  $('random').onclick = () => {
    const rng = (a, b) => Math.round(a + Math.random() * (b - a))
    change({
      height: rng(152, 201),
      frame: rng(0, 100),
      mass: rng(16, 87),
      muscle: rng(15, 98),
      shoulders: rng(-9, 10),
      chest: rng(-8, 9),
      waist: rng(-10, 13),
      hips: rng(-8, 10),
      arms: rng(-6, 6),
      headSize: rng(-5, 5),
      legs: rng(-10, 12),
      preset: 'Custom',
    })
  }
  $('projection').onclick = (e) =>
    menu(
      e.currentTarget,
      ['Perspective', 'Orthographic', 'Front', 'Right', 'Back', 'Left', 'Top', 'Home'],
      (s) => {
        view.view(s)
        if (s === 'Orthographic' || s === 'Perspective')
          $('projection').querySelector('span').textContent = s
      },
    )
  $('shading').onclick = (e) => menu(e.currentTarget, ['Solid', 'Wireframe', 'Normals'], selectShade)
  $('export').onclick = (e) =>
    menu(
      e.currentTarget,
      [
        'GLB · Color model',
        'GLB · Rigged body',
        'OBJ · Geometry',
        'STL · Millimeters',
        'JSON · Body settings',
      ],
      async (s) => {
        try {
          await save(s.split(' ')[0], view.group(), p, s.includes('Rigged'))
        } catch (err) {
          console.error(err)
          toast('Export failed. Try a different format.')
        }
      },
    )
  $('close').onclick = () => $('dialog').close()
  $('help').onclick = () =>
    modal(
      'Body Studio guide',
      `<p><strong>Shape</strong> blends adult body types. Use a slider or type a number. Proportion offsets are relative to the underlying mesh. Height refers to standing stature.</p><p><strong>Pose</strong> sets joint angles. Choose a pose below the model or adjust individual joints. Extreme poses can overlap.</p><p><strong>Fit from photo</strong> estimates proportions and pose from one full-length view. The photo stays in this browser. Use Image to 3D for the original relief and multi-view tools.</p><p><strong>View</strong> by dragging to orbit, shift-dragging to pan, and scrolling or pinching to zoom. Double-click to recenter.</p><p><strong>Export</strong> the posed mesh as GLB, OBJ or STL. Choose Rigged body to include a 16-bone skeleton with the current pose as its bind pose. Drop a saved JSON file on the viewport to restore the body.</p><p>Built with MakeHuman CC0 assets, Three.js and MediaPipe. <button id="credits">View licenses</button></p>`,
    )
  $('dialog').addEventListener('close', () => {
    $('dialog').querySelector('article').ondrop = null
  })
  $('dialog').addEventListener('click', (e) => {
    if (e.target.id === 'credits') {
      const d = modal(
        'Credits & licenses',
        '<pre style="font:11px/1.5 monospace;white-space:pre-wrap"></pre>',
      )
      d.querySelector('pre').textContent = new TextDecoder().decode(bytes('licenses'))
    }
  })
  $('import').onclick = () => photo()
  $('viewport').ondragover = (e) => e.preventDefault()
  $('viewport').ondrop = (e) => {
    e.preventDefault()
    openFile(e.dataTransfer.files[0])
  }
  $('saved').onchange = (e) => {
    openFile(e.target.files[0])
    e.target.value = ''
  }
  async function openFile(f) {
    if (!f) return
    if (f.name.endsWith('.json')) {
      try {
        const data = JSON.parse(await f.text())
        if (data.studio !== 'Mech3D Body 1') throw Error()
        const v = Object.fromEntries(Object.keys(defaults).map((k) => [k, data.body[k]]))
        for (const [k, val] of Object.entries(defaults)) {
          if (
            typeof val !== typeof v[k] ||
            (typeof val === 'number' && (!Number.isFinite(v[k]) || Math.abs(v[k]) > 210))
          )
            throw Error()
        }
        if (
          !Number.isInteger(v.color) ||
          !colors[v.color] ||
          v.height < 145 ||
          [v.frame, v.muscle, v.mass, v.gloss].some((k) => k < 0 || k > 100)
        )
          throw Error()
        if (
          [v.shoulders, v.chest, v.waist, v.hips, v.headSize, v.arms, v.legs].some(
            (k) => Math.abs(k) > 20,
          )
        )
          throw Error()
        if (v.fit !== null)
          for (const key of ['l', 'r'])
            for (const part of ['arm', 'fore', 'leg', 'shin']) {
              if (!Number.isFinite(v.fit[key].foot)) throw Error()
              const a = v.fit[key][part]
              if (
                !Array.isArray(a) ||
                a.length !== 3 ||
                !a.every(Number.isFinite) ||
                Math.abs(Math.hypot(...a) - 1) > 0.1
              )
                throw Error()
            }
        change(v)
        toast('Body settings restored')
      } catch {
        toast('Invalid body settings file')
      }
    } else photo(f)
  }
  function studio(on) {
    if (!on) {
      view?.stop()
      if (!$('old').srcdoc) $('old').srcdoc = new TextDecoder().decode(bytes('legacyCode'))
    }
    $('bodyStudio').hidden = !on
    $('old').hidden = on
    $('studio').classList.toggle('active', on)
    $('legacy').classList.toggle('active', !on)
    document.querySelector('.actions').hidden = !on
  }
  $('studio').onclick = () => studio(true)
  $('legacy').onclick = () => studio(false)
  document.querySelectorAll('[data-tab]').forEach(
    (b) =>
      (b.onclick = () => {
        tab = b.dataset.tab
        document.querySelector('.tabs .selected').classList.remove('selected')
        b.classList.add('selected')
        panel()
        $('controls').scrollTop = 0
        document.querySelector('aside').scrollTop = 0
      }),
  )
  const tools = [
    ['orbit', 'Orbit', 'Orbit'],
    ['pan', 'Hand', 'Pan'],
    null,
    ['plus', 'ZoomIn', 'Zoom in'],
    ['minus', 'ZoomOut', 'Zoom out'],
    ['focus', 'Scan', 'Reset view'],
    null,
    ['grid', 'Grid3x3', 'Floor grid'],
    ['measure', 'Ruler', 'Height guide'],
    ['spin', 'Rotate3d', 'Turntable'],
  ]
  for (const item of tools) {
    if (!item) {
      $('tools').append(document.createElement('hr'))
      continue
    }
    const [id, ic, title] = item,
      b = document.createElement('button')
    b.id = id
    b.title = title
    b.innerHTML = icon(ic)
    $('tools').append(b)
    if (['orbit', 'grid', 'measure'].includes(id)) b.className = 'on'
    b.onclick = () => {
      if (id === 'orbit' || id === 'pan')
        for (const k of ['orbit', 'pan']) $(k).classList.toggle('on', k === id)
      if (['grid', 'measure'].includes(id)) b.classList.toggle('on')
      view.tool(id)
    }
  }
  Object.keys(poses).forEach((name, i) => {
    const b = document.createElement('button')
    b.dataset.pose = name
    b.innerHTML = `<svg viewBox="-3 0 30 30" fill="currentColor"><circle cx="12" cy="3.5" r="2.65"/><path d="M8 7Q12 6 16 7L14 17H10Z"/><path d="${poseDrawings[i]}" fill="none" stroke="currentColor" stroke-width="2.55" stroke-linecap="round" stroke-linejoin="round"/></svg>${name}`
    b.onclick = () => change({ ...poseBase, ...poses[name], pose: name })
    $('poses').append(b)
  })
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') $('menu').hidden = true
    if ($('dialog').open || $('bodyStudio').hidden || e.target.tagName === 'INPUT') return
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      $(e.shiftKey ? 'redo' : 'undo').click()
    }
  })
}
async function init() {
  await initModel()
  wire()
  view = viewport($('viewport'))
  for (const [name, shape] of Object.entries(presets)) thumbs[name] = view.thumbnail({ ...p, ...shape })
  view.resize()
  refresh()
  $('loading').hidden = true
}
init().catch((err) => {
  console.error(err)
  $('loading').textContent = 'Body Studio needs a modern browser with WebGL 2 enabled.'
})
