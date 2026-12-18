import test from 'node:test'
import assert from 'node:assert/strict'
import {artPresets,selectPreset,fillPresets,presetById} from '../src/presets.mjs'
import {makeBrief,parsePage} from '../src/writer.mjs'

const page=(category,text,format='chat')=>({category,format,messages:[{role:'user',text}]})
test('each entry maps to one unique and valid atlas tile',()=>{
  assert.equal(artPresets.length,25)
  assert.equal(new Set(artPresets.map(p=>p.id)).size,25)
  assert.equal(new Set(artPresets.map(p=>p.label)).size,25)
  for(const [kind,count] of [['scene',9],['sticker',16]]){
    const tiles=artPresets.filter(a=>a.kind===kind)
    assert.deepEqual(tiles.map(t=>t.slot),Array.from({length:count},(_,i)=>i))
    for(const tile of tiles)assert.equal(presetById(tile.id),tile)
  }
  for(const v of ['__proto__',{},null,42,'','https://invalid'])assert.equal(presetById(v),undefined)
})

test('different reactions, moods and objects pick different subjects without a model',()=>{
  for(const [category,words,format,id] of [
    ['art','画成了面包，气笑了','illustration','studio'],
    ['fun','你真把我气笑了','chat','laugh'],
    ['friction','我还在生气','chat','pout'],
    ['heart','抱抱我好吗','letter','cuddle'],
    ['other','祝你生日快乐！','illustration','party'],
    ['heart','月光下的晚安','illustration','moon'],
    ['heart','我想谈心','letter','listen'],
    ['nickname','你第一次叫我老大','ticket','call'],
    ['other','车站见','ticket','station']
  ])assert.equal(selectPreset(page(category,words,format)),id,words)
})

test('read an explicit reply about anger, without mistaking a question or a refusal for reconciliation',()=>{
  const turn=text=>({category:'friction',format:'chat',messages:[{role:'pet',text:'你生气了吗？'},{role:'user',text}]})
  assert.equal(selectPreset(turn('被你气笑了')),'laugh')
  assert.equal(selectPreset(turn('我只是委屈')),'tears')
  assert.equal(selectPreset(turn('我不生气了，原谅你了')),'flower')
  assert.equal(selectPreset(turn('我还没消气，不想和好')),'pout')
})

test('recent four pictures stay distinct even for repeated themes, no celebratory mood in sad stories',()=>{
  for (const [category,text] of [['heart','我很难过'],['friction','还在生气'],['fun','笑死'],['art','画画'],['nickname','叫我'],['other','生日']]){
    const list=fillPresets(Array.from({length:32},()=>({...page(category,text),suggestedArt:'party'})))
    for(let i=0;i<list.length;i++){
      assert.ok(presetById(list[i].autoArt))
      if(i>=4)assert.equal(new Set(list.slice(i-4,i+1).map(p=>p.autoArt)).size,5,category)
      if(['heart','friction'].includes(category))assert.ok(!['party','cake','laugh','wink','studio'].includes(list[i].autoArt))
    }
  }
})

test('matching model advice is usable but never replaces a contradictory primary cue',()=>{
  const p=page('heart','今天有些委屈','letter')
  assert.equal(selectPreset({...p,suggestedArt:'rain'}),'rain')
  assert.equal(selectPreset({...p,title:'生日快乐',suggestedArt:'party'}),'tears')
  assert.notEqual(selectPreset({...p,suggestedArt:'rain'},['rain']),'rain')
  assert.ok(presetById(selectPreset({...page('__proto__','普通一天'),suggestedArt:'../../photo'})))
})

test('legacy pages are stable across reopens and additions, real media does not consume the rotation',()=>{
  const p=Object.freeze(page('fun','你把我气笑了'))
  const old=Object.freeze([{...p,format:'photo',media:'present',autoArt:'laugh'},p,{...p,chosenArt:'wink'},p])
  const updated=fillPresets(old)
  assert.equal(updated[1].autoArt,'laugh')
  assert.equal(updated[2].chosenArt,'wink')
  assert.notEqual(updated[3].autoArt,'wink')
  assert.deepEqual(fillPresets([...updated,p]).slice(0,old.length),updated)
  assert.ok(!('autoArt' in p))
  assert.equal(fillPresets([{...p,autoArt:'removed'}])[0].autoArt,'laugh')
})

test('preset format cannot carry a drawing prompt, even with Studio permission',()=>{
  const story={format:'preset',title:'睡在月亮上',paragraphs:['都困了。'],prompt:'月光',suggestedArt:'moon'}
  for(const canDraw of [false,true]){
    const p=parsePage(JSON.stringify(story),{hasPhoto:false,canDraw})
    assert.equal(p.format,'illustration')
    assert.equal(p.prompt,'')
    assert.equal(p.suggestedArt,'moon')
  }
  const fallback=parsePage(JSON.stringify({...story,suggestedArt:'mystery'}),{hasPhoto:true,canDraw:true})
  assert.equal(fallback.format,'photo')
  assert.equal(fallback.suggestedArt,'')
  const brief=makeBrief(page('other','晚安'),'小鱼',false,false)
  assert.match(brief,/可选 [^。]*preset/)
  assert.doesNotMatch(brief,/可选 [^。]*illustration/)
})
