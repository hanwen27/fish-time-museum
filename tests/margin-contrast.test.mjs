import test from 'node:test'
import assert from 'node:assert/strict'
import {reviewDraft} from '../src/ink-editor.mjs'
import {marginNotes} from '../src/margins.mjs'

const date='2026-11-20'
const body='我把窗边的椅子挪近了一点，听你慢慢讲那场雨。杯里的茶凉了，我却一直没舍得起身。'
const original='别急着走，我还想听你讲一会儿。'
const moment={messages:[
  {role:'user',kind:'chat',text:'窗边还能坐吗？',sceneDate:date},
  {role:'pet',kind:'chat',text:original,sceneDate:date}
]}
const draft=innerVoice=>({title:'窗边的椅子',paragraphs:[body],caption:'茶还放在手边。',
  ...(innerVoice===undefined?{}:{innerVoice})})

function reviewed(innerVoice){
  const input=draft(innerVoice)
  const {page}=reviewDraft(input,moment)
  assert.ok(page,'自白不合格不能连带丢弃合格主体')
  assert.equal(page.title,input.title)
  assert.deepEqual(page.paragraphs,input.paragraphs)
  assert.equal(page.caption,input.caption)
  return page
}

test('近乎整段复读正文，只删自白',()=>{
  const page=reviewed('我把窗边的椅子挪近一点，听你慢慢讲那场雨。杯里的茶凉了，我却一直没舍得起身。')
  assert.ok(!page.innerVoice,'仅少一个字不构成新心绪')
})

test('完整粘贴自己原话再加哈哈，只删自白',()=>{
  const page=reviewed(`${original}哈哈`)
  assert.ok(!page.innerVoice,'加语气尾巴不能把已说出口的话变成自白')
})

test('只共享一个关键词的新心绪保留',()=>{
  const thought='其实我怕雨停以后，连开口挽留的借口也没了。'
  assert.equal(reviewed(thought).innerVoice,thought)
})

test('共享两个关键词但表达新心绪仍保留',()=>{
  const thought='偷偷盼着窗边再暗一点，好让你看不出我握紧茶杯的手。'
  assert.equal(reviewed(thought).innerVoice,thought)
})

test('没有自白时，页边仍回退显示完整真实原话',()=>{
  const page=reviewed()
  assert.ok(!page.innerVoice)
  assert.deepEqual(marginNotes({...page,date,messages:moment.messages}),[
    {kind:'quote',date,text:original}
  ])
})
