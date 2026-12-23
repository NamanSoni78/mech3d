import * as T from 'three'
import { generate, clamp } from './geometry.js'
import { CLOTH_FABRICS } from './cloth.js'

const pi = Math.PI

// 12 realistic human skin tones (Fitzpatrick I-VI) + 4 studio sculpt clays
export const colors = [
  '#f2dfd3', // 0: Porcelain Ivory
  '#edd0bd', // 1: Fair Rose
  '#e4be9f', // 2: Warm Peach
  '#d8ac89', // 3: Sunlit Sand
  '#cca07a', // 4: Golden Olive
  '#be8d66', // 5: Honey Tan
  '#ad7952', // 6: Warm Caramel
  '#966341', // 7: Rich Bronze
  '#7c4f35', // 8: Deep Chestnut
  '#613c29', // 9: Warm Espresso
  '#482c20', // 10: Deep Ebony
  '#d8d6d2', // 11: Studio Clay (Light)
  '#9aa3ad', // 12: Sculptor Gray
  '#636e7c', // 13: Graphite Clay
  '#b0cfbf', // 14: Jade Clay
  '#7bb4d4', // 15: Glacier Clay
]

export const colorNames = [
  'Porcelain Ivory',
  'Fair Rose',
  'Warm Peach',
  'Sunlit Sand',
  'Golden Olive',
  'Honey Tan',
  'Warm Caramel',
  'Rich Bronze',
  'Deep Chestnut',
  'Warm Espresso',
  'Deep Ebony',
  'Studio Clay',
  'Sculptor Gray',
  'Graphite',
  'Jade Clay',
  'Glacier Clay',
]

// Subsurface wrap weight per swatch (realistic skin gets rich warm SSS; clays stay crisp matte)
const sssWeights = [0.38, 0.42, 0.44, 0.44, 0.42, 0.42, 0.40, 0.38, 0.36, 0.34, 0.30, 0.08, 0.06, 0.05, 0.08, 0.08]

const surface = new T.ShaderMaterial({
  uniforms: {
    tint: { value: new T.Vector3() },
    gloss: { value: 0.2 },
    sss: { value: 0.4 },
    keyDir: { value: new T.Vector3(-0.62, 0.91, 0.68).normalize() },
    contrast: { value: 1.0 },
  },
  vertexShader: `
  attribute float occlusion;
  attribute vec3 skinTint;
  varying float light;
  varying vec3 vTint;
  varying vec3 n,v;
  void main(){
    light=occlusion/255.;
    vTint=skinTint;
    n=normalMatrix*normal;
    vec4 point=modelViewMatrix*vec4(position,1.);
    v=-point.xyz;
    gl_Position=projectionMatrix*point;
  }`,
  fragmentShader: `
  varying float light;
  varying vec3 vTint;
  varying vec3 n,v;
  uniform vec3 tint;
  uniform float gloss;
  uniform float sss;
  uniform vec3 keyDir;
  uniform float contrast;
  void main(){
    vec3 N=normalize(n), V=normalize(v);
    vec3 L=normalize(keyDir);
    float NdotL=dot(N,L);
    float key=max(0.,NdotL);
    // Warm subsurface wrap in terminator for lifelike anatomical form
    float wrap=max(0.,(NdotL+0.36)/1.36);
    float sssBand=smoothstep(0.,0.56,wrap)*(1.-smoothstep(0.24,0.95,key))*sss;
    float fill=max(0.,dot(N,normalize(vec3(.72,.18,.38))));
    float rim=pow(1.-max(0.,dot(V,N)),3.0);
    float kick=max(0.,dot(N,normalize(vec3(.68,.48,-.55))));
    float spec=pow(max(0.,dot(N,normalize(L+V))),18.+gloss*72.);
    vec3 amb=vec3(.27,.286,.31)*(1.18-0.18*contrast);
    vec3 diffuse=amb+vec3(.70,.685,.655)*key*contrast+vec3(.20,.225,.26)*fill*(1.15-0.15*contrast)+.075*N.y;
    vec3 sssTint=vec3(.90,.33,.20)*sssBand*0.35;
    vec3 baseCol=tint*vTint;
    vec3 c=baseCol*(diffuse+sssTint)+vec3(.96,.98,1.)*(spec*(.028+gloss*.28)+.34*kick*kick+rim*.10);
    float aoPow=mix(1.55,2.05,clamp(contrast-0.7,0.,1.));
    c*=.10+.90*pow(clamp(light,0.,1.),aoPow);
    gl_FragColor=vec4(c,1.);
  }`,
})

const hairMaterial = new T.ShaderMaterial({
  uniforms: {
    hairColor: { value: new T.Vector3(0.18, 0.13, 0.10) },
    shine: { value: 0.45 },
    keyDir: { value: new T.Vector3(-0.62, 0.91, 0.68).normalize() },
    contrast: { value: 1.0 },
  },
  vertexShader: `
  attribute float occlusion;
  varying float light;
  varying vec2 vUv;
  varying vec3 n,v;
  void main(){
    light=occlusion/255.;
    vUv=uv;
    n=normalMatrix*normal;
    vec4 point=modelViewMatrix*vec4(position,1.);
    v=-point.xyz;
    gl_Position=projectionMatrix*point;
  }`,
  fragmentShader: `
  varying float light;
  varying vec2 vUv;
  varying vec3 n,v;
  uniform vec3 hairColor;
  uniform float shine;
  uniform vec3 keyDir;
  uniform float contrast;
  void main(){
    vec3 N=normalize(n), V=normalize(v), L=normalize(keyDir);
    float key=max(0.,dot(N,L));
    float fill=max(0.,dot(N,normalize(vec3(.72,.18,.38))));
    float rim=pow(1.-max(0.,dot(V,N)),2.8);
    // Subtle multi-strand anisotropic specular band along hair flow
    float strandVar=0.88+0.12*sin(vUv.x*38.0+vUv.y*6.0);
    vec3 H=normalize(L+V);
    float spec=pow(max(0.,dot(N,H)),28.+shine*52.)*shine*0.52;
    vec3 diff=vec3(.24,.25,.28)+vec3(.74,.72,.70)*key*contrast+vec3(.20,.22,.25)*fill;
    vec3 c=hairColor*strandVar*diff+mix(hairColor,vec3(1.),0.65)*spec+vec3(.88,.92,1.)*rim*0.14;
    c*=.18+.82*pow(clamp(light,0.,1.),1.55);
    gl_FragColor=vec4(c,1.);
  }`,
})

function createClothShaderMaterial(hexColor, fabricName, mapTexture = null) {
  const fab = CLOTH_FABRICS[fabricName] ?? CLOTH_FABRICS.Cotton
  const col = new T.Color(hexColor || '#2a3342').convertLinearToSRGB()
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: {
      clothColor: { value: new T.Vector3(col.r, col.g, col.b) },
      roughness: { value: fab.roughness },
      sheen: { value: fab.sheen },
      hasMap: { value: mapTexture ? 1.0 : 0.0 },
      map: { value: mapTexture },
      keyDir: { value: surface.uniforms.keyDir.value },
      contrast: { value: surface.uniforms.contrast.value },
    },
    vertexShader: `
    varying vec2 vUv;
    varying vec3 n,v;
    void main(){
      vUv=uv;
      n=normalMatrix*normal;
      vec4 point=modelViewMatrix*vec4(position,1.);
      v=-point.xyz;
      gl_Position=projectionMatrix*point;
    }`,
    fragmentShader: `
    varying vec2 vUv;
    varying vec3 n,v;
    uniform vec3 clothColor;
    uniform float roughness;
    uniform float sheen;
    uniform float hasMap;
    uniform sampler2D map;
    uniform vec3 keyDir;
    uniform float contrast;
    void main(){
      vec3 N=normalize(gl_FrontFacing ? n : -n);
      vec3 V=normalize(v), L=normalize(keyDir);
      float key=max(0.,dot(N,L));
      float fill=max(0.,dot(N,normalize(vec3(.72,.18,.38))));
      float rim=pow(1.-max(0.,dot(V,N)),2.6);
      float spec=pow(max(0.,dot(N,normalize(L+V))),mix(64.,10.,roughness))*(1.-roughness)*0.45;
      // Subtle woven fabric micro-grain
      float weave=0.96+0.04*sin(vUv.x*260.)*sin(vUv.y*260.);
      vec3 albedo=hasMap > 0.5 ? texture2D(map, vUv).rgb : clothColor*weave;
      vec3 diff=vec3(.28,.29,.31)+vec3(.72,.70,.68)*key*contrast+vec3(.22,.24,.27)*fill+.06*N.y;
      vec3 c=albedo*diff+vec3(.96,.98,1.)*(spec+rim*sheen*0.32);
      gl_FragColor=vec4(c,1.);
    }`,
  })
}

function tint(p) {
  let colorHex = colors[clamp(p.color ?? 2, 0, colors.length - 1)]
  let sssVal = sssWeights[clamp(p.color ?? 2, 0, colors.length - 1)] ?? 0.38
  if (p.customSkinHex && /^#[0-9a-fA-F]{6}$/.test(p.customSkinHex)) {
    colorHex = p.customSkinHex
    sssVal = 0.40
  }
  const color = new T.Color(colorHex).convertLinearToSRGB()
  surface.uniforms.tint.value.set(color.r, color.g, color.b)
  surface.uniforms.gloss.value = (p.gloss ?? 16) / 100
  surface.uniforms.sss.value = sssVal

  const hc = new T.Color(p.hairColor || '#2e2019').convertLinearToSRGB()
  hairMaterial.uniforms.hairColor.value.set(hc.r, hc.g, hc.b)
  hairMaterial.uniforms.shine.value = (p.hairShine ?? 48) / 100

  const lighting = p.lighting ?? 'Studio'
  if (lighting === 'Sculptor') {
    surface.uniforms.keyDir.value.set(-0.88, 0.58, 0.34).normalize()
    surface.uniforms.contrast.value = 1.26
  } else if (lighting === 'Anatomy') {
    surface.uniforms.keyDir.value.set(0.75, 0.85, 0.42).normalize()
    surface.uniforms.contrast.value = 1.16
  } else {
    surface.uniforms.keyDir.value.set(-0.62, 0.91, 0.68).normalize()
    surface.uniforms.contrast.value = 1.0
  }
  hairMaterial.uniforms.keyDir.value.copy(surface.uniforms.keyDir.value)
  hairMaterial.uniforms.contrast.value = surface.uniforms.contrast.value
}

const floorMaterial = new T.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  uniforms: {
    footL: { value: new T.Vector3() },
    footR: { value: new T.Vector3() },
    grid: { value: 1 },
    ring: { value: 1 },
  },
  vertexShader: `varying vec2 p;
 void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader: `
 varying vec2 p;uniform float grid,ring;
 uniform vec3 footL,footR;
 float contact(vec3 foot){
   vec2 d=(p-vec2(foot.x,-foot.z-.049))*vec2(10.,5.4);
   return exp(-dot(d,d))*exp(-max(0.,foot.y-.08)*13.);
 }
 float line(float d,float w){return 1.-smoothstep(0.,w,abs(d));}
 float squareGrid(vec2 p){
   vec2 dist=abs(fract(p-.5)-.5)/fwidth(p);
   return 1.-min(1.,min(dist.x,dist.y));
 }
 void main(){
   float r=length(p);
   float fade=1.-smoothstep(.38,2.55,r);
   float a=(squareGrid(p*5.)*.22+squareGrid(p)*.15)*fade*grid;
   vec3 c=vec3(.36,.41,.46);
   float sh=exp(-dot(p*vec2(2.45,4.9),p*vec2(2.45,4.9)))*.9;
   sh=max(sh,max(contact(footL),contact(footR))*.99);
   c=mix(c,vec3(.012,.018,.025),sh);
   a=max(a,sh*.85);
   float w=max(.001,fwidth(r));
   float mark=line(r-.61,w*1.12)*.68;
   float angle=atan(p.y,p.x)*57.29578;
   float ticks=abs(mod(angle+2.5,5.)-2.5);
   float end=mod(angle+2.5,45.)<5.?.645:.626;
   mark+=line(ticks,.35)*smoothstep(.61,.615,r)*(1.-smoothstep(end,end+w,r))*.72;
   mark*=ring;
   gl_FragColor=vec4(mix(c,vec3(.37,.83,.72),min(1.,mark*2.)),max(a,mark));
 }`,
})

function body(p, clothImageData = null) {
  const { geo, eyes, pelvicGeo, hairGeo, clothMeshes, lines, rig } = generate(p, clothImageData),
    group = new T.Group()
  group.userData.rig = rig
  group.userData.parts = []

  // Skin meshes (Body, Eye_L, Eye_R, optional Pelvic_Anatomy)
  const skinList = [
    { name: 'Body', geo },
    { name: 'Eye_L', geo: eyes[0] },
    { name: 'Eye_R', geo: eyes[1] },
  ]
  if (pelvicGeo) skinList.push({ name: 'Pelvic_Anatomy', geo: pelvicGeo })

  for (const item of skinList) {
    const m = new T.Mesh(item.geo, surface)
    m.name = item.name
    m.userData.kind = 'skin'
    group.add(m)
    group.userData.parts.push(m)
  }

  // Optional 3D Hair mesh
  if (hairGeo) {
    const hm = new T.Mesh(hairGeo, hairMaterial)
    hm.name = 'Hair'
    hm.userData.kind = 'hair'
    group.add(hm)
    group.userData.parts.push(hm)
  }

  // Optional 3D Clothing meshes (with optional Image-to-Cloth CanvasTexture!)
  let clothTex = null
  if (clothImageData?.atlasCanvas && clothMeshes.length) {
    clothTex = new T.CanvasTexture(clothImageData.atlasCanvas)
    clothTex.colorSpace = T.SRGBColorSpace
    clothTex.needsUpdate = true
    group.userData.clothTex = clothTex
  }
  for (const cm of clothMeshes) {
    const mat = createClothShaderMaterial(cm.color, p.clothFabric ?? 'Cotton', cm.useTexture ? clothTex : null)
    const mesh = new T.Mesh(cm.geo, mat)
    mesh.name = cm.name
    mesh.userData.kind = 'cloth'
    mesh.userData.clothColor = cm.color
    mesh.userData.clothMat = mat
    mesh.userData.hasClothTex = !!(cm.useTexture && clothTex)
    group.add(mesh)
    group.userData.parts.push(mesh)
  }

  group.userData.meshCount = group.userData.parts.length
  group.userData.hasPelvic = !!pelvicGeo
  group.userData.hasHair = !!hairGeo
  group.userData.clothCount = clothMeshes.length

  const wire = new T.LineSegments(
    lines,
    new T.LineBasicMaterial({ color: 0x12232c, transparent: true, opacity: 0.45 }),
  )
  wire.visible = false
  group.add(wire)
  return group
}

function discard(group) {
  if (!group) return
  if (group.userData.clothTex) group.userData.clothTex.dispose()
  group.children.forEach((o) => {
    o.geometry.dispose()
    if (o.isLineSegments) o.material.dispose()
    else if (o.userData.clothMat) o.userData.clothMat.dispose()
  })
}

export function viewport(host) {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  const canvas = renderer.domElement
  host.prepend(canvas)
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(22, 1, 0.01, 100),
    ortho = new T.OrthographicCamera()
  const floor = new T.Mesh(new T.PlaneGeometry(10, 10), floorMaterial)
  floor.rotation.x = -pi / 2
  floor.position.y = -0.003
  scene.add(floor)
  let group,
    params,
    activeClothImage = null,
    cam = camera,
    shade = 'Solid',
    mode = 'orbit',
    spin = false,
    prev = 0
  let yaw = 0.32,
    pitch = 0.095,
    zoom = 1,
    panX = 0,
    panY = 0
  const ruler = document.querySelector('#ruler'),
    axis = document.querySelector('#axis')

  function draw() {
    if (!group || !host.clientWidth) return
    const W = host.clientWidth,
      H = host.clientHeight,
      aspect = W / H
    const h = (params.height ?? 175) * 0.01,
      bounds = group.userData.bounds
    const span = Math.max(
      h,
      bounds.max.y,
      (bounds.max.x * 1.92) / aspect,
      (-bounds.min.x * 1.92) / aspect,
    )
    const size = (span * (W < 640 ? 1.28 : 1.32)) / zoom
    const dist = size / (2 * Math.tan((11 * pi) / 180))
    if (cam === ortho) {
      cam.left = (-size * aspect) / 2
      cam.right = -cam.left
      cam.top = size / 2
      cam.bottom = -cam.top
    } else cam.aspect = aspect
    const target = new T.Vector3(
      -panX * size * Math.cos(yaw),
      bounds.max.y * 0.5 + panY * size,
      panX * size * Math.sin(yaw),
    )
    cam.position.setFromSphericalCoords(dist, pi / 2 - pitch, yaw).add(target)
    cam.lookAt(target)
    cam.setViewOffset(W, H, 0, H * 0.045, W, H)
    cam.updateProjectionMatrix()
    renderer.render(scene, cam)
    const top = new T.Vector3(0, h, 0).project(cam),
      bot = new T.Vector3(0, 0, 0).project(cam)
    ruler.style.top = ((1 - top.y) * H) / 2 + 'px'
    ruler.style.height = Math.max(0, ((top.y - bot.y) * H) / 2) + 'px'
    ruler.style.left =
      ((1 + bot.x) * W) / 2 -
      Math.min(W * 0.36, Math.max(H * 0.286, (bounds.max.x / size) * H + 50)) +
      'px'
    ruler.querySelector('span').textContent = (params.height ?? 175) + ' cm'
    const inv = cam.quaternion.clone().invert()
    const axes = ['X', 'Y', 'Z']
      .flatMap((c, i) =>
        [-1, 1].map((s) => {
          const dir = new T.Vector3().setComponent(i, s).applyQuaternion(inv)
          return {
            x: 40 + dir.x * 28,
            y: 40 - dir.y * 28,
            z: dir.z,
            c,
            s,
            col: ['#ed8185', '#7bd8ab', '#78adff'][i],
          }
        }),
      )
      .sort((a, b) => a.z - b.z)
    axis.innerHTML = axes
      .map(
        ({ x, y, c, s, col }) =>
          `<g opacity="${s > 0 ? 1 : 0.46}"><path d="M40 40L${x} ${y}" stroke="${col}" stroke-width="1.6"/><circle cx="${x}" cy="${y}" r="${s > 0 ? 8 : 3}" fill="${col}"/>${s > 0 ? '<text x="' + x + '" y="' + (y + 3.2) + '" text-anchor="middle">' + c + '</text>' : ''}</g>`,
      )
      .join('')
  }

  function resize() {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(host.clientWidth, host.clientHeight, false)
    draw()
  }
  new ResizeObserver(resize).observe(host)

  function update(p, clothImg = activeClothImage) {
    params = p
    activeClothImage = clothImg
    if (group) {
      scene.remove(group)
      discard(group)
    }
    group = body(p, activeClothImage)
    scene.add(group)
    floorMaterial.uniforms.footL.value.copy(group.userData.rig[9])
    floorMaterial.uniforms.footR.value.copy(group.userData.rig[15])
    group.userData.bounds = new T.Box3().setFromObject(group)
    shading(shade)
    const mc = group.userData.meshCount
    document.querySelector('#stats').textContent =
      group.children
        .slice(0, mc)
        .reduce((n, a) => n + a.geometry.index.count / 3, 0)
        .toLocaleString('en-US') + ' triangles'
  }

  function shading(s) {
    shade = s
    tint(params)
    const mc = group.userData.meshCount
    const wireObj = group.children[mc]
    wireObj.visible = s === 'Wireframe'
    surface.polygonOffset = wireObj.visible
    surface.polygonOffsetFactor = 1
    surface.polygonOffsetUnits = 1
    group.children.slice(0, mc).forEach((o) => {
      if (s === 'Normals') o.material = normal
      else if (o.userData.kind === 'hair') o.material = hairMaterial
      else if (o.userData.kind === 'cloth') o.material = o.userData.clothMat
      else o.material = surface
    })
    draw()
  }

  const normal = new T.MeshNormalMaterial()
  function thumbnail(p) {
    const obj = body({ ...p, clothTop: 'None', clothBottom: 'None' }, null),
      box = new T.Box3().setFromObject(obj),
      h = box.max.y
    const c = new T.OrthographicCamera(-0.204 * h, 0.204 * h, 0.166 * h, -0.166 * h, 0.01, 10)
    c.position.set(0.58, h * 0.855, 4)
    c.lookAt(0, h * 0.855, 0)
    tint({ ...p, color: 11, customSkinHex: '', lighting: 'Studio' })
    renderer.setSize(180, 145, false)
    renderer.render(obj, c)
    const url = canvas.toDataURL()
    discard(obj)
    return url
  }

  function setZoom(v) {
    zoom = clamp(v, 0.38, 7)
    draw()
  }
  function setSpin(on) {
    if (on === spin) return
    spin = on
    document.querySelector('#spin').classList.toggle('on', on)
    if (spin) {
      prev = performance.now()
      requestAnimationFrame(tick)
    }
  }
  function tick(t) {
    if (!spin) return
    yaw += (t - prev) * 0.00047
    prev = t
    draw()
    requestAnimationFrame(tick)
  }
  function view(s) {
    if (s === 'Orthographic' || s === 'Perspective') cam = s === 'Perspective' ? camera : ortho
    else {
      setSpin(false)
      zoom = 1
      panX = panY = 0
      yaw = { Front: 0, Left: -pi / 2, Right: pi / 2, Back: pi, Top: 0 }[s] ?? 0.32
      pitch = s === 'Top' ? pi * 0.499 : s === 'Home' ? 0.095 : 0
    }
    draw()
  }
  const points = new Map()
  canvas.oncontextmenu = (e) => e.preventDefault()
  canvas.onpointerdown = (e) => {
    setSpin(false)
    canvas.setPointerCapture(e.pointerId)
    points.set(e.pointerId, e)
  }
  canvas.onpointermove = (e) => {
    const last = points.get(e.pointerId)
    if (!last) return
    const dx = e.clientX - last.clientX,
      dy = e.clientY - last.clientY
    points.set(e.pointerId, e)
    if (points.size === 2) {
      const [a, b] = [...points.values()],
        other = a.pointerId === e.pointerId ? b : a
      const before = Math.hypot(last.clientX - other.clientX, last.clientY - other.clientY)
      const now = Math.hypot(e.clientX - other.clientX, e.clientY - other.clientY)
      if (before) setZoom((zoom * now) / before)
      return
    }
    if (mode === 'pan' || e.shiftKey || e.buttons === 2 || e.buttons === 4) {
      panX = clamp(panX + dx / host.clientHeight, -0.6, 0.6)
      panY = clamp(panY + dy / host.clientHeight, -0.6, 0.6)
    } else {
      yaw -= dx * 0.009
      pitch = clamp(pitch + dy * 0.009, -pi * 0.46, pi * 0.49)
    }
    draw()
  }
  canvas.onpointerup = canvas.onpointercancel = (e) => points.delete(e.pointerId)
  canvas.onwheel = (e) => {
    e.preventDefault()
    setZoom(zoom * Math.exp(-e.deltaY * 0.0014))
  }
  function tool(name) {
    if (name === 'orbit' || name === 'pan') mode = name
    if (name === 'plus') setZoom(zoom * 1.2)
    if (name === 'minus') setZoom(zoom / 1.2)
    if (name === 'focus') view('Home')
    if (name === 'grid') floorMaterial.uniforms.grid.value = 1 - floorMaterial.uniforms.grid.value
    if (name === 'measure') {
      floorMaterial.uniforms.ring.value = 1 - floorMaterial.uniforms.ring.value
      ruler.hidden = !floorMaterial.uniforms.ring.value
    }
    if (name === 'spin') setSpin(!spin)
    draw()
  }
  return {
    update,
    shading,
    view,
    tool,
    thumbnail,
    resize,
    setClothImage: (imgData) => {
      activeClothImage = imgData
      if (params) update(params, imgData)
    },
    getClothImage: () => activeClothImage,
    setCamera: ({ yaw: y, pitch: pt, zoom: z, panX: px, panY: py } = {}) => {
      setSpin(false)
      if (y !== undefined) yaw = y
      if (pt !== undefined) pitch = pt
      if (z !== undefined) zoom = clamp(z, 0.38, 7)
      if (px !== undefined) panX = px
      if (py !== undefined) panY = py
      draw()
    },
    stop: () => setSpin(false),
    group: () => group,
  }
}
