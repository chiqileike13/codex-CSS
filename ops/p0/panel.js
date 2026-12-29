'use strict'
const el=id=>document.getElementById(id)
const names={all:'全部',blocked:'暂停',review:'待复核',missing:'缺资料',ok:'已通过'}
const cols={id:'商品 ID',site:'站点',product:'主档',candidate:'候选 SKU',report:'报告',evidence:'依据',options:'备选',links:'绑定',title:'名称',model:'型号',size:'尺寸',material:'材质',kit:'套装',absent:'缺项',ids:'商品 ID',salesMonth:'月销',sales7:'7 天',sales28:'28 天',totalSales:'累计',sources:'来源',conflicts:'冲突',incompleteSources:'来源缺项',asset:'素材',reason:'原因',shot:'分镜',name:'项目',found:'是否发现',nodes:'节点',meshes:'网格',contactReport:'碰撞记录',missing:'缺项',price:'活动价',currency:'币种',goods:'货品',logistics:'物流',commission:'佣金',ads:'广告',samples:'样品',afterSales:'售后',status:'状态',stage:'程序',area:'业务',summary:'本批结果',next:'下一步'}
const fmt=x=>x===true?'是':x===false?'否':x==null?'':typeof x==='object'?JSON.stringify(x):String(x)
const esc=v=>fmt(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const digits=x=>String(x).padStart(2,'0')
let data,filter='all',exportsByIndex=[],open=0
function save(name,str,type){
 const a=document.createElement('a')
 a.download='P0-'+name
 a.href=URL.createObjectURL(new Blob([str],{type}))
 a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
function csv(name,arr){
 const keys=[...new Set(arr.flatMap(Object.keys))]
 const cell=x=>{let s=fmt(x)
 if(/^[\s]*[=+@-]/.test(s)||/^[\t\r\n]/.test(s)||/^(\d{15,}|0\d+)$/.test(s))s="'"+s
 return '"'+s.replaceAll('"','""')+'"'}
 save(name+'.csv','\uFEFF'+[keys.map(k=>cols[k]||k),...arr.map(x=>keys.map(k=>x[k]))].map(r=>r.map(cell).join(',')).join('\r\n'),'text/csv;charset=utf-8')
}
function part(r,label,arr){
 if(!arr?.length)return ''
 const idx=exportsByIndex.push([digits(r.id)+'-'+label,arr])-1
 const rows=arr.slice(0,8),fields=[...new Set(rows.flatMap(Object.keys))]
 return '<details><summary>'+label+' · '+arr.length+' 条'+(arr.length>8?'（预览前 8 条）':'')+'</summary><div class="scroll"><table><thead><tr>'+fields.map(k=>'<th>'+esc(cols[k]||k)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(x=>'<tr>'+fields.map(k=>'<td>'+esc(fmt(x[k]).slice(0,120))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div></details><button data-csv="'+idx+'">导出'+label+' CSV</button>'
}
function show(r){
 const line=(k,v)=>v?'<p><strong>'+k+'</strong>'+esc(v)+'</p>':''
 const pairs=o=>Object.entries(o||{}).map(([k,v])=>({字段:k,数量:v}))
 return '<div class="detail">'+line('已有',r.reuse)+line('程序',r.action)+line('下一步',r.next)+line('提示',r.issues?.slice(0,6).join(' · '))+line('快照',r.snapshot?new Date(r.snapshot).toLocaleString():'')+
 '<div>'+Object.entries(r.stats||{}).map(([k,v])=>'<span class="stat">'+esc(k)+'<b>'+esc(v)+'</b></span>').join('')+'</div>'+
 (r.id===3?calculator(r)+part(r,'历史参考',r.history):'')+
 (r.id===6?part(r,'缺测与冲突',r.items.filter(i=>i.incompleteSources?.length||i.conflicts?.length)):'')+
 part(r,'跨报告冲突',r.crossReport)+part(r,'待补规格',r.pending)+part(r,'字段缺口',pairs(r.blocks))+part(r,'待核明细',r.details)+part(r,'报价空表',r.templates)+part(r,'可比组',r.groups)+part(r,({1:'规格分组',6:'全部商品',7:'分镜关联',15:'SKU 候选'})[r.id]||'检查明细',r.items)+'</div>'
}
function draw(){
 if(!data)return
 exportsByIndex=[]
 el('counts').innerHTML=Object.entries(names).map(([k,v])=>'<button class="count '+k+'" data-filter="'+k+'" aria-pressed="'+(filter===k)+'"><span>'+v+'</span><strong>'+data.rows.filter(x=>k==='all'||k===x.status).length+'</strong></button>').join('')
 const q=el('query').value.trim().toLowerCase(),stage=el('stage').value
 const rows=data.rows.filter(r=>(!stage||r.stage===stage)&&(filter==='all'||r.status===filter)&&[digits(r.id),r.area,r.title,r.reuse,r.summary,r.action,r.next].join(' ').toLowerCase().includes(q))
 el('total').textContent=rows.length+' 项'
 el('result').innerHTML=!rows.length?'<p class="empty">无匹配项，请切换分类或清空搜索。</p>':'<div class="cols labels"><span>编号</span><span>业务</span><span>卡点</span><span>程序</span><span>本批结果</span><span>状态</span></div>'+rows.map(r=>'<div class="record"><button class="line cols" data-row="'+r.id+'" aria-expanded="'+(open===r.id)+'"><span class="num">'+digits(r.id)+'</span><span class="area">'+esc(r.area)+'</span><b>'+esc(r.title)+'</b><span class="stage">'+esc(r.stage)+'</span><span class="summary">'+esc(r.summary)+'</span><span class="state '+r.status+'">'+names[r.status]+'</span><span class="chev">›</span></button>'+(open===r.id?show(r):'')+'</div>').join('')
}
async function load(force=false){
 el('refresh').disabled=true;el('refresh').textContent='核查中…'
 if(data)el('time').textContent='正在重新核查，当前显示上次结果…'
 try{
 const res=await fetch('/api/p0'+(force?'?refresh=1':''),{cache:'no-store'})
 if(!res.ok)throw Error()
 const d=await res.json()
 if(d.rows.length!==15)throw Error()
 data=d
 el('time').textContent=new Date(data.at).toLocaleString('zh-CN',{hour12:false})+'  ·  '+data.mode+(data.errors.length?'  ·  模块异常 '+data.errors.join('、'):'')
 draw()
 el('export').disabled=false
 }catch{
 el('time').textContent='核查失败，请检查经营补充.json 和本地服务。'+(data?'当前为旧结果。':'')
 if(!data)el('result').innerHTML='<p class="empty">暂无结果，请重新核查。</p>'
 }finally{el('refresh').disabled=false;el('refresh').textContent='重新核查'}
}
el('stage').onchange=draw;el('query').oninput=draw
el('refresh').onclick=()=>load(true)
el('export').onclick=()=>save('核查明细.json',JSON.stringify(data,null,2),'application/json')
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return
 if(b.dataset.filter){filter=b.dataset.filter;draw()}
 if(b.dataset.row){open=open===+b.dataset.row?0:+b.dataset.row;draw();document.querySelector('[data-row="'+b.dataset.row+'"]')?.focus({preventScroll:true})}
 if(b.dataset.csv!=null)csv(...exportsByIndex[Number(b.dataset.csv)])
})
load()
