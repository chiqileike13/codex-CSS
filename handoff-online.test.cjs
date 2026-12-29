const fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),cp=require('child_process')
const tk=path.resolve(process.env.TK_PROJECT||path.join(__dirname,'../TK'))
const h=require(path.join(tk,'market-handoff.cjs')),tools=path.join(tk,'.agents/skills/tiktok-product-collection/scripts')
;(async()=>{
 const {plan}=await import(require('node:url').pathToFileURL(path.join(tools,'plan.mjs')))
 const m=h.run('check')
 for(const c of h.siteKeys){
 const spec=m.sites[c]
 const q=JSON.parse(cp.execFileSync(process.execPath,[path.join(tools,'create-queue.cjs'),spec.url],{maxBuffer:50e6}))
 const r=plan(q)
 console.log(c,q.products.length,r.products.length,'rejected',r.rejected.length,'missing URLs',q.products.filter(x=>!x.fastmoss||!x.tiktok).length,'words',q.products.filter(x=>x.keywords.length).length)
 assert.equal(q.handoffRevision,m.revision)
 assert.equal(r.products.length,spec.products)
 assert.equal(r.rejected.length,0)
 assert.equal(r.products.reduce((a,x)=>a+(x.sources[0].sourceSalesMonth||0),0),spec.monthlySales)
 }
})()
