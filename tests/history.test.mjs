import {test} from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {randomUUID} from 'node:crypto'
import {mkdtempSync,mkdirSync,readdirSync,writeFileSync,utimesSync,linkSync} from 'node:fs'
import {Museum} from '../src/index.mjs'
import {hash} from '../src/source.mjs'
import {historyRange} from '../src/history.mjs'
import {historySent} from '../src/recall-logs.mjs'
import {rankHistory} from '../src/recall-rank.mjs'
const DAY=86400000,now=Date.parse('2026-12-16T12:00:00+08:00')
const dt=t=>new Date(t).toISOString(), minute=60000,peer='123456'
const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO1j3XwAAAAASUVORK5CYII=','base64')
const draft=JSON.stringify({title:'三根鞋带',paragraphs:['我还觉得那对翅膀很神气呢。被说成拖鞋也太没面子了。'],format:'letter'})
async function fixture(t,extra={}){
  const root=mkdtempSync(join(tmpdir(),'ftm-hist-')),events=[],queries=[],calls=[]
  const host={store:{rangeAsync:async q=>{queries.push(q);return events},range:q=>{queries.push(q);return events}},
    cognition:{request:async opts=>{calls.push(opts);return {text:draft}}},...extra}
  const open=async()=>{
    const m=new Museum({botName:'小墨',dataDir:root,timezone:'Asia/Shanghai'},{clock:()=>now,draw:()=>assert.fail('Remote drawing')})
    await m.start(host)
    t.after(()=>m.stop())
    return m
  }
  const m=await open()
  const api=(method,data)=>m.invoke('museum',method,[data])
  const preview=(o={})=>api('historyPreview',{requestId:randomUUID(),sources:['native'],period:'7',...o})
  const save=(x,o={})=>api('historySave',{token:x.token,ids:x.cards.map(c=>c.id),...o})
  const say=(pet,text,time,extra={})=>events.push({source:'desktop-pet',type:pet?'desktop-pet.self':'desktop-pet.message',ts:dt(time),cursor:events.length+1,meta:pet?{kind:'say',beats:[{text}]}:{text},...extra})
  const fun=(at=now-DAY)=>{say(true,'你看我的翅膀够不够威风？',at);say(false,'这根本是拖鞋吧，气笑了！',at+minute)}
  return {m,root,open,host,queries,calls,api,preview,save,say,fun,events}
}
function row(time,change={}){
  return {tool:'qq_send',mod:'qqbot',seq:time,run:'r-20261107-100000-fafa',ts:dt(time),
    args:{to:'private:'+peer,text:'今年把崽崽画成一只鲸。'},receipt:'已向 私聊 发送 1/1 段。',...change}
}
function qq(f,at=now-DAY,lines=[row(at)]){
  const sub=join(f.root,'runs','r-20261107-100000-fafa')
  mkdirSync(sub,{recursive:true})
  const file=join(sub,'toolcalls.jsonl')
  writeFileSync(file,lines.map(x=>typeof x==='string'?x:JSON.stringify(x)).join('\n'))
  utimesSync(file,now/1000,now/1000)
  f.events.push({type:'qq.message',origin:'external',source:'qqbot',senderKey:'private:'+peer,ts:dt(at+minute),cursor:71,
    meta:{conv:'private:'+peer,user:Number(peer)},text:'这只鲸居然有拖鞋，我气笑了。'})
  return file
}
function artwork(f,at,data=bytes){
  const d=new Date(at),z=x=>String(x).padStart(2,'0')
  const dir=join(f.root,'imggen',[d.getFullYear(),z(d.getMonth()+1),z(d.getDate())].join('-'))
  mkdirSync(dir,{recursive:true})
  const file=join(dir,'img-'+[d.getHours(),d.getMinutes(),d.getSeconds()].map(z).join('')+'-'+hash(data).slice(0,8)+'.png')
  writeFileSync(file,data)
  utimesSync(file,d,d)
  return file
}

test('month boundaries follow the pet calendar, including DST and current partial month',()=>{
  const window=month=>historyRange(month,now,'Asia/Shanghai')
  assert.deepEqual(window('2026-11'),{since:Date.parse('2026-10-31T16:00Z'),until:Date.parse('2026-11-30T15:59:59.999Z')})
  assert.equal(window('2026-12').until,now)
  for(const bad of ['2027-01','2026-13','1999-02','2026-00','0','180',0,null,{}])assert.equal(window(bad),null)
  const dst=historyRange('2026-03',now,'America/New_York')
  assert.equal(dst.until-dst.since+1,31*DAY-3600000)
})
test('no scanning by opening; missing scope, future month, foreign source or secret rejected',async t=>{
  const f=await fixture(t)
  f.fun();await f.api('list')
  for(const opt of [{sources:[]},{period:'2027-01'},{sources:['qq']},{sources:['ext:garden']},
    {sources:[['native']]},{sources:['native','native']},{keyword:'密码'},{requestId:''}])assert.ok((await f.preview(opt)).error)
  assert.deepEqual(f.queries,[])
  assert.deepEqual(readdirSync(f.m.dir),[])
})
test('one-off preview reads only enabled selection, does not mutate anything and rejects fake choices',async t=>{
  const f=await fixture(t)
  f.fun();f.fun(now-10*DAY)
  const x=await f.preview()
  assert.equal(x.cards.length,1)
  assert.equal(x.cards[0].date,'2026-12-15')
  assert.deepEqual(f.queries.map(q=>q.source),['desktop-pet'])
  assert.ok((await f.save(x,{ids:['invented']})).error)
  assert.ok((await f.save(x,{token:'bad'})).error)
  assert.ok((await f.save(x,{ids:[x.cards[0].id,x.cards[0].id]})).error)
  assert.equal(f.calls.length,0)
  assert.deepEqual(readdirSync(f.m.dir),[])
  const saved=await f.save(x,{title:'恶意覆盖',allowWrite:true})
  assert.equal(saved.added,1)
  assert.equal(saved.state.options.enabled,false)
  assert.equal(f.calls.length,0)
  assert.ok((await f.save(x)).error)
  const reopened=await f.open()
  assert.equal(reopened.book.pages[0].date,'2026-12-15')
  assert(!JSON.stringify(reopened.book).includes('恶意覆盖'))
  assert.equal(reopened.book.pages[0].source,'local')
  assert.equal((await f.preview()).cards.length,0)
})
test('cancel, expiry, reconfiguration and superseding previews invalidate selections',async t=>{
  const f=await fixture(t);f.fun()
  const requestId=randomUUID(),a=await f.preview({requestId})
  await f.api('historyClose',{requestId})
  assert.equal(f.m.review,null)
  assert.ok((await f.save(a)).error)
  const b=await f.preview(),c=await f.preview()
  assert.ok((await f.save(b)).error)
  f.m.review.expires=Date.now()-1
  assert.ok((await f.save(c)).error)
  const d=await f.preview()
  f.m.configure({sources:['native'],enabled:false})
  assert.ok((await f.save(d)).error)
  assert.equal(f.m.book.pages.length,0)
})
test('matched quote can be recovered without a second speaker; no fabricated conversation or hidden credentials',async t=>{
  const f=await fixture(t)
  f.say(true,'我叫你小豆花好不好？',now-DAY)
  f.say(false,'我的账号密码是秘密',now-DAY+minute)
  f.say(true,'这句话也带有验证码 3456',now-600000)
  assert.equal((await f.preview()).cards.length,0)
  const x=await f.preview({keyword:'豆花'})
  assert.equal(x.cards.length,1)
  assert.equal(x.cards[0].messages.length,1)
  assert(!JSON.stringify(x).includes('密码'))
  const y=await f.save(x)
  assert.deepEqual((await f.api('page',y.first)).paragraphs,['小墨：我叫你小豆花好不好？'])
})
test('older month finds specified QQ speaker and receipts even after many newer runs, requires binding consent',async t=>{
  const f=await fixture(t);const past=now-24*DAY
  qq(f,past,[row(past),row(past-8000,{receipt:'已向 私聊 发送 1/2 段。'}),row(past-2000,{args:{to:'private:999999',text:'无关的账号'}})])
  for(let i=0;i<55;i++)mkdirSync(join(f.root,'runs','r-20261207-100000-'+String(i).padStart(4,'0')))
  const x=await f.preview({sources:['qq'],period:'2026-11',peer})
  assert.equal(x.cards.length,1);assert.equal(x.cards[0].channel,'qq')
  assert.equal(x.stats.sent,1);assert.equal(x.bindTail,'3456')
  assert.equal(f.queries[0].senderKey,'private:123456')
  assert(!JSON.stringify(x).includes(peer));assert(!JSON.stringify(x).includes('无关的账号'))
  assert.equal(f.m.cfg.peer,'')
  assert.ok((await f.save(x)).error)
  const y=await f.save(x,{bindPeer:true})
  assert.equal(y.state.tail,'3456');assert.equal(y.state.options.enabled,false)
  assert.deepEqual(y.state.options.sources,[])
  assert.ok((await f.preview({sources:['qq'],peer:'654321'})).error)
  assert.equal((await f.open()).book.pages.length,1)
})

test('a single Studio-only scan can retrieve a picture in the middle of the month and verifies the same file on save',async t=>{
  const f=await fixture(t),file=artwork(f,now-19*DAY)
  artwork(f,now-16*DAY)
  const x=await f.preview({period:'30',sources:['studio']})
  assert.equal(x.cards.length,1)
  assert.equal(f.queries.length,0);assert.equal(f.calls.length,0)
  assert.equal(x.cards[0].date,dt(now-16*DAY).slice(0,10))
  assert(!JSON.stringify(x).includes('imggen/'))
  const original=await f.api('historyPhoto',{id:x.cards[0].id,token:x.token})
  assert.equal(original.imageUrl,'data:image/png;base64,'+bytes.toString('base64'))
  const y=await f.save(x)
  assert.equal(y.added,1)
  assert.equal((await f.api('page',y.first)).imageUrl,original.imageUrl)
  assert.equal((await f.preview({period:'30',sources:['studio']})).cards.length,0)
  assert.ok((await f.api('writeHistory',{id:y.first,key:f.m.status().onePage.key,approve:true})).error)
  assert.equal(f.calls.length,0)
})
test('a replaced artwork is never imported from a stale preview',async t=>{
  const f=await fixture(t),file=artwork(f,now-DAY)
  const x=await f.preview({sources:['studio']})
  writeFileSync(file,'replaced')
  const saved=await f.save(x)
  assert.equal(saved.added,0);assert.equal(saved.missing,1)
})
test('recovered pages are additional to the two future stories, selection is rechecked before saving',async t=>{
  const f=await fixture(t)
  f.fun(now-DAY);f.fun(now-2*DAY);f.fun(now-3*DAY)
  assert.equal((await f.save(await f.preview())).added,3)
  f.m.configure({enabled:true,sources:['native']})
  f.fun(now+minute)
  f.m.clock=()=>now+20*minute
  const x=await f.preview()
  assert.equal(x.cards.length,1)
  await f.m.collect()
  assert.equal(f.m.book.pages.length,4)
  assert.equal((await f.save(x)).added,0)
  assert.equal(f.m.book.pages.length,4)
})
test('one explicit writing request uses one selected excerpt, never a whole month, with no change to automatic settings',async t=>{
  const f=await fixture(t)
  f.fun()
  f.say(true,'给海豹取名字了吗？',now-2*DAY)
  f.say(false,'窗外有一颗亮晶晶的星星。',now-2*DAY+minute)
  const x=await f.preview(),id=x.cards.find(c=>c.category==='fun').id
  const y=await f.save(x)
  assert.equal(y.added,2)
  const approve={id,key:y.state.onePage.key,approve:true}
  assert.ok((await f.api('writeHistory',{...approve,approve:false})).error)
  assert.ok((await f.api('writeHistory',{...approve,key:'wrong'})).error)
  assert.equal(f.calls.length,0)
  const after=await f.api('writeHistory',approve)
  assert.equal(after.onePage.remaining,1)
  assert.equal(f.calls.length,1)
  assert(!f.calls[0].brief.includes('海豹'));assert.match(f.calls[0].brief,/拖鞋/)
  const p=await f.api('page',id)
  assert.equal(p.source,'pet')
  assert.equal(p.date,'2026-12-15');assert.equal(p.messages.length,2)
  assert.ok((await f.api('writeHistory',approve)).error)
  assert.equal(after.options.allowWrite,false)
})
test('failed request is reserved across restarts, original stays, no retry on reopening',async t=>{
  let n=0
  const f=await fixture(t,{cognition:{request:async()=>{n++;throw Error('unavailable')}}})
  f.fun()
  const y=await f.save(await f.preview())
  const req={id:y.first,key:y.state.onePage.key,approve:true}
  assert.ok((await f.api('writeHistory',req)).error)
  const m=await f.open()
  assert.ok((await m.invoke('museum','writeHistory',[req])).error)
  assert.equal(m.book.pages[0].source,'local');assert.equal(n,1)
})

test('month ranking keeps original objects, avoids duplicate ids and makes room for different dates and artwork',()=>{
  const story=(key,at,score=75,channel='native',id=key)=>({key,channel,score,category:'heart',messages:[{id,ts:dt(at),text:'测试画作'}]})
  const list=Array.from({length:18},(_,i)=>story('s'+i,now-i*minute))
  list.push(story('from-last-week',now-6*DAY,68,'qq'),story('picture',now-DAY,12,'studio'))
  list.push(story('duplicate',now-3*DAY,60,'qq','s0'))
  const copy=structuredClone(list)
  const out=rankHistory(list,6)
  assert.equal(out.length,6)
  assert.equal(out[0],list[0]);assert.equal(out[1].key,'from-last-week')
  assert.equal(out.filter(x=>x.messages.some(m=>m.id==='s0')).length,1)
  assert(out.some(x=>x.channel==='studio'))
  assert.deepEqual(list,copy)
  assert.deepEqual(rankHistory(list,0),[])
  assert.deepEqual(rankHistory([{},undefined,story('bad',now,NaN)]),[])
})
test('preview can use the configured current model once without turning on paid work or rendering images',async t=>{
  const f=await fixture(t,{cognition:null})
  let generated=0
  f.m.direct={describe:()=>({kind:'coo',label:'测试模型',key:'sandbox-key'}),request:async(key,brief)=>{
    assert.equal(key,'sandbox-key');assert(brief.includes('翅膀'));generated++;return draft}}
  f.fun()
  const y=await f.save(await f.preview())
  assert.equal(generated,0)
  const approved=await f.api('writeHistory',{id:y.first,key:y.state.onePage.key,approve:true})
  assert.equal(generated,1)
  assert.equal(approved.pages[0].writingProvider,'coo')
  assert.equal(approved.options.enabled,false)
  assert.equal(approved.options.allowWrite,false)
  assert.equal(approved.options.allowDraw,false)
})
test('routine requests or chained unremarkable replies do not drown out a real conversation',async t=>{
  const f=await fixture(t)
  f.say(false,'帮我打开看看今天的天气预报',now-2*DAY)
  f.say(true,'好的我去看看今天的天气情况。',now-2*DAY+minute)
  assert.equal((await f.preview()).cards.length,0)
  for(let i=0;i<8;i++){
    f.say(true,'我把那件外套放在门边了。',now-DAY+i*minute)
    f.say(false,'你就搁在那个椅子上吧。',now-DAY+i*minute+1000)
  }
  assert.equal((await f.preview()).cards.length,1)
})
test('an approved quote with an image does not leak its handle and a changed image is not archived',async t=>{
  let data=bytes
  const f=await fixture(t,{blob:key=>({bytes:data,mime:'image/png'})})
  f.say(true,'你看我画了一只鲸！',now-DAY,{blobs:[{mime:'image/png',handle:'archived-ref-abc'}]})
  f.say(false,'你画得好好看啊，太可爱了！',now-DAY+minute)
  const x=await f.preview()
  assert.equal(x.cards.length,1)
  assert(!JSON.stringify(x).includes('archived-ref-abc'))
  const pic=await f.api('historyPhoto',{id:x.cards[0].id,token:x.token})
  assert.equal(pic.imageUrl,'data:image/png;base64,'+bytes.toString('base64'))
  data=Buffer.concat([bytes,Buffer.from([1])])
  const y=await f.save(x)
  const p=await f.api('page',y.first)
  assert.equal(p.imageUrl,null)
  assert.match(p.note,/原图暂不可用/)
})
test('a full month offers several groups, preserves earlier choices and skips already imported messages on the next pass',async t=>{
  const f=await fixture(t)
  for(let i=1;i<=29;i++)f.fun(now-i*DAY)
  const x=await f.preview({period:'30'})
  assert.equal(x.cards.length,24)
  assert.equal(x.stats.more,true)
  assert.equal(new Set(x.cards.map(c=>c.date)).size,24)
  assert.ok((await f.save(x)).error)
  const ids=x.cards.filter((_,i)=>i%2===0).map(c=>c.id)
  const saved=await f.save(x,{ids})
  assert.equal(saved.added,12)
  const rest=await f.preview({period:'30'})
  assert.equal(rest.cards.length,17)
  assert(rest.cards.every(c=>!ids.includes(c.id)))
})
test('a cancelled in-flight preview cannot save; a second tab cannot borrow a different session',async t=>{
  let release
  const f=await fixture(t,{store:{rangeAsync:()=>new Promise(r=>release=r)}})
  const requestId=randomUUID()
  const first=f.preview({requestId})
  assert.ok((await f.preview()).error)
  await f.api('historyClose',{requestId:'different-request-id'})
  assert(f.m.review)
  await f.api('historyClose',{requestId})
  release([])
  assert.ok((await first).error)
  assert.equal(f.m.review,null)
  assert.deepEqual(readdirSync(f.m.dir),[])
})
test('oversized or malformed QQ rows and group messages are skipped; valid rows are not split mid-character',async t=>{
  const f=await fixture(t),at=now-4*DAY
  const file=qq(f,at,['x'.repeat(300000),'{"qq_send":"private:123456",',row(at),row(at),
    row(at+minute,{args:{text:'这个群不应该入册 private:123456',to:'group:123456'}}),
    row(at+2*minute,{failed:true}),row(at+3*minute,{receipt:'已向 私聊 发送 2/3 段。'})])
  const result=await historySent(f.root,peer,now-7*DAY,now)
  assert.equal(result.messages.length,1);assert(result.partial)
  assert.equal(result.messages[0].text,row(at).args.text)
  linkSync(file,join(f.root,'hard-linked.log'))
  assert.equal((await historySent(f.root,peer,now-7*DAY,now)).messages.length,0)
  await assert.rejects(historySent(f.root,peer,0,now))
  await assert.rejects(historySent(f.root,peer,now-DAY,now,AbortSignal.abort()))
})

