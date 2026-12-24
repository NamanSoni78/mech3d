const assert=require('node:assert/strict')
const b=require('./source/node_modules/esbuild').buildSync({entryPoints:['source/photo.js'],bundle:true,platform:'node',format:'cjs',write:false})
const m={exports:{}}
new Function('module','require',b.outputFiles[0].text)(m,require)
const {profileBand,fuseViews}=m.exports
let mask=new Float32Array(400*400)
const read=()=>profileBand(mask,400,400,.5,.5,.3,1,.07,.21)
assert.equal(read(),null)
for(let i=0;i<400;i++){
 mask.fill(1,400*i+172,400*i+228);mask.fill(1,400*i+330,400*i+354)
}
mask.fill(1,200*400,201*400)
assert.equal(read(),.14)
const current={sex:'female',abdomen:6,lowerAbdomen:-4,chestDepth:-3,calves:8,bustSize:51}
const front={shoulder:.22,chest:.19,waist:.16,hips:.20,lowerRatio:1.6}
const right={chestD:.15,waistD:.12,bellyD:.15,pelvisD:.14,thighD:.10,calfD:null,leanDeg:0}
const fit=r=>fuseViews({front,...r},null,current,true)
for(const k in current)assert.equal(fit({})[k],current[k],k)
assert.equal(fit({right}).chestDepth,4);assert.equal(fit({right}).calves,8)
assert.equal(fit({right}).lowerAbdomen,7)
assert.equal(fit({right,left:{...right,waistD:.19}}).abdomen,6)
console.log('Profile mask, conflict, missing data, torso fusion passed')
