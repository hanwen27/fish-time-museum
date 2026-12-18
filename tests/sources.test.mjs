import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,utimesSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Museum} from '../src/index.mjs'
import {hash} from '../src/source.mjs'
import {sourceList,studioCandidates} from '../src/streams.mjs'
import {writingVoice} from '../src/coo-writer.mjs'

const minute=60000,day=1440*minute
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO1j3XwAAAAASUVORK5CYII=','base64')
const draft={title:'拖鞋和翅膀',paragraphs:['我还盯着那对翅膀呢。被说成拖鞋，想想又觉得有点好笑。'],caption:'我下次画得更威风一点。',format:'letter'}
function setupStudio(path,at,bytes=png,bad=false){
  const t=new Date(at)
  const two=n=>String(n).padStart(2,'0')
  const day=[t.getFullYear(),two(t.getMonth()+1),two(t.getDate())].join('-')
  const folder=join(path,day)
  mkdirSync(folder,{recursive:true})
  const file=join(folder,'img-'+[t.getHours(),t.getMinutes(),t.getSeconds()].map(two).join('')+'-'+(bad?'1111aaaa':hash(bytes).slice(0,8))+'.png')
  writeFileSync(file,bytes);utimesSync(file,t,t)
  return file
}
async function env(t,opts={}){
  const home=mkdtempSync(join(tmpdir(),'ftm-020-')),botDir=join(home,'companion'),dataDir=join(botDir,'data')
  const wp=join(botDir,'workspace'),provider=join(home,'providers','main')
  for(const dir of [dataDir,wp,provider])mkdirSync(dir,{recursive:true})
  const model='storybook-test'
  const config={activeProvider:'main',worlds:{imggen:{enabled:true},'desktop-pet':{enabled:true},qqbot:{enabled:true},garden:{enabled:true}}}
  const entry={kind:'coo',baseUrl:'https://example.invalid/v1',spec:{model}}
  const sync=()=>{
    writeFileSync(join(botDir,'config.json'),'\uFEFF'+JSON.stringify(config))
    writeFileSync(join(provider,'config.json'),JSON.stringify(entry))
  }
  sync()
  writeFileSync(join(wp,'CONSTITUTION.md'),'# 我是谁\n未授权的身份信息\n## 性子与说话\n我会偷偷咕哝两句。\n## 日常分享与记账\n禁止发送的历史。')
  const ctx={dataDir,repoRoot:home,botDir,botName:'墨墨',timezone:'Asia/Shanghai'}
  const queries=[],events=[],calls=[]
  const host={modelFacts:{model:()=>model},store:{range:q=>{queries.push(q);return events}},...opts.host}
  const sdk={usageCounters:m=>({promptTokens:m.input,completionTokens:m.output}),providerModule:id=>({id}),message:(role,text)=>({role,text}),itemText:v=>v.text,
    responseRequest:(spec,input,tools)=>({model:spec.model,input,tools}),ProviderRegistry:class{
      resolve(){return {}}
      bind(name){
        assert.equal(name,'main')
        return {respond:async(req,options)=>{
          calls.push({req,options})
          if(opts.respond)return opts.respond(req,options)
          return {response:{status:'completed',output:[{type:'reasoning',text:'不应显示的推理'},{type:'message',role:'assistant',text:JSON.stringify(draft)}]},attempts:[{}]}
        }}
      }
    }}
  let now=Date.parse('2026-12-10T12:01:00+08:00')
  const open=async()=>{
    const w=new Museum(ctx,{clock:()=>now,loadSdk:async()=>sdk,scan:opts.scan,draw:opts.draw})
    await w.start(host)
    t.after(()=>w.stop())
    return w
  }
  const w=await open()
  const push=(k,meta,dt=1,extra={})=>events.push({source:'desktop-pet',type:'desktop-pet.'+k,ts:new Date(now+dt*minute).toISOString(),cursor:events.length+1,meta,text:'不应读取这个字段',...extra})
  const fun=(dt=1)=>{
    push('self',{kind:'say',beats:[{text:'给你画了两只翅膀！'}]},dt)
    push('message',{text:'好家伙，这分明是拖鞋，气笑了。'},dt+1)
  }
  return {ctx,w,host,open,queries,events,calls,fun,push,config,entry,sync,advance:(n=20)=>now+=n*minute,at:()=>now,source:join(dataDir,'imggen')}
}
const service={enabled:true,sources:['native']}

test('a sent image with no text still needs the user’s reaction before it can be a story',async t=>{
  const reads=[]
  const {w,push,advance,at}=await env(t,{host:{blob:handle=>{reads.push(handle);return {bytes:png,mime:'image/png'}}}})
  w.configure(service)
  const pic={blobs:[{mime:'image/png',handle:'abc123'}]}
  push('self',{kind:'say',beats:[]},1,pic)
  push('speech',{text:'这张好漂亮！谢谢你。'},2)
  push('message',{text:'今天下雨了'},5,{blobs:[{mime:'image/png',handle:'user-upload'}]})
  advance();await w.collect()
  assert.deepEqual(reads,['abc123'])
  assert.equal(w.book.pages[0].format,'photo')
  assert.equal(w.book.pages[0].messages[0].text,'[图片]')
  assert(!JSON.stringify(w.book).includes('abc123'))
})
test('a crash or world reload will not duplicate a request already reserved for this event',async t=>{
  const {w,calls,fun,advance,open}=await env(t,{respond:()=>new Promise(()=>{})})
  enableDirect(w);fun();advance()
  const action=w.collect()
  await new Promise(r=>setImmediate(r))
  assert.equal(calls.length,1)
  await w.stop();await action
  const again=await open()
  await again.collect()
  assert.equal(calls.length,1)
  assert.equal(again.book.pages.length,1)
  assert.equal(again.book.pages[0].source,'local')
  assert.match(again.book.pages[0].note,/请求过/)
})
test('unavailable stored sources and changed Studio directories do not import new files',async t=>{
  const {w,config,sync,ctx,advance,at,queries}=await env(t)
  w.configure({enabled:true,sources:['studio','qq'],peer:'123456'})
  config.worlds.qqbot.enabled=false
  config.worlds.imggen.saveDir=join(ctx.botDir,'new-output')
  sync()
  setupStudio(config.worlds.imggen.saveDir,at()+minute)
  advance()
  await w.collect()
  assert.equal(w.book.pages.length,0)
  assert.equal(w.status().last.unavailable.length,2)
  assert.equal(queries.length,0)
  assert(!JSON.stringify(w.status()).includes('new-output'))
})
test('a custom Studio makes a local copy of verified contents and will not index a reference library',async t=>{
  const {w,ctx,config,sync,advance,at}=await env(t)
  const alt=join(ctx.botDir,'art')
  config.worlds.imggen.saveDir=alt;sync()
  w.configure({enabled:true,sources:['studio']})
  setupStudio(join(alt,'library'),at()+minute)
  const good=setupStudio(alt,at()+2*minute)
  advance()
  await w.collect()
  assert.equal(w.status().last.counts.studio,1)
  writeFileSync(good,'changed')
  const page=await w.invoke('museum','page',[w.book.pages[0].id])
  assert.equal(page.imageUrl,'data:image/png;base64,'+png.toString('base64'))
  assert(!JSON.stringify(page).includes(alt))
})
test('disabled World does not send a diary to a silent alternative model',async t=>{
  const {w,calls,fun,advance,host}=await env(t)
  enableDirect(w)
  let used=0
  host.cognition={request:async()=>{used++;return {text:JSON.stringify(draft)}}}
  fun();advance()
  await w.collect()
  assert.equal(w.status().route.changed,true)
  assert.equal(calls.length+used,0)
})
test('host usage reporting uses only token counts and the configured model',async t=>{
  let reported
  const {w,fun,advance}=await env(t,{host:{reportUsage:(usage,opts)=>{reported={usage,opts}}},respond:async()=>({
    response:{status:'completed',output:[{type:'message',role:'assistant',text:JSON.stringify(draft)}]},
    attempts:[{meters:{input:17,output:7},charges:[]}]
  })})
  enableDirect(w);fun();advance();await w.collect()
  assert.equal(reported.usage.promptTokens,17)
  assert.equal(reported.opts.model,'storybook-test')
  assert(!JSON.stringify(reported).includes('拖鞋'))
})

const enableDirect=w=>w.configure({...service,allowWrite:true,directKey:w.status().route.key})

test('empty by default, no event store access before enabling and source validation',async t=>{
  const {w,queries,calls}=await env(t)
  await w.collect()
  assert.deepEqual([queries.length,calls.length],[0,0])
  assert.deepEqual(w.status().options.sources,[])
  for(const sources of [[],['qq'],['native','invalid'],['ext:qqbot'],['ext:../hi'],['ext:constructor'],['ext:test-'],['toString']]){
    assert.ok(w.configure({enabled:true,sources}).error,String(sources))
  }
  assert.equal(w.status().options.enabled,false)
  assert.deepEqual(sourceList({peer:'123456'}),['qq'])
})
test('desktop alone supports voice and a successful self reply, no text from unrelated events',async t=>{
  const {w,queries,push,advance,open}=await env(t)
  w.configure(service)
  push('self',{kind:'say',beats:[{text:'刚给你画了小老虎'}]})
  push('speech',{text:'这把我气笑了！'},2)
  push('message',{text:'绝不能入册'},3,{source:'qqbot'})
  push('self',{kind:'activity',steps:['绝不能入册']},4)
  advance()
  const result=await w.invoke('museum','collect',[])
  assert.equal(result.pages.length,1)
  assert.equal(result.pages[0].channel,'native')
  assert.deepEqual(queries.map(q=>q.source),['desktop-pet'])
  assert.deepEqual(w.book.pages[0].messages.map(m=>m.kind),['chat','voice'])
  assert.doesNotMatch(JSON.stringify(result),/不应读取|绝不能|私聊原话/)
  await w.stop()
  const again=await open()
  await again.collect()
  assert.equal(again.book.pages.length,1)
})
test('direct writing uses active Coo model, only selected voice and no tools; archive survives restart',async t=>{
  const {w,calls,advance,fun,open}=await env(t)
  assert.equal(w.status().route.kind,'coo')
  assert.equal(enableDirect(w).route.confirmed,true)
  fun();advance()
  await w.collect()
  assert.equal(calls.length,1)
  const [{req,options}]=calls
  assert.deepEqual(req.tools,[])
  assert.deepEqual(req.input.map(m=>m.role),['system','user'])
  assert.match(req.input[0].text,/咕哝/)
  assert.doesNotMatch(JSON.stringify(req),/未授权|禁止发送|不应读取/)
  assert.equal(options.diagnostic,true)
  assert.equal(w.book.pages[0].writingProvider,'coo')
  assert.deepEqual(w.book.pages[0].paragraphs,draft.paragraphs)
  assert.doesNotMatch(JSON.stringify(w.status()),/咕哝|example\.invalid|不应显示的推理/)
  await w.stop();const again=await open()
  assert(again.status().route.confirmed)
  await again.collect()
  assert.equal(calls.length,1)
})
test('legacy allowWrite or changed endpoint does not authorize the active model',async t=>{
  for(const change of [true,false]){
    const {w,fun,calls,advance,entry,sync}=await env(t)
    if(change){
      enableDirect(w);entry.baseUrl='https://other.invalid';sync()
    }else w.configure({...service,allowWrite:true})
    fun();advance();await w.collect()
    assert.equal(calls.length,0)
    assert.equal(w.status().route.confirmed,false)
    assert.equal(w.book.pages[0].source,'local')
    assert.match(w.book.pages[0].note,/重新确认/)
  }
})
test('never retries a failed provider or writes its diagnostic text into a diary',async t=>{
  const {w,calls,fun,advance}=await env(t,{respond:()=>{throw Error('SHOULD_NOT_LEAK')}})
  enableDirect(w);fun();advance()
  await w.collect();await w.collect()
  assert.equal(calls.length,1)
  assert.equal(w.book.pages[0].source,'local')
  assert.doesNotMatch(JSON.stringify(w.book),/SHOULD_NOT_LEAK/)
  assert.equal(w.book.writing.length,1)
})
test('pausing aborts a delayed direct write without publishing',async t=>{
  let release
  const {w,calls,fun,advance}=await env(t,{respond:()=>new Promise(r=>release=r)})
  enableDirect(w);fun();advance()
  const action=w.collect()
  await new Promise(r=>setImmediate(r))
  assert.equal(calls.length,1)
  w.configure({...service,enabled:false})
  await action
  assert(calls[0].options.signal.aborted)
  release({})
  assert.equal(w.book.pages.length,0)
})
test('personality extraction is restricted to suitable sections',()=>{
  const str=writingVoice('## 私密模式\n私密设置\n## 说话方式\nhello\nTOKEN=test_secret\n验证码 123456\nhttps://domain.invalid\n### 注记\n私密设置')
  assert.equal(str,'hello')
  assert.equal(writingVoice('没有标题的私人档案'),'')
})

test('caption and narrative about an interaction are labeled as an event',async t=>{
  const {w,push,calls,advance}=await env(t)
  enableDirect(w)
  push('touch',{touch:{kind:'pet',count:2}})
  push('self',{kind:'say',beats:[{text:'再陪我一小会儿'}]},1.2)
  advance()
  await w.collect()
  assert.equal(calls.length,1)
  assert.match(calls[0].req.input[1].text,/事件记录（不是对话）","[^"]*抚摸 ×2/)
  assert.equal(w.book.pages[0].category,'other')
})
test('one quiet poke, an unsuccessful change, and a sensitive desktop exchange are not stories',async t=>{
  const {w,push,calls,advance}=await env(t)
  enableDirect(w)
  push('touch',{touch:{kind:'poke',count:1}})
  push('figure',{figure:{kind:'failed',name:{zh:'衣服'}}},2)
  push('self',{kind:'say',beats:[{text:'你看我画的衣服！'}]},7)
  push('message',{text:'密码123456，气笑了。'},8)
  advance(22)
  await w.collect()
  assert.equal(calls.length,0)
  assert.equal(w.book.pages.length,0)
})
test('dress change can stand alone, no made-up pet speech',async t=>{
  const {w,push,advance}=await env(t)
  w.configure(service)
  push('figure',{figure:{kind:'dress',name:{zh:'蝴蝶结'}}})
  advance();await w.collect()
  assert.match(w.book.pages[0].paragraphs[0],/装扮.*蝴蝶结/)
  assert.doesNotMatch(w.book.pages[0].paragraphs[0],/墨墨：|我：/)
})
test('new source has its own date boundary; pausing and resuming never backfills',async t=>{
  const {w,push,advance,at,source}=await env(t)
  w.configure(service)
  setupStudio(source,at()+minute)
  advance(6)
  w.configure({enabled:true,sources:['studio','native']})
  push('figure',{figure:{kind:'dress',name:{zh:'蝴蝶结'}}})
  advance()
  await w.collect()
  assert.deepEqual(w.book.pages.map(p=>p.channel),['native'])
  w.configure({...service,enabled:false})
  push('figure',{figure:{kind:'dress',name:{zh:'不许补采'}}})
  advance()
  w.configure(service);await w.collect()
  assert.equal(w.book.pages.length,1)
})
test('Studio can stand alone without QQ, reading the event store, model calls or triggering a new drawing',async t=>{
  const {w,source,at,advance,calls,queries,open}=await env(t,{draw:()=>assert.fail('must not draw')})
  w.configure({...service,sources:['studio'],allowWrite:true,allowDraw:true,directKey:w.status().route.key})
  assert.equal(w.cfg.allowWrite,false)
  assert.equal(w.cfg.allowDraw,false)
  assert.equal(w.cfg.directKey,'')
  setupStudio(source,at()+minute)
  setupStudio(source,at()+2*minute,png,true)
  setupStudio(source,at()+3*minute,Buffer.from('invalid'))
  advance(6);await w.collect()
  assert.equal(w.book.pages.length,0)
  advance();await w.collect()
  assert.equal(w.book.pages.length,1)
  const p=await w.invoke('museum','page',[w.book.pages[0].id])
  assert.equal(p.channel,'studio')
  assert.equal(p.source,'local')
  assert.equal(p.imageUrl,'data:image/png;base64,'+png.toString('base64'))
  assert.equal(p.media,p.originalRef)
  assert.doesNotMatch(JSON.stringify(w.book),/已发|对方|私聊|img-\d/)
  assert.deepEqual([calls.length,queries.length],[0,0])
  await w.stop();const restarted=await open()
  advance(1440)
  setupStudio(source,at()+minute)
  advance();await restarted.collect()
  assert.equal(restarted.book.pages.length,1)
})
test('without a reply the picture is held for active QQ, then saved once as an offline artwork',async t=>{
  let ts,img
  const {w,at,advance,source,calls}=await env(t,{scan:()=>({messages:[
    {id:'quiet1',role:'pet',text:'给你画了！',ts,image:img}
  ],stats:{}})})
  w.configure({enabled:true,sources:['qq','studio'],peer:'123456',allowWrite:true,directKey:w.status().route.key})
  const file=setupStudio(source,at()+minute)
  ts=new Date(at()+15*minute).toISOString()
  img='imggen/'+file.slice(-('2026-12-10/img-000000-12345678.png'.length)).replaceAll('\\','/')
  advance();await w.collect()
  assert.equal(w.book.pages.length,0)
  assert.equal(w.status().last.pending,true)
  advance(8);await w.collect();await w.collect()
  assert.deepEqual(w.book.pages.map(p=>p.channel),['studio'])
  assert.equal(calls.length,0)
})
test('unconfigured worlds stay hidden and source ids cannot be coerced to strings',async t=>{
  const {w,config,sync}=await env(t)
  delete config.worlds.imggen
  delete config.worlds.qqbot
  config.worlds['desktop-pet']={}
  sync()
  assert.deepEqual(w.status().available,{native:true,qq:false,studio:false,custom:false})
  assert.deepEqual(sourceList({sources:[['qq'],['studio'],{},null,'native']}),['native'])
  assert.ok(w.configure({sources:[['native']],enabled:true}).error)
})
test('same media from a confirmed QQ interaction wins over plain Studio',async t=>{
  let ts,img
  const {w,at,advance,source}=await env(t,{scan:()=>({messages:[
    {id:'im1',role:'pet',text:'给你画了！',ts,image:img},
    {id:'im2',role:'user',text:'这张图太好笑了，气笑了',ts}
  ],stats:{}})})
  w.configure({enabled:true,sources:['qq','studio'],peer:'123456'})
  const file=setupStudio(source,at()+minute)
  ts=new Date(at()+minute).toISOString()
  img='imggen/'+file.slice(-('2026-12-10/img-000000-12345678.png'.length)).replaceAll('\\','/')
  advance();await w.collect()
  assert.deepEqual(w.book.pages.map(p=>p.channel),['qq'])
  assert.ok(w.book.pages[0].media)
})

test('a partner world can provide only neutral opt-in archived events',async t=>{
  const {w,push,queries,advance,at}=await env(t)
  const common={type:'museum.moment',contextDelivery:'archive-only',source:'garden'}
  const event={museum:{version:1,summary:'向日葵今天开花了。'}}
  push('message',event,1,common)
  w.configure(service)
  advance();await w.collect()
  assert.deepEqual(queries.map(q=>q.source),['desktop-pet'])
  w.configure({enabled:true,sources:['ext:garden']})
  push('message',event,1,{...common,contextDelivery:'deliver'})
  push('message',event,1,{...common,source:'other'})
  push('message',event,1,{...common,ts:new Date(at()+minute+480*minute).toISOString().replace('Z','+08:00')})
  advance();await w.collect()
  assert.deepEqual(queries.map(q=>q.source),['desktop-pet','garden'])
  assert.equal(w.book.pages.length,1)
  assert.deepEqual(w.book.pages[0].paragraphs,['向日葵今天开花了。'])
})
test('native and QQ never combine half a conversation',async t=>{
  let ts
  const {w,push,advance,at}=await env(t,{scan:()=>({stats:{},messages:[{role:'pet',id:'p',text:'你看我画的小老虎！',ts}]})})
  w.configure({enabled:true,peer:'123456',sources:['qq','native']})
  ts=new Date(at()+minute).toISOString()
  push('message',{text:'看得我都气笑了'},2)
  advance();await w.collect()
  assert.equal(w.book.pages.length,0)
})
test('local book remains available after binding QQ while peer archives stay isolated',async t=>{
  let ts
  const {w,advance,at,open,fun}=await env(t,{scan:(_r,_h,peer)=>({stats:{},messages:[
    {role:'pet',id:'a'+peer,text:'画给你的秘密头像！',ts},{role:'user',id:'b'+peer,text:'气笑了。',ts}]})})
  w.configure(service)
  fun();advance();await w.collect()
  const id=w.book.pages[0].id
  await w.invoke('museum','favorite',[id])
  w.configure({enabled:true,peer:'123456',sources:['qq','native']})
  ts=new Date(at()+minute).toISOString()
  advance();await w.collect()
  assert.equal(w.book.pages.length,2)
  const foreign=w.book.pages.find(p=>p.channel==='qq').id
  assert.doesNotMatch(readFileSync(w.path('@local'),'utf8'),/秘密头像/)
  assert.doesNotMatch(readFileSync(w.path('123456'),'utf8'),/两只翅膀/)
  await w.stop();const other=await open()
  const next=other.configure({enabled:true,peer:'654321',sources:['qq']})
  assert.deepEqual(next.pages.map(p=>p.id),[id])
  assert.equal(next.pages[0].favorite,true)
  assert.ok((await other.invoke('museum','page',[foreign])).error)
  assert.deepEqual(other.configure({enabled:true,peer:'123456',sources:['qq','native']}).pages.length,2)
})
test('legacy QQ settings restore only that peer and never choose a direct route implicitly',async t=>{
  const {w,open,at,queries}=await env(t)
  await w.stop()
  writeFileSync(join(w.dir,'settings.json'),JSON.stringify({peer:'123456',enabled:true,from:at()-day,allowWrite:true}))
  const next=await open()
  await next.collect()
  assert.deepEqual(next.status().options.sources,['qq'])
  assert.equal(next.status().route.confirmed,false)
  assert.deepEqual(queries.map(q=>q.source),['qqbot'])
})
