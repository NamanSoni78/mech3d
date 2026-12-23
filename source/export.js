import * as T from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js'
import { STLExporter } from 'three/addons/exporters/STLExporter.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { skinAttributes } from './geometry.js'
import { colors } from './view.js'
import { CLOTH_FABRICS } from './cloth.js'

export async function save(format, group, p, rigged = false) {
  const model = new T.Group()
  model.name = 'Mech3D'

  const skinHex =
    p.customSkinHex && /^#[0-9a-fA-F]{6}$/.test(p.customSkinHex)
      ? p.customSkinHex
      : (colors[p.color] ?? colors[2])
  const skinMat = new T.MeshStandardMaterial({
    color: skinHex,
    roughness: 0.94 - (p.gloss ?? 16) * 0.0055,
    metalness: 0,
  })
  const hairMat = new T.MeshStandardMaterial({
    color: p.hairColor || '#2e2019',
    roughness: 0.62 - (p.hairShine ?? 48) * 0.003,
    metalness: 0.05,
  })
  const createdMats = [skinMat, hairMat]

  const mc = group.userData.meshCount ?? 3
  let eyeEndCount = 0
  let pelvicEndCount = 0
  let runningCount = 0
  const rigGeos = []

  group.children.slice(0, mc).forEach((obj, i) => {
    const geometry = obj.geometry.clone()
    geometry.deleteAttribute('occlusion')
    geometry.deleteAttribute('skinTint')
    geometry.deleteAttribute('restPos')
    geometry.deleteAttribute('limbMask')
    geometry.deleteAttribute('eyeDir')
    const kind = obj.userData.kind ?? 'skin'
    const vCount = geometry.attributes.position.count

    if (kind === 'skin' || kind === 'eye' || kind === 'hair') {
      if (i < 3) eyeEndCount += vCount
      if (kind === 'skin') pelvicEndCount = runningCount + vCount
      runningCount += vCount
      const rigGeo = geometry.clone()
      rigGeo.deleteAttribute('uv')
      rigGeos.push(rigGeo)
    }

    let mat = skinMat
    if (kind === 'hair') mat = hairMat
    else if (kind === 'eye') {
      const em = new T.MeshStandardMaterial({ color: '#eceae6', roughness: 0.12, metalness: 0.0 })
      createdMats.push(em)
      mat = em
    } else if (kind === 'cloth') {
      const fab = CLOTH_FABRICS[p.clothFabric ?? 'Cotton'] ?? CLOTH_FABRICS.Cotton
      const cm = new T.MeshStandardMaterial({
        color: obj.userData.hasClothTex ? '#ffffff' : (obj.userData.clothColor || '#2a3342'),
        map: obj.userData.hasClothTex ? group.userData.clothTex : null,
        roughness: fab.roughness,
        metalness: fab.metalness,
        side: T.DoubleSide,
      })
      createdMats.push(cm)
      mat = cm
    }

    const part = new T.Mesh(geometry, mat)
    part.name = obj.name || 'Part_' + i
    model.add(part)
  })

  let data
  if (format === 'GLB') {
    const target = rigged ? bindRig(rigGeos, skinMat, group.userData.rig, eyeEndCount, pelvicEndCount) : model
    data = await new GLTFExporter().parseAsync(target, { binary: true })
    if (rigged) {
      target.geometry.dispose()
      target.skeleton.dispose()
    }
  }
  if (format === 'OBJ') data = new OBJExporter().parse(model)
  if (format === 'STL') {
    model.rotation.x = Math.PI / 2
    model.scale.setScalar(1000)
    model.updateMatrixWorld(true)
    data = new STLExporter().parse(model, { binary: true })
  }
  if (format === 'JSON') data = JSON.stringify({ studio: 'Mech3D Body 3', body: p }, null, 2)

  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }))
  a.download = (rigged ? 'Mech3D-rigged.' : 'Mech3D-body.') + format.toLowerCase()
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  model.children.forEach((o) => o.geometry.dispose())
  rigGeos.forEach((g) => g.dispose())
  createdMats.forEach((m) => m.dispose())
}

function bindRig(rigGeos, mat, points, eyeEndCount, pelvicEndCount) {
  const geo = mergeGeometries(rigGeos)
  const attrs = skinAttributes(geo.attributes.position.count, eyeEndCount, pelvicEndCount)
  for (const [key, attr] of Object.entries(attrs)) geo.setAttribute(key, attr)
  const model = new T.SkinnedMesh(geo, mat)
  model.name = 'Mech3D'
  const parents = [-1, 0, 1, 2, 2, 4, 5, 0, 7, 8, 2, 10, 11, 0, 13, 14]
  const names = [
    'Hips',
    'Spine',
    'Chest',
    'Head',
    'LeftArm',
    'LeftForeArm',
    'LeftHand',
    'LeftUpLeg',
    'LeftLeg',
    'LeftFoot',
    'RightArm',
    'RightForeArm',
    'RightHand',
    'RightUpLeg',
    'RightLeg',
    'RightFoot',
  ]
  const bones = names.map((name) => {
    const b = new T.Bone()
    b.name = name
    return b
  })
  bones.forEach((bone, i) => {
    const parent = parents[i]
    bone.position.copy(points[i])
    if (parent < 0) model.add(bone)
    else {
      bone.position.sub(points[parent])
      bones[parent].add(bone)
    }
  })
  model.updateMatrixWorld(true)
  model.bind(new T.Skeleton(bones))
  return model
}
