import {
  Vector3 as V,
  Quaternion as Q,
  Matrix4 as M,
  Euler,
  BufferGeometry,
  BufferAttribute,
  SphereGeometry,
} from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import meta from './body.json'
const { n, q, joints } = meta,
  stride = (n + joints.length) * 3,
  rad = Math.PI / 180
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
export function bytes(id) {
  const str = atob(document.getElementById(id).textContent),
    out = new Uint8Array(str.length)
  for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i)
  return out
}
export async function unpack(id) {
  const stream = new Blob([bytes(id)]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).arrayBuffer()
}
let quads, targets, bones, weights, ao, refine
export async function initModel() {
  const data = await unpack('morphs')
  let off = 0
  function get(type, len) {
    const a = new type(data, off, len)
    off += a.byteLength
    return a
  }
  quads = get(Uint16Array, q * 4)
  targets = get(Int16Array, stride * 18)
  bones = get(Uint8Array, n * 4)
  weights = get(Uint8Array, n * 4)
  ao = get(Uint8Array, n)
  refine = subdivision()
}
// Cache Catmull-Clark connectivity once. Each edge of the body has two adjacent faces.
function subdivision() {
  const edges = [],
    map = new Map(),
    degree = new Uint8Array(n),
    faces = [],
    wire = []
  for (let i = 0; i < q; i++) {
    const mid = n + i,
      e = []
    for (let j = 0; j < 4; j++) {
      const a = quads[i * 4 + j],
        b = quads[i * 4 + ((j + 1) % 4)],
        key = Math.min(a, b) * n + Math.max(a, b)
      let k = map.get(key)
      if (k === undefined) {
        k = edges.length / 4
        map.set(key, k)
        edges.push(a, b, mid, 0)
        degree[a]++
        degree[b]++
      } else edges[4 * k + 3] = mid
      e.push(n + q + k)
    }
    for (let j = 0; j < 4; j++) {
      const p = quads[i * 4 + j]
      faces.push(p, e[j], mid, p, mid, e[(j + 3) % 4])
      wire.push(p, e[j], e[j], mid, e[j], quads[i * 4 + ((j + 1) % 4)])
    }
  }
  const count = n + q + edges.length / 4
  function smooth(data, size) {
    const out = new Float32Array(count * size)
    for (let c = 0; c < size; c++) {
      for (let i = 0; i < n; i++) out[i * size + c] = data[i * size + c] * (1 - 2 / degree[i])
      for (let i = 0; i < q; i++) {
        const k = i * 4
        out[(n + i) * size + c] =
          0.25 *
          (data[quads[k] * size + c] +
            data[quads[k + 1] * size + c] +
            data[quads[k + 2] * size + c] +
            data[quads[k + 3] * size + c])
      }
      for (let i = 0; i < edges.length; i += 4) {
        const a = edges[i],
          b = edges[i + 1],
          u = a * size + c,
          v = b * size + c
        const fc = 0.5 * (out[edges[i + 2] * size + c] + out[edges[i + 3] * size + c])
        out[(n + q + i / 4) * size + c] = 0.25 * (data[u] + data[v] + fc * 2)
        out[u] += (data[v] + fc) / degree[a] ** 2
        out[v] += (data[u] + fc) / degree[b] ** 2
      }
    }
    return out
  }
  return { smooth, faces: new Uint16Array(faces), wire: new Uint16Array(wire), occ: smooth(ao, 1) }
}
const bell = (x, s) => Math.exp((-x * x) / (2 * s * s))
const signed = (a) => (a < 0 ? [-a, 1 + a, 0] : [0, 1 - a, a])
function blend(p) {
  const pos = new Float32Array(stride)
  const sex = p.frame / 100,
    muscle = signed((p.muscle - 50) / 50),
    mass = signed((p.mass - 50) / 50)
  for (let i = 0; i < stride; i++) pos[i] = targets[i] / 3000
  for (let k = 1; k < 18; k++) {
    const factor = ((k < 9 ? 1 - sex : sex) * muscle[Math.floor(k / 3) % 3] * mass[k % 3]) / 3000
    if (factor > 0) for (let i = 0; i < stride; i++) pos[i] += targets[stride * k + i] * factor
  }
  const pelvis = pos[3 * n + 1],
    shoulder = pos[3 * (n + 11) + 1],
    hipX = pos[3 * (n + 14)]
  const len = shoulder - pelvis
  const shoulderX = pos[(n + 11) * 3],
    shoulderZ = pos[(n + 11) * 3 + 2]
  const headY = pos[(n + 6) * 3 + 1],
    headZ = pos[(n + 6) * 3 + 2]
  function warp(i, arm, leg, head) {
    const k = i * 3,
      x = pos[k],
      y = pos[k + 1],
      t = (y - pelvis) / len
    const side = Math.sign(x),
      torso = 1 - arm - leg - head
    const chest = bell(t - 0.78, 0.19) * torso,
      waist = bell(t - 0.34, 0.17) * torso,
      hips = bell(t, 0.22) * torso
    const dx = p.shoulders * 0.01
    pos[k] =
      x *
        (1 +
          0.01 * (p.chest * chest + p.waist * waist + p.hips * hips) +
          dx * bell(t - 0.98, 0.14) * torso) +
      side * (arm * dx * shoulderX + leg * hipX * p.hips * 0.01)
    pos[k + 2] *= 1 + 0.009 * (p.chest * chest + p.waist * waist + p.hips * hips)
    const armOffset = arm * p.arms * 0.01,
      headOffset = head * p.headSize * 0.01
    pos[k] += armOffset * (x - side * shoulderX) + x * headOffset
    pos[k + 1] += armOffset * (y - shoulder) + headOffset * (y - headY)
    pos[k + 2] += armOffset * (pos[k + 2] - shoulderZ) + headOffset * (pos[k + 2] - headZ)
    pos[k + 1] += p.legs * 0.01 * clamp(y - pelvis, -len * 1.8, 0)
  }
  for (let i = 0; i < n; i++) {
    let a = 0,
      l = 0,
      h = 0
    for (let j = i * 4; j < i * 4 + 4; j++) {
      const b = bones[j],
        w = weights[j] / 255
      if (b === 3) h += w
      if (b >= 4) (b - 4) % 6 < 3 ? (a += w) : (l += w)
    }
    warp(i, a, l, h)
  }
  const J = {}
  joints.forEach((name, i) => {
    warp(
      i + n,
      +/shoulder|elbow|hand/.test(name),
      +/leg|knee|ankle|foot/.test(name),
      +/head|eye|jaw/.test(name),
    )
    J[name] = new V().fromArray(pos, (n + i) * 3)
  })
  let lo = Infinity,
    hi = -Infinity
  for (let i = 1; i < n * 3; i += 3) {
    lo = Math.min(lo, pos[i])
    hi = Math.max(hi, pos[i])
  }
  return { pos, J, scale: (p.height * 0.01) / (hi - lo) }
}
const rot = (x, y, z) => new Q().setFromEuler(new Euler(x * rad, y * rad, z * rad, 'YXZ'))
const between = (a, b) => new Q().setFromUnitVectors(a.clone().normalize(), b.clone().normalize())
function pivot(point, rotation, parent) {
  const m = new M().makeRotationFromQuaternion(rotation)
  m.setPosition(point.clone().sub(point.clone().applyMatrix4(m)))
  return parent ? m.premultiply(parent) : m
}
function skeleton(J, p) {
  const matrices = [new M()],
    root = J.pelvis
  const twist = p.twist + (p.motion || 0) * 0.25
  matrices[1] = pivot(root, rot(p.lean * 0.45, twist * 0.45, p.tilt * 0.45))
  matrices[2] = pivot(J['spine-3'], rot(p.lean * 0.55, twist * 0.55, p.tilt * 0.55), matrices[1])
  matrices[3] = pivot(J.neck, rot(p.nod, p.turn, 0), matrices[2])
  for (const s of [1, -1]) {
    const key = s === 1 ? 'l' : 'r',
      b = s === 1 ? 4 : 10
    const joint = (name) => J[key + '-' + name]
    const [A, B, C, D, E, F] = ['shoulder', 'elbow', 'hand', 'upper-leg', 'knee', 'ankle'].map(joint)
    const diff = (a, b) => b.clone().sub(a)
    function chain(k, a, b, c, u, v, base) {
      const q1 = between(diff(a, b), u)
      const m = (matrices[k] = pivot(a, q1, base))
      const q2 = between(diff(b, c), v.clone().applyQuaternion(q1.clone().invert()))
      matrices[k + 1] = pivot(b, q2, m)
      return q1.multiply(q2)
    }
    function down(out, forward) {
      return new V(0, -1, 0).applyEuler(new Euler(-forward * rad, 0, s * out * rad, 'ZXY'))
    }
    const limb = p.fit?.[key]
    const swing = p.motion * s
    const lift = p[key + 'Arm'],
      flex = p[key + 'Elbow']
    const arm = limb ? new V(...limb.arm) : down(lift, p[key + 'Front'] - swing * 0.75)
    const fore = limb
      ? new V(...limb.fore)
      : down(lift + clamp(14 - lift, -4, 2), p[key + 'Front'] - swing * 0.75 + flex)
    chain(b, A, B, C, arm, fore, matrices[2])
    matrices[b + 2] = pivot(C, rot(0, s * p.wrist, 0), matrices[b + 1])
    const leg = limb ? new V(...limb.leg) : down(p.stance, p[key + 'Thigh'] + swing)
    const shin = limb
      ? new V(...limb.shin)
      : down(p.stance, p[key + 'Thigh'] + swing - p[key + 'Knee'] - Math.max(0, -swing) * 0.32)
    const lq = chain(b + 3, D, E, F, leg, shin)
    matrices[b + 5] = pivot(
      F,
      lq
        .clone()
        .invert()
        .multiply(rot(Math.max(0, -swing) * 0.75, limb?.foot ?? s * 4, 0)),
      matrices[b + 4],
    )
  }
  return matrices
}
// Blend rigid transforms in dual quaternion form to keep volume around bent joints.
function dual(m) {
  const r = new Q().setFromRotationMatrix(m)
  const t = new Q(...new V().setFromMatrixPosition(m).multiplyScalar(0.5).toArray(), 0)
  return [r, t.multiply(r)]
}
export function generate(p) {
  const { pos, J, scale } = blend(p),
    mat = skeleton(J, p),
    pairs = mat.map(dual)
  const v = new V(),
    real = new Q(),
    d = new Q()
  for (let i = 0; i < n; i++) {
    real.set(0, 0, 0, 0)
    d.set(0, 0, 0, 0)
    const ref = pairs[bones[4 * i]][0]
    for (let j = 4 * i; j < 4 * i + 4 && weights[j]; j++) {
      const [r, t] = pairs[bones[j]],
        w = ref.dot(r) < 0 ? -weights[j] : weights[j]
      real.x += w * r.x
      real.y += w * r.y
      real.z += w * r.z
      real.w += w * r.w
      d.x += w * t.x
      d.y += w * t.y
      d.z += w * t.z
      d.w += w * t.w
    }
    const k = 2 / real.length()
    real.normalize()
    v.fromArray(pos, i * 3).applyQuaternion(real)
    d.multiply(real.conjugate())
    v.x += d.x * k
    v.y += d.y * k
    v.z += d.z * k
    v.multiplyScalar(scale).toArray(pos, i * 3)
  }
  const P = refine.smooth(pos, 3),
    geo = new BufferGeometry()
  let floor = Infinity,
    top = -Infinity
  for (let i = 1; i < P.length; i += 3) {
    floor = Math.min(floor, P[i])
    top = Math.max(top, P[i])
  }
  const correction = p.pose === 'Relaxed' ? (p.height * 0.01) / (top - floor) : 1
  for (let i = 0; i < P.length; i++) P[i] = (P[i] - (i % 3 === 1 ? floor : 0)) * correction
  function jointPoint(name, index) {
    const v = J[name].clone().applyMatrix4(mat[index]).multiplyScalar(scale)
    v.y -= floor
    return v.multiplyScalar(correction)
  }
  const limbNames = ['shoulder', 'elbow', 'hand', 'upper-leg', 'knee', 'ankle']
  const names = [
    'pelvis',
    'pelvis',
    'spine-3',
    'neck',
    ...limbNames.map((x) => 'l-' + x),
    ...limbNames.map((x) => 'r-' + x),
  ]
  const rig = names.map(jointPoint)
  rig[1] = jointPoint('spine-4', 1)
  geo.setAttribute('position', new BufferAttribute(P, 3))
  geo.setAttribute('occlusion', new BufferAttribute(refine.occ, 1))
  geo.setIndex(new BufferAttribute(refine.faces, 1))
  geo.computeVertexNormals()
  const eyes = ['l-eye', 'r-eye'].map((name) => {
    const center = jointPoint(name, 3)
    const source = new SphereGeometry(0.148 * scale * correction * (1 + p.headSize * 0.01), 32, 20)
    source.deleteAttribute('uv')
    const g = mergeVertices(source)
    source.dispose()
    g.translate(...center.toArray())
    g.setAttribute(
      'occlusion',
      new BufferAttribute(new Float32Array(g.attributes.position.count).fill(181), 1),
    )
    return g
  })
  const lines = new BufferGeometry()
  lines.setAttribute('position', geo.attributes.position)
  lines.setIndex(new BufferAttribute(refine.wire, 1))
  return { geo, eyes, lines, rig }
}

// Subdivide the skin weights with the same stencil as the positions, then
// retain the four strongest influences per vertex for portable glTF playback.
export function skinAttributes(count) {
  const data = new Float32Array(n * 16)
  for (let i = 0; i < n; i++)
    for (let k = i * 4; k < i * 4 + 4; k++) data[i * 16 + bones[k]] += weights[k]
  const smooth = refine.smooth(data, 16)
  const indices = new Uint16Array(count * 4),
    factors = new Float32Array(count * 4)
  const ids = Array.from({ length: 16 }, (_, i) => i)
  for (let i = 0; i < count; i++) {
    if (i * 16 >= smooth.length) {
      indices[i * 4] = 3
      factors[i * 4] = 1
      continue
    }
    ids.sort((a, b) => smooth[i * 16 + b] - smooth[i * 16 + a])
    let sum = 0
    for (let j = 0; j < 4; j++) {
      indices[i * 4 + j] = smooth[i * 16 + ids[j]] > 0 ? ids[j] : 0
      sum += factors[i * 4 + j] = smooth[i * 16 + ids[j]]
    }
    for (let j = 0; j < 4; j++) factors[i * 4 + j] /= sum
  }
  return { skinIndex: new BufferAttribute(indices, 4), skinWeight: new BufferAttribute(factors, 4) }
}
