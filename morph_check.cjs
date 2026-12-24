// From project root after npm ci in source: node morph_check.cjs
const fs=require('node:fs'),assert=require('node:assert/strict')
const {outputFiles}=require('./source/node_modules/esbuild').buildSync({entryPoints:['source/geometry.js'],bundle:true,platform:'node',format:'cjs',write:false})
const mod={exports:{}}
new Function('module','require',outputFiles[0].text)(mod,require)
const {initModel,generate}=mod.exports
const encoded=fs.readFileSync('source/body.gz').toString('base64')
global.document={getElementById:()=>({textContent:encoded})}
async function main(){
 await initModel()
 for(const name of ['Field-recordist','Dance-coach']){
  const p=require('./Examples/'+name+'.json').body
  Object.assign(p,{frame:p.frame??12,arms:0,legs:0,shoulders:0,chest:0,waist:0,hips:0,turn:0,tilt:0,twist:0,lean:0,motion:0,stance:6,lArm:18,rArm:18,lElbow:12,rElbow:12,lThigh:0,rThigh:0,lKnee:0,rKnee:0,lFront:0,rFront:0,lFoot:0,rFoot:0})
  function build(o){
   const {geo,clothMeshes,rig}=generate({...p,...o})
   assert.equal(rig.length,16);assert.equal(clothMeshes.length,2)
   for(const g of [geo,...clothMeshes.map(c=>c.geo)]){
    const n=g.attributes.position.count
    assert(g.index.array.every(i=>i<n));for(const [k,a] of Object.entries(g.attributes)){assert.equal(a.count,n);assert(a.array.every(Number.isFinite),k)}
   }
   return [geo,...clothMeshes.map(c=>c.geo)].map(g=>g.attributes.position.array)
  }
  const [base,shirt]=build({})
  for(const sign of [-1,1])build({costalArch:20*sign,abdominalTone:20*sign,lowerAbdomen:20*sign,bustSize:sign>0?100:0,bustGravity:90,clothWrinkles:100,clothFabric:'Silk',lElbow:95,lKnee:70})
  for(const key of 'clavicle obliques ankleWidth kneeForm forearm wristWidth calfPeak quadSweep noseLength faceLength mouthWidth browHeight cheekVolume costalArch abdominalTone lowerAbdomen clothWeight'.split(' ')){
   const [a,b]=build({[key]:key==='clothWeight'?100:-20})
   const delta=(key==='clothWeight'?b:a).reduce((s,v,i)=>Math.max(s,Math.abs(v-(key==='clothWeight'?shirt:base)[i])),0)
   assert(delta>1e-5,key);console.log(name,key,(1000*delta).toFixed(2),'mm')
  }
 }
}
main().catch(e=>{console.error(e);process.exitCode=1})
