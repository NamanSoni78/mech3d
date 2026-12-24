import * as T from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js'
import { STLExporter } from 'three/addons/exporters/STLExporter.js'
import { skinAttributes } from './geometry.js'
import { colors } from './view.js'
import { CLOTH_FABRICS } from './cloth.js'

// Bake broad albedo cues, not viewport illumination, into portable linear
// vertex colors. Keep the garment atlas as the material's base color map.
// No unwrapped body atlas: interpolate roughness as a scalar UV into a
// linear ramp. Standard glTF importers can use it without custom shaders.
function roughnessRamp(){
  const bytes=new Uint8Array(256*2*4)
  for(let i=0;i<512;i++)bytes.set([255,i%256,0,255],4*i)
  const tex=new T.DataTexture(bytes,256,2)
  tex.minFilter=tex.magFilter=T.LinearFilter
  tex.needsUpdate=true
  return tex
}
function bakeFace(g,attrs,p,base,mat){
  const f=attrs.faceReference, tint=attrs.skinTint
  const lip=new T.Color(p.lipColor||base).convertLinearToSRGB()
  if(!p.lipColor)lip.multiply(new T.Color(.82,.44,.44))
  const brow=new T.Color(p.hairColor||'#36251b').convertLinearToSRGB().multiplyScalar(.56)
  const skin=new T.Color(base).convertLinearToSRGB(),c=new T.Color(),mouth=new T.Color(.17,.035,.04)
  const colors=new Float32Array(f.count*3),uv=new Float32Array(f.count*2)
  const natural=p.customSkinHex||p.color<11||p.color>=16
  const warm=natural?(p.undertone??0)/100:0,flush=natural?(p.skinFlush??48)/48:0
  const variation=natural?(p.mottle??38)/100:0
  const bell=(v,s)=>Math.exp(-.5*(v/s)**2),step=T.MathUtils.smoothstep
  for(let i=0;i<f.count;i++){
    const x=Math.abs(f.getX(i)),y=f.getY(i),z=f.getZ(i)
    c.fromBufferAttribute(tint,i).multiply(skin)
    const patch=Math.sin(f.getX(i)*16+Math.sin(9*y))*Math.cos(y*19+z*11)
    let rough=mat.roughness+.056*variation*patch
    c.r*=1+.085*warm+.035*variation*patch
    c.g*=1-.025*Math.abs(warm)+.047*variation*patch
    c.b*=1-.15*warm+.054*variation*patch
    if(y>-1.13&&y<.5&&x<.71){
      const front=step(z,-.28,.054),u=T.MathUtils.clamp((x-.087)/.405,0,1)
      const cheek=front*bell(x-.34,.16)*bell(y+.21,.15)
      const nose=front*bell(x,.095)*bell(y+.31,.085)
      const blush=flush*(cheek*.8+nose*.65)
      c.r*=1+.065*blush;c.g*=1-.048*blush;c.b*=1-.052*blush
      rough-=front*(.105*bell(x,.20)*bell(y-.24,.16)+.14*bell(x,.115)*bell(y+.22,.18)+.135*bell(y+.616,.06)*bell(x,.19))
      const arch=.15+.044*Math.sin(u*3.08)-.019*u*u
      c.lerp(brow,front*.85*bell(y-arch,.031)*step(u,0,.09)*(1-step(u,.72,1)))
      const lid=Math.hypot((x-.284)/.148,(y+.006)/.053)
      c.multiplyScalar(1-front*.5*bell(lid-.96,.26)*step(y,-.025,.028))
      c.lerp(lip,.86*front*bell(y+.616,.067)*(1-step(x,.115,.225)))
      c.lerp(mouth,step(f.getW(i),.14,.89))
    }
    uv[i*2]=T.MathUtils.clamp(rough,.24,.96);uv[i*2+1]=.5
    c.setRGB(Math.min(1,c.r),Math.min(1,c.g),Math.min(1,c.b)).convertSRGBToLinear().toArray(colors,i*3)
  }
  g.setAttribute('color',new T.BufferAttribute(colors,3))
  if(natural){
    g.setAttribute('uv',new T.BufferAttribute(uv,2))
    mat.roughness=1
    mat.roughnessMap=mat.metalnessMap=roughnessRamp()
    mat.name='Skin • regional roughness'
  }
}
function bakeTrim(g,detail,p,kind){
  const colors=new Float32Array(detail.count*3),trim=(p.clothTrim??45)/100
  for(let i=0;i<detail.count;i++){
    const edge=detail.getX(i),mid=Math.abs(detail.getY(i)),height=detail.getZ(i)
    const zip=kind==='Cloth_Top'&&p.clothTop==='Jacket'&&height>=0&&mid<.048
    const v=(1-.60*trim*(1-T.MathUtils.smoothstep(edge,.046,.115)))*(zip?.42:1)
    colors.fill(v,i*3,i*3+3)
  }
  g.setAttribute('color',new T.BufferAttribute(colors,3))
}

export async function save(format, group, p, rigged = false) {
  const model = new T.Group()
  model.name = 'Mech3D'

  const skinHex =
    p.customSkinHex && /^#[0-9a-fA-F]{6}$/.test(p.customSkinHex)
      ? p.customSkinHex
      : (colors[p.color] ?? colors[2])
  const skinMat = new T.MeshStandardMaterial({
    color: skinHex,
    roughness: p.customSkinHex||p.color<11||p.color>=16 ? .61-(p.gloss??16)*.00235 : .86,
    metalness: 0,
  })
  const hairMat = new T.MeshStandardMaterial({
    color: p.hairColor || '#2e2019',
    roughness: 0.62 - (p.hairShine ?? 48) * 0.003,
    metalness: 0.05,
  })
  const createdMats = [skinMat, hairMat]

  const mc = group.userData.meshCount ?? 3
  group.children.slice(0, mc).forEach((obj, i) => {
    const geometry = obj.geometry.clone()
    geometry.deleteAttribute('occlusion')
    geometry.deleteAttribute('skinTint')
    geometry.deleteAttribute('restPos')
    geometry.deleteAttribute('limbMask')
    geometry.deleteAttribute('eyeDir')
    geometry.deleteAttribute('faceReference')
    const kind = obj.userData.kind ?? 'skin'
    const vCount = geometry.attributes.position.count

    geometry.deleteAttribute('tailoring')
    geometry.deleteAttribute('strandFlow')
    let mat = skinMat
    if(kind==='skin'&&obj.name==='Body'&&format==='GLB'){
      mat=skinMat.clone();mat.color.set(0xffffff);mat.vertexColors=true;createdMats.push(mat)
      bakeFace(geometry,obj.geometry.attributes,p,skinHex,mat)
    }
    else if (kind === 'hair') mat = hairMat
    else if (kind === 'teeth') {
      mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.32 })
      createdMats.push(mat)
    }
    else if (kind === 'eye') {
      // Bake the eye shader's local iris coordinates into static vertex
      // colors. Gaze survives export because eyeDir precedes head rotation.
      const dirs = obj.geometry.attributes.eyeDir
      const eyeColors = new Float32Array(vCount * 3)
      const iris = new T.Color(p.eyeColor || '#7a5c38')
      const sclera = new T.Color('#e4dfda')
      const pupil = new T.Color('#090912')
      const color = new T.Color()
      for (let j = 0; j < vCount; j++) {
        const x = dirs.getX(j), y = dirs.getY(j)
        const r = dirs.getZ(j) > 0 ? Math.hypot(x, y) * 0.88 : 1
        const fibers = 0.89 + 0.11 * Math.sin(Math.atan2(y,x)*28 + r*14)
        color.copy(iris).multiplyScalar(fibers * (1-0.78*T.MathUtils.smoothstep(r,0.27,0.36)))
        color.lerp(pupil,1-T.MathUtils.smoothstep(r,0.11,0.16))
        color.lerp(sclera,T.MathUtils.smoothstep(r,0.34,0.39))
        color.toArray(eyeColors,j*3)
      }
      geometry.setAttribute('color', new T.BufferAttribute(eyeColors,3))
      const em = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.17, metalness: 0.0 })
      createdMats.push(em)
      mat = em
    } else if (kind === 'cloth') {
      const fab = CLOTH_FABRICS[p.clothFabric ?? 'Cotton'] ?? CLOTH_FABRICS.Cotton
      if(format==='GLB')bakeTrim(geometry,obj.geometry.attributes.tailoring,p,obj.name)
      const cm = new T.MeshStandardMaterial({
        vertexColors:format==='GLB',
        color: obj.userData.hasClothTex ? '#ffffff' : (obj.userData.clothColor || '#2a3342'),
        map: obj.userData.hasClothTex ? group.userData.clothTex : null,
        roughness: fab.roughness,
        metalness: fab.metalness,
        side: T.DoubleSide,
      })
      createdMats.push(cm)
      mat = cm
    }

    const part = rigged ? new T.SkinnedMesh(geometry, mat) : new T.Mesh(geometry, mat)
    part.userData.kind = kind
    part.name = obj.name || 'Part_' + i
    model.add(part)
  })

  let data
  if (format === 'GLB') {
    const skeleton = rigged ? bindRig(model, group.userData.rig) : null
    try {
      data = await new GLTFExporter().parseAsync(model, { binary: true })
    } finally {
      skeleton?.dispose()
      createdMats.forEach(m=>m.roughnessMap?.dispose())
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
  model.children.forEach((o) => o.geometry?.dispose())
  createdMats.forEach((m) => m.dispose())
}

// Transfer weights in the exported pose. A spatial grid keeps this bounded
// for high resolution panels. Blending the four nearest body samples also
// gives duplicate seam vertices identical influences.
function garmentWeights(base, geometry) {
  const pos = base.attributes.position, garment = geometry.attributes.position
  const {skinIndex,skinWeight} = base.attributes
  const cells = new Map(), cell = x => Math.floor(x * 25)
  const key = (x,y,z) => x * 65536 + y * 256 + z
  for(let i=0;i<pos.count;i++){
    const id=key(cell(pos.getX(i)),cell(pos.getY(i)),cell(pos.getZ(i)))
    if(!cells.has(id)) cells.set(id,[])
    cells.get(id).push(i)
  }
  const indices = new Uint16Array(garment.count*4), weights = new Float32Array(garment.count*4)
  const dist = new Float64Array(4), ids = new Int32Array(4), mix = new Float64Array(16)
  for(let i=0;i<garment.count;i++){
    const x=garment.getX(i),y=garment.getY(i),z=garment.getZ(i)
    const cx=cell(x),cy=cell(y),cz=cell(z)
    dist.fill(Infinity)
    mix.fill(0)
    for(let r=1;r<=6;r++){
      for(let a=-r;a<=r;a++) for(let b=-r;b<=r;b++) for(let c=-r;c<=r;c++){
        if(r>1 && Math.max(Math.abs(a),Math.abs(b),Math.abs(c))<r) continue
        const bucket=cells.get(key(cx+a,cy+b,cz+c))
        if(!bucket) continue
        for(const j of bucket){
          const d=(x-pos.getX(j))**2+(y-pos.getY(j))**2+(z-pos.getZ(j))**2
          if(d>=dist[3]) continue
          let k=3
          while(k>0 && dist[k-1]>d){
            dist[k]=dist[k-1];ids[k]=ids[k-1];k--
          }
          dist[k]=d;ids[k]=j
        }
      }
      if(dist[3]<(r/25)**2) break
    }
    for(let k=0;k<4;k++) for(let h=0;h<4;h++){
      const j=ids[k]*4+h
      mix[skinIndex.array[j]]+=skinWeight.array[j]/(dist[k]+1e-7)
    }
    let sum=0
    for(let k=0;k<4;k++){
      const bone=mix.indexOf(Math.max(...mix))
      indices[4*i+k]=bone
      sum+=weights[4*i+k]=mix[bone]
      mix[bone]=0
    }
    if(!sum) weights[4*i]=1
    else for(let k=0;k<4;k++) weights[4*i+k]/=sum
  }
  geometry.setAttribute('skinIndex',new T.BufferAttribute(indices,4))
  geometry.setAttribute('skinWeight',new T.BufferAttribute(weights,4))
}

function bindRig(model, points) {
  const parts = model.children.slice()
  const base = parts[0].geometry
  for (const [k,attr] of Object.entries(skinAttributes(base.attributes.position.count))) base.setAttribute(k,attr)
  for(const part of parts.slice(1)){
    const g=part.geometry
    if(part.userData.kind==='cloth') {
      garmentWeights(base,g)
      continue
    }
    const n=g.attributes.position.count
    const ids=new Uint16Array(n*4),w=new Float32Array(n*4)
    for(let i=0;i<n;i++){
      ids[i*4]=part.userData.kind==='skin'?0:3
      w[i*4]=1
    }
    g.setAttribute('skinIndex',new T.BufferAttribute(ids,4))
    g.setAttribute('skinWeight',new T.BufferAttribute(w,4))
  }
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
  const skeleton=new T.Skeleton(bones)
  for(const part of parts) part.bind(skeleton)
  return skeleton
}
