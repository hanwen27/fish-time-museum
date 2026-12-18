import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {reviewDraft} from '../src/ink-editor.mjs'
import {penGuide,voiceHints} from '../src/voice.mjs'
import {samplePages} from '../src/samples.js'
import {makeBrief,parsePage} from '../src/writer.mjs'
import {requestWriter,validWriter} from '../src/local-model.mjs'

const samples=samplePages()
const page=(paragraphs,extra={})=>({title:'这两个字',paragraphs,caption:'',format:'letter',...extra})
const review=(body,index=0)=>reviewDraft(page(body),samples[index])
const pet=text=>({role:'pet',text})
const user=text=>({role:'user',text})
const quiet=['在。','我等你。','知道了。','慢慢来。'].map(pet)
const bouncy=['我在呀！','不要急嘛～','好哦！','等你回来啦！'].map(pet)
test('reading surfaces never ship private writing instructions or the old style menu',()=>{
  for(const file of ['dist/webui.js','dist/webui.css','鱼鱼时光馆-试阅.html']){
    const text=readFileSync(new URL('../'+file,import.meta.url),'utf8')
    for(const word of ['原味手记','轻度润笔','文学手记','ftm-writing','ftm-draft','writingMode','交稿前默读一遍','优先服从当时的语气','penGuide','voiceHints']){
      assert.equal(text.includes(word),false,file+' leaked '+word)
    }
  }
})

test('one signed final draft per sample, never a style chooser or a prompt example',()=>{
  assert.equal(samples.length,6)
  assert.equal(new Set(samples.map(p=>p.petName)).size,2)
  for(const s of samples){
    assert.ok(!s.drafts&&!s.writingMode)
    const input={title:s.title,caption:s.caption,paragraphs:s.paragraphs,format:s.format}
    const parsed=parsePage(JSON.stringify(input),{hasPhoto:false,canDraw:false})
    assert.ok(parsed)
    assert.deepEqual(reviewDraft(parsed,s).page,parsed,s.title)
    const guide=makeBrief(s,s.petName,true,false)
    assert.doesNotMatch(guide,/轻度润笔|文学手记|原味手记|举例|可写：|例：/)
    assert.ok(!guide.includes(s.paragraphs.join('')))
  }
})

test('same exchange, different pet speech gives different guidance but shares a common language standard',()=>{
  const a=makeBrief(samples[0],'同名',true,false,quiet)
  const b=makeBrief(samples[0],'同名',true,false,bouncy)
  assert.notEqual(a,b)
  assert.match(a,/利落收句/)
  assert.match(b,/句尾常带语气词/)
  assert.equal(a.split('对话：').at(-1),b.split('对话：').at(-1))
  for(const text of [a,b]){
    assert.match(text,/理顺指代和语序/)
    assert.match(text,/自己/)
    assert.doesNotMatch(text,/我等你|等你回来啦|范例|偷看两遍/)
  }
  assert.equal(penGuide({...samples[0],petName:'星咪'},quiet),penGuide({...samples[0],petName:'晞音'},quiet))
})

test('do not infer a pet voice from a user, a media tag, private material or too little evidence',()=>{
  assert.equal(voiceHints(samples[0],bouncy.map(m=>user(m.text))),'')
  assert.equal(voiceHints(samples[0],Array(8).fill(pet('[表情包]'))),'')
  assert.equal(voiceHints(samples[0],quiet.slice(0,2)),'')
  assert.equal(makeBrief(samples[0],'晞音',true,false,Array(9).fill(pet('我的验证码是哈哈呀！'))),
    makeBrief(samples[0],'晞音',true,false))
  assert.equal(penGuide({messages:quiet,category:'other'},bouncy),penGuide({messages:quiet,category:'other'}))
  const long=Array(4).fill(pet('因为这部分很难一下子想明白，所以我想把前后发生的几件事放到一起再看看。'))
  assert.match(voiceHints(samples[1],long),/连贯说完.*缘由/)
})

test('unfinished fields, editing instructions and user-only transcripts fall back to honest excerpts',()=>{
  for(const bad of ['每段一个字符串，可只写一段','写作要求：照我的口吻写','交稿前默读一遍。','文学手记','<think>先分析</think>','今天真是开心的一天。希望以后能有更多快乐的时光。']){
    assert.equal(review([bad]).page,null,bad)
  }
  const line='我今天真的不想再改了'
  const r=reviewDraft(page([line]),{messages:[user(line),pet('那就歇歇。')]})
  assert.equal(r.page,null)
  assert.equal(reviewDraft(page([line]),{messages:[pet(line)]}).page.paragraphs[0],line)
  assert.deepEqual(review(['今天我很开心。才怪！']).page.paragraphs,['今天我很开心。才怪！'])
})

test('short, imperfect and repeated speech is not scored by length or forced positive',()=>{
  for(const row of [['我还在生气。'],['哼。','哼。'],['我还不知道。'],['……'],['才、才没有！']]){
    assert.deepEqual(review(row).page?.paragraphs,row)
  }
  assert.deepEqual(reviewDraft({skip:true},samples[0]),{page:{skip:true}})
  assert.equal(reviewDraft(null,samples[0]).page,null)
})

test('remove only whole bland or repeated paragraphs regardless of pet',()=>{
  const summary='今天我给老大画了一幅画，虽然画得不太好，但是成功逗笑了他，我很开心。'
  const personal='至于那个气字，我只是暂时决定先不管它了。'
  assert.equal(review([summary]).page,null)
  assert.equal(review(['今天真是美好的一天。']).page,null)
  assert.deepEqual(review([personal,personal,'通过这次互动，我明白了陪伴的意义。']).page.paragraphs,[personal])
  assert.equal(review(['以下是为你写的手账：']).page,null)
  assert.equal(review(['今天老大和我聊了很多，我感到很开心。']).page,null)
  for(const line of ['这让我明白，面包是会生气的。','今天很开心。其实我怕他不喜欢那个面包。','今天他居然夸我了，我很开心。']){
    assert.deepEqual(review([line]).page?.paragraphs,[line])
  }
})

test('preserve a sarcastic lead-in, and never infer reconciliation or a first nickname from a question',()=>{
  const opening=['今天我很开心。','才怪。我还在生气呢。']
  assert.deepEqual(review(opening).page.paragraphs,opening)
  const moment={messages:[{role:'pet',text:'这是第一次叫我么？'},{role:'user',text:'我们和好了吗？'}]}
  assert.equal(reviewDraft(page(['我第一次叫他老大。']),moment).page,null)
  assert.equal(reviewDraft(page(['我们和好了！']),moment).page,null)
})

test('a simple single string draft is accepted without retry, validation still applies',()=>{
  const parse=paragraphs=>parsePage(JSON.stringify(page(paragraphs)),{hasPhoto:false,canDraw:false})
  assert.deepEqual(parse('我还在。').paragraphs,['我还在。'])
  assert.deepEqual(parse('哼。\n\n我还在呢。').paragraphs,['哼。','我还在呢。'])
  for(const p of [' ','密码是示例','甲\n\n乙\n\n丙\n\n丁\n\n戊',null,{},'啊'.repeat(251)])assert.equal(parse(p),null)
})

const cfg={allowWrite:true,separateWriter:true,writerPort:11434,writerModel:'little:9b'}
const signal=new AbortController().signal

test('separate model only accepts an explicitly enabled loopback configuration',async()=>{
  let calls=0
  const send=async(url,options)=>{
    calls++
    assert.equal(url,'http://127.0.0.1:11434/v1/chat/completions')
    assert.equal(options.redirect,'error')
    assert.equal(options.credentials,'omit')
    assert.equal(options.signal,signal)
    const data=JSON.parse(options.body)
    assert.equal(data.messages.length,2)
    assert.equal(data.messages[1].content,'样稿')
    assert.equal(data.tools,undefined)
    assert.equal(data.model,cfg.writerModel)
    assert.equal(data.stream,false)
    return Response.json({choices:[{message:{content:'收到'}}]})
  }
  for(const changes of [{allowWrite:false},{separateWriter:false},{writerPort:80},{writerModel:''}]){
    assert.equal(await requestWriter({...cfg,...changes},'样稿',signal,send),null)
  }
  for(const model of ['sk-not-a-model','https://example.test','a b','../model',null,{}])assert.equal(validWriter(1234,model),false)
  assert.equal(await requestWriter(cfg,'样稿',AbortSignal.abort(),send),null)
  assert.equal(calls,0)
  assert.equal(await requestWriter(cfg,'样稿',signal,send),'收到')
  assert.equal(calls,1)
})

test('unavailable, truncated, oversized or tool-call responses do not cause retries',async()=>{
  for(const make of [
    ()=>{throw Error('offline')},()=>new Response('not json'),()=>new Response(null,{status:503}),
    ()=>Response.json({choices:[{message:{content:'x'.repeat(99000)}}]}),
    ()=>Response.json({choices:[{message:{content:'x'},finish_reason:'length'}]}),
    ()=>Response.json({choices:[{message:{content:'x',tool_calls:[{}]}}]})
  ]){
    let calls=0
    assert.equal(await requestWriter(cfg,'素材',signal,async()=>{calls++;return make()}),null)
    assert.equal(calls,1)
  }
})

test('quotation and first-time checks cover title, caption and body',()=>{
  assert.match(review(['他说「画得真棒」。']).reason,/引语/)
  assert.match(review(['我回了「气笑了」。']).reason,/引语/)
  assert.match(review(['我第一次叫他老大。'],3).reason,/第一次/)
  assert.match(review(['后来我们终于和好了。'],2).reason,/和好/)
  assert.match(reviewDraft(page(['哼。'],{caption:'「对不起」'}),samples[2]).reason,/引语/)
  assert.match(reviewDraft(page(['唔。'],{title:'我俩和好了'}),samples[2]).reason,/和好/)
  assert.ok(review(['他说「气笑了」。']).page)
})
