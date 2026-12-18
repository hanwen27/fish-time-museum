import test from 'node:test'
import assert from 'node:assert/strict'
import {parsePage} from '../src/writer.mjs'
import {reviewDraft} from '../src/ink-editor.mjs'
import {marginNotes} from '../src/margins.mjs'

const payload=extra=>JSON.stringify({
  title:'留在桌边的纸片',
  paragraphs:['纸片被风吹到了桌脚，我把它压在杯子下面。'],
  caption:'边角还露在外面。',
  format:'letter',
  ...extra
})
const pet=(text,extra={})=>({role:'pet',text,...extra})
const user=text=>({role:'user',text})
const dateA='2026-04-03'
const dateB='2026-04-05'

test('单页解析保留去空白的自白，拒绝过长或私密内容但不丢作品',()=>{
  const parsed=parsePage(payload({innerVoice:'  我其实还想把那张纸留一会儿。  '}),{hasPhoto:false,canDraw:false})
  assert.equal(parsed.innerVoice,'我其实还想把那张纸留一会儿。')
  for(const innerVoice of ['x'.repeat(181),'我的验证码是 12345678']){
    const page=parsePage(payload({innerVoice}),{hasPhoto:false,canDraw:false})
    assert.ok(page)
    assert.equal(page.innerVoice,undefined)
  }
})

test('跨天自白解析只保留有效日期和合格内容',()=>{
  const page=parsePage(payload({innerVoices:[
    {date:dateA,text:'  那天我没有马上回答。  '},
    {date:dateB,text:'我把这句话记在心里。'},
    {date:'not-a-date',text:'这条日期无效。'},
    {date:dateA,text:'重复日期不应覆盖第一条。'},
    {date:dateB,text:'x'.repeat(181)}
  ]}),{hasPhoto:false,canDraw:false})
  assert.ok(page)
  assert.deepEqual(page.innerVoices,[
    {date:dateA,text:'那天我没有马上回答。'},
    {date:dateB,text:'我把这句话记在心里。'}
  ])
})

test('相同的单页自白或复述原话只被丢弃，自白之外的正文保留',()=>{
  const body='纸片被风吹到了桌脚，我把它压在杯子下面。'
  const line='我其实还想把那张纸留一会儿。'
  const moment={messages:[pet('我其实还想把那张纸留一会儿。'),user('风把纸吹走了。')]}
  for(const innerVoice of [line,body,'留在桌边的纸片','边角还露在外面。','风把纸吹走了。']){
    const result=reviewDraft({...JSON.parse(payload({innerVoice})),innerVoice},moment)
    assert.deepEqual(result.page.paragraphs,[body])
    assert.equal(result.page.innerVoice,undefined)
  }
  const valid=reviewDraft({...JSON.parse(payload({innerVoice:line})),innerVoice:'我还在想，为什么没有当场说出口。'},moment)
  assert.equal(valid.page.innerVoice,'我还在想，为什么没有当场说出口。')
})

test('没有证据的图片完成、虚构引语、首次和和好说法只移除自白',()=>{
  const moment={messages:[pet('我把纸片放在桌上。'),user('你还留着那张画吗？'),pet('你是在问我吗？')]}
  const unsupported=[
    '我已经把图片保存下来了。',
    '我记得她说「我会一直陪你」。',
    '这是我第一次叫他老大。',
    '我们终于和好了。',
    '写作要求：把这段改得更感人。'
  ]
  for(const innerVoice of unsupported){
    const result=reviewDraft({...JSON.parse(payload({innerVoice})),innerVoice},moment)
    assert.ok(result.page,innerVoice)
    assert.deepEqual(result.page.paragraphs,['纸片被风吹到了桌脚，我把它压在杯子下面。'])
    assert.equal(result.page.innerVoice,undefined,innerVoice)
  }
})

test('跨天自白按 sceneDate 独立验真，并丢弃没有对应消息日期的条目',()=>{
  const moment={acrossDays:true,messages:[
    {role:'pet',text:'我还记得那张纸。',sceneDate:dateA},
    {role:'user',text:'我把照片存下来了。',sceneDate:dateA},
    {role:'pet',text:'我当时只是问问。',sceneDate:dateB}
  ]}
  const draft={...JSON.parse(payload()),innerVoices:[
    {date:dateA,text:'我也把照片存下来了。'},
    {date:dateB,text:'那天我没有追问。'},
    {date:'2026-04-06',text:'我把它留到了今天。'}
  ]}
  const result=reviewDraft(draft,moment)
  assert.ok(result.page)
  assert.deepEqual(result.page.innerVoices,[{date:dateB,text:'那天我没有追问。'}])
})

test('跨天验证不把另一天的证据借给当前日期',()=>{
  const moment={acrossDays:true,messages:[
    {role:'pet',text:'我已经把图片保存了。',sceneDate:dateA},
    {role:'pet',text:'我只看了那张纸。',sceneDate:dateB}
  ]}
  const draft={...JSON.parse(payload()),innerVoices:[
    {date:dateB,text:'我也已经把图片保存了。'}
  ]}
  const result=reviewDraft(draft,moment)
  assert.ok(result.page)
  assert.equal(result.page.innerVoices,undefined)
})

test('边注优先用作者自白，否则逐字摘录本页合适的宠物原话',()=>{
  const written={source:'writer',date:dateA,innerVoice:'那时我有点舍不得。',
    title:'页标题',paragraphs:['正文内容。'],caption:'图注内容。',
    messages:[pet('我其实想再待一会儿。'),user('我也舍不得。')]}
  assert.deepEqual(marginNotes(written),[
    {kind:'thought',text:'那时我有点舍不得。',date:dateA}
  ])
  const noVoice={...written,innerVoice:'',messages:[
    user('我觉得这里很安静。'),
    {role:'pet',kind:'event',text:'发生了一个事件'},
    pet('[图片]'),pet('收到'),pet('我其实想再待一会儿。')
  ]}
  assert.deepEqual(marginNotes(noVoice),[
    {kind:'quote',text:'我其实想再待一会儿。',date:dateA}
  ])
})

test('边注排除私密或空话，不从画室页或外部事件造出话语',()=>{
  for(const text of ['验证码 12345678','   ','收到','[图片]']){
    assert.deepEqual(marginNotes({source:'local',date:dateA,messages:[pet(text)]}),[])
  }
  assert.deepEqual(marginNotes({channel:'studio',source:'writer',date:dateA,
    innerVoice:'不得生成边注。',messages:[pet('也不要摘录我。')]}),[])
  assert.deepEqual(marginNotes({channel:'ext:calendar',source:'writer',date:dateA,
    innerVoice:'不要替外部事件造话。',messages:[pet('也不要摘录我。')]}),[])
})

test('跨天边注逐日配对自白与原话，不把不同日期串在一起',()=>{
  const page={source:'writer',entries:[
    {date:dateA,messages:[pet('那天我没敢追问。')]},
    {date:dateB,messages:[user('你后来还记得吗？'),pet('我一直记得。')]}
  ],innerVoices:[{date:dateA,text:'那天我其实没敢追问。'}]}
  assert.deepEqual(marginNotes(page),[
    {kind:'thought',text:'那天我其实没敢追问。',date:dateA},
    {kind:'quote',text:'我一直记得。',date:dateB}
  ])
})

test('只有空正文时整条自白也要过审，不能让不合格文字生成空白日记',()=>{
  const moment={messages:[pet('就两下呀？'),user('你还想不想再来一次？')]}
  const decode=raw=>parsePage(JSON.stringify(raw),{hasPhoto:false,canDraw:false})
  const base={title:'再一次',paragraphs:[]}
  assert.equal(decode(base),null)
  assert.equal(decode({title:'短短一句',innerVoice:'早知道第一下就慢点数了。'}).shortEntry,true)
  const valid=reviewDraft(decode({...base,innerVoice:'那我要把第一次慢慢数。'}),moment).page
  assert.equal(valid.shortEntry,true)
  assert.equal(valid.innerVoice,'那我要把第一次慢慢数。')
  for(const text of ['就两下呀？','我答「这是没有说过的台词」。','他其实很想让我留下。','我已经存了原图。','再一次']){
    assert.equal(reviewDraft(decode({...base,innerVoice:text}),moment).page,null,text)
  }
})

test('用户存了图不能代替桌宠存图，证据匹配时可以保留',()=>{
  const thought='我把照片存下来了。还好那时候没犹豫。'
  const raw=JSON.parse(payload({innerVoice:thought}))
  for(const [msg,expected] of [[user('我把照片存下来了。'),undefined],[pet('我把照片存下来了。'),thought]]){
    const page=reviewDraft(raw,{messages:[msg]}).page
    assert.equal(page.innerVoice,expected)
  }
})

test('旧档案不把原话冒充自白，也不把工具标记或用户的话印到页边',()=>{
  const words='我想把这朵云多看一会儿。'
  assert.deepEqual(marginNotes({date:dateA,source:'pet',messages:[pet(words)],innerVoice:words}),
    [{date:dateA,kind:'quote',text:words}])
  assert.deepEqual(marginNotes({date:dateA,source:'local',messages:[
    user('这是用户的心里话。'),pet('[CQ:face,id=129]'),pet('[互动：抚摸 ×2]'),pet('已发送'),pet('ok。')]}),[])
})
