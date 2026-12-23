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
import { viewport, colors, colorNames } from './view.js'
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

const malePresets = {
  Classic: {
    sex: 'male',
    height: 178,
    frame: 88,
    muscle: 58,
    mass: 48,
    shoulders: 2,
    waist: 0,
    hips: 0,
    chest: 2,
    chestDepth: 2,
    abdomen: 0,
    pelvisDepth: 0,
    legs: 0,
    traps: 6,
    deltoids: 6,
    pecs: 8,
    abs: 40,
    lats: 6,
    glutes: 4,
    thighs: 4,
    calves: 4,
    biceps: 6,
    pecShelf: 42,
    bustSize: 0,
    nippleDetail: 55,
    pelvicDetail: 75,
    phallusLength: 50,
    phallusGirth: 50,
    phallusAngle: -12,
    scrotalVolume: 50,
    monsPubis: 0,
  },
  Athletic: {
    sex: 'male',
    height: 184,
    frame: 98,
    muscle: 90,
    mass: 44,
    shoulders: 7,
    waist: -5,
    hips: -1,
    chest: 6,
    chestDepth: 6,
    abdomen: -5,
    pelvisDepth: 0,
    legs: 2,
    traps: 14,
    deltoids: 16,
    pecs: 16,
    abs: 82,
    lats: 16,
    glutes: 10,
    thighs: 12,
    calves: 12,
    biceps: 16,
    pecShelf: 74,
    bustSize: 0,
    nippleDetail: 60,
    pelvicDetail: 75,
    phallusLength: 54,
    phallusGirth: 52,
    phallusAngle: -12,
    scrotalVolume: 52,
    monsPubis: 0,
  },
  Lean: {
    sex: 'male',
    height: 176,
    frame: 78,
    muscle: 62,
    mass: 28,
    shoulders: 0,
    waist: -6,
    hips: -2,
    chest: -2,
    chestDepth: -2,
    abdomen: -6,
    pelvisDepth: -2,
    legs: 4,
    traps: 4,
    deltoids: 5,
    pecs: 4,
    abs: 64,
    lats: 6,
    glutes: 2,
    thighs: 0,
    calves: 4,
    biceps: 4,
    pecShelf: 36,
    bustSize: 0,
    nippleDetail: 50,
    pelvicDetail: 75,
    phallusLength: 50,
    phallusGirth: 48,
    phallusAngle: -14,
    scrotalVolume: 48,
    monsPubis: 0,
  },
  Broad: {
    sex: 'male',
    height: 182,
    frame: 94,
    muscle: 78,
    mass: 82,
    shoulders: 8,
    waist: 5,
    hips: 4,
    chest: 7,
    chestDepth: 8,
    abdomen: 6,
    pelvisDepth: 4,
    legs: 0,
    traps: 18,
    deltoids: 16,
    pecs: 14,
    abs: 30,
    lats: 14,
    glutes: 12,
    thighs: 14,
    calves: 14,
    biceps: 18,
    pecShelf: 60,
    bustSize: 0,
    nippleDetail: 55,
    pelvicDetail: 75,
    phallusLength: 52,
    phallusGirth: 55,
    phallusAngle: -10,
    scrotalVolume: 54,
    monsPubis: 4,
  },
}

const femalePresets = {
  Classic: {
    sex: 'female',
    height: 166,
    frame: 8,
    muscle: 48,
    mass: 44,
    shoulders: -1,
    waist: -3,
    hips: 3,
    chest: 0,
    chestDepth: 2,
    abdomen: -2,
    pelvisDepth: 3,
    legs: 2,
    traps: 0,
    deltoids: 0,
    pecs: 0,
    abs: 22,
    lats: 0,
    glutes: 10,
    thighs: 4,
    calves: 2,
    biceps: 0,
    bustSize: 48,
    bustLift: 6,
    bustSep: 0,
    bustUpper: 4,
    pecShelf: 0,
    nippleDetail: 58,
    pelvicDetail: 75,
    monsPubis: 6,
    labiaContour: 58,
    cleftDepth: 62,
    inguinalCrease: 48,
  },
  Athletic: {
    sex: 'female',
    height: 171,
    frame: 14,
    muscle: 80,
    mass: 38,
    shoulders: 3,
    waist: -6,
    hips: 2,
    chest: 2,
    chestDepth: 2,
    abdomen: -6,
    pelvisDepth: 2,
    legs: 4,
    traps: 4,
    deltoids: 8,
    pecs: 4,
    abs: 68,
    lats: 6,
    glutes: 16,
    thighs: 10,
    calves: 10,
    biceps: 6,
    bustSize: 42,
    bustLift: 14,
    bustSep: 2,
    bustUpper: 6,
    pecShelf: 0,
    nippleDetail: 58,
    pelvicDetail: 75,
    monsPubis: 2,
    labiaContour: 55,
    cleftDepth: 60,
    inguinalCrease: 64,
  },
  Hourglass: {
    sex: 'female',
    height: 168,
    frame: 2,
    muscle: 52,
    mass: 50,
    shoulders: 0,
    waist: -10,
    hips: 9,
    chest: 2,
    chestDepth: 4,
    abdomen: -4,
    pelvisDepth: 6,
    legs: 3,
    traps: 0,
    deltoids: 2,
    pecs: 0,
    abs: 32,
    lats: 0,
    glutes: 22,
    thighs: 8,
    calves: 4,
    biceps: 0,
    bustSize: 68,
    bustLift: 10,
    bustSep: -2,
    bustUpper: 10,
    pecShelf: 0,
    nippleDetail: 62,
    pelvicDetail: 78,
    monsPubis: 10,
    labiaContour: 64,
    cleftDepth: 66,
    inguinalCrease: 54,
  },
  Curvy: {
    sex: 'female',
    height: 165,
    frame: 4,
    muscle: 38,
    mass: 70,
    shoulders: 0,
    waist: -2,
    hips: 11,
    chest: 4,
    chestDepth: 6,
    abdomen: 4,
    pelvisDepth: 8,
    legs: 0,
    traps: 0,
    deltoids: 0,
    pecs: 0,
    abs: 10,
    lats: 0,
    glutes: 26,
    thighs: 14,
    calves: 6,
    biceps: 2,
    bustSize: 78,
    bustLift: -4,
    bustSep: 4,
    bustUpper: 12,
    pecShelf: 0,
    nippleDetail: 62,
    pelvicDetail: 78,
    monsPubis: 14,
    labiaContour: 68,
    cleftDepth: 68,
    inguinalCrease: 44,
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
  sex: 'male',
  anatomyDetail: 'full',
  arms: 0,
  headSize: 0,
  neck: 0,
  posture: 0,
  chestDepth: 0,
  abdomen: 0,
  pelvisDepth: 0,
  traps: 0,
  deltoids: 0,
  pecs: 0,
  abs: 50,
  lats: 0,
  glutes: 0,
  thighs: 0,
  calves: 0,
  biceps: 0,
  bustSize: 0,
  bustLift: 0,
  bustSep: 0,
  bustUpper: 0,
  pecShelf: 42,
  nippleDetail: 55,
  pelvicDetail: 75,
  phallusLength: 50,
  phallusGirth: 50,
  phallusAngle: -12,
  scrotalVolume: 50,
  monsPubis: 0,
  labiaContour: 58,
  cleftDepth: 62,
  inguinalCrease: 48,
  ...malePresets.Athletic,
  ...poseBase,
  ...poses.Relaxed,
  preset: 'Athletic',
  pose: 'Relaxed',
  color: 2, // Warm Peach studio skin default
  gloss: 16,
  lighting: 'Studio',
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

const thumbs = { male: {}, female: {} }

function panel() {
  const el = $('controls')
  el.innerHTML = ''
  const add = (s) => el.insertAdjacentHTML('beforeend', s)
  const title = (s) => add('<h2>' + s + '</h2>')
  function slider(key, label, min = 0, max = 100, unit = '%') {
    const curVal = p[key] ?? 0
    const row = document.createElement('div')
    row.className = 'slider'
    row.innerHTML = `<div class="row"><label for="${key}">${label}</label><div class="value"><input type="number" aria-label="${label} value" min="${min}" max="${max}" value="${curVal}"><span>${unit}</span></div></div><input type="range" min="${min}" max="${max}" value="${curVal}" id="${key}">`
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
    title('Anatomy')
    add(
      `<div class="choices" id="sexSwitch"><button data-sex="male" class="${p.sex === 'male' ? 'selected' : ''}">Male</button><button data-sex="female" class="${p.sex === 'female' ? 'selected' : ''}">Female</button></div>`,
    )
    el.querySelectorAll('#sexSwitch button').forEach(
      (b) =>
        (b.onclick = () => {
          const nextSex = b.dataset.sex
          if (nextSex === p.sex) return
          const basePreset = nextSex === 'female' ? femalePresets.Classic : malePresets.Athletic
          change({
            arms: 0,
            headSize: 0,
            neck: 0,
            posture: 0,
            ...basePreset,
            sex: nextSex,
            preset: nextSex === 'female' ? 'Classic' : 'Athletic',
          })
        }),
    )

    add(
      `<div class="choices" id="detailSwitch" style="margin-top:8px"><button data-detail="full" class="${p.anatomyDetail === 'full' ? 'selected' : ''}">Full Anatomy</button><button data-detail="mannequin" class="${p.anatomyDetail === 'mannequin' ? 'selected' : ''}">Mannequin</button></div>`,
    )
    el.querySelectorAll('#detailSwitch button').forEach(
      (b) =>
        (b.onclick = () => {
          change({ anatomyDetail: b.dataset.detail })
        }),
    )

    const activePresets = p.sex === 'female' ? femalePresets : malePresets
    const activeThumbs = thumbs[p.sex]
    title(p.sex === 'female' ? 'Female presets' : 'Male presets')
    add(
      '<div class="presets">' +
        Object.keys(activePresets)
          .map(
            (name) =>
              `<button class="${name === p.preset ? 'active' : ''}" data-preset="${name}"><div><img alt="" src="${activeThumbs[name]}"></div>${name}</button>`,
          )
          .join('') +
        '</div>',
    )
    el.querySelectorAll('[data-preset]').forEach(
      (b) =>
        (b.onclick = () =>
          change({
            arms: 0,
            headSize: 0,
            neck: 0,
            posture: 0,
            ...activePresets[b.dataset.preset],
            preset: b.dataset.preset,
          })),
    )

    title('Build')
    slider('height', 'Height', 145, 210, 'cm')
    slider('frame', 'Body frame (F ↔ M)', 0, 100)
    slider('muscle', 'Muscle definition', 0, 100)
    slider('mass', 'Body mass', 0, 100)
    slider('posture', 'Posture S-curve', -20, 20)

    title('Proportions')
    for (const [k, l, a] of [
      ['shoulders', 'Shoulder width', 16],
      ['chest', 'Chest width', 16],
      ['chestDepth', 'Chest depth', 18],
      ['waist', 'Waist width', 20],
      ['abdomen', 'Abdomen / belly', 20],
      ['hips', 'Hip width', 16],
      ['pelvisDepth', 'Pelvis depth', 18],
      ['legs', 'Leg length', 15],
      ['arms', 'Arm length', 15],
      ['neck', 'Neck thickness', 16],
      ['headSize', 'Head size', 12],
    ])
      slider(k, l, -a, a)

    title('Musculature')
    slider('traps', 'Clavicle & traps', -15, 30)
    slider('deltoids', 'Deltoids', -15, 30)
    slider('pecs', 'Pectorals', -20, 30)
    slider('abs', 'Abdominals (6-pack)', 0, 100)
    slider('lats', 'Lats (V-taper)', -15, 30)
    slider('glutes', 'Glutes volume', -20, 35)
    slider('thighs', 'Thighs & quads', -20, 30)
    slider('calves', 'Calves', -20, 30)
    slider('biceps', 'Biceps & arms', -20, 30)

    if (p.sex === 'female' || p.frame < 50) {
      title('Bust anatomy')
      slider('bustSize', 'Breast size', 0, 100)
      slider('bustLift', 'Breast lift / firmness', -30, 30)
      slider('bustSep', 'Breast separation', -25, 25)
      slider('bustUpper', 'Upper fullness', -20, 25)
      slider('nippleDetail', 'Areola & nipple detail', 0, 100)
    } else {
      title('Chest anatomy')
      slider('pecShelf', 'Pectoral shelf', 0, 100)
      slider('nippleDetail', 'Areola & nipple detail', 0, 100)
    }

    if (p.anatomyDetail === 'full') {
      if (p.sex === 'male' || p.frame >= 55) {
        title('Male pelvic anatomy')
        slider('pelvicDetail', 'Anatomy detail', 0, 100)
        slider('phallusLength', 'Length', 0, 100)
        slider('phallusGirth', 'Girth', 0, 100)
        angle('phallusAngle', 'Resting angle', -30, 45)
        slider('scrotalVolume', 'Scrotal volume', 0, 100)
        slider('monsPubis', 'Pubic mound', -20, 30)
        slider('inguinalCrease', 'Inguinal crease', 0, 100)
      } else {
        title('Female pelvic anatomy')
        slider('pelvicDetail', 'Anatomy detail', 0, 100)
        slider('monsPubis', 'Mons pubis fullness', -20, 35)
        slider('labiaContour', 'Labia contour', 0, 100)
        slider('cleftDepth', 'Pudendal cleft depth', 0, 100)
        slider('inguinalCrease', 'Inguinal hip crease', 0, 100)
      }
    }

    add('<button id="loadSaved" class="border" style="margin-top:8px">' + icon('Upload') + 'Load body settings</button>')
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
    title('Sculpt & skin tone')
    add(
      '<div class="swatches">' +
        colors
          .map(
            (color, i) =>
              `<button style="--color:${color}" title="${colorNames[i]}" class="${p.color === i ? 'active' : ''}"></button>`,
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
    title('Studio lighting')
    add(
      '<div class="choices" id="lightMode">' +
        ['Studio', 'Sculptor', 'Anatomy']
          .map((s) => `<button class="${(p.lighting || 'Studio') === s ? 'selected' : ''}">${s}</button>`)
          .join('') +
        '</div>',
    )
    el.querySelectorAll('#lightMode button').forEach((b) => {
      b.onclick = () => change({ lighting: b.textContent })
    })
    title('Display mode')
    add(
      '<div class="choices" id="shadeMode">' +
        ['Solid', 'Wireframe', 'Normals'].map((s) => `<button>${s}</button>`).join('') +
        '</div>',
    )
    el.querySelectorAll('#shadeMode button').forEach((b) => {
      b.onclick = () => selectShade(b.textContent)
      b.classList.toggle('selected', b.textContent === $('shading').textContent.trim())
    })
    add(
      '<p>GLB preserves the sculpt color and anatomy geometry. Display modes and studio lighting only affect the preview.</p>',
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
    .querySelectorAll('#shadeMode button')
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
  const d = modal('Image to Human Studio', '')
  photoDialog(
    d,
    file,
    (values) => {
      change({
        ...defaults,
        ...values,
        anatomyDetail: p.anatomyDetail,
        pose: values.fit ? 'Photo' : 'Relaxed',
        preset: 'Photo',
        color: p.color,
        gloss: p.gloss,
        lighting: p.lighting,
      })
      view.view('Front')
      $('studio').click()
      toast('Image-to-Human fit applied')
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
    const isFem = p.sex === 'female'
    change({
      height: isFem ? rng(154, 184) : rng(164, 202),
      frame: isFem ? rng(0, 28) : rng(72, 100),
      mass: rng(22, 82),
      muscle: rng(25, 92),
      shoulders: rng(-8, 10),
      chest: rng(-6, 9),
      chestDepth: rng(-6, 10),
      waist: rng(-10, 10),
      abdomen: rng(-8, 10),
      hips: rng(-6, 11),
      pelvisDepth: rng(-6, 10),
      arms: rng(-6, 6),
      headSize: rng(-4, 4),
      legs: rng(-8, 10),
      traps: rng(0, 18),
      deltoids: rng(0, 18),
      pecs: rng(0, 18),
      abs: rng(15, 85),
      lats: rng(0, 16),
      glutes: rng(0, 24),
      thighs: rng(-4, 16),
      calves: rng(-4, 16),
      biceps: rng(-2, 16),
      bustSize: isFem ? rng(25, 85) : 0,
      bustLift: isFem ? rng(-12, 18) : 0,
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
      `<p><strong>Anatomy & Shape</strong> supports both Male and Female figures with Full Anatomy or Mannequin mode, muscular sculpting, bust/chest sliders, and pelvic anatomy controls.</p><p><strong>Image to Human</strong> reconstructs body proportions and pose from 1, 2, 4, or 6 turnaround photos with optional Depth Anything V3 Small or Apple Depth Pro 2 depth refinement.</p><p><strong>Image to 3D</strong> includes neural depth reconstruction powered by Depth Anything V3 Small, Apple Depth Pro 2 Small, Apple Depth Pro V1, and Depth Anything V2.</p><p><strong>Export</strong> the posed mesh as GLB (static or 16-bone rigged), OBJ, STL, or JSON.</p><p>Built with MakeHuman CC0 assets, Three.js, ONNX Runtime Web, and MediaPipe. <button id="credits">View licenses</button></p>`,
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
        if (!['Mech3D Body 1', 'Mech3D Body 2'].includes(data.studio)) throw Error()
        const v = { ...defaults }
        for (const [k, val] of Object.entries(defaults)) {
          if (data.body[k] === undefined) continue
          if (typeof val !== typeof data.body[k]) throw Error()
          if (typeof val === 'number' && (!Number.isFinite(data.body[k]) || Math.abs(data.body[k]) > 220))
            throw Error()
          v[k] = data.body[k]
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
  for (const [name, shape] of Object.entries(malePresets))
    thumbs.male[name] = view.thumbnail({ ...defaults, ...shape })
  for (const [name, shape] of Object.entries(femalePresets))
    thumbs.female[name] = view.thumbnail({ ...defaults, ...shape })
  view.resize()
  refresh()
  $('loading').hidden = true
  window.__mech3d = {
    getParams: () => ({ ...p }),
    setParams: (v) => change(v),
    view: (s) => view.view(s),
    setCamera: (o) => view.setCamera(o),
    selectShade,
    openImageToHuman: () => photo(),
    switchLegacy: () => $('legacy').click(),
    switchStudio: () => $('studio').click(),
  }
}
init().catch((err) => {
  console.error(err)
  $('loading').textContent = 'Body Studio needs a modern browser with WebGL 2 enabled.'
})
