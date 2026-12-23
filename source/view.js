import * as T from 'three'
import { generate, clamp } from './geometry.js'
const pi = Math.PI
export const colors = [
  '#d7d9d6', // Porcelain Clay
  '#e6c8b2', // Fair Skin
  '#d5b092', // Sandstone / Warm Peach
  '#c49773', // Olive Tan
  '#a87556', // Terracotta / Bronze
  '#7b503f', // Deep Umber
  '#636e7c', // Graphite Clay
  '#b0cfbf', // Jade Clay
  '#7bb4d4', // Glacier Clay
  '#c4acdd', // Lilac Clay
]
export const colorNames = [
  'Porcelain',
  'Fair Skin',
  'Warm Peach',
  'Olive Tan',
  'Bronze',
  'Deep Umber',
  'Graphite',
  'Jade',
  'Glacier',
  'Lilac',
]
// Subsurface wrap weight per swatch (skin tones get warm subtle SSS wrap; neutral clays stay clean museum clay)
const sssWeights = [0.08, 0.36, 0.42, 0.40, 0.38, 0.34, 0.05, 0.08, 0.08, 0.08]

const surface = new T.ShaderMaterial({
  uniforms: {
    tint: { value: new T.Vector3() },
    gloss: { value: 0.2 },
    sss: { value: 0.1 },
    keyDir: { value: new T.Vector3(-0.62, 0.91, 0.68).normalize() },
    contrast: { value: 1.0 },
  },
  vertexShader: `
  attribute float occlusion;
  varying float light;
  varying vec3 n,v;
  void main(){
    light=occlusion/255.;
    n=normalMatrix*normal;
    vec4 point=modelViewMatrix*vec4(position,1.);
    v=-point.xyz;
    gl_Position=projectionMatrix*point;
  }`,
  fragmentShader: `
  varying float light;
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
    float wrap=max(0.,(NdotL+0.35)/1.35);
    float sssBand=smoothstep(0.,0.55,wrap)*(1.-smoothstep(0.25,0.95,key))*sss;
    float fill=max(0.,dot(N,normalize(vec3(.72,.18,.38))));
    float rim=pow(1.-max(0.,dot(V,N)),3.0);
    float kick=max(0.,dot(N,normalize(vec3(.68,.48,-.55))));
    float spec=pow(max(0.,dot(N,normalize(L+V))),18.+gloss*72.);
    vec3 amb=vec3(.27,.286,.31)*(1.18-0.18*contrast);
    vec3 diffuse=amb+vec3(.70,.685,.655)*key*contrast+vec3(.20,.225,.26)*fill*(1.15-0.15*contrast)+.075*N.y;
    vec3 sssTint=vec3(.88,.34,.22)*sssBand*0.32;
    vec3 c=tint*(diffuse+sssTint)+vec3(.96,.98,1.)*(spec*(.028+gloss*.28)+.36*kick*kick+rim*.11);
    float aoPow=mix(1.55,2.05,clamp(contrast-0.7,0.,1.));
    c*=.10+.90*pow(clamp(light,0.,1.),aoPow);
    gl_FragColor=vec4(c,1.);
  }`,
})

function tint(p) {
  const idx = clamp(p.color ?? 0, 0, colors.length - 1)
  const color = new T.Color(colors[idx]).convertLinearToSRGB()
  surface.uniforms.tint.value.set(color.r, color.g, color.b)
  surface.uniforms.gloss.value = (p.gloss ?? 12) / 100
  surface.uniforms.sss.value = sssWeights[idx] ?? 0.1
  const lighting = p.lighting ?? 'Studio'
  if (lighting === 'Sculptor') {
    surface.uniforms.keyDir.value.set(-0.88, 0.58, 0.34).normalize()
    surface.uniforms.contrast.value = 1.28
  } else if (lighting === 'Anatomy') {
    surface.uniforms.keyDir.value.set(0.75, 0.85, 0.42).normalize()
    surface.uniforms.contrast.value = 1.18
  } else {
    surface.uniforms.keyDir.value.set(-0.62, 0.91, 0.68).normalize()
    surface.uniforms.contrast.value = 1.0
  }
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

function body(p) {
  const { geo, eyes, pelvicGeo, lines, rig } = generate(p),
    group = new T.Group()
  group.userData.rig = rig
  const meshGeos = [geo, ...eyes]
  if (pelvicGeo) meshGeos.push(pelvicGeo)
  group.userData.meshCount = meshGeos.length
  group.userData.hasPelvic = !!pelvicGeo
  for (const g of meshGeos) group.add(new T.Mesh(g, surface))
  const wire = new T.LineSegments(
    lines,
    new T.LineBasicMaterial({ color: 0x12232c, transparent: true, opacity: 0.45 }),
  )
  wire.visible = false
  group.add(wire)
  return group
}

function discard(group) {
  group?.children.forEach((o) => {
    o.geometry.dispose()
    if (o.isLineSegments) o.material.dispose()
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
  function update(p) {
    params = p
    if (group) {
      scene.remove(group)
      discard(group)
    }
    group = body(p)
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
    if (s === 'Normals') group.children.slice(0, mc).forEach((o) => (o.material = normal))
    else group.children.slice(0, mc).forEach((o) => (o.material = surface))
    draw()
  }
  const normal = new T.MeshNormalMaterial()
  function thumbnail(p) {
    const obj = body(p),
      box = new T.Box3().setFromObject(obj),
      h = box.max.y
    const c = new T.OrthographicCamera(-0.204 * h, 0.204 * h, 0.166 * h, -0.166 * h, 0.01, 10)
    c.position.set(0.58, h * 0.855, 4)
    c.lookAt(0, h * 0.855, 0)
    tint({ ...p, color: 0, lighting: 'Studio' })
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
      const other = [...points.values()].find((k) => k !== e)
      const d = (p) => Math.hypot(other.clientX - p.clientX, other.clientY - p.clientY)
      setZoom((zoom * d(e)) / Math.max(1, d(last)))
    } else if (mode === 'pan' || e.shiftKey || e.buttons === 2) {
      panX += dx / host.clientHeight
      panY += dy / host.clientHeight
    } else {
      yaw -= dx * 0.009
      pitch = clamp(pitch + dy * 0.009, -1.54, 1.54)
    }
    draw()
  }
  canvas.onlostpointercapture = (e) => points.delete(e.pointerId)
  canvas.onwheel = (e) => {
    e.preventDefault()
    setZoom(zoom * Math.exp(-clamp(e.deltaY, -120, 120) * 0.0018))
  }
  canvas.ondblclick = () => view('Home')
  return {
    thumbnail,
    resize,
    update,
    shading,
    view,
    setCamera(opts = {}) {
      if (opts.yaw !== undefined) yaw = opts.yaw
      if (opts.pitch !== undefined) pitch = opts.pitch
      if (opts.zoom !== undefined) zoom = opts.zoom
      if (opts.panX !== undefined) panX = opts.panX
      if (opts.panY !== undefined) panY = opts.panY
      draw()
    },
    group: () => group,
    tool(id) {
      if (id === 'orbit' || id === 'pan') {
        mode = id
        canvas.style.cursor = mode === 'pan' ? 'move' : 'grab'
      }
      if (id === 'spin') setSpin(!spin)
      if (id === 'plus' || id === 'minus') setZoom(zoom * (id === 'plus' ? 1.19 : 1 / 1.19))
      if (id === 'focus') view('Home')
      if (id === 'grid') {
        floorMaterial.uniforms.grid.value = 1 - floorMaterial.uniforms.grid.value
        floorMaterial.uniforms.ring.value = floorMaterial.uniforms.grid.value
      }
      if (id === 'measure') ruler.hidden = !ruler.hidden
      draw()
    },
    stop: () => setSpin(false),
  }
}
