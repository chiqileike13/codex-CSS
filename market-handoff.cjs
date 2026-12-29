'use strict'
const path=require('node:path')
const project=process.env.TK_PROJECT||path.resolve(__dirname,'../TK')
const h=require(path.join(project,'market-handoff.cjs'))
module.exports=h
if(require.main===module){
 try{h.cli()}catch(e){console.error(e.message.slice(0,150));process.exitCode=1}
}
