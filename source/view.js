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
    tint: { value: new T.Vector3() },
    gloss: { value: 0.22 },
    sss: { value: 0.45 },
    isSkin: { value: 1.0 },
    skinDetail: { value: 0.78 },
    keyDir: { value: new T.Vector3(-0.48, 0.54, 0.84).normalize() },
    contrast: { value: 1.0 },
    uEyePos: { value: new T.Vector3(0.284, 6.677, 1.098) },
    uLipY: { value: new T.Vector2(-0.54, -0.67) },
    uPelvisPos: { value: new T.Vector3(0, 0.066, 0.234) },
    uTorsoLen: { value: 4.37 },
    uNipPos: { value: new T.Vector2(0.96, 0.75) },
    uFemWeight: { value: 0.0 },
    uFullAnatomy: { value: 0.0 },
    uAreolaScale: { value: 1.0 },
    uNippleDetail: { value: 0.55 },
    uHairColor: { value: new T.Vector3(0.16, 0.11, 0.08) },
    uMouthOpen: { value: 0.0 },
    uBrowRaise: { value: 0.0 },
    uSmile: { value: 0.0 },
    uSmirk: { value: 0.0 },
    uTanMode: { value: 0 }, // 0=off, 1=Sun-Kissed, 2=Swimwear, 3=Tank Top, 4=Crop & Shorts
    uTanParams: { value: new T.Vector3(0.55, 0.55, 0.18) }, // intensity, softness, warmth
    uPelvicParams: { value: new T.Vector4(0.75, 0.65, 0.50, 0.70) }, // detail, labiaOuter, labiaInner, cleftDepth
  },
  vertexShader: `
  attribute float occlusion;
  attribute vec3 skinTint;
  attribute vec3 restPos;
  attribute vec2 limbMask; // x = armMask, y = legMask
  varying float light;
  varying vec3 vTint;
  varying vec3 vRest;
  varying vec2 vLimb;
  varying vec3 n,v;
  void main(){
    light=occlusion/255.;
    vTint=skinTint;
    vRest=restPos;
    vLimb=limbMask;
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
  varying vec3 n,v;
  uniform vec3 tint;
  uniform float gloss;
  uniform float sss;
  uniform float isSkin;
  uniform float skinDetail;
  uniform vec3 keyDir;
  uniform float contrast;
  uniform vec3 uEyePos;
  uniform vec2 uLipY;
  uniform vec3 uPelvisPos;
  uniform float uTorsoLen;
  uniform vec2 uNipPos;
  uniform float uFemWeight;
  uniform float uFullAnatomy;
  uniform float uAreolaScale;
  uniform float uNippleDetail;
  uniform vec3 uHairColor;
  uniform float uMouthOpen;
  uniform float uBrowRaise;
  uniform float uSmile;
  uniform float uSmirk;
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
    float localGloss=gloss;
    float localAO=1.0;
    float specBreak=1.0;
    vec3 microGrad=vec3(0.0);

    if(isSkin > 0.5){
      // 1. MULTI-SCALE PHOTOREALISTIC LIVING 4K DERMAL TEXTURE (Multi-channel hemoglobin/melanin/subdermal chromophores!)
      float hemo=noise3(vRest*2.6+vec3(3.1,1.7,5.2))*0.60+noise3(vRest*6.4+vec3(0.8,4.1,2.3))*0.40;
      float mela=noise3(vRest*1.8+vec3(7.4,4.2,2.9))*0.65+noise3(vRest*4.5+vec3(2.1,1.9,6.7))*0.35;
      float vein=smoothstep(0.68,0.92,noise3(vRest*5.5+vec3(1.2,8.3,4.1)))*smoothstep(0.15,0.85,uFemWeight);
      float mesoLod=smoothstep(0.11,0.018,fw)*skinDetail;
      float poreLod=smoothstep(0.052,0.009,fw)*skinDetail;
      float fineLod=smoothstep(0.022,0.0035,fw)*skinDetail;

      vec4 mGrain=noise3d(vRest*24.0);
      vec4 p1=noise3d(vRest*86.0);
      vec4 p2=noise3d(vRest*178.0);
      float porePit=pow(clamp(1.0-p1.x*1.30,0.0,1.0),2.6);
      float microLine=abs(p2.x-0.5)*2.0;

      microGrad+=(mGrain.yzw*0.012*mesoLod + p1.yzw*0.046*poreLod + p2.yzw*0.034*fineLod);

      float freckleRaw=smoothstep(0.76,0.92,noise3(vRest*24.0))*smoothstep(0.55,0.85,noise3(vRest*6.5));
      float freckleZone=clamp(bell(t-0.92,0.14)*0.65 + smoothstep(0.2,0.8,uFemWeight)*0.22,0.0,0.78)*mesoLod;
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
      specBreak=mix(1.0, 0.78+0.42*p1.x, 0.55+0.45*poreLod);
      localGloss=clamp(localGloss + sebumZone - 0.26*porePit*poreLod - 0.09*(1.0-microLine)*fineLod, 0.04, 0.82);
      localAO*=1.0 - 0.075*porePit*poreLod - 0.03*(1.0-microLine)*fineLod;

      // 2. PER-PIXEL 4K FACE DETAILS
      float dyEye=vRest.y-uEyePos.y;
      float fFace=smoothstep(uEyePos.z-0.35,uEyePos.z+0.05,vRest.z)*smoothstep(-1.02,-0.76,dyEye);
      if(fFace > 0.05 && ax < 0.72){
        float cheekFlush=bell(dyEye+0.21,0.15)*bell(ax-0.34,0.16)*fFace*(0.45+0.55*uFemWeight);
        float noseFlush=bell(dyEye+0.31,0.085)*bell(ax,0.095)*fFace*0.65;
        float fFlush=clamp(cheekFlush+noseFlush,0.,1.);
        baseCol*=vec3(1.0+0.065*fFlush, 1.0-0.048*fFlush, 1.0-0.052*fFlush);
        float tZone=(bell(dyEye-0.25,0.15)*bell(ax,0.22) + bell(dyEye+0.20,0.18)*bell(ax,0.09))*fFace;
        localGloss=clamp(localGloss+tZone*0.18,0.05,0.88);

        float innerDrop=uBrowRaise < 0. ? uBrowRaise*0.062*smoothstep(0.32,0.10,ax) : uBrowRaise*0.055;
        float browArch=0.148+innerDrop+0.036*sin(clamp((ax-0.09)/0.34,0.,1.)*2.65);
        float browThick=0.020+0.005*(1.0-uFemWeight);
        float browMask=bell(dyEye-browArch,browThick)*smoothstep(0.082,0.13,ax)*smoothstep(0.46,0.34,ax)*fFace;
        float browHair=0.64+0.36*noise3(vec3(vRest.x*82.,vRest.y*34.,vRest.z*34.));
        float browAlpha=clamp(browMask*browHair*(0.94-0.02*uFemWeight),0.,0.94);
        vec3 browTone=mix(uHairColor*0.46, vec3(0.11,0.075,0.055), 0.42);
        baseCol=mix(baseCol,browTone,browAlpha);
        localGloss*=(1.-browAlpha*0.70);

        float eyeDist=length(vec2((ax-uEyePos.x)/0.145,(dyEye+0.004)/0.052));
        float lash=bell(eyeDist-0.92,0.16)*fFace*smoothstep(-0.032,0.025,dyEye);
        float lidCrease=bell(dyEye-0.058,0.016)*bell(ax-uEyePos.x,0.14)*fFace*uFemWeight;
        baseCol=mix(baseCol,vec3(0.06,0.045,0.04),clamp(lash*(0.72+0.20*uFemWeight),0.,0.92));
        baseCol=mix(baseCol,baseCol*vec3(0.84,0.74,0.72),lidCrease*0.42);

        // EXACT OUTER VERMILION LIPS (100% locked to measured uLipY for both Male & Female; inner 3D mouth bag shaded topologically!)
        float dzEye=vRest.z-uEyePos.z;
        float sSign=vRest.x >= 0. ? 1.0 : -1.0;
        float sideSmile=uSmile+uSmirk*sSign;
        float lipHalfW=0.205+0.022*uFemWeight+max(0.,sideSmile)*0.028;
        float lipX=ax/lipHalfW;
        float cornerCurve=sideSmile*0.062*lipX*lipX;
        float outerLipZ=smoothstep(0.08,0.16,dzEye);
        float upperArc=uLipY.x+0.026+0.015*cos(min(lipX,1.)*3.14159)-0.014*bell(ax,0.030)+cornerCurve;
        float lowerArc=uLipY.y-0.046-0.018*cos(min(lipX,1.)*1.57)+cornerCurve*0.82;
        float inLipX=smoothstep(1.04,0.64,lipX);
        float lipBody=smoothstep(lowerArc-0.020,lowerArc+0.016,dyEye)*smoothstep(upperArc+0.020,upperArc-0.014,dyEye)*inLipX*outerLipZ*fFace;
        if(lipBody > 0.02){
          float lipCrease=0.93+0.07*sin(vRest.x*165.0+noise3(vRest*42.0)*2.2);
          vec3 lipTone=mix(tint*vec3(0.92,0.56,0.54),vec3(0.62,0.23,0.26),0.34+0.30*uFemWeight)*lipCrease;
          baseCol=mix(baseCol,lipTone,lipBody*0.72);
          localGloss=mix(localGloss,max(gloss,0.68),lipBody*0.88);
          microGrad+=vec3(sin(vRest.x*155.0)*0.016*poreLod*lipBody,0.0,0.0);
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
          1.0-tanAmt*(0.36+tanWarm*0.06)+paleLift*1.06
        );
      }

      vec3 tanGrad=microGrad-N*dot(microGrad,N);
      N=normalize(N-clamp(tanGrad,-0.24,0.24));
    }

    // 6. CINEMATIC PBR SKIN LIGHTING: PER-CHANNEL PRE-INTEGRATED SSS + GGX DUAL-LOBE FRESNEL + PEACH-FUZZ + ACES
    float NdotL=dot(N,L);
    float NdotV=max(0.001,dot(N,V));
    vec3 H=normalize(L+V);
    float NdotH=max(0.,dot(N,H));
    float VdotH=max(0.,dot(V,H));

    vec3 wrapW=vec3(0.46, 0.21, 0.08)*sss;
    vec3 keyDiff=clamp((vec3(NdotL)+wrapW)/(vec3(1.0)+wrapW),0.0,1.0);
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
    float roughSharp=clamp(0.34-localGloss*0.14,0.16,0.44);
    float specKey=(ggxD(NdotH,roughBroad)*0.19 + ggxD(NdotH,roughSharp)*0.065)*F*max(0.,NdotL)*1.55*specBreak;
    vec3 Hfill=normalize(Lfill+V);
    float specFill=ggxD(max(0.,dot(N,Hfill)),roughBroad+0.12)*0.07*F*fill*specBreak;

    float fuzz=pow(1.0-NdotV,3.6)*(0.30+0.70*keyDiff.r)*sss;

    vec3 diffuse=hemiAmb + vec3(0.93,0.89,0.84)*keyDiff*contrast + vec3(0.24,0.26,0.30)*fill*(1.10-0.12*contrast) + vec3(0.24,0.175,0.145)*underBounce*(0.55+0.45*sss);
    vec3 sssCol=vec3(0.96,0.40,0.26)*termGlow*0.19;
    vec3 specCol=vec3(1.0,0.975,0.95)*(specKey+specFill + (0.24*kick*kick + 0.16*kick2*kick2)*F*3.2) + mix(baseCol,vec3(1.0,0.95,0.89),0.58)*fuzz*0.28;

    float aoPow=mix(1.26,1.72,clamp(contrast-0.7,0.,1.));
    float aoFactor=(0.24+0.76*pow(clamp(light,0.,1.),aoPow))*localAO;
    vec3 aoTint=mix(vec3(aoFactor), pow(vec3(aoFactor), vec3(0.72, 0.94, 1.07)), sss*0.62);

    vec3 linCol=(baseCol*(diffuse+sssCol))*aoTint + specCol*(0.35+0.65*aoFactor);
    vec3 c=aces(linCol*1.10);
    float luma=dot(c,vec3(0.2126,0.7152,0.0722));
    c=clamp(mix(vec3(luma),c,1.0 + 0.10*isSkin),0.0,1.0);
    gl_FragColor=vec4(c,1.);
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
    float r=length(vLocal.xy);
    float fwd=smoothstep(-0.1,0.4,vLocal.z);
    float ang=atan(vLocal.y,vLocal.x);
    float fibers=0.78+0.22*sin(ang*28.0+r*14.0)+0.12*cos(ang*52.0-r*8.0);
    // Sclera (realistic warm ivory with subtle corner vascular AO)
    float cornerAO=smoothstep(0.66,0.34,r);
    vec3 col=mix(vec3(0.84,0.77,0.75),vec3(0.95,0.94,0.93),cornerAO);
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

// Kajiya-Kay Dual-Highlight Anisotropic Fiber Hair Shader (4K per-pixel hair striations!)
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
  float hash2(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
  void main(){
    vec3 N=normalize(gl_FrontFacing ? n : -n), V=normalize(v), L=normalize(keyDir);
    // High-frequency per-pixel hair fiber striations along UV.x (hundreds of silky strands!)
    float f1=sin(vUv.x*165.0+sin(vUv.y*12.0)*2.0)*0.5+0.5;
    float f2=sin(vUv.x*340.0-vUv.y*18.0)*0.5+0.5;
    float strand=0.76+0.18*f1+0.10*f2;
    float key=max(0.,dot(N,L));
    float fill=max(0.,dot(N,normalize(vec3(.74,.20,.42))));
    float rim=pow(1.-max(0.,dot(V,N)),2.6);
    // Kajiya-Kay dual-lobe shifted hair highlight rings (primary cool + secondary warm hair sheen)
    vec3 T=normalize(cross(N,vec3(1.,0.,0.)));
    if(length(cross(N,vec3(1.,0.,0.)))<0.05) T=vec3(0.,1.,0.);
    vec3 H=normalize(L+V);
    vec3 T1=normalize(T+N*(0.18+0.12*f1));
    vec3 T2=normalize(T+N*(-0.14+0.08*f2));
    float sinTH1=sqrt(max(0.,1.-pow(dot(T1,H),2.)));
    float sinTH2=sqrt(max(0.,1.-pow(dot(T2,H),2.)));
    float spec1=pow(sinTH1,48.+shine*68.)*shine*0.58;
    float spec2=pow(sinTH2,22.+shine*32.)*shine*0.36;
    // Slight root darkening & luminous tip fade
    float rootFade=0.78+0.22*smoothstep(0.0,0.28,vUv.y);
    vec3 diff=vec3(.22,.23,.26)+vec3(.76,.74,.72)*key*contrast+vec3(.20,.22,.26)*fill;
    vec3 c=hairColor*strand*rootFade*diff+vec3(.95,.96,1.)*spec1+mix(hairColor,vec3(1.,.88,.72),0.55)*spec2+vec3(.88,.92,1.)*rim*0.16;
    c*=.18+.82*pow(clamp(light,0.,1.),1.50);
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
      float weave=0.95+0.05*sin(vUv.x*320.)*sin(vUv.y*320.);
      vec3 albedo=hasMap > 0.5 ? texture2D(map, vUv).rgb : clothColor*weave;
      vec3 diff=vec3(.28,.29,.31)+vec3(.72,.70,.68)*key*contrast+vec3(.22,.24,.27)*fill+.06*N.y;
      vec3 c=albedo*diff+vec3(.96,.98,1.)*(spec+rim*sheen*0.32);
      gl_FragColor=vec4(c,1.);
    }`,
  })
}

function tint(p, shaderMeta = null) {
  const idx = clamp(p.color ?? 2, 0, colors.length - 1)
  let colorHex = colors[idx]
  let sssVal = sssWeights[idx] ?? 0.42
  let isSkin = idx <= 10 ? 1.0 : 0.0
  if (p.customSkinHex && /^#[0-9a-fA-F]{6}$/.test(p.customSkinHex)) {
    colorHex = p.customSkinHex
    sssVal = 0.44
    isSkin = 1.0
  }
  const color = new T.Color(colorHex).convertLinearToSRGB()
  surface.uniforms.tint.value.set(color.r, color.g, color.b)
  surface.uniforms.gloss.value = (p.gloss ?? 22) / 100
  surface.uniforms.sss.value = sssVal
  surface.uniforms.isSkin.value = isSkin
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
  surface.uniforms.uNippleDetail.value = clamp((p.nippleDetail ?? 58) / 100, 0, 1)
  surface.uniforms.uMouthOpen.value = clamp((p.exprMouthOpen ?? 0) / 100, 0, 1)
  surface.uniforms.uBrowRaise.value = clamp((p.exprBrowRaise ?? 0) / 100, -0.6, 1)
  surface.uniforms.uSmile.value = clamp((p.exprSmile ?? 0) / 100, -0.5, 1)
  surface.uniforms.uSmirk.value = clamp((p.exprSmirk ?? 0) / 100, -0.5, 0.5)
  surface.uniforms.uPelvicParams.value.set(
    clamp((p.pelvicDetail ?? 75) / 100, 0, 1),
    clamp((p.labiaOuter ?? 65) / 100, 0, 1),
    clamp((p.labiaInner ?? 50) / 100, 0, 1),
    clamp((p.cleftDepth ?? 70) / 100, 0, 1),
  )

  if (shaderMeta) {
    surface.uniforms.uEyePos.value.copy(shaderMeta.eyePos)
    if (shaderMeta.lipY) surface.uniforms.uLipY.value.set(...shaderMeta.lipY)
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

function body(p, clothImageData = null) {
  const { geo, eyes, pelvicGeo, hairGeo, clothMeshes, lines, rig, shaderMeta } = generate(p, clothImageData),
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
      else if (o.userData.kind === 'eye') o.material = eyeMaterial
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
    tint({ ...p, color: 2, customSkinHex: '', lighting: 'Studio', tanEnabled: false }, obj.userData.shaderMeta)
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
