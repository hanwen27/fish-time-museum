import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import definition,{Museum} from '../src/index.mjs'
import {incoming,outgoing,originalImage} from '../src/source.mjs'
import {illustrate,parsePage} from '../src/writer.mjs'

const peer='123456',conv='private:'+peer,run='r-20261111-233000-aaaa'
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO1j3XwAAAAASUVORK5CYII='
const story={format:'illustration',title:'四只拖鞋',paragraphs:['我想了想，鱼也想穿鞋。','他说气笑了。'],accent:'honey',sticker:'star',prompt:'戴着四只拖鞋的小鱼'}
function record(ts){
  return {tool:'qq_send',mod:'qqbot',seq:1,run,ts,args:{to:conv,text:'给你画好了！[图片:fish.png]'},receipt:'已向 私聊 发送 1/1 段。'}
}
function event(ts){
  return {type:'qq.message',source:'qqbot',origin:'external',ts,senderKey:conv,cursor:34,
    text:'【QQ私聊 '+ts+' 鱼(QQ:123456)】：#33 你把我画成面包了，气笑了',meta:{conv,user:123456,platformMessageId:'33'}}
}
async function setup(t,{writer,draw,sendToWriter,allowWrite=!!writer,allowDraw=false}={}){
  let now=Date.parse('2026-11-11T15:30:00Z')
  const root=mkdtempSync(join(tmpdir(),'museum-fixture-'))
  const logs=join(root,'runs',run)
  mkdirSync(logs,{recursive:true})
  mkdirSync(join(root,'images'))
  writeFileSync(join(root,'images','fish.png'),Buffer.from(png.split(',')[1],'base64'))
  const rows=[record(new Date(now+60000).toISOString())]
  const events=[event(new Date(now+120000).toISOString())]
  const host={store:{range:q=>{assert.equal(q.source,'qqbot');assert.equal(q.senderKey,conv);return events}},cognition:writer?{request:writer}:undefined}
  const ctx={botName:'晞音',dataDir:root,timezone:'Asia/Shanghai'}
  const open=async()=>{
    const w=new Museum(ctx,{clock:()=>now,draw,sendToWriter})
    await w.start(host);t.after(()=>w.stop());return w
  }
  const w=await open()
  const save=()=>writeFileSync(join(logs,'toolcalls.jsonl'),rows.map(r=>JSON.stringify(r)).join('\n')+'\n')
  save()
  assert.equal(w.status().options.enabled,false)
  assert.equal(w.status().pages.length,0)
  const config={enabled:true,peer,allowWrite,allowDraw}
  w.configure(config)
  now+=20*60000
  return {w,config,open,save,events,rows,root,advance:ms=>now+=ms}
}

test('World definition, data binding, successful QQ exchange, image, pin, restart and deduplication',async t=>{
  assert.equal(definition.defaults().enabled,false)
  const {w,open}=await setup(t)
  const ui=w.webUi()
  const list=await ui.invoke('museum','collect',[])
  assert.equal(list.pages.length,1)
  const p=await ui.invoke('museum','page',[list.pages[0].id])
  assert.equal(p.imageUrl,png)
  assert.equal(p.source,'local')
  assert.equal(p.messages[1].text,'你把我画成面包了，气笑了')
  assert.ok(!JSON.stringify(p).includes(peer))
  await ui.invoke('museum','favorite',[p.id])
  await w.stop()
  const again=await open()
  await again.collect()
  assert.equal(again.status().pages.length,1)
  assert.equal(again.status().pages[0].favorite,true)
})
test('switching one page persists, rejects foreign IDs, and restores the exact original across restart',async t=>{
  const {w,open}=await setup(t)
  await w.collect()
  const ui=w.webUi()
  const {id,autoArt}=w.status().pages[0]
  const before=await ui.invoke('museum','page',[id])
  const chosenArt='party'
  assert.notEqual(chosenArt,autoArt)
  for(const art of ['unknown',undefined,null,42,'../../a','__proto__',{}]){
    assert.ok((await ui.invoke('museum','setArt',[{id,art}])).error)
  }
  assert.ok((await ui.invoke('museum','setArt',[{id:'wrong',art:chosenArt}])).error)
  assert.deepEqual(await ui.invoke('museum','page',[id]),before)
  assert.deepEqual(await ui.invoke('museum','setArt',[{id,art:chosenArt}]),{ok:true})
  await w.stop()
  const again=await open()
  const fresh=again.webUi()
  assert.deepEqual(await fresh.invoke('museum','page',[id]),{...before,chosenArt})
  await fresh.invoke('museum','setArt',[{id,art:''}])
  assert.deepEqual(await fresh.invoke('museum','page',[id]),{...before,chosenArt:''})
  assert.equal(before.imageUrl,png)
  await again.stop()
  const reopened=await open()
  assert.equal(reopened.status().pages[0].autoArt,autoArt)
  assert.equal(reopened.status().pages[0].chosenArt,'')
})

test('missing photo becomes a local illustrated page, no drawing calls or quota use',async t=>{
  for(const mode of ['local','writer','writer-with-studio']){
    let calls=0
    const writer=mode==='local'?undefined:()=>({text:JSON.stringify({...story,format:'preset',suggestedArt:'studio'})})
    const {w,rows,save}=await setup(t,{writer,allowDraw:mode==='writer-with-studio',draw:()=>{calls++;return png}})
    rows[0].args.text='给你画好了！[图片:missing.png]'
    save()
    await w.collect()
    const p=w.status().pages[0]
    assert.equal(p.format,'illustration')
    assert.equal(p.source,writer?'pet':'local')
    assert.equal(p.autoArt,'studio')
    assert.equal(p.media,'')
    assert.equal(calls,0)
    assert.equal(w.book.drawing.length,0)
  }
})

test('bad prose keeps the original page, image and quotes, with no extra spend or stored bad draft',async t=>{
  for(const paragraphs of [['今天真是美好的一天。'],['他说「你最可爱」。'],['我们终于和好了。']]){
    let writes=0,draws=0
    const {w,open}=await setup(t,{allowDraw:true,writer:()=>{writes++;return {text:JSON.stringify({...story,paragraphs})}},draw:()=>{draws++;return png}})
    assert.equal('writingMode' in w.status().options,false)
    await w.collect()
    await w.collect()
    const first=w.status().pages[0]
    assert.equal(first.source,'local')
    assert.match(first.note,/保留原话/)
    assert.ok(!JSON.stringify(first).includes(paragraphs[0]))
    const original=await w.webUi().invoke('museum','page',[first.id])
    assert.equal(original.imageUrl,png)
    assert.equal(original.messages[1].text,'你把我画成面包了，气笑了')
    assert.equal(writes,1)
    assert.equal(draws,0)
    assert.equal(w.book.drawing.length,0)
    await w.stop()
    const restored=await open()
    assert.equal(restored.status().pages[0].source,'local')
  }
})

test('upgrade keeps each previous entry intact and hidden modes cannot turn off the quality floor',async t=>{
  for(const legacy of ['original','light','literary']){
    const line='我才不信他真的认不出自己的面包。'
    const paragraphs=[line,'这让我明白了陪伴的重要性。']
    const briefs=[]
    const {w,root,open}=await setup(t,{writer:({brief})=>{briefs.push(brief);return {text:JSON.stringify({...story,paragraphs,format:'photo'})}}})
    await w.stop()
    writeFileSync(join(root,w.id,'settings.json'),JSON.stringify({...w.cfg,writingMode:legacy}))
    const old={id:'legacy',writingMode:legacy,paragraphs:['留着这句。'],date:'2025-01-01',messages:[],autoArt:'tea',savedAt:1}
    w.save({...w.book,pages:[old]})
    const again=await open()
    assert.equal('writingMode' in again.status().options,false)
    assert.equal('writingMode' in again.status().pages[0],false)
    const previous=await again.webUi().invoke('museum','page',['legacy'])
    assert.equal('writingMode' in previous,false)
    await again.collect()
    const p=again.status().pages[0]
    assert.equal(p.writingProvider,'persona')
    assert.equal('writingMode' in p,false)
    assert.deepEqual(p.paragraphs,[line])
    assert.equal(briefs.length,1)
    assert.doesNotMatch(briefs[0],/轻度润笔|原味手记|文学手记/)
    await again.collect()
    assert.equal(briefs.length,1)
    assert.deepEqual(again.book.pages[0],old)
  }
})

test('the same name can have different speech patterns, earlier chat is not copied to the model',async t=>{
  const briefs=[]
  for(const phrase of ['等我。','稍等嘛！']){
    const {w}=await setup(t,{writer:({brief})=>{briefs.push(brief);return {text:JSON.stringify(story)}}})
    const scan=w.scan
    w.scan=(...args)=>{
      const rows=scan(...args)
      const prior=Array.from({length:5},(_,i)=>({text:phrase,role:'pet',id:'prior'+i,ts:new Date(w.cfg.from+1000*(1+i)).toISOString()}))
      const later=Array.from({length:7},(_,i)=>({text:'不计入！',role:'pet',id:'later'+i,ts:new Date(w.clock()-1200+i).toISOString()}))
      return {...rows,messages:[...prior,...rows.messages,...later]}
    }
    await w.collect()
    assert.equal(w.status().pages.length,1)
  }
  assert.equal(briefs.length,2)
  assert.match(briefs[0],/利落收句/)
  assert.match(briefs[1],/句尾常带语气词/)
  for(const b of briefs)assert.doesNotMatch(b,/等我。|稍等嘛|不计入/)
})

test('independent writer is exclusive and opt-in, with attribution or original-only fallback',async t=>{
  for(const online of [false,true]){
    let local=0,persona=0,payload=''
    const {w,config}=await setup(t,{writer:()=>{persona++;return {text:'{}'}},sendToWriter:(_,options)=>{
      ++local;payload=options.body
      if(!online)throw Error('mock offline')
      return Response.json({choices:[{message:{content:JSON.stringify({...story,paragraphs:['他说「气笑了」。'],format:'photo'})}}]})
    }})
    const choice={...config,separateWriter:true,writerPort:11987,writerModel:'mock-7b'}
    assert.ok(w.configure({...choice,writerPort:23}).error)
    assert.ok(w.configure({...choice,writerModel:'https://example.test'}).error)
    assert.equal(local,0)
    assert.equal(w.configure(choice).options.separateWriter,true)
    assert.equal(local,0)
    await w.collect()
    await w.collect()
    assert.equal(persona,0)
    assert.equal(local,1)
    assert.ok(payload.includes('你本人')&&!payload.includes(peer)&&!payload.includes('fish.png'))
    const p=w.status().pages[0]
    assert.equal(p.source,online?'pet':'local')
    assert.equal(p.writingProvider,online?'independent':undefined)
    if(!online)assert.match(p.note,/独立模型/)
    const reset=w.configure({...choice,separateWriter:false})
    assert.equal(reset.options.separateWriter,false)
    assert.equal(reset.options.writerModel,'')
  }
})

test('wrong contacts, failed sends, partial receipts and non-chat events stay out',async t=>{
  const {w,rows,save,root}=await setup(t)
  const sent=rows[0],e=event(sent.ts)
  for(const change of [{source:'other'},{type:'qq.poke'},{origin:'internal'},{senderKey:'group:123456'},{meta:{conv,user:222222}}])
    assert.equal(incoming({...e,...change},conv),null)
  for(const change of [{failed:true},{args:{...sent.args,to:'private:222222'}},{receipt:'[send failed] 已向 用户 发送 1/2 段。'},{receipt:'已向 私聊 发送 1/2 段。'},{receipt:'已向 私聊 发送 0/0 段。'},{tool:'other'}])
    assert.equal(outgoing({...sent,...change},conv),null)
  assert.equal(originalImage(root,{role:'pet',image:'images/../images/fish.png'}),null)
  rows[0].failed=true;save()
  await w.collect()
  assert.equal(w.status().pages.length,0)
})
test('separate permissions, first-person drafting and Studio failure fallback',async t=>{
  let calls=0, drawings=0
  const {w}=await setup(t,{allowDraw:true,writer:req=>{
    calls++;assert.deepEqual(req.tools,[]);assert.ok(!req.brief.includes(peer)&&!req.brief.includes('fish.png'))
    return {text:JSON.stringify(story)}
  },draw:async(port,prompt)=>{drawings++;assert.equal(port,8788);assert.equal(prompt,story.prompt);return null}})
  await w.collect()
  await w.collect()
  const p=w.status().pages[0]
  assert.equal(calls,1);assert.equal(drawings,1)
  assert.equal(p.source,'pet');assert.equal(p.format,'photo');assert.match(p.note,/工作室/)
})
test('model unavailable or invalid never fabricates a pet monologue',async t=>{
  for(const writer of [undefined,()=>({error:'disabled'}),()=>({text:'not-json'})]){
    const {w}=await setup(t,{writer,allowWrite:true})
    await w.collect()
    assert.equal(w.status().pages[0].source,'local')
  }
})
test('pausing during a model request blocks late publication and rendering',async t=>{
  let drawn=false
  const {w,config}=await setup(t,{writer:()=>new Promise(()=>{}),allowDraw:true,draw:()=>{drawn=true}})
  const pending=w.collect()
  assert.ok(w.busy)
  w.configure({...config,enabled:false})
  await pending
  assert.equal(w.status().pages.length,0)
  assert.equal(drawn,false)
})
test('optional illustration request only passes a scene, no chat or delivery',async()=>{
  const signal=new AbortController().signal
  const data=await illustrate(8788,story.prompt,signal,(url,opts)=>{
    assert.equal(url,'http://127.0.0.1:8788/api/generate')
    assert.deepEqual(Object.keys(JSON.parse(opts.body)),['prompt','count'])
    return Response.json({ok:true,images:[{dataUrl:png}]})
  })
  assert.equal(data,png)
  assert.equal(parsePage(JSON.stringify(story),{hasPhoto:false,canDraw:false}).format,'collage')
})
test('a direct Studio picture belongs only to the confirmed private destination and exact local file',async t=>{
  const {hash}=await import('../src/source.mjs')
  const {w,rows,root,save}=await setup(t)
  const bytes=Buffer.from(png.split(',')[1],'base64')
  const filename='img-113045-'+hash(bytes).slice(0,8)+'.png'
  const folder=join(root,'imggen','2026-11-11')
  mkdirSync(folder,{recursive:true})
  writeFileSync(join(folder,filename),bytes)
  const row={...rows[0],tool:'imggen_draw',mod:'imggen',args:{prompt:'一条鱼'},
    receipt:'画好了 1 张\n存到：\n'+join(folder,filename)+'\n已发到私聊 123456（私聊 123456）。'}
  rows[0]=row
  assert.equal(outgoing(row,'private:12345'),null)
  assert.equal(outgoing({...row,receipt:row.receipt.replace('已发到私聊','已发到群')},conv),null)
  assert.equal(outgoing({...row,failed:true},conv),null)
  const resend=outgoing({...row,tool:'imggen_send',receipt:'这张（'+filename+'，3KB）已发到私聊 123456。'},conv)
  assert.equal(originalImage(root,resend),png)
  save()
  await w.collect()
  const page=await w.invoke('museum','page',[w.status().pages[0].id])
  assert.equal(page.imageUrl,png)
  assert.ok(!JSON.stringify(page).includes(filename))
  writeFileSync(join(folder,filename),Buffer.concat([bytes,Buffer.from('different')]))
  assert.equal(originalImage(root,resend),null)
})
test('settles only after quiet time and does not cross the consent boundary',async t=>{
  const {w,config,advance}=await setup(t)
  advance(-14*60000)
  await w.collect()
  assert.equal(w.status().pages.length,0)
  w.configure({...config,enabled:false})
  advance(20*60000)
  w.configure(config)
  await w.collect()
  assert.equal(w.status().pages.length,0)
})
test('skipped or sensitive stories do not produce a model diary',async t=>{
  let calls=0
  const {w,events}=await setup(t,{writer:()=>{calls++;return {text:'{"skip":true}'}}})
  const original=events[0].text
  events[0].text+=' 验证码 654321'
  await w.collect();assert.equal(calls,0)
  events[0].text=original
  await w.collect();await w.collect()
  assert.equal(calls,1);assert.equal(w.status().pages.length,0)
})
test('only two selected writes and one illustration per 24h, with separate original and fresh art',async t=>{
  let drawings=0,writes=0
  const art=png.slice(0,-4)+'AAAA'
  const {w,events,rows,save,advance,open}=await setup(t,{writer:()=>{writes++;return {text:JSON.stringify(story)}},allowDraw:true,draw:async()=>{drawings++;return art}})
  await w.collect()
  const page=await w.invoke('museum','page',[w.status().pages[0].id])
  assert.equal(page.imageUrl,art);assert.equal(page.originalUrl,png)
  for(let k=1;k<3;k++){
    const at=Date.parse(rows[0].ts)+k*3600000
    advance(3600000)
    const r=record(new Date(at).toISOString())
    r.args.text='[图片:fish'+k+'.png]';r.seq=k+1
    rows.push(r);events.push(event(new Date(at+50000).toISOString()));save()
    await w.collect()
  }
  assert.equal(w.status().pages.length,2)
  assert.equal(writes,2)
  assert.equal(drawings,1)
  await w.stop()
  const next=await open()
  await next.collect()
  assert.equal(writes,2)
  assert.equal(drawings,1)
})
