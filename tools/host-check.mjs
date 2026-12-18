// Run against Coo's checked-out SDK and an unpacked package. No live account, QQ or model.
import {join,resolve,basename} from 'node:path'
import {pathToFileURL} from 'node:url'
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync,cpSync,utimesSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
const [sdk,pkg]=process.argv.slice(2).map(p=>resolve(p))
const root=mkdtempSync(join(tmpdir(),'museum-check-'))
const dir=join(root,'extensions')
process.env.CORTICO_EXTENSIONS_DIR=dir
const load=rel=>import(pathToFileURL(join(sdk,'src',rel)).href)
const {loadExtensions}=await load('extensions.ts')
const {JsonlEventStore}=await load('core/event-store.ts')
const {ToolCallLog}=await load('core/tool-log.ts')
const meta=JSON.parse(readFileSync(join(pkg,'package.json'),'utf8'))
const dest=join(dir,'node_modules',meta.name)
mkdirSync(dest,{recursive:true})
for(const file of ['src','dist','package.json','assets'])cpSync(join(pkg,file),join(dest,file),{recursive:true})
writeFileSync(join(dir,'package.json'),JSON.stringify({private:true,dependencies:{[meta.name]:'file:./museum'}}))
const set=await loadExtensions(root)
assert.ok(set.records[0]?.loaded,set.records[0]?.reason?.('zh')||'package rejected')
assert.equal(set.worlds.length,1)
assert.ok(set.webUiAssets.length)
const def=set.worlds[0]
const dataDir=join(root,'data'),run='r-20261215-230000-1234'
const runDir=join(dataDir,'runs',run)
mkdirSync(runDir,{recursive:true})
const store=new JsonlEventStore({dataDir,run,timezone:'Asia/Shanghai'})
const log=new ToolCallLog(join(runDir,'toolcalls.jsonl'),{run,timezone:'Asia/Shanghai'})
writeFileSync(join(root,'config.json'),JSON.stringify({worlds:{qqbot:{enabled:true},imggen:{enabled:true},garden:{enabled:true},'desktop-pet':{enabled:true}}}))
const ctx={dataDir,botDir:root,botName:'测试鱼',timezone:'Asia/Shanghai',cfg:{...def.defaults(),enabled:true}}
const w=def.create(ctx)
await w.start({store})
const api=(method,...args)=>w.webUi().invoke('museum',method,args)
try{
  const start=Date.now()-1000
  w.clock=()=>start
  await api('configure',{enabled:true,peer:'123456'})
  log.write({tool:'qq_send',mod:'qqbot',role:'main',args:{to:'private:123456',text:'[表情包:画.png]'},durMs:5,chars:16,receipt:'已向 私聊 发送 1/1 段。'})
  store.append({ts:new Date(Date.now()+1500).toISOString(),source:'qqbot',origin:'external',type:'qq.message',senderKey:'private:123456',meta:{conv:'private:123456',user:123456},text:'【QQ私聊 时间 鱼(QQ:123456)】：#1 你把我画成面包了，气笑了'})
  w.clock=()=>start+1200000
  const discover=await api('historyPreview',{requestId:'qa-qq-preview-001',sources:['qq'],period:'7',peer:'123456'})
  assert.equal(discover.cards?.length,1,JSON.stringify(discover.stats||discover.error))
  assert.equal(discover.cards[0].category,'art')
  assert.equal((await api('list')).pages.length,0)
  await api('historyClose',{requestId:'qa-qq-preview-001'})
  assert.ok((await api('historySave',{token:discover.token,ids:[discover.cards[0].id]})).error)
  const list=await api('collect')
  assert.equal(list.pages?.length,1,JSON.stringify(list.last||list.error))
  const page=await api('page',list.pages[0].id)
  assert.equal(page.format,'illustration')
  assert.equal(page.autoArt,'studio')
  assert.equal(page.imageUrl,null)
  assert.deepEqual(await api('setArt',{id:page.id,art:'rain'}),{ok:true})
  assert.equal((await api('page',page.id)).chosenArt,'rain')
  await api('setArt',{id:page.id,art:''})
  assert.equal((await api('page',page.id)).autoArt,'studio')
  const css=set.webUiAssets[0].cssBytes
  assert.deepEqual(css,readFileSync(join(dest,'dist/webui.css')))
  assert.ok(css.includes(readFileSync(join(dest,'assets/OFL-FTM-Ink.txt'))))
  const binary=Buffer.from(css.toString().match(/data:font\/woff2;base64,([\w+/=]+)/)[1],'base64')
  assert.equal(binary.toString('ascii',0,4),'wOF2')
  assert.equal(binary.readUInt32BE(8),binary.length)
  assert.equal((css.toString().match(/background-image:url\("data:image\/jpeg;base64,/g)||[]).length,2)
  assert.equal(page.source,'local')
  assert.ok(!('writingMode' in list.options))
  assert.ok(!set.webUiAssets[0].jsBytes.includes('轻度润笔'))
  assert.ok(!set.webUiAssets[0].jsBytes.includes('penGuide'))
  assert.equal(list.options.allowWrite,false)
  const beforeModeChange=await api('page',page.id)
  assert.deepEqual(beforeModeChange,{...page,chosenArt:''})
  const changed=await api('configure',{enabled:true,writingMode:'literary',allowWrite:false,separateWriter:true})
  assert.ok(!('writingMode' in changed.options))
  assert.equal(changed.options.separateWriter,false)
  assert.deepEqual(await api('page',page.id),beforeModeChange)
  const {reviewDraft}=await import(pathToFileURL(join(dest,'src/ink-editor.mjs')).href)
  assert.equal(reviewDraft({title:'今天',paragraphs:['今天真是美好的一天。']},page).page,null)
  assert.equal(reviewDraft({title:'气笑了',paragraphs:['他说「气笑了」。']},page).page.paragraphs.length,1)
  assert.equal(typeof (await import(pathToFileURL(join(dest,'dist/webui.js')).href)).default.panels.museum.mount,'function')
  // Continue into a second day with two independent sources. Check precisely
  // the same archive envelope that Coo builds when pushEvent has deliver:false.
  const next=start+26*3600000
  w.clock=()=>next
  const enabled=await api('configure',{enabled:true,sources:['native','qq','studio','ext:garden']})
  assert.deepEqual(enabled.options.sources,['native','qq','studio','ext:garden'])
  const at=new Date(next+61000)
  const pad=n=>String(n).padStart(2,'0')
  const day=[at.getFullYear(),pad(at.getMonth()+1),pad(at.getDate())].join('-')
  const time=[at.getHours(),at.getMinutes(),at.getSeconds()].map(pad).join('')
  const img=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO1j3XwAAAAASUVORK5CYII=','base64')
  const destDir=join(dataDir,'imggen',day)
  const output=join(destDir,'img-'+time+'-'+createHash('sha256').update(img).digest('hex').slice(0,8)+'.png')
  mkdirSync(destDir,{recursive:true})
  writeFileSync(output,img)
  utimesSync(output,at,at)
  const summary='共同种下的第一株薄荷长出了新叶。'
  const event={type:'museum.moment',source:'garden',origin:'internal',ts:new Date(next+63000).toISOString(),
    text:'花园纪念事件',meta:{museum:{version:1,summary}},contextDelivery:'archive-only'}
  store.append(event)
  store.append({...event,source:'other',meta:{museum:{version:1,summary:'没有授权的事件。'}}})
  store.append({...event,contextDelivery:'deliver',meta:{museum:{version:1,summary:'发给主聊天的活动。'}}})
  w.clock=()=>next+1200000
  const findStudio=await api('historyPreview',{requestId:'qa-diary-images-02',sources:['studio','qq'],period:'30',peer:'123456'})
  assert.deepEqual(findStudio.cards?.map(c=>c.channel),['studio'])
  assert((await api('historyPhoto',{token:findStudio.token,id:findStudio.cards[0].id})).imageUrl.startsWith('data:image/png'))
  await api('historyClose',{requestId:'qa-diary-images-02'})
  // A brand new world without an adapter can be found on the real store.
  const board=join(dataDir,'museum-exports')
  mkdirSync(board,{recursive:true})
  writeFileSync(join(board,'orchard.json'),JSON.stringify({version:1,world:'orchard',moments:[
    {id:'apple-1',at:at.toISOString(),status:'happened',kind:'growth',title:'苹果红了',summary:'树上有一颗红苹果。'}
  ]}))
  store.append({...event,type:'garden.achievement.unlocked',text:'验收用的无关字段',meta:{title:'开花',summary:'角落开出一朵花。'}})
  const discovered=await api('discoverWorlds')
  assert.deepEqual(discovered.found.sort(),['ext:garden','facts:garden'])
  assert(discovered.worlds.sources.some(x=>x.channel==='feed:orchard'))
  const worldReview=await api('historyPreview',{requestId:'qa-world-event-03',sources:['feed:orchard','ext:garden','facts:garden'],period:'7'})
  assert.deepEqual(worldReview.cards.map(c=>c.channel).sort(),['ext:garden','facts:garden','feed:orchard'])
  assert(!JSON.stringify(worldReview).includes('验收用的无关字段'))
  assert.equal((await api('list')).pages.length,1)
  await api('historyClose',{requestId:'qa-world-event-03'})
  console.log('PASS real Coo store / opt-in discovery / archived postcard / existing achievement / external storybook / local preview')
  const three=await api('collect')
  assert.deepEqual(three.pages.map(p=>p.channel).sort(),['ext:garden','qq','studio'])
  const archive=await api('page',three.pages.find(p=>p.channel==='studio').id)
  const mint=await api('page',three.pages.find(p=>p.channel==='ext:garden').id)
  assert.equal(archive.imageUrl,'data:image/png;base64,'+img.toString('base64'))
  assert.deepEqual(mint.messages.map(m=>m.text),[summary])
  assert.equal((await api('collect')).pages.length,3)
  await w.stop()
  const again=def.create(ctx)
  await again.start({store})
  try{
    const reloaded=await again.webUi().invoke('museum','list',[])
    assert.deepEqual(reloaded.pages.map(p=>p.id),three.pages.map(p=>p.id))
  }finally{await again.stop()}
  console.log('PASS history preview / QQ / Studio originals + archive-only contributor + QQ / restart persistence')
  console.log('PASS',def.id,meta.version,'loader + offline WOFF2 + license + both embedded atlases + real event store + tool log + panel + swap / restore + writing settings / safeguards')
}finally{await w.stop()}
