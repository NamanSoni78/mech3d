import * as T from 'three'
import { generate, clamp } from './geometry.js'
import { CLOTH_FABRICS } from './cloth.js'

const pi = Math.PI

// 12 realistic human skin tones (Fitzpatrick I-VI) + 4 studio sculpt clays
export const colors = [
  '#f3dfd3', // 0: Porcelain Ivory
  '#edd0bd', // 1: Fair Rose
  '#e4bd9e', // 2: Warm Peach
  '#d7ab88', // 3: Sunlit Sand
  '#cba079', // 4: Golden Olive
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
  '#7bb4d4',
  '#f0c4b4', '#dba589', '#b87961', '#965e4e',
  '#805344', '#633f36', '#502f26', '#36231f', // 15: Glacier Clay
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
  'Rose beige', 'Apricot', 'Terracotta', 'Mahogany', 'Umber', 'Cocoa', 'Walnut', 'Deep neutral',
]

export const EYE_COLORS = [
  { name: 'Warm Hazel', hex: '#7a5c38' },
  { name: 'Deep Brown', hex: '#3d2415' },
  { name: 'Ocean Blue', hex: '#3a729c' },
  { name: 'Emerald', hex: '#3b7a57' },
  { name: 'Steel Gray', hex: '#6e7e8c' },
  { name: 'Amber Gold', hex: '#a6742e' },
]

const sssWeights = [0.42, 0.46, 0.48, 0.48, 0.46, 0.46, 0.44, 0.42, 0.40, 0.38, 0.34, 0.06, 0.05, 0.04, 0.06, 0.06]

// AAA 4K-Feel Procedural PBR Skin Shader (Micro-pores, dual-lobe specular, SSS, per-pixel brows/lips/areola/pelvic/tan-line)
const surface = new T.ShaderMaterial({
  uniforms: {
    lipTint: {value:new T.Vector4()},
    tint: { value: new T.Vector3() },
    gloss: { value: 0.22 },
    sss: { value: 0.45 },
    isSkin: { value: 1.0 },
    skinDetail: { value: 0.78 },
    flush: { value: .48 },
    complexion: { value: new T.Vector3() },
    keyDir: { value: new T.Vector3(-0.48, 0.54, 0.84).normalize() },
    contrast: { value: 1.0 },
    uEyePos: { value: new T.Vector3(0.284, 6.677, 1.098) },
    uPelvisPos: { value: new T.Vector3(0, 0.066, 0.234) },
    uTorsoLen: { value: 4.37 },
    uNipPos: { value: new T.Vector2(0.96, 0.75) },
    uFemWeight: { value: 0.0 },
    uFullAnatomy: { value: 0.0 },
    uAreolaScale: { value: 1.0 },
    uNippleDetail: { value: 0.55 },
    uHairColor: { value: new T.Vector3(0.16, 0.11, 0.08) },
    uTanMode: { value: 0 }, // 0=off, 1=Sun-Kissed, 2=Swimwear, 3=Tank Top, 4=Crop & Shorts
    uTanParams: { value: new T.Vector3(0.55, 0.55, 0.18) }, // intensity, softness, warmth
    uPelvicParams: { value: new T.Vector4(0.75, 0.65, 0.50, 0.70) }, // detail, labiaOuter, labiaInner, cleftDepth
  },
  vertexShader: `
  attribute vec4 faceReference;
  attribute float occlusion;
  attribute vec3 skinTint;
  attribute vec3 restPos;
  attribute vec2 limbMask; // x = armMask, y = legMask
  varying float light;
  varying vec3 vTint;
  varying vec3 vRest;
  varying vec2 vLimb;
  varying vec4 vFace;
  varying vec3 n,v;
  void main(){
    light=occlusion/255.;
    vTint=skinTint;
    vRest=restPos;
    vLimb=limbMask;
    vFace=faceReference;
    n=normalMatrix*normal;
    vec4 point=modelViewMatrix*vec4(position,1.);
    v=-point.xyz;
    gl_Position=projectionMatrix*point;
  }`,
  fragmentShader: `
  varying float light;
  varying vec3 vTint;
  varying vec3 vRest;
  varying vec2 vLimb;
  varying vec4 vFace;
  varying vec3 n,v;
  uniform vec4 lipTint;
  uniform vec3 tint;
  uniform float gloss;
  uniform float sss;
  uniform float isSkin;
  uniform float skinDetail,flush;
  uniform vec3 complexion;
  uniform vec3 keyDir;
  uniform float contrast;
  uniform vec3 uEyePos;
  uniform vec3 uPelvisPos;
  uniform float uTorsoLen;
  uniform vec2 uNipPos;
  uniform float uFemWeight;
  uniform float uFullAnatomy;
  uniform float uAreolaScale;
  uniform float uNippleDetail;
  uniform vec3 uHairColor;
  uniform int uTanMode;
  uniform vec3 uTanParams;
  uniform vec4 uPelvicParams;

  float hash3(vec3 p){
    p=fract(p*vec3(443.897,441.423,437.195));
    p+=dot(p,p.yzx+19.19);
    return fract((p.x+p.y)*p.z);
  }
  vec4 noise3d(vec3 p){
    vec3 i=floor(p), f=fract(p);
    vec3 u=f*f*(3.-2.*f);
    vec3 du=6.*f*(1.-f);
    float a=hash3(i+vec3(0,0,0)), b=hash3(i+vec3(1,0,0));
    float c=hash3(i+vec3(0,1,0)), d=hash3(i+vec3(1,1,0));
    float e=hash3(i+vec3(0,0,1)), f1=hash3(i+vec3(1,0,1));
    float g=hash3(i+vec3(0,1,1)), h=hash3(i+vec3(1,1,1));
    float k0=a, k1=b-a, k2=c-a, k3=e-a;
    float k4=a-b-c+d, k5=a-c-e+g, k6=a-b-e+f1, k7=-a+b+c-d+e-f1-g+h;
    float val=k0+k1*u.x+k2*u.y+k3*u.z+k4*u.x*u.y+k5*u.y*u.z+k6*u.z*u.x+k7*u.x*u.y*u.z;
    vec3 grad=du*vec3(
      k1+k4*u.y+k6*u.z+k7*u.y*u.z,
      k2+k5*u.z+k4*u.x+k7*u.z*u.x,
      k3+k6*u.x+k5*u.y+k7*u.x*u.y
    );
    return vec4(val, grad);
  }
  float noise3(vec3 p){ return noise3d(p).x; }
  float bell(float x, float s){ return exp(-(x*x)/(2.*s*s)); }

  float ggxD(float NdotH, float r){
    float a=r*r;
    float a2=a*a;
    float d=NdotH*NdotH*(a2-1.0)+1.0;
    return a2/(3.14159265*d*d+1e-5);
  }
  vec3 aces(vec3 x){
    return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0);
  }

  void main(){
    vec3 N=normalize(n), V=normalize(v), L=normalize(keyDir);
    float ax=abs(vRest.x);
    float t=(vRest.y-uPelvisPos.y)/max(1.0,uTorsoLen);
    float front=smoothstep(-0.08,0.48,vRest.z-uPelvisPos.z);
    float back=smoothstep(0.08,-0.48,vRest.z-uPelvisPos.z);
    float isBody=clamp(1.0-vLimb.x-vLimb.y,0.,1.);
    float fw=length(fwidth(vRest));

    vec3 baseCol=tint*vTint;
    vec3 macroN=N;
    float thin=0.;
    float localGloss=gloss;
    float localAO=1.0;
    float specBreak=1.0;
    vec3 microGrad=vec3(0.0);

    if(isSkin > 0.5){
      // 1. MULTI-SCALE PHOTOREALISTIC LIVING 4K DERMAL TEXTURE (Multi-channel hemoglobin/melanin/subdermal chromophores!)
      float hemo=noise3(vRest*2.6+vec3(3.1,1.7,5.2))*0.60+noise3(vRest*6.4+vec3(0.8,4.1,2.3))*0.40;
      float mela=noise3(vRest*1.8+vec3(7.4,4.2,2.9))*0.65+noise3(vRest*4.5+vec3(2.1,1.9,6.7))*0.35;
      float vein=smoothstep(0.68,0.92,noise3(vRest*5.5+vec3(1.2,8.3,4.1)))*smoothstep(0.15,0.85,uFemWeight);
      float mesoLod=(1.-smoothstep(.024,.095,fw))*skinDetail;
      float poreLod=(1.-smoothstep(.006,.028,fw))*skinDetail;
      float fineLod=(1.-smoothstep(.003,.013,fw))*skinDetail;

      vec4 mGrain=noise3d(vRest*24.0);
      vec4 p1=noise3d(vRest*86.0);
      vec4 p2=noise3d(vRest*178.0);
      float porePit=pow(clamp(1.0-p1.x*1.30,0.0,1.0),2.6);
      float microLine=abs(p2.x-0.5)*2.0;

      microGrad+=(mGrain.yzw*0.012*mesoLod + p1.yzw*0.046*poreLod + p2.yzw*0.034*fineLod);

      // Pigment stays in bind space. Fade detail as a cell becomes subpixel.
      float skinPatch=noise3(vRest*6.5);
      float freckleRaw=smoothstep(.71,.85,mGrain.x)*smoothstep(.38,.74,skinPatch);
      float bridge=bell(vRest.y-uEyePos.y+.18,.13)*front*bell(ax,.44);
      float freckleZone=complexion.x*mesoLod*clamp(bridge*1.7+bell(t-.95,.15)+.12,0.,1.)*3.2;
      baseCol*=vec3(1.+.085*complexion.y,1.-.025*abs(complexion.y),1.-.15*complexion.y);
      baseCol*=1.+complexion.z*(vec3(.16,.08,.045)*(hemo-.5)+vec3(.09,.15,.19)*(mela-.5));
      vec3 skinRich=vec3(
        0.968+0.044*hemo+0.030*mela-0.012*vein-0.018*porePit*poreLod-0.055*freckleRaw*freckleZone,
        0.954+0.016*hemo+0.042*mela-0.003*vein-0.026*porePit*poreLod-0.095*freckleRaw*freckleZone,
        0.946+0.014*hemo+0.026*mela+0.014*vein-0.030*porePit*poreLod-0.125*freckleRaw*freckleZone
      );
      baseCol*=skinRich;

      float clavFlush=bell(t-0.95,0.085)*bell(ax-0.58,0.62)*front*isBody*0.50;
      float shFlush=bell(t-0.92,0.10)*smoothstep(0.9,1.5,ax)*0.36;
      float kneeFlush=bell(vRest.y-(uPelvisPos.y-uTorsoLen*0.92),0.42)*vLimb.y*front*0.42;
      float gluteFlush=bell(t+0.08,0.18)*bell(ax-0.55,0.55)*back*isBody*0.30*uFemWeight;
      float warmFlush=clamp(clavFlush+shFlush+kneeFlush+gluteFlush,0.,1.0);
      baseCol*=vec3(1.0+0.055*warmFlush, 1.0-0.038*warmFlush, 1.0-0.048*warmFlush);

      float sebumZone=clamp(bell(t-0.95,0.12)*0.18 + vLimb.y*front*0.12, 0.0, 0.26);
      specBreak=mix(1.0, 0.78+0.42*p1.x, poreLod);
      localGloss=clamp(localGloss + sebumZone - 0.26*porePit*poreLod - 0.09*(1.0-microLine)*fineLod, 0.04, 0.82);
      localAO*=1.0 - 0.075*porePit*poreLod - 0.03*(1.0-microLine)*fineLod;

      // 2. PER-PIXEL 4K FACE DETAILS
      // Canonical landmarks travel with the surface as the face moves.
      float dyEye=vFace.y;
      float fFace=smoothstep(-0.28,0.054,vFace.z)*smoothstep(-1.1,-0.87,dyEye);
      float ear=bell(abs(vFace.x)-.71,.103)*bell(dyEye+.14,.21)*bell(vFace.z+.73,.32);
      thin=ear;
      // Patchy sebum broadens highlights independently of pigmentation.
      localGloss=clamp(localGloss+.15*(skinPatch-.5)+.10*mesoLod*(mGrain.x-.5),.02,.87);
      if(fFace > 0.05 && abs(vFace.x) < 0.72 && dyEye < 0.92){
        float ax=abs(vFace.x);
        float cheekFlush=bell(dyEye+0.21,0.15)*bell(ax-0.34,0.16)*fFace*(0.45+0.55*uFemWeight);
        float noseFlush=bell(dyEye+0.31,0.085)*bell(ax,0.095)*fFace*0.65;
        float fFlush=clamp(cheekFlush+noseFlush,0.,1.)*flush*2.1;
        float orbit=bell(ax-.29,.15)*bell(dyEye+.115,.055)*fFace;
        baseCol*=1.-vec3(.074,.088,.051)*orbit;
        thin=clamp(ear+.75*noseFlush+.42*orbit+.46*bell(dyEye+.61,.081)*bell(ax,.21)*fFace,0.,1.);
        microGrad*=1.+.37*noseFlush-.52*orbit;
        baseCol*=vec3(1.0+0.065*fFlush, 1.0-0.048*fFlush, 1.0-0.052*fFlush);
        float tZone=(bell(dyEye-0.25,0.15)*bell(ax,0.22) + bell(dyEye+0.20,0.18)*bell(ax,0.09))*fFace;
        localGloss=clamp(localGloss+tZone*0.18,0.05,0.88);

        float u=clamp((ax-0.087)/0.405,0.0,1.0);
        float browArch=0.150+0.044*sin(u*3.08)-0.019*u*u;
        float browThick=(0.025-0.006*uFemWeight)*(1.0-0.56*smoothstep(0.48,1.,u));
        float browMask=bell(dyEye-browArch,browThick)*smoothstep(0.086,0.126,ax)*(1.-smoothstep(0.77,1.,u))*fFace;
        float browHair=noise3(vec3((ax-dyEye*(0.35+u))*135.,dyEye*27.,vFace.z*28.));
        float browAlpha=clamp(browMask*(0.56+0.35*browHair),0.,0.97);
        vec3 browTone=mix(uHairColor*0.26, vec3(0.054,0.029,0.019), 0.55);
        baseCol=mix(baseCol,browTone,browAlpha);
        localGloss*=(1.-browAlpha*0.70);

        float eyeDist=length(vec2((ax-0.284)/0.148,(dyEye+0.006)/0.053));
        float lash=bell(eyeDist-0.92,0.19)*fFace*smoothstep(-0.032,0.025,dyEye);
        float lidCrease=bell(eyeDist-1.47,0.15)*fFace*smoothstep(0.018,0.051,dyEye);
        baseCol*=vec3(1.)-vec3(0.11,0.16,0.17)*bell(eyeDist-1.1,0.74)*fFace;
        baseCol=mix(baseCol,vec3(0.038,0.021,0.014),clamp(lash*(0.71+0.23*uFemWeight),0.,0.95));
        baseCol*=1.-0.27*lidCrease;

        float lipX=clamp(ax/0.215,0.,1.);
        float seam=-0.616-0.008*lipX*lipX;
        float width=1.-lipX*lipX;
        float upperArc=seam+(0.101-0.016*bell(ax,0.029))*width;
        float lowerArc=seam-0.089*width;
        float lipBody=smoothstep(lowerArc-0.014,lowerArc+0.013,dyEye)*(1.-smoothstep(upperArc-0.012,upperArc+0.014,dyEye))*(1.-smoothstep(0.89,1.,lipX))*fFace;
        if(lipBody > 0.01){
          float lipCrease=0.96+0.04*sin(vFace.x*228.0+noise3(vFace.xyz*42.0)*2.2);
          vec3 lipTone=mix(tint*vec3(0.83,0.42,0.41),vec3(0.46,0.13,0.136),0.23+0.20*uFemWeight)*lipCrease;
          lipTone=mix(lipTone,lipTint.rgb*lipCrease,lipTint.a);
          baseCol=mix(baseCol,lipTone,lipBody*0.84);
          localGloss=mix(localGloss,max(gloss,0.62),lipBody*0.88);
          microGrad+=vec3(sin(vFace.x*205.0)*0.016*poreLod*lipBody,0.0,0.0);
        }
      }

      // 3. PER-PIXEL 4K SOFT NATURAL AREOLA (100% dead-center locked to measured uNipPos!)
      if(uNippleDetail > 0.01 && t > 0.54 && t < 0.88 && front > 0.25 && isBody > 0.35){
        vec2 nd=vec2((ax-uNipPos.x)/(0.165*uAreolaScale),(t-uNipPos.y)/(0.038*uAreolaScale));
        float r=length(nd);
        if(r < 1.85){
          float edgeNoise=0.90+0.20*noise3(vRest*24.0);
          float areolaMask=smoothstep(1.22,0.58,r*edgeNoise)*front*isBody;
          float papMask=smoothstep(0.42,0.16,r)*front*isBody;
          vec3 areolaCol=baseCol*vec3(0.77,0.51,0.46);
          vec3 papCol=baseCol*vec3(0.71,0.44,0.40);
          baseCol=mix(baseCol,areolaCol,clamp(areolaMask*(0.48+0.36*uNippleDetail),0.,0.82));
          baseCol=mix(baseCol,papCol,clamp(papMask*(0.42+0.36*uNippleDetail),0.,0.80));
          vec4 mont=noise3d(vRest*52.0);
          microGrad+=mont.yzw*0.048*poreLod*areolaMask*(1.-papMask)*uNippleDetail;
          localGloss=mix(localGloss,max(gloss,0.34),areolaMask*0.40);
        }
      }

      // 4. PER-PIXEL 4K FEMALE PELVIC ANATOMY SHADING
      if(uFullAnatomy > 0.5 && uFemWeight > 0.45 && t > -0.36 && t < -0.15 && ax < 0.46 && isBody > 0.3){
        float pDet=uPelvicParams.x;
        float pOut=uPelvicParams.y;
        float pInn=uPelvicParams.z;
        float pClf=uPelvicParams.w;
        float zone=smoothstep(-0.35,-0.26,t)*smoothstep(-0.16,-0.22,t)*smoothstep(-0.45,0.45,vRest.z-uPelvisPos.z);
        if(zone > 0.02 && pDet > 0.05){
          float cleft=bell(ax,0.022)*zone*pClf*pDet;
          float innerLabia=bell(ax-0.040,0.018)*smoothstep(-0.32,-0.24,t)*smoothstep(-0.18,-0.22,t)*pInn*pDet;
          float outerCrease=bell(ax-0.185,0.030)*zone*pOut*pDet;
          localAO*=1.-clamp(cleft*0.18+outerCrease*0.07,0.,0.25);
          vec3 innerCol=baseCol*vec3(0.97,0.80,0.79);
          baseCol=mix(baseCol,innerCol,clamp((cleft*0.42+innerLabia*0.38),0.,0.48));
        }
      }

      // 5. PER-PIXEL 4K SUN-KISSED / UNDER-CLOTH TAN-LINE BODY GRADIENT
      if(uTanMode > 0 && uTanParams.x > 0.01){
        float tanInt=uTanParams.x;
        float tanSoft=uTanParams.y;
        float tanWarm=uTanParams.z;
        float edgeW=0.008+tanSoft*0.11;
        float covered=0.0;
        if(uTanMode == 1){
          float pelSoft=smoothstep(0.28,-0.10,t)*bell(ax,1.35)*(isBody+vLimb.y*0.3);
          float chestSoft=bell(t-0.68,0.18)*bell(ax,1.1)*front*isBody*0.52;
          covered=clamp(pelSoft*0.85+chestSoft,0.,1.);
        } else if(uTanMode == 2){
          float botZone=smoothstep(0.05+edgeW,0.05-edgeW,t)*smoothstep(-0.36,-0.25,t)*(1.-smoothstep(0.55,1.25,vLimb.y));
          float cutX=0.55+(t+0.28)*3.3;
          float highCut=front > 0.45 ? smoothstep(cutX+edgeW*2.8,cutX-edgeW*2.8,ax) : 1.0;
          float topZone=0.0;
          if(uFemWeight > 0.35){
            float cupT=smoothstep(0.57-edgeW,0.57+edgeW,t)*smoothstep(0.84+edgeW,0.84-edgeW,t);
            float cupX=smoothstep(0.14-edgeW*1.8,0.14+edgeW*1.8,ax)*smoothstep(1.48+edgeW*1.8,1.48-edgeW*1.8,ax);
            float strap=smoothstep(0.80,0.85,t)*smoothstep(1.03,0.99,t)*bell(ax-0.62,0.085+edgeW*0.6);
            float backBand=back*smoothstep(0.62-edgeW,0.62+edgeW,t)*smoothstep(0.72+edgeW,0.72-edgeW,t);
            topZone=clamp(max(max(front*cupT*cupX,front*strap),backBand)*isBody,0.,1.);
          }
          covered=clamp(max(botZone*highCut,topZone),0.,1.);
        } else if(uTanMode == 3){
          float torsoCov=smoothstep(1.02+edgeW,1.02-edgeW,t)*smoothstep(-0.46-edgeW,-0.46+edgeW,t)*(1.-smoothstep(0.20,0.42,vLimb.x));
          float neckScoop=front*smoothstep(0.85,0.92,t)*smoothstep(0.66,0.42,ax);
          covered=clamp(torsoCov*(1.-neckScoop),0.,1.);
        } else {
          float cropCov=smoothstep(1.02,0.98,t)*smoothstep(0.46-edgeW,0.46+edgeW,t)*(1.-smoothstep(0.26,0.48,vLimb.x));
          float shortCov=smoothstep(0.16+edgeW,0.16-edgeW,t)*smoothstep(-0.54-edgeW,-0.54+edgeW,t);
          covered=clamp(max(cropCov,shortCov),0.,1.);
        }
        float exposed=1.0-covered;
        float tanAmt=exposed*tanInt;
        float paleLift=covered*tanInt*0.16;
        baseCol*=vec3(
          1.0-tanAmt*(0.13-tanWarm*0.07)+paleLift*1.02,
          1.0-tanAmt*(0.24-tanWarm*0.02)+paleLift*1.04,
          1.0-tanAmt*(0.31+tanWarm*0.06)+paleLift*1.06
        );
      }

      // Convert rest-space detail to the posed view tangent frame.
      vec3 dx=dFdx(-v), dy=dFdy(-v);
      vec3 tx=cross(dy,N), ty=cross(N,dx);
      vec3 sx=dFdx(vRest), sy=dFdy(vRest);
      vec3 tanGrad=(tx*dot(microGrad,sx)+ty*dot(microGrad,sy)) /
        max(1e-10,length(tx)*length(sx)+length(ty)*length(sy))*1.9;
      N=normalize(N-clamp(tanGrad,-0.24,0.24));
    }

    // 6. CINEMATIC PBR SKIN LIGHTING: PER-CHANNEL PRE-INTEGRATED SSS + GGX DUAL-LOBE FRESNEL + PEACH-FUZZ + ACES
    float NdotL=dot(N,L);
    float NdotV=max(0.001,dot(N,V));
    vec3 H=normalize(L+V);
    float NdotH=max(0.,dot(N,H));
    float VdotH=max(0.,dot(V,H));

    // Approximate chromatic diffusion: red sees a smoother surface than blue.
    // Keep the full micro-normal for reflection; no screen-space history.
    vec3 scatterN=mix(vec3(NdotL),vec3(dot(macroN,L)),sss*vec3(.92,.64,.32));
    vec3 wrapW=vec3(.41,.19,.09)*sss*(.80+.88*thin);
    vec3 keyDiff=clamp((scatterN+wrapW)/(vec3(1.)+wrapW),0.,1.);
    float termGlow=smoothstep(-0.22,0.38,NdotL)*(1.0-smoothstep(0.12,0.78,NdotL))*sss;

    vec3 Lfill=normalize(vec3(0.78,0.22,0.52));
    vec3 Lkick=normalize(vec3(0.64,0.46,-0.62));
    vec3 Lkick2=normalize(vec3(-0.62,0.38,-0.68));
    vec3 Lbounce=normalize(vec3(0.08,-0.78,0.62));
    float fill=max(0.,dot(N,Lfill));
    float kick=max(0.,dot(N,Lkick));
    float kick2=max(0.,dot(N,Lkick2));
    float underBounce=max(0.,dot(N,Lbounce));
    vec3 hemiAmb=mix(vec3(0.27,0.23,0.215),vec3(0.32,0.34,0.38),N.y*0.5+0.5)*(1.12-0.14*contrast);

    float F=0.026+(1.0-0.026)*pow(1.0-VdotH,5.0);
    float roughBroad=clamp(0.64-localGloss*0.20,0.34,0.76);
    float unresolved=smoothstep(.006,.037,fw)*skinDetail*isSkin;
    float roughSharp=clamp(.362-localGloss*.176+.052*unresolved,.205,.46);
    float specKey=(ggxD(NdotH,roughBroad)*0.19 + ggxD(NdotH,roughSharp)*0.065)*F*max(0.,NdotL)*1.55*specBreak;
    vec3 Hfill=normalize(Lfill+V);
    float specFill=ggxD(max(0.,dot(N,Hfill)),roughBroad+0.12)*0.07*F*fill*specBreak;

    float fuzz=pow(max(0.,1.0-NdotV),3.6)*(0.30+0.70*keyDiff.r)*sss;

    vec3 diffuse=hemiAmb + vec3(0.93,0.89,0.84)*keyDiff*contrast + vec3(0.24,0.26,0.30)*fill*(1.10-0.12*contrast) + vec3(0.24,0.175,0.145)*underBounce*(0.55+0.45*sss);
    float transmission=thin*sss*pow(1.-min(NdotV,1.),1.5)*(.75*kick+.54*kick2);
    vec3 sssCol=vec3(.96,.40,.26)*termGlow*.19+vec3(.52,.115,.052)*transmission;
    vec3 specCol=vec3(1.0,0.975,0.95)*(specKey+specFill + (0.24*kick*kick + 0.16*kick2*kick2)*F*3.2) + mix(baseCol,vec3(1.0,0.95,0.89),0.58)*fuzz*0.28;

    float aoPow=mix(1.26,1.72,clamp(contrast-0.7,0.,1.));
    float aoFactor=(0.24+0.76*pow(clamp(light,0.,1.),aoPow))*localAO;
    vec3 aoTint=mix(vec3(aoFactor), pow(vec3(aoFactor), vec3(0.72, 0.94, 1.07)), sss*0.62);

    vec3 linCol=(baseCol*(diffuse+sssCol))*aoTint + specCol*(0.35+0.65*aoFactor);
    // Keep the swatch hue through highlight compression. Per-channel
    // filmic curves otherwise push midtone skin toward neutral grey.
    vec3 c=aces(linCol*1.10);
    if(isSkin>.5){
      vec3 lit=baseCol*pow(max((diffuse+sssCol)*aoTint,vec3(.001)),vec3(.68));
      lit+=specCol*(.48+.52*aoFactor);
      vec3 knee=max(lit-.84,vec3(0.));
      c=min(lit,vec3(.84))+knee/(1.+knee*6.25);
    }
    float luma=dot(c,vec3(0.2126,0.7152,0.0722));
    c=clamp(mix(vec3(luma),c,1.0 - 0.045*isSkin),0.0,1.0);
    // Direct light cannot reach the back of the mouth.
    float interior=smoothstep(0.14,0.89,vFace.w);
    vec3 cavity=mix(vec3(0.052,0.012,0.021),vec3(0.235,0.058,0.064),smoothstep(0.06,0.28,vFace.z));
    gl_FragColor=vec4(mix(c,cavity,interior),1.);
  }`,
})

// AAA Procedural Eye Shader (Sclera + Fibrous Iris + Limbal Ring + Crisp Pupil + Wet Corneal Catchlight)
const eyeMaterial = new T.ShaderMaterial({
  uniforms: {
    irisColor: { value: new T.Vector3(0.45, 0.34, 0.20) },
    keyDir: { value: new T.Vector3(-0.48, 0.54, 0.84).normalize() },
  },
  vertexShader: `
  attribute vec3 eyeDir;
  varying vec3 vLocal;
  varying vec3 n,v;
  void main(){
    vLocal=normalize(eyeDir);
    n=normalMatrix*normal;
    vec4 point=modelViewMatrix*vec4(position,1.);
    v=-point.xyz;
    gl_Position=projectionMatrix*point;
  }`,
  fragmentShader: `
  varying vec3 vLocal;
  varying vec3 n,v;
  uniform vec3 irisColor;
  uniform vec3 keyDir;
  void main(){
    vec3 N=normalize(n), V=normalize(v), L=normalize(keyDir);
    // Forward direction on eye sphere is +Z in local space
    float r=length(normalize(vLocal).xy)*0.88;
    float fwd=smoothstep(-0.1,0.4,vLocal.z);
    float ang=atan(vLocal.y,vLocal.x);
    float fibers=0.78+0.22*sin(ang*28.0+r*14.0)+0.12*cos(ang*52.0-r*8.0);
    // Sclera (realistic warm ivory with subtle corner vascular AO)
    float cornerAO=smoothstep(0.66,0.34,r);
    vec3 col=mix(vec3(0.73,0.68,0.65),vec3(0.88,0.86,0.83),cornerAO);
    // Iris with dark outer limbal ring, fibrous stroma, & warm golden inner collarette
    float irisMask=smoothstep(0.38,0.33,r)*fwd;
    float limbal=smoothstep(0.27,0.36,r);
    float collarette=smoothstep(0.24,0.16,r)*smoothstep(0.11,0.15,r);
    vec3 irisCol=mix(irisColor*fibers*1.18,irisColor*0.26,limbal*0.80);
    irisCol=mix(irisCol,irisCol*vec3(1.22,1.10,0.85),collarette*0.42);
    col=mix(col,irisCol,irisMask);
    // Deep crisp pupil
    float pupilMask=smoothstep(0.152,0.122,r)*fwd;
    col=mix(col,vec3(0.015,0.015,0.022),pupilMask);
    // Natural upper-eyelid & lash cast shadow across top ~28% of eyeball (eliminates wide-eyed CG stare!)
    float lidShadow=mix(0.42,1.0,smoothstep(0.36,0.04,vLocal.y));
    float key=max(0.,dot(N,L));
    float spec=pow(max(0.,dot(N,normalize(L+V))),180.0)*1.45*mix(0.45,1.0,lidShadow);
    float spec2=pow(max(0.,dot(N,normalize(vec3(0.52,0.58,0.82)+V))),110.0)*0.42;
    vec3 outCol=col*(0.44+0.66*key)*lidShadow+vec3(1.0,0.99,0.97)*(spec+spec2);
    gl_FragColor=vec4(outCol,1.);
  }`,
})

// Anisotropic hair shading with continuous strand directions along each lock.
const hairMaterial = new T.ShaderMaterial({
  side: T.DoubleSide,
  uniforms: {
    hairColor: { value: new T.Vector3(0.18, 0.13, 0.10) },
    shine: { value: 0.52 },
    keyDir: { value: new T.Vector3(-0.48, 0.54, 0.84).normalize() },
    contrast: { value: 1.0 },
  },
  vertexShader: `
  attribute float occlusion;
  attribute vec3 strandFlow;
  varying float light;
  varying vec3 fiberDir;
  varying vec2 vUv;
  varying vec3 n,v;
  void main(){
    light=occlusion/255.;
    fiberDir=normalMatrix*strandFlow;
    vUv=uv;
    n=normalMatrix*normal;
    vec4 point=modelViewMatrix*vec4(position,1.);
    v=-point.xyz;
    gl_Position=projectionMatrix*point;
  }`,
  fragmentShader: `
  varying float light;
  varying vec3 fiberDir;
  varying vec2 vUv;
  varying vec3 n,v;
  uniform vec3 hairColor;
  uniform float shine;
  uniform vec3 keyDir;
  uniform float contrast;
  float hash2(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
  void main(){
    vec3 N=normalize(gl_FrontFacing ? n : -n), V=normalize(v), L=normalize(keyDir);
    // Filter the finer bands as their projected width falls below a pixel.
    float fiber=vUv.x*220.0+sin(vUv.y*9.0+vUv.x*14.0);
    float f1=0.5+0.5*sin(fiber)*(1.-smoothstep(1.,4.,fwidth(fiber)));
    float f2=0.5+0.5*sin(fiber*2.62-vUv.y*7.)*(1.-smoothstep(.4,1.5,fwidth(fiber)));
    float strand=0.63+0.39*f1+0.25*f2+0.115*sin(vUv.x*58.0);
    strand*=1.+.08*sin(19.*vUv.x+sin(6.*vUv.y));
    float key=max(0.,dot(N,L));
    float fill=max(0.,dot(N,normalize(vec3(.74,.20,.42))));
    float rim=pow(1.-max(0.,dot(V,N)),2.6);
    vec3 T=normalize(fiberDir+vec3(0.,1.e-12,0.));
    vec3 H=normalize(L+V);
    vec3 T1=normalize(T+N*(0.18+0.12*f1));
    vec3 T2=normalize(T+N*(-0.14+0.08*f2));
    float sinTH1=sqrt(max(0.,1.-dot(T1,H)*dot(T1,H)));
    float sinTH2=sqrt(max(0.,1.-dot(T2,H)*dot(T2,H)));
    float spec1=pow(sinTH1,48.+shine*68.)*shine*(0.18+0.12*f1)*key;
    float spec2=pow(sinTH2,22.+shine*32.)*shine*0.16*key;
    // Slight root darkening & luminous tip fade
    float rootFade=0.78+0.22*smoothstep(0.0,0.28,vUv.y);
    vec3 diff=vec3(.28,.29,.32)+vec3(.76,.74,.72)*key*contrast+vec3(.20,.22,.26)*fill;
    vec3 c=hairColor*strand*rootFade*diff+vec3(.95,.96,1.)*spec1+mix(hairColor,vec3(1.,.88,.72),0.55)*spec2+vec3(.88,.92,1.)*rim*0.07;
    c*=.29+.71*pow(clamp(light,0.,1.),1.32);
    gl_FragColor=vec4(c,1.);
  }`,
})

function createClothShaderMaterial(hexColor, fabricName, mapTexture = null, kind, trim) {
  const fab = CLOTH_FABRICS[fabricName] ?? CLOTH_FABRICS.Cotton
  const col = new T.Color(hexColor || '#2a3342').convertLinearToSRGB()
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: {
      trimAmount: { value: (trim ?? 45) / 100 },
      twill:{value:fabricName==='Denim'?1:0},
      zipper: { value: kind === 'Jacket' ? 1 : 0 },
      clothColor: { value: new T.Vector3(col.r, col.g, col.b) },
      roughness: { value: fab.roughness },
      sheen: { value: fab.sheen },
      hasMap: { value: mapTexture ? 1.0 : 0.0 },
      map: { value: mapTexture },
      keyDir: { value: surface.uniforms.keyDir.value },
      contrast: { value: surface.uniforms.contrast.value },
    },
    vertexShader: `
    attribute vec3 tailoring;
    varying vec3 seams;
    varying vec2 vUv;
    varying vec3 n,v;
    void main(){
      seams=tailoring;
      vUv=uv;
      n=normalMatrix*normal;
      vec4 point=modelViewMatrix*vec4(position,1.);
      v=-point.xyz;
      gl_Position=projectionMatrix*point;
    }`,
    fragmentShader: `
    varying vec3 seams;
    varying vec2 vUv;
    varying vec3 n,v;
    uniform float trimAmount,zipper,twill;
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
      vec2 grain=vec2(seams.y+seams.z*.24,seams.z)*168.;
      float fade=1.-smoothstep(.4,3.,max(fwidth(grain.x),fwidth(grain.y)));
      float weave=1.+.058*fade*sin(grain.x)*sin(grain.y);
      float diagonal=dot(seams.yz,vec2(70.,-52.));
      weave+=twill*.075*sin(diagonal)*(1.-smoothstep(.8,3.,fwidth(diagonal)));
      float slub=sin(seams.z*42.+sin(seams.y*7.))*.019;
      weave+=roughness*slub*(1.-smoothstep(.4,3.,fwidth(seams.z)*42.));
      vec3 albedo=hasMap>.5 ? pow(texture2D(map,vUv).rgb,vec3(1./2.2)) : clothColor;
      // Temper low-frequency lighting already present in photographed fabric.
      if(hasMap>.5){
        vec3 broad=pow(texture2D(map,vUv,3.).rgb,vec3(1./2.2));
        float luma=dot(broad,vec3(.2126,.7152,.0722));
        albedo*=clamp(1.+(.42-luma)*.18,.92,1.08);
      }
      float edge=clamp(fwidth(seams.x),.004,.042);
      float tape=1.-smoothstep(.086-edge,.086+edge,seams.x);
      float stitch=1.-smoothstep(.007,.007+edge,abs(seams.x-.117));
      float phase=(seams.y+seams.z)*124.;
      float thread=.63+.37*sin(phase)*(1.-smoothstep(.7,3.,fwidth(phase)));
      float seamShade=exp(-pow(abs(seams.x-.102)/(.015+edge),2.));
      weave*=1.-.13*seamShade*trimAmount;
      float mid=abs(seams.y);
      float zip=zipper*step(0.,seams.z)*(1.-smoothstep(.035,.05,mid));
      albedo*=weave*(1.-.40*tape*trimAmount-.48*zip);
      albedo+=vec3(.96,.90,.79)*trimAmount*(stitch*.28*thread+zip*.55*thread);
      vec3 diff=vec3(.28,.29,.31)+vec3(.72,.70,.68)*key*contrast+vec3(.22,.24,.27)*fill+.06*N.y;
      vec3 c=albedo*diff+vec3(.96,.98,1.)*(spec+rim*sheen*0.22);
      gl_FragColor=vec4(c,1.);
    }`,
  })
}

function tint(p, shaderMeta = null) {
  const idx = clamp(p.color ?? 2, 0, colors.length - 1)
  let colorHex = colors[idx]
  let sssVal = sssWeights[idx] ?? 0.42
  let isSkin = idx <= 10 || idx >= 16 ? 1.0 : 0.0
  if (p.customSkinHex && /^#[0-9a-fA-F]{6}$/.test(p.customSkinHex)) {
    colorHex = p.customSkinHex
    sssVal = 0.44
    isSkin = 1.0
  }
  const color = new T.Color(colorHex).convertLinearToSRGB()
  const lip=new T.Color(p.lipColor||'#aa5555').convertLinearToSRGB()
  surface.uniforms.lipTint.value.set(lip.r,lip.g,lip.b,p.lipColor?1:0)
  surface.uniforms.tint.value.set(color.r, color.g, color.b)
  surface.uniforms.gloss.value = (p.gloss ?? 22) / 100
  surface.uniforms.sss.value = isSkin ? Math.min(.98,sssVal*(p.skinScatter??55)/42) : 0
  surface.uniforms.flush.value = (p.skinFlush??48)/100
  surface.uniforms.isSkin.value = isSkin
  surface.uniforms.complexion.value.set((p.freckles ?? 18)/100, (p.undertone ?? 0)/100, (p.mottle ?? 38)/100)
  surface.uniforms.skinDetail.value = (p.skinDetail ?? 80) / 100

  const hc = new T.Color(p.hairColor || '#281b14').convertLinearToSRGB()
  hairMaterial.uniforms.hairColor.value.set(hc.r, hc.g, hc.b)
  hairMaterial.uniforms.shine.value = (p.hairShine ?? 52) / 100
  surface.uniforms.uHairColor.value.set(hc.r, hc.g, hc.b)

  const ec = new T.Color(p.eyeColor || '#7a5c38').convertLinearToSRGB()
  eyeMaterial.uniforms.irisColor.value.set(ec.r, ec.g, ec.b)

  const lighting = p.lighting ?? 'Studio'
  if (lighting === 'Sculptor') {
    surface.uniforms.keyDir.value.set(-0.88, 0.58, 0.34).normalize()
    surface.uniforms.contrast.value = 1.24
  } else if (lighting === 'Anatomy') {
    surface.uniforms.keyDir.value.set(0.75, 0.85, 0.42).normalize()
    surface.uniforms.contrast.value = 1.15
  } else {
    surface.uniforms.keyDir.value.set(-0.48, 0.54, 0.84).normalize()
    surface.uniforms.contrast.value = 1.0
  }
  hairMaterial.uniforms.keyDir.value.copy(surface.uniforms.keyDir.value)
  hairMaterial.uniforms.contrast.value = surface.uniforms.contrast.value
  eyeMaterial.uniforms.keyDir.value.copy(surface.uniforms.keyDir.value)

  // Per-pixel anatomy & tan-line shader uniforms
  const tanMap = { 'Sun-Kissed': 1, Swimwear: 2, 'Tank Top': 3, 'Crop & Shorts': 4 }
  surface.uniforms.uTanMode.value = p.tanEnabled ? (tanMap[p.tanStyle] ?? 1) : 0
  surface.uniforms.uTanParams.value.set(
    clamp((p.tanIntensity ?? 55) / 100, 0, 1),
    clamp((p.tanSoftness ?? 55) / 100, 0.04, 1),
    clamp((p.tanWarmth ?? 18) / 50, -1, 1),
  )
  surface.uniforms.uFemWeight.value = clamp(1 - (p.frame ?? 50) / 100, 0, 1)
  surface.uniforms.uFullAnatomy.value = (p.anatomyDetail ?? 'mannequin') === 'full' ? 1.0 : 0.0
  surface.uniforms.uAreolaScale.value = 0.72 + clamp((p.areolaSize ?? 50) / 100, 0, 1) * 0.62
  surface.uniforms.uNippleDetail.value = p.anatomyDetail !== 'full' || p.clothTop !== 'None' ? 0 : clamp((p.nippleDetail ?? 58) / 100, 0, 1)
  surface.uniforms.uPelvicParams.value.set(
    clamp((p.pelvicDetail ?? 75) / 100, 0, 1),
    clamp((p.labiaOuter ?? 65) / 100, 0, 1),
    clamp((p.labiaInner ?? 50) / 100, 0, 1),
    clamp((p.cleftDepth ?? 70) / 100, 0, 1),
  )

  if (shaderMeta) {
    surface.uniforms.uEyePos.value.copy(shaderMeta.eyePos)
    surface.uniforms.uPelvisPos.value.copy(shaderMeta.pelvisPos)
    surface.uniforms.uTorsoLen.value = shaderMeta.torsoLen
    surface.uniforms.uNipPos.value.set(shaderMeta.nipX, shaderMeta.nipT)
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

const toothMaterial = new T.MeshBasicMaterial({ vertexColors: true })

function body(p, clothImageData = null) {
  const { geo, eyes, teeth, pelvicGeo, hairGeo, clothMeshes, lines, rig, shaderMeta } = generate(p, clothImageData),
    group = new T.Group()
  group.userData.rig = rig
  group.userData.shaderMeta = shaderMeta
  group.userData.parts = []

  const bodyMesh = new T.Mesh(geo, surface)
  bodyMesh.name = 'Body'
  bodyMesh.userData.kind = 'skin'
  group.add(bodyMesh)
  group.userData.parts.push(bodyMesh)

  // Real Procedural Eyes!
  eyes.forEach((eg, idx) => {
    const em = new T.Mesh(eg, eyeMaterial)
    em.name = idx === 0 ? 'Eye_L' : 'Eye_R'
    em.userData.kind = 'eye'
    group.add(em)
    group.userData.parts.push(em)
  })

  if (teeth) {
    const crowns = new T.Mesh(teeth, toothMaterial)
    crowns.name = 'Upper_teeth'
    crowns.userData.kind = 'teeth'
    group.add(crowns)
    group.userData.parts.push(crowns)
  }

  if (pelvicGeo) {
    const pm = new T.Mesh(pelvicGeo, surface)
    pm.name = 'Pelvic_Anatomy'
    pm.userData.kind = 'skin'
    group.add(pm)
    group.userData.parts.push(pm)
  }

  if (hairGeo) {
    const hm = new T.Mesh(hairGeo, hairMaterial)
    hm.name = 'Hair'
    hm.userData.kind = 'hair'
    group.add(hm)
    group.userData.parts.push(hm)
  }

  let clothTex = null
  if (clothImageData?.atlasCanvas && clothMeshes.length) {
    clothTex = new T.CanvasTexture(clothImageData.atlasCanvas)
    clothTex.colorSpace = T.SRGBColorSpace
    clothTex.needsUpdate = true
    group.userData.clothTex = clothTex
  }
  for (const cm of clothMeshes) {
    const mat = createClothShaderMaterial(cm.color, p.clothFabric ?? 'Cotton', cm.useTexture ? clothTex : null, cm.kind, p.clothTrim)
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
  let focusRegion = null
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
    if (focusRegion) {
      if (focusRegion === 'Torso') target.copy(group.userData.rig[2])
      else {
        const eyes = group.children.filter(o => o.userData.kind === 'eye')
        if (eyes.length) {
          target.set(0,0,0)
          for (const eye of eyes) {
            eye.geometry.computeBoundingSphere()
            target.addScaledVector(eye.geometry.boundingSphere.center,1/eyes.length)
          }
          target.z -= .055
        }
      }
      target.x -= panX * size * Math.cos(yaw)
      target.z += panX * size * Math.sin(yaw)
      target.y += (panY + .04) * size
    }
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

  // Color and light edits only change uniforms. Skip remeshing and
  // texture reuploads, including when dragging sliders over a photo fit.
  const shaderOnly = new Set(['color','customSkinHex','skinDetail','skinFlush','skinScatter','freckles','undertone',
    'mottle','gloss','lighting','hairColor','hairShine','eyeColor','tanEnabled',
    'tanStyle','tanIntensity','tanSoftness','tanWarmth','preset','expressionPreset','facePreset'])
  let previous = {}
  function update(p, clothImg = activeClothImage, force = false) {
    const unchanged = !force && group && Object.keys(p).every(k => shaderOnly.has(k) || p[k] === previous[k])
    previous = {...p}
    if (unchanged) {
      params = p
      tint(p,group.userData.shaderMeta)
      draw()
      return
    }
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
    tint(params, group?.userData?.shaderMeta)
    const mc = group.userData.meshCount
    const wireObj = group.children[mc]
    wireObj.visible = s === 'Wireframe'
    surface.polygonOffset = wireObj.visible
    surface.polygonOffsetFactor = 1
    surface.polygonOffsetUnits = 1
    group.children.slice(0, mc).forEach((o) => {
      if (s === 'Normals') o.material = normal
      else if (o.userData.kind === 'hair') o.material = hairMaterial
      else if (o.userData.kind === 'teeth') o.material = toothMaterial
      else if (o.userData.kind === 'eye') o.material = eyeMaterial
      else if (o.userData.kind === 'cloth') o.material = o.userData.clothMat
      else o.material = surface
    })
    draw()
  }

  const normal = new T.MeshNormalMaterial()
  function thumbnail(p) {
    const obj = body({ ...p, clothTop: 'T-Shirt', clothBottom: 'Jeans' }, null),
      box = new T.Box3().setFromObject(obj),
      h = box.max.y
    const c = new T.OrthographicCamera(-0.204 * h, 0.204 * h, 0.166 * h, -0.166 * h, 0.01, 10)
    c.position.set(0.58, h * 0.855, 4)
    c.lookAt(0, h * 0.855, 0)
    tint({ ...p, color: 2, customSkinHex: '', lighting: 'Studio', tanEnabled: false }, obj.userData.shaderMeta)
    renderer.setSize(180, 145, false)
    renderer.render(obj, c)
    const url = canvas.toDataURL()
    discard(obj)
    return url
  }

  // Render the current composition at native resolution, independent of
  // the display pixel ratio. Restore the live drawing buffer on errors.
  async function exportStill() {
    const w=host.clientWidth, h=host.clientHeight
    const factor=3840/Math.max(w,h)
    const width=Math.round(w*factor),height=Math.round(h*factor)
    const previousRatio=renderer.getPixelRatio()
    const oldBackground=scene.background
    let png
    try {
      renderer.setPixelRatio(1)
      renderer.setSize(width,height,false)
      scene.background=new T.Color('#202630')
      renderer.render(scene,cam)
      if(canvas.width!==width || canvas.height!==height) throw Error('Resolution unsupported')
      png=new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
    } finally {
      scene.background=oldBackground
      renderer.setPixelRatio(previousRatio)
      resize()
    }
    const blob=await png
    if(!blob) throw Error('No PNG returned')
    const link=document.createElement('a')
    link.href=URL.createObjectURL(blob)
    link.download='Mech3D-'+width+'x'+height+'.png'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),30000)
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
      focusRegion = ['Portrait','Torso','Hair'].includes(s) ? s : null
      zoom = { Portrait: 5.5, Hair: 3.6, Torso: 2.1 }[s] ?? 1
      panX = panY = 0
      yaw = { Portrait: 0, Hair: 0.48, Torso: 0.25, Front: 0, Left: -pi / 2, Right: pi / 2, Back: pi, Top: 0 }[s] ?? 0.32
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
      panY = clamp(panY + dy / host.clientHeight, -2.2, 2.2)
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
    exportStill,
    resize,
    setClothImage: (imgData) => {
      activeClothImage = imgData
      if (params) update(params, imgData, true)
    },
    getClothImage: () => activeClothImage,
    setCamera: ({ yaw: y, pitch: pt, zoom: z, panX: px, panY: py } = {}) => {
      setSpin(false)
      focusRegion = null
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
