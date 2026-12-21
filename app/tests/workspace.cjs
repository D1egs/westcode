// Run against npm run dev -- --host 127.0.0.1 with Playwright and Chrome installed.
// All backend requests go to a local fixture. No account or real sessions are used.
const {chromium}=require('playwright')
;(async()=>{
 const b=await chromium.launch({channel:'chrome'})
 try{
 const size={width:1280,height:800}
 const p=await b.newPage({viewport:size})
 const wait=n=>p.waitForTimeout(n),key=async k=>{await p.keyboard.press(k);await wait(250)}
 const model={providerID:'fixture',id:'local',name:'Local',limit:{context:200000}}
 let replies=0
 const session={id:'fixture-1',title:'Fixture',model,location:{directory:'C:/example'},time:{created:1,updated:1}}
 await p.route('**/fixture-api/**',r=>{
   const url=new URL(r.request().url())
   const data=url.pathname.endsWith('/permission') && replies<2 ?[{id:'p1',sessionID:session.id,action:'edit',resources:['*']}]:url.pathname.endsWith('/session')?[session,{...session,id:'fixture-2',title:'Second'}]:url.pathname.endsWith('/model')?[model,{...model,providerID:'second',name:'Alternate'}]:[]
   return r.fulfill({json:{data}})
 })
 await p.addInitScript(()=>{
   window.__TAURI_INTERNALS__={
    metadata:{currentWindow:{label:'main'},currentWebview:{label:'main'}},
    transformCallback:()=>1,
    invoke:async cmd=>({backend:{url:location.origin+'/fixture-api',auth:'fixture',pid:1},app_mode:'offline',
     skill_list:[],mcp_names:[],obsidian_vaults:[],account_list:[],apps_list:[],themes:[],list_files:[],git_status:[],list_dir:[],
     discover_index:{sources:{},entries:[]},project_commands:[]}[cmd]??null)
   }
 })
 await p.goto('http://127.0.0.1:1420')
 await p.locator('.fgroup .row-chat').first().waitFor()
 const assert=require('node:assert/strict')
const input=p.locator('.composer textarea:visible').first()
const row=p.locator('.fgroup .row-chat').first()
const get=()=>input.inputValue()
await input.fill('unsent note')
await row.click()
const ask=p.getByRole('alertdialog',{name:'Permission needed'})
await ask.getByText('All resources (*)').waitFor()
assert.equal(await ask.getByText('Allow once').evaluate(el=>el===document.activeElement),false)
await p.route('**/permission/p1/reply',route=>{
 assert.equal(route.request().postDataJSON().decision,'reject')
 return route.fulfill(++replies===1?{status:503,body:'retry'}:{json:{}})
})
await ask.getByText('Deny').click()
await p.locator('.toast').filter({hasText:'retry'}).first().waitFor()
await ask.getByText('Deny').click()
await ask.waitFor({state:'hidden'})
assert.equal(replies,2)
console.log('PASS wildcard permission, focus safety and denial retry')
await input.fill('first thread note')
await key('Control+n')
assert.equal(await get(),'unsent note')
await row.click()
assert.equal(await get(),'first thread note')
console.log('PASS independent drafts')
await p.route('**/fixture-api/api/session/*/prompt',route=>route.fulfill({status:503,body:'test failure'}))
await input.fill('retry this')
await key('Enter')
await p.waitForFunction(()=>document.querySelector('.composer textarea')?.value==='retry this')
assert.equal(await get(),'retry this')
console.log('PASS failed send restored')
const second=p.locator('.fgroup .row-chat').nth(1)
let resolveRequest
const held=new Promise(resolve=>{resolveRequest=resolve})
await p.route('**/fixture-1/prompt',route=>resolveRequest(route))
await input.fill('return to first')
await key('Enter')
const request=await held
await second.click()
await input.fill('keep this separate')
await request.fulfill({status:503,body:'background failure'})
await p.locator('.toast').filter({hasText:'background failure'}).waitFor()
assert.equal(await get(),'keep this separate')
await row.click()
assert.equal(await get(),'return to first')
console.log('PASS delayed failure stayed with original session')
await p.route('**/fixture-api/api/session/*',route=>route.request().method()==='DELETE'?route.fulfill({status:503,body:'test failure'}):route.fallback())
await row.hover()
await row.locator('[aria-label="Chat options"]').click()
await p.locator('.row-menu .danger').click()
const rejected=p.waitForResponse(r=>r.request().method()==='DELETE' && r.status()===503)
await p.locator('.dlg .danger').click()
await rejected
await p.locator('.toast').filter({hasText:'fixture-1:'}).first().waitFor()
assert.equal(await row.count(),1)
console.log('PASS failed deletion retained')
await key('Control+n')
for(let width of [1280,800,680]){
 await p.setViewportSize({width,height:640})
 await p.locator('.model-chip').click()
 await p.locator('.model-pk').waitFor()
 await wait(300)
 const r=await p.locator('.model-pk').boundingBox()
 console.log(width,r)
 assert(r.x>=0&&r.y>=0&&r.x+r.width<=width&&r.y+r.height<=640)
 await key('Escape')
}
console.log('PASS picker bounds')
await p.locator('.model-chip').click()
await p.locator('.pk-q input').fill('second/local')
await p.locator('.pk-i').filter({hasText:'Alternate'}).waitFor()
await p.locator('.pk-q input').press('Enter')
await p.locator('.model-pk').waitFor({state:'hidden'})
console.log(await p.locator('.model-chip').innerText(),await p.evaluate(()=>localStorage.getItem('oc:model')))
assert.equal(await p.locator('.model-chip').getAttribute('title'),'Second / local')
await p.locator('.model-chip').click()
assert.equal(await p.locator('.pk-i').count(),2)
await key('Escape')
console.log('PASS provider-qualified selection and unique recent models')
await p.setViewportSize(size)
await p.locator('button[title^="Skills,"]').click()
let q=p.locator('.lib-search input')
await q.fill('no-skill-xyz')
await p.getByText('Clear filters').click()
await q.fill('write tests')
assert(await p.locator('.lib-card').count()>0)
await p.locator('.lib-rail button').filter({hasText:'Resources'}).click()
assert.equal(await q.inputValue(),'')
await p.evaluate(()=>{let a=window.__TAURI_INTERNALS__,fn=a.invoke;a.invoke=async(cmd,args)=>{if(cmd==='kb_save_resources')window.resources=JSON.parse(args.json);return fn(cmd,args)}})
const count=await p.locator('.lib-card').count()
await p.locator('.lib-card .lib-tg').first().click()
await p.waitForFunction(n=>window.resources?.length===n,count-1)
assert.equal(await p.evaluate(()=>window.resources.some(x=>x.name==='Lucide')),false)
await p.getByText('Enabled only').click()
assert.equal(await p.locator('.lib-card').count(),count-1)
console.log('PASS library search, tab reset, disabled resource excluded from MCP')
await p.evaluate(()=>{
 const api=window.__TAURI_INTERNALS__,invoke=api.invoke
 let fail=true
 api.invoke=async(cmd,args)=>{
   if(cmd==='skill_set' && fail){fail=false;throw Error('fixture write failed')}
   return invoke(cmd,args)
 }
})
await p.locator('.lib-card .lib-tg').first().click()
await p.waitForFunction(()=>!document.querySelector('.lib-card .lib-tg').disabled)
assert.equal(await p.evaluate(()=>window.resources.length),count-1)
assert.equal(await p.locator('.lib-card').count(),count-1)
console.log('PASS resource write rollback')
await key('Escape')
assert.equal(await p.locator('.lib').count(),0)
console.log('PASS library Escape')

 }finally{await b.close()}
})()
