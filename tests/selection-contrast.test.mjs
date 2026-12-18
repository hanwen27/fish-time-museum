import test from 'node:test'
import assert from 'node:assert/strict'
import {quietChoice} from '../src/curation.mjs'
import {pickMoments} from '../src/streams.mjs'

const HOUR=3600000,DAY=24*HOUR
const now=Date.parse('2026-12-17T12:00:00Z')
const iso=at=>new Date(at).toISOString()

// 只用文本模拟画作及其回应；没有图片引用、磁盘、真实档案或服务。
function moment(id,category='art',at=now-HOUR){
  const lines=category==='art'?
    [['pet','我画了一只趴在窗边的小猫，终于画完了。'],
      ['user','这幅画的配色好看，小猫的眼神很传神。'],
      ['pet','我把窗边的光也留在画里啦。']]:
    [['user','今天压力好大，睡不着。'],['pet','我在呢，慢慢说，我会陪着你。']]
  return {key:id,channel:'qq',category,score:category==='art'?76:74,
    format:'chat',reasons:['仿真完整互动'],context:[],
    messages:lines.map(([role,text],i)=>({id:id+'-'+i,role,text,ts:iso(at+i*1000)}))}
}
function page(id,category='art',extra={}){
  const m=moment(id,category,now-5*DAY)
  return {id,source:'local',recovered:true,channel:m.channel,category,
    petName:'小墨',date:iso(now-5*DAY).slice(0,10),savedAt:now-2*HOUR,
    messages:m.messages,paragraphs:['仿真原话'],favorite:false,...extra}
}
function diary(id,savedAt){
  return page(id,'art',{source:'pet',recovered:false,savedAt,
    title:'又一幅被夸的小猫画',paragraphs:['我发了画，他夸配色好看。']})
}
const book=pages=>({pages,attempted:[],ignored:[],seen:[],nativeSeen:[]})
const recentDiaries=()=>[diary('diary-a',now-3*HOUR),diary('diary-b',now-2*HOUR)]
const denied=()=>assert.fail('纯选材不应调用宿主服务')
function live(pages,candidates){
  return pickMoments({book:book(pages),candidates,now,
    ctx:{},host:{store:{range:denied},blob:denied,cognition:{request:denied}}})
}

// quietChoice 的 quality：三句有细节的 art 与两句 heart 都为 13；
// 重复画作日期更新，旧版平分排序会先取它，不能靠基础分更高蒙混过关。
test('历史：连续两篇发画被夸后，平分时优先合格的谈心',()=>{
  const repeat=page('repeat','art',{date:iso(now-2*DAY).slice(0,10)})
  const fresh=page('fresh','heart',{date:iso(now-3*DAY).slice(0,10)})
  assert.deepEqual(quietChoice(book([fresh]),['qq'],now).map(p=>p.id),['fresh'])
  for(const candidates of [[repeat,fresh],[fresh,repeat]]){
    assert.deepEqual(quietChoice(book([...recentDiaries(),...candidates]),['qq'],now)
      .map(p=>p.id),['fresh'])
  }
})

test('历史：仅剩重复画作仍可选，不把新鲜度变成硬禁令',()=>{
  const repeat=page('repeat')
  assert.deepEqual(quietChoice(book([...recentDiaries(),repeat]),['qq'],now)
    .map(p=>p.id),['repeat'])
})

test('历史：新鲜题材不能绕过禁用来源或 blocked',()=>{
  const repeat=page('repeat'),fresh=page('fresh','heart',{channel:'native'})
  const b=book([...recentDiaries(),repeat,fresh])
  assert.deepEqual(quietChoice(b,['qq'],now).map(p=>p.id),['repeat'])
  assert.deepEqual(quietChoice(b,[],now),[])
  assert.deepEqual(quietChoice(b,['qq','native'],now,new Set(['fresh']))
    .map(p=>p.id),['repeat'])
  assert.deepEqual(quietChoice(b,['native'],now,new Set(['fresh'])),[])
  assert.deepEqual(quietChoice(b,['qq','native'],now,new Set(['repeat','fresh'])),[])
})

test('历史：未满一小时的新鲜素材不能挤掉合格重复素材',()=>{
  const repeat=page('repeat'),young=page('young','heart',{savedAt:now-HOUR+1})
  assert.deepEqual(quietChoice(book([...recentDiaries(),repeat,young]),['qq'],now)
    .map(p=>p.id),['repeat'])
})

test('实时：一席时，近期两篇画作之后优先分数相近的谈心',()=>{
  // 一篇在今日、一篇在昨日；只有今日那篇占用日限额。
  const pages=[diary('diary-a',now-2*DAY),diary('diary-b',now-2*HOUR)]
  const repeat=moment('repeat'),fresh=moment('fresh','heart',now-2*HOUR)
  assert.deepEqual(live([], [fresh]).chosen.map(m=>m.key),['fresh'])
  const result=live(pages,[repeat,fresh])
  assert.equal(result.room,1)
  assert.deepEqual(result.chosen.map(m=>m.key),['fresh'])
})

test('实时：两席先取不同故事，选择完成后仍按消息时间输出',()=>{
  const a=moment('art-a','art',now-2*HOUR)
  const b=moment('art-b','art',now-HOUR)
  const fresh=moment('heart','heart',now-3*HOUR)
  const result=live([], [a,b,fresh])
  assert.equal(result.room,2)
  assert.deepEqual(result.chosen.map(m=>m.key),['heart','art-a'])
  const times=result.chosen.map(m=>Date.parse(m.messages.at(-1).ts))
  assert.deepEqual(times,[...times].sort((a,b)=>a-b))
})

test('实时：仅有重复故事仍保留，并遵守每日两席上限',()=>{
  const repeat=moment('repeat')
  const pages=[diary('diary-a',now-2*DAY),diary('diary-b',now-2*HOUR)]
  assert.deepEqual(live(pages,[repeat]).chosen.map(m=>m.key),['repeat'])
  assert.equal(live([], [moment('a'),moment('b'),moment('c')]).chosen.length,2)
  assert.deepEqual(live(recentDiaries(),[repeat,moment('fresh','heart')]).chosen,[])
})

test('实时：新鲜候选已收录不能重复占席',()=>{
  const fresh=moment('fresh','heart'),repeat=moment('repeat')
  const saved=page('saved','heart',{source:'pet',recovered:false,
    savedAt:now-2*DAY,messages:fresh.messages})
  const result=live([saved],[fresh,repeat])
  assert.deepEqual(result.chosen.map(m=>m.key),['repeat'])
})
