import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Museum} from '../src/index.mjs'
import {hash} from '../src/source.mjs'
import {propose,canDraft,keepLive,siftHistory} from '../src/curation.mjs'
import {keepsakeLabel} from '../src/keepsake.mjs'
const DAY=86400000,base=Date.parse('2026-12-16T08:00:00Z')
const response={text:JSON.stringify({title:'纸船里的一阵风',paragraphs:['我把那两句话念了两遍。哼，明明想笑，怎么偏要把嘴角藏好。'],format:'letter'})}
function page(n=1,extra={}){
  const at=base-n*DAY
  return {id:hash('page'+n),title:'临时素材',source:'local',recovered:true,channel:'native',category:'fun',
    date:new Date(at).toISOString().slice(0,10),savedAt:base,petName:'小墨',format:'chat',serial:String(n),
    messages:[{id:'p'+n,ts:at,role:'pet',text:'第'+n+'艘小纸船出发啦。'},{id:'u'+n,ts:at+200,role:'user',text:'哈哈哈又被你气笑了！'}],
    paragraphs:['原话'],favorite:false,...extra}
}
function touch(n,text,act='抚摸'){
  const p=page(n,{category:'other'})
  p.messages=[{id:'t'+n,role:'user',kind:'touch',text:'[互动：'+act+' ×1]',ts:base-n*DAY},
    {id:'r'+n,role:'pet',text,ts:base-n*DAY+2000}]
  return p
}
async function fixture(t,items,handler=async()=>response){
  const dataDir=mkdtempSync(join(tmpdir(),'museum-batch-'))
  let now=base,m
  const calls=[]
  async function open(){
    if(m)await m.stop()
    m=new Museum({botName:'小墨',dataDir,timezone:'Asia/Shanghai'},{clock:()=>now,draw:()=>assert.fail('no drawing'),scan:()=>assert.fail('no scanning')})
    await m.start({cognition:{async request(arg){calls.push(arg);return handler(arg)}}})
    return m
  }
  await open()
  m.save({...m.book,pages:items})
  const api=(name,arg)=>m.invoke('museum',name,[arg])
  const input=()=>({approve:true,key:m.status().onePage.key,rate:1,seals:m.status().batch.groups.map(g=>g.seal)})
  const start=async(o={})=>{
    const result=await api('startBackfill',{...input(),...o})
    clearTimeout(m.backfill.alarm)
    return result
  }
  t.after(async()=>{await m.stop();rmSync(dataDir,{force:true,recursive:true})})
  return {get m(){return m},calls,api,open,input,start,advance:t=>{now+=t},file:join(m.dir,'backfill.json')}
}

test('only strong moments are suggested, with variety and the original details intact',()=>{
  const p=page(),weak=touch(6,'好呀！'),poke=touch(4,'别乱碰，呆毛又乱啦！','戳一戳')
  const pic=page(3,{category:'art',media:hash('picture'),channel:'qq'})
  const items=[p,page(2),pic,weak,poke,page(8,{channel:'studio'}),page(10,{channel:'ext:other'}),page(12,{source:'pet'})]
  const groups=propose(items,[],base)
  assert.equal(groups.length,4)
  assert.equal(groups.filter(g=>g.recommended).length,3)
  assert.ok(!groups.some(g=>g.ids.includes(weak.id)))
  assert.equal(propose([p],[{at:base,key:p.id}],base).length,0)
  assert.equal(keepLive(weak,[]),false)
  assert.equal(keepLive(poke,[poke]),false)
  assert.equal(keepLive(poke,[]),true)
  assert.deepEqual(siftHistory([weak,poke],''),[poke])
  assert.deepEqual(siftHistory([weak,poke],'好呀'),[weak,poke])
  for(const text of ['口令 123','[图片]','https://invalid.example','密码','']){
    assert.equal(canDraft(page(3,{messages:[{role:'pet',text}]})),false)
  }
})

test('only the exact approved set runs; old settings, new arrivals and Studio are excluded',async t=>{
  const f=await fixture(t,[page(),page(2),page(3,{channel:'studio'})])
  const {seals}=f.input()
  assert.equal(seals.length,2)
  for(const bad of [{approve:1},{approve:false},{key:''},{key:'changed'},{rate:0},{rate:3},{seals:[]},{seals:[seals[0],seals[0]]},{seals:[hash('not selected')]}]){
    assert.ok((await f.start(bad)).error)
  }
  assert.equal(f.calls.length,0)
  const state=await f.start({seals:[seals[0]]})
  assert.equal(state.batch.jobs.length,1)
  assert.equal(state.batch.active,true)
  assert.equal(state.options.enabled,false)
  assert.equal(state.options.allowWrite,false)
  assert.ok((await f.start()).error)
  f.m.save({...f.m.book,pages:[...f.m.book.pages,page(4)]})
  const id=state.batch.jobs[0].ids[0]
  assert.ok((await f.api('writeHistory',{id,approve:true,key:state.onePage.key})).error)
  assert.doesNotMatch(readFileSync(f.file,'utf8'),/气笑|小纸船|小墨/)
  await Promise.all([f.m.backfill.run(),f.m.backfill.run()])
  assert.equal(f.calls.length,1)
  assert.match(f.calls[0].brief,/第1艘/)
  assert.doesNotMatch(f.calls[0].brief,/第[234]艘/)
  assert.equal((await f.api('page',id)).source,'pet')
  assert.equal(f.m.status().batch.active,false)
  assert.equal(f.m.status().batch.jobs[0].state,'written')
  assert.equal(f.m.status().options.allowWrite,false)
  assert.equal(f.m.book.pages.filter(p=>p.source==='local').length,3)
  await f.open();await f.m.backfill.run()
  assert.equal(f.calls.length,1)
})

test('每一天的心里话跟随原始片段，合写只需要一次请求，重新打开不重写',async t=>{
  const a=touch(2,'哎，刚理顺的呆毛！'),b=touch(5,'我明明才梳好，哼！')
  const innerVoices=[{date:b.date,text:'我差点就要跟呆毛一起生气了。'},
    {date:a.date,text:'要不，明天就让它翘着吧。'}]
  const f=await fixture(t,[a,b],async()=>({text:JSON.stringify({...JSON.parse(response.text),innerVoices})}))
  const choice=f.m.status().batch.groups.find(g=>g.ids.length===2)
  await f.start({seals:[choice.seal]})
  await f.m.backfill.run()
  await f.open()
  assert.deepEqual((await f.api('page',a.id)).innerVoices,innerVoices)
  const earlier=await f.api('page',b.id)
  assert.deepEqual(earlier.messages,b.messages)
  assert.equal(earlier.innerVoice,innerVoices[0].text)
  assert.equal(earlier.voiceProvider,'persona')
  assert.equal(earlier.foldedInto,a.id)
  assert.equal(f.calls.length,1)
  assert.match(f.calls[0].brief,/innerVoices/)
  assert.equal(f.m.status().onePage.remaining,1)
})

test('similar desktop moments are woven, dated and linked, preserving original pages across restarts',async t=>{
  const a=touch(2,'哎，刚理顺的呆毛！'),b=touch(5,'我明明才梳好，哼！'),c=touch(6,'哼，戳得我差点跳起来','戳一戳')
  const f=await fixture(t,[c,b,a])
  const choice=f.m.status().batch.groups.find(g=>g.ids.length>1)
  assert.deepEqual(choice.ids,[a.id,b.id])
  await f.start({seals:[choice.seal]})
  await f.m.backfill.run()
  assert.equal(f.calls.length,1)
  assert.ok(f.calls[0].brief.indexOf(b.date)<f.calls[0].brief.indexOf(a.date))
  assert.match(f.calls[0].brief,/不同日期/)
  assert.doesNotMatch(f.calls[0].brief,/差点跳起来/)
  await f.open()
  const lead=await f.api('page',a.id),member=await f.api('page',b.id)
  assert.equal(lead.source,'pet')
  assert.deepEqual(lead.messages,a.messages)
  assert.deepEqual(lead.entries,[{date:b.date,messages:b.messages},{date:a.date,messages:a.messages}])
  assert.deepEqual(member.messages,b.messages)
  assert.equal(member.foldedInto,a.id)
  f.advance(2*DAY)
  assert.ok((await f.api('writeHistory',{id:b.id,key:f.input().key,approve:true})).error)
  assert.equal(f.m.status().batch.groups.some(g=>g.ids.includes(b.id)),false)
})

test('rolling cap counts failed attempts and survives restart, with no immediate retry',async t=>{
  const f=await fixture(t,[page(),page(2),page(3)],()=>{throw Error('offline')})
  await f.start()
  await f.m.backfill.run()
  assert.equal(f.calls.length,1)
  assert.equal(f.m.status().batch.jobs[0].state,'skipped')
  f.advance(DAY-1);await f.open();await f.m.backfill.run()
  assert.equal(f.calls.length,1)
  assert.equal(f.m.status().batch.nextAt,base+DAY)
  f.advance(1);await f.m.backfill.run()
  assert.equal(f.calls.length,2)
  assert.equal(f.m.book.pages.every(p=>p.source==='local'),true)
  assert.match(f.calls[1].brief,/第2艘/)
  await f.api('cancelBackfill')
  await f.open();f.advance(2*DAY);await f.m.backfill.run()
  assert.equal(f.calls.length,2)
})

test('shared allowance of two per 24h takes precedence over a batch of two',async t=>{
  const f=await fixture(t,[page(),page(2),page(3)])
  f.m.save({...f.m.book,writing:[base-1000]})
  await f.start({rate:2})
  await f.m.backfill.run()
  f.advance(15*60000);await f.m.backfill.run()
  assert.equal(f.calls.length,1)
  assert.equal(f.m.status().batch.nextAt,base-1000+DAY)
  f.advance(DAY-15*60000);await f.m.backfill.run()
  assert.equal(f.calls.length,2)
  await f.m.backfill.run()
  assert.equal(f.calls.length,2)
  f.advance(15*60000);await f.m.backfill.run()
  assert.equal(f.calls.length,3)
})
test('cancel in flight never overwrites the original or moves on to a second job',async t=>{
  let send
  const f=await fixture(t,[page(),page(2)],()=>new Promise(resolve=>{send=resolve}))
  await f.start()
  const p=f.m.backfill.run()
  assert.equal(f.calls.length,1)
  await f.api('cancelBackfill')
  send(response)
  await p
  assert.equal(f.m.book.pages[0].source,'local')
  assert.equal(f.m.status().onePage.remaining,1)
  await f.open()
  f.advance(3*DAY);await f.m.backfill.run()
  assert.equal(f.calls.length,1)
  assert.deepEqual(f.m.status().batch.jobs.map(j=>j.state),['interrupted','cancelled'])
})

test('stale pages, stale route, interrupted attempts and a changed peer cannot silently continue',async t=>{
  const f=await fixture(t,[page(),page(2)])
  await f.start()
  const route=f.m.direct
  f.m.direct={describe:()=>({kind:'coo',key:'replacement',label:'测试'})}
  await f.m.backfill.run()
  assert.equal(f.m.status().batch.changed,true)
  f.m.direct=route
  f.m.book.pages[0].messages[0].text='这条消息后来变了'
  await f.m.backfill.run()
  assert.equal(f.m.status().batch.jobs[0].state,'skipped')
  const data=JSON.parse(readFileSync(f.file,'utf8'))
  data.jobs[1].state='writing';data.jobs[1].at=base
  writeFileSync(f.file,JSON.stringify(data))
  await f.open()
  assert.equal(f.m.status().batch.jobs[1].state,'interrupted')
  await f.m.backfill.run()
  assert.equal(f.calls.length,0)
  await f.start()
  await f.api('configure',{sources:[],enabled:false,peer:'375731'})
  f.advance(2*DAY)
  await f.m.backfill.run()
  assert.equal(f.calls.length,0)
  assert.deepEqual(f.m.status().batch.jobs,[])
})

test('touch names and image captions are grounded, not defaulted to a prank or a poke',()=>{
  assert.equal(keepsakeLabel(touch(1,'哼，突然摸头，呆毛都乱啦！')).title,'摸头时的呆毛')
  assert.equal(keepsakeLabel(touch(1,'好呀')).topic,'抚摸')
  assert.equal(keepsakeLabel({channel:'qq',media:'a',messages:[{text:'穿了马甲和百褶短裙，在阳台坐一会儿'}]}).title,'阳台穿搭照')
  assert.equal(keepsakeLabel({channel:'qq',messages:[{text:'你好'}]}).topic,'私聊片段')
})

test('a second approved batch respects previous batch attempts after restarting',async t=>{
  const f=await fixture(t,[page(),page(2)])
  let pick=f.input().seals[0]
  await f.start({seals:[pick]})
  await f.m.backfill.run()
  assert.equal(f.calls.length,1)
  await f.open()
  f.advance(20*60000)
  const next=await f.start({rate:1})
  assert.equal(next.batch.nextAt,base+DAY)
  await f.m.backfill.run()
  assert.equal(f.calls.length,1)
  f.advance(DAY-20*60000)
  await f.m.backfill.run()
  assert.equal(f.calls.length,2)
})
test('a bad queue never disables the diary or triggers sending',async t=>{
  const f=await fixture(t,[page()])
  for(const raw of ['{','{"v":1,"jobs":[{"state":"waiting"}]}']){
    writeFileSync(f.file,raw)
    await f.open()
    assert.equal(f.m.status().batch.problem,true)
    assert.equal(f.m.status().pages.length,1)
    await f.m.backfill.run()
    assert.ok((await f.start()).error)
    assert.equal(readFileSync(f.file,'utf8'),raw)
  }
  assert.equal(f.calls.length,0)
})
test('old 0.2.1 excerpts stay readable and linked to original images after a writing pass',async t=>{
  const f=await fixture(t,[])
  const orig=page(1,{media:hash('demo'),chosenArt:'postbox',title:'一段完全照搬的原话…',favorite:true})
  const legacy={pages:[orig],ignored:[],attempted:[],writing:[],drawing:[],seen:[]}
  writeFileSync(f.m.path('@local'),JSON.stringify(legacy))
  const before=readFileSync(f.m.path('@local'),'utf8')
  await f.open()
  assert.equal(f.m.status().pages[0].source,'local')
  assert.notEqual(f.m.status().pages[0].title,orig.title)
  assert.equal(readFileSync(f.m.path('@local'),'utf8'),before)
  await f.start();await f.m.backfill.run();await f.open()
  const result=await f.api('page',orig.id)
  for(const key of ['date','favorite','chosenArt','media','serial','messages'])assert.deepEqual(result[key],orig[key])
  assert.equal(result.source,'pet')
})
