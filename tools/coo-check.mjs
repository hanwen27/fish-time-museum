// Offline integration harness, run with Node 24+. No deployment root or key file is used.
// node --disable-warning=ExperimentalWarning tools/coo-check.mjs <sdk> <unpacked museum> <provider package>
import {registerHooks,stripTypeScriptTypes,syncBuiltinESMExports} from 'node:module'
import {join,resolve} from 'node:path'
import net from 'node:net'
import {pathToFileURL,fileURLToPath} from 'node:url'
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync,cpSync} from 'node:fs'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'

let network=0,calls=0
const block=()=>{network++;throw Error('External connection blocked by isolated test')}
net.Socket.prototype.connect=block
syncBuiltinESMExports()
const [sdk,pkg,provider]=process.argv.slice(2).map(p=>resolve(p))
const repo=join(sdk,'src'),url=f=>pathToFileURL(f).href
const home=mkdtempSync(join(tmpdir(),'museum-coo-isolated-'))
const botDir=join(home,'companion'),dataDir=join(botDir,'data'),dir=join(home,'extensions'),target=join(home,'providers','sandbox')
const load=p=>import(url(join(repo,p)))
const model='gemini-3.8-flash',persona='只属于这个虚构桌宠的语气'
const draft={title:'面包的翅膀',paragraphs:['我给小老虎画的翅膀，再看一眼，怎么真像两只拖鞋。'],format:'letter',caption:'最后还不是乖乖存图了！',
  innerVoice:'再给我一支笔，我八成还会先画那对翅膀。'}
const text=JSON.stringify(draft)
const inspect=input=>{
  const s=JSON.stringify(input)
  assert(s.includes('面包')&&s.includes(persona)&&!s.includes('不许进入写作')&&!s.includes('敏感诊断'))
  assert(s.includes('innerVoice'))
}
globalThis.fetch=async(address,init)=>{
  assert.equal(new URL(address).hostname,'example.invalid')
  const req=JSON.parse(init.body)
  assert.equal(req.model,model)
  assert(!req.tools?.length)
  inspect(req)
  calls++
  const usage={prompt_tokens:42,completion_tokens:11,total_tokens:53}
  if(!req.stream)return Response.json({id:'local',model,usage,object:'chat.completion',choices:[{index:0,message:{role:'assistant',content:text},finish_reason:'stop'}]})
  const chunk={id:'local',model,usage,object:'chat.completion.chunk',created:1,choices:[{index:0,delta:{role:'assistant',content:text},finish_reason:'stop'}]}
  return new Response('data: '+JSON.stringify(chunk)+'\n\ndata: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}})
}
for(const d of [join(botDir,'workspace'),dataDir,target,dir])mkdirSync(d,{recursive:true})
process.env.CORTICO_EXTENSIONS_DIR=dir
registerHooks({
  resolve(s,ctx,next){
    if(s.startsWith('cortico/'))return {url:url(join(repo,s.slice(8))),shortCircuit:true}
    return next(s,ctx)
  },
  load(href,ctx,next){
    if(href.startsWith('file:')&&href.endsWith('.ts')){
      const f=fileURLToPath(href)
      return {format:'module',source:stripTypeScriptTypes(readFileSync(f,'utf8'),{mode:'transform',sourceUrl:href}),shortCircuit:true}
    }
    return next(href,ctx)
  }
})
const {registerProviderModules}=await load('providers/registry.ts')
const module=(await import(url(join(provider,'src/index.ts')))).default
const kind=module.id
assert(['coo','gemini-gateway'].includes(kind))
const isGateway=kind==='gemini-gateway'
const adapter={...module,create(...args){
  const instance=module.create(...args)
  if(isGateway){
    const gateway=instance.client.client
    // The fake deployment has no accounts. Keep protocol encoding and stream handling real.
    gateway.options.auth={enabled:()=>true,selectAccounts:()=>['sandbox'],accessTokenFor:async()=> 'offline-fixture-only'}
    gateway.streamGrpcAttempt=async function*(input,route,headers,signal,conv,meta){
      inspect(input)
      assert(!input.tools?.length)
      assert.equal(gateway.options.temporaryChat,true)
      calls++
      meta({completed:true,status:200,observed:true})
      yield {candidates:[{content:{parts:[{text}]},finishReason:'STOP'}],modelVersion:model,usageMetadata:{promptTokenCount:42,candidatesTokenCount:11,totalTokenCount:53}}
    }
  }
  return instance
}}
registerProviderModules([adapter])
writeFileSync(join(botDir,'config.json'),JSON.stringify({activeProvider:'sandbox',worlds:{'desktop-pet':{enabled:true}}}))
writeFileSync(join(botDir,'workspace','CONSTITUTION.md'),'# 测试\n## 性子与说话\n'+persona+'\n## 私密模式\n不许进入写作')
writeFileSync(join(target,'config.json'),JSON.stringify({kind,baseUrl:'https://example.invalid/v1',spec:{model,thinking:false},
  options:isGateway?{protocol:'robin',authMode:'auto'}:{protocol:'chat'}}))

const {loadExtensions}=await load('extensions.ts')
const {JsonlEventStore}=await load('core/event-store.ts')
const name=JSON.parse(readFileSync(join(pkg,'package.json'),'utf8')).name
const dest=join(dir,'node_modules',name)
mkdirSync(dest,{recursive:true})
for(const file of ['src','dist','package.json','assets'])cpSync(join(pkg,file),join(dest,file),{recursive:true})
writeFileSync(join(dir,'package.json'),JSON.stringify({private:true,dependencies:{[name]:'file:./museum'}}))
const set=await loadExtensions(home)
assert.ok(set.records[0]?.loaded,set.records[0]?.reason?.('zh')||'package rejected')
const def=set.worlds[0]
const store=new JsonlEventStore({dataDir,run:'r-20261216-111111-abcd',timezone:'Asia/Shanghai'})
const start=Date.now()
const w=def.create({repoRoot:sdk,botDir,dataDir,botName:'测试鱼',timezone:'Asia/Shanghai',cfg:{...def.defaults(),enabled:true}})
const api=(method,...args)=>w.webUi().invoke('museum',method,args)
w.clock=()=>start
const reports=[]
await w.start({store,modelFacts:{model:()=>model},reportUsage:(value,opts)=>reports.push({value,opts})})
try{
  const state=await api('list')
  assert.ok(state.canWrite&&state.route.kind==='coo')
  assert(!state.options.enabled&&!state.route.confirmed)
  const cfg=await api('configure',{sources:['native'],enabled:true,allowWrite:true,directKey:state.route.key})
  assert.ok(cfg.route.confirmed&&cfg.options.allowWrite)
  assert.equal(calls,0)
  const put=(type,meta,ms)=>store.append({type:'desktop-pet.'+type,ts:new Date(start+ms).toISOString(),source:'desktop-pet',
    text:'敏感诊断',origin:'external',meta,contextDelivery:type==='self'?'archive-only':'deliver'})
  put('self',{kind:'say',beats:[{text:'给你画了只小老虎，翅膀是不是很威风！'}]},1000)
  put('speech',{text:'你管这个穿拖鞋的面包叫老虎？'},3000)
  put('message',{text:'气笑了，等一下，先把原图发我，我要存。'},5000)
  w.clock=()=>start+1200000
  const result=await api('collect')
  const item=result.pages?.[0]
  assert.equal(result.pages?.length,1,JSON.stringify(result.last||result.error))
  assert.equal(item.writingProvider,'coo',JSON.stringify({note:item.note,calls,network}))
  const page=await api('page',item.id)
  assert.equal(page.channel,'native')
  assert.equal(page.source,'pet')
  assert.equal(page.caption,'')
  assert.equal(page.innerVoice,draft.innerVoice)
  assert.deepEqual(page.paragraphs,draft.paragraphs)
  assert(!JSON.stringify(page).includes(persona))
  await api('collect')
  assert.equal(calls,1)
  assert.equal(network,0)
  assert.equal(reports.length,1,'only one reported usage')
  assert.equal(reports[0].opts.model,model)
  assert.equal(reports[0].value.promptTokens,42)
  assert.equal(reports[0].value.completionTokens,11)
  assert(!JSON.stringify(reports).includes('面包'))
  // A manual recovery works even when both background switches are off.
  const paused=await api('configure',{enabled:false,sources:[],allowWrite:false})
  assert.equal(paused.options.enabled,false)
  put('self',{kind:'say',beats:[{text:'这次我画的面包是不是像个小老虎？'}]},1800000)
  put('message',{text:'你画的那对翅膀怎么像两只拖鞋，气笑了！'},1810000)
  w.clock=()=>start+3600000
  const preview=await api('historyPreview',{requestId:'qa-native-021-demo',period:'7',sources:['native']})
  assert.equal(preview.cards?.length,1,JSON.stringify(preview.stats||preview.error))
  const saved=await api('historySave',{token:preview.token,ids:[preview.cards[0].id]})
  assert.equal(saved.added,1)
  assert.equal(calls,1)
  const auth={id:saved.first,key:saved.state.onePage.key,approve:true}
  const written=await api('writeHistory',auth)
  assert.equal(written.pages?.length,2,written.error)
  assert.equal(written.options.allowWrite,false)
  assert.equal(written.options.enabled,false)
  assert.equal(written.onePage.remaining,0)
  const restored=await api('page',saved.first)
  assert.equal(restored.writingProvider,'coo')
  assert.equal(restored.recovered,true)
  assert.equal(restored.messages.length,2)
  assert.ok((await api('writeHistory',auth)).error)
  assert.equal(calls,2);assert.equal(reports.length,2);assert.equal(network,0)
  // The same provider must respect the existing cap across live, manual and deferred requests.
  put('self',{kind:'say',beats:[{text:'纸飞机没飞起来，我画的面包也有翅膀呀。'}]},3800000)
  put('message',{text:'你真把面包画出翅膀了，可把我气笑了！'},3810000)
  w.clock=()=>start+5400000
  const extra=await api('historyPreview',{requestId:'qa-native-030-demo',period:'7',sources:['native']})
  assert.equal(extra.cards.length,1)
  const imported=await api('historySave',{token:extra.token,ids:[extra.cards[0].id]})
  assert.equal(imported.state.batch.groups.length,1)
  const approve={key:imported.state.onePage.key,approve:true,rate:1,seals:[imported.state.batch.groups[0].seal]}
  const planned=await api('startBackfill',approve)
  assert.equal(planned.batch.active,true)
  await w.backfill.run()
  assert.equal(calls,2)
  w.clock=()=>start+90000000
  await w.backfill.run()
  const done=await api('list')
  assert.equal(done.batch.jobs[0].state,'written')
  assert.equal(done.batch.active,false)
  assert.equal(done.options.enabled,false)
  assert.equal(done.pages.find(p=>p.id===imported.first)?.writingProvider,'coo')
  assert.equal(calls,3)
  assert.equal(reports.length,3)
  assert.equal(network,0)
  // Opt in once. Leave the UI closed while the normal scheduler chooses a saved story.
  put('self',{kind:'say',beats:[{text:'昨天面包画成老虎，今天我忘了给它画尾巴！'}]},90100000)
  put('message',{text:'我终于知道了，你那只面包老虎连尾巴都是拖鞋，气笑了！'},90200000)
  w.clock=()=>start+92000000
  const found=await api('historyPreview',{requestId:'qa-native-040-demo',period:'7',sources:['native']})
  assert.equal(found.cards.length,1)
  const old=await api('historySave',{token:found.token,ids:[found.cards[0].id]})
  const pref=await api('configure',{enabled:false,sources:['native'],allowWrite:true,directKey:old.state.route.key,
    revisit:true,revisitKey:old.state.onePage.key})
  assert.equal(pref.options?.revisit,true,pref.error)
  await w.tick()
  assert.equal(calls,3)
  w.clock=()=>start+182000000
  assert.equal((await api('page',old.first)).source,'local')
  await api('list')
  assert.equal(calls,3)
  await Promise.all([w.tick(),w.tick()])
  const remembered=await api('page',old.first)
  assert.equal(remembered.writingProvider,'coo')
  assert.equal(remembered.innerVoice,draft.innerVoice)
  assert(remembered.writtenOn>remembered.date)
  assert.equal(calls,4)
  assert.equal(reports.length,4)
  assert.equal(network,0)
  console.log('PASS',kind,'offline SDK / auto + manual + batch + quiet / usage',calls,'external connections',network)
}finally{await w.stop()}
