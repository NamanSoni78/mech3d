import * as T from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js'
import { STLExporter } from 'three/addons/exporters/STLExporter.js'
import { colors } from './view.js'
export async function save(format, group, p, rigged = false) {
  const model = new T.Group()
  model.name = 'Mech3D'
  const material = new T.MeshStandardMaterial({
    color: colors[p.color],
    roughness: 0.96 - p.gloss * 0.006,
    metalness: 0,
  })
  group.children.slice(0, 3).forEach((obj, i) => {
    const geometry = obj.geometry.clone()
    geometry.deleteAttribute('occlusion')
    const part = new T.Mesh(geometry, material)
    part.name = ['Body', 'Eye_L', 'Eye_R'][i]
    model.add(part)
  })
  let data
  if (format === 'GLB') {
    const target = rigged ? bindRig(model, group.userData.rig) : model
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
  if (format === 'JSON') data = JSON.stringify({ studio: 'Mech3D Body 1', body: p }, null, 2)
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }))
  a.download = (rigged ? 'Mech3D-rigged.' : 'Mech3D-body.') + format.toLowerCase()
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  model.children.forEach((o) => o.geometry.dispose())
  material.dispose()
}

import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { skinAttributes } from './geometry.js'
function bindRig(parts, points) {
  const geo = mergeGeometries(parts.children.map((o) => o.geometry))
  const attrs = skinAttributes(geo.attributes.position.count)
  for (const [key, attr] of Object.entries(attrs)) geo.setAttribute(key, attr)
  const model = new T.SkinnedMesh(geo, parts.children[0].material)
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
