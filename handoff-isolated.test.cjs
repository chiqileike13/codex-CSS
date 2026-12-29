const fs=require('fs'),path=require('path'),assert=require('assert/strict')
const tk=path.resolve(process.env.TK_PROJECT||path.join(__dirname,'../TK'))
const original=path.join(require('os').homedir(),'Documents/TK-Market')
fs.mkdirSync(path.resolve(__dirname,'build/handoff'),{recursive:true})
const test=fs.mkdtempSync(path.resolve(__dirname,'build/handoff/isolated-'))
process.env.TK_MARKET_ROOT=test
const h=require(path.join(tk,'market-handoff.cjs'))
fs.copyFileSync(path.join(original,'reports.json'),path.join(test,'reports.json'))
const dir=h.directory();fs.mkdirSync(dir,{recursive:true})
const file=f=>path.join(dir,f)
const html=c=>h.read(file(c+'.html'))
const data=c=>JSON.parse(h.read(file(c+'.json')))
const put=(c,d)=>fs.writeFileSync(file(c+'.json'),JSON.stringify(d))
const backup=path.join(original,path.relative(test,dir))
for(const c of [...h.siteKeys,'index']){
 for(const ext of c==='index'?['html']:['html','json'])fs.copyFileSync(path.join(backup,c+'.'+ext),file(c+'.'+ext))
}
let initial=h.run('sync')
for(const c of h.siteKeys){
 assert.equal(h.hash(html(c)),h.hash(h.read(path.join(backup,c+'.html'))))
 const d=data(c),id=d.products[0].id
 d.manualReviews[id]={fields:{modelName:'manual-'+c},groups:{dimension_2:['verified']},note:'saved',history:[{time:'2026-10-01T00:00:00Z'}],resolved:[]}
 d.strongCompetitors[id]={marked:true,updatedAt:'2026-10-01'}
 d.products[0].salesMonth+=1
 put(c,d)
}
assert.throws(()=>h.run('check'))
const second=h.ensure()
for(const c of h.siteKeys){
 const d=h.parse(html(c)),id=d.products[0].id
 assert.deepEqual(d,data(c))
 assert.equal(second.sites[c].monthlySales,initial.sites[c].monthlySales+1)
 delete d.manualReviews[id];delete d.strongCompetitors[id]
 d.products[0].name+=' test'
 fs.writeFileSync(file(c+'.html'),h.embed(html(c),d))
}
let third=h.ensure()
for(const c of h.siteKeys){
 const d=data(c),id=d.products[0].id
 assert.equal(d.manualReviews[id].note,'saved')
 assert(d.strongCompetitors[id].marked)
 assert(d.products[0].name.endsWith(' test'))
 assert.deepEqual(d,h.parse(html(c)))
 console.log(c,'two directions, summary, edit retention OK')
}
assert.equal(third.revision,h.ensure().revision)
const d=data('MX');d.products.pop();put('MX',d)
assert.throws(()=>h.ensure(),/丢失|孤立/)
fs.appendFileSync(file('MX.html'),' ')
assert.throws(()=>h.ensure(),/冲突/)
console.log('repeat, missing ID and dual conflict OK')
