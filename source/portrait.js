import {FaceLandmarker} from '@mediapipe/tasks-vision'
import {bytes, unpack, clamp} from './geometry.js'

let engine
async function load() {
  const files=await Promise.all(['loader','wasm'].map(unpack))
  const urls=files.map((f,i)=>URL.createObjectURL(new Blob([f],{type:i?'application/wasm':'text/javascript'})))
  try {
    return await FaceLandmarker.createFromOptions({wasmLoaderPath:urls[0],wasmBinaryPath:urls[1]}, {
      baseOptions:{modelAssetBuffer:bytes('faceModel'),delegate:'CPU'},runningMode:'IMAGE',
      numFaces:1,outputFaceBlendshapes:true,minFaceDetectionConfidence:.45})
  } finally { urls.forEach(u=>URL.revokeObjectURL(u)) }
}
const round=(n,a=-25,b=25)=>Math.round(clamp(n,a,b))
const hex=rgb=>'#'+rgb.map(v=>round(v,0,255).toString(16).padStart(2,'0')).join('')
function sample(c,x,y,r) {
  r=Math.max(1,Math.round(r))
  const a=c.getContext('2d').getImageData(Math.round(x)-r,Math.round(y)-r,r*2+1,r*2+1).data
  const rgb=[[],[],[]]
  for(let i=0;i<a.length;i+=4) if(a[i+3]>120) rgb.forEach((s,j)=>s.push(a[i+j]))
  return rgb.map(s=>s.sort((a,b)=>a-b)[s.length>>1]??0)
}
export async function portrait(file,pose) {
  const img=pose?file:await createImageBitmap(file)
  const c=document.createElement('canvas')
  let x=0,y=0,w=img.width,h=img.height
  if(pose){
    w=h=pose.length*.78
    x=pose.points[0].x-w*.5; y=pose.points[0].y-h*.55
  }
  const scale=Math.min(4,1100/Math.max(w,h))
  c.width=Math.max(1,w*scale);c.height=Math.max(1,h*scale)
  c.getContext('2d',{willReadFrequently:true}).drawImage(img,x,y,w,h,0,0,c.width,c.height)
  if(!pose) img.close()
  engine??=load().catch(e=>{engine=null;throw e})
  const result=(await engine).detect(c), dots=result.faceLandmarks[0]
  if(!dots) return null
  const pt=dots.map(p=>[p.x*c.width,p.y*c.height])
  const d=(i,j)=>Math.hypot(pt[i][0]-pt[j][0],pt[i][1]-pt[j][1])
  const width=d(234,454), eye=d(33,263),ratio=(i,j)=>d(i,j)/width
  if(width/scale<42||Math.abs(d(1,234)-d(1,454))>.24*width||eye<.46*width) return null
  const avg=(ids,r)=>ids.map(i=>sample(c,...pt[i],width*r)).reduce((s,v)=>s.map((x,k)=>x+v[k]/ids.length),[0,0,0])
  // Trim highlights, localized shadows and small occlusions in the portrait.
  const patches=[50,280,101,330,151,117,346].map(i=>sample(c,...pt[i],width*.027))
  const skin=[0,1,2].map(k=>patches.map(rgb=>rgb[k]).sort((a,b)=>a-b).slice(2,5).reduce((a,b)=>a+b)/3)
  const values={facePreset:'Photo',jawWidth:round((ratio(172,397)-.76)*175),
    cheekbones:round((.74-ratio(136,365))*120),chinShape:round((ratio(17,152)-.21)*195),
    noseSize:round((ratio(98,327)-.25)*300),noseLength:round((d(168,2)/eye-.48)*140,-20,20),
    mouthWidth:round((ratio(61,291)-.37)*160,-20,20),lipFullness:round(((d(0,13)+d(14,17))/width-.112)*300,-20,35),
    eyeSize:round(((d(159,145)+d(386,374))/width-.14)*160,-8,25),
    browHeight:round(((d(105,159)+d(334,386))/width-.19)*145,-20,20),
    faceLength:round((ratio(10,152)-1.28)*68,-20,20),customSkinHex:hex(skin),lipColor:hex(avg([0,17],.008))}
  if(width/scale>170&&pt[473]) {
    const iris=[469,471,474,476].map((i,k)=>sample(c,...pt[i].map((v,j)=>.67*v+.33*pt[k<2?468:473][j]),1))
    values.eyeColor=hex(iris.reduce((s,v)=>s.map((x,k)=>x+v[k]/4),[0,0,0]))
  }
  const scores=Object.fromEntries(result.faceBlendshapes[0].categories.map(s=>[s.categoryName,s.score]))
  const pair=k=>((scores[k+'Left']||0)+(scores[k+'Right']||0))/2
  const expression={expressionPreset:'Photo',exprSmile:round(62*pair('mouthSmile')-40*pair('mouthFrown'),-40,100),
    exprMouthOpen:round(scores.jawOpen*110,0,100),exprBrowRaise:round(66*scores.browInnerUp-46*pair('browDown'),-50,100),
    exprEyeSquint:round(26*pair('eyeSquint')+52*pair('eyeBlink'),0,100),exprPucker:round(80*scores.mouthPucker,0,100),exprSmirk:0,exprBrowTilt:0}
  return {values,expression,label:`${dots.length} landmarks · ${Math.round(width/scale)} px face`}
}

// Heuristics, not semantic segmentation. Sample inside the limbs, away from edges.
export function outfit(c,{points:P,length:L,S,H,good},mask) {
  const mix=(a,b,t)=>[a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t]
  const sw=(a,b,t,r=.045)=>sample(c,...mix(a,b,t),L*r)
  const average=(a,b)=>a.map((x,i)=>(x+b[i])/2)
  const dist=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]))
  const top=average(sw(S,H,.31,.1),sw(S,H,.53,.1))
  const limbs=(i,t)=>average(sw(P[i],P[i+2],t),sw(P[i+1],P[i+3],t))
  const bottom=limbs(23,.26),shin=limbs(25,.52),fore=limbs(13,.52)
  const long=good(15)&&good(16)&&dist(fore,top)<62
  const shorts=dist(shin,bottom)>88&&dist(limbs(23,.78),shin)<64
  const gap=[.65,.87,1.1].filter(t=>mask(...mix(P[23],P[24],.5).map((x,i)=>i?x+t*L*.8:x))<.4).length
  const skirt=!gap&&dist(sw(H,P[25].clone().lerp(P[26],.5),.72),bottom)<50&&Math.abs(P[27].x-P[28].x)>.48*L
  return {clothTop:long?'Long Sleeve':'T-Shirt',clothBottom:skirt?'Midi Skirt':shorts?'Shorts':'Jeans',
    clothTopColor:hex(top),clothBottomColor:hex(bottom)}
}
