// Fixed editorial IDs. The artwork is distributed with the panel, never fetched.
const stickersInOrder = [
  ['laugh','笑倒了'],['sketch','献上大作'],['oops','哎呀！'],['wink','有点得意'],
  ['tea','捧杯热茶'],['listen','我听着呢'],['cuddle','抱抱小鲸'],['sleep','睡在月亮上'],
  ['tears','小雨云'],['pout','还在生气'],['flower','给你一朵花'],['bashful','躲起来啦'],
  ['call','喊你一声'],['letter','偷偷写信'],['cake','许个愿'],['journal','悄悄记下']
]
const scenesInOrder = [
  ['studio','晴天画室'],['rain','雨窗夜话'],['umbrella','伞下的小脾气'],
  ['moon','月亮摇篮'],['station','海边的重逢'],['party','烛光庆典'],
  ['blanket','被窝里的拥抱'],['postbox','花园寄信'],['library','灯下日记']
]
export const artPresets = [stickersInOrder,scenesInOrder].flatMap((list,k)=>list.map(([id,label],slot)=>({
  id,label,slot,kind:k?'scene':'sticker'
})))
export const presetById = id => artPresets.find(p=>p.id===id)
export const presetChoices = artPresets.map(p=>p.id+'='+p.label).join('、')
const byCategory={
  art:'studio sketch wink laugh journal library',
  nickname:'call station bashful letter postbox wink',
  fun:'laugh wink oops sketch studio bashful call',
  friction:'pout umbrella tears rain listen tea',
  heart:'listen rain cuddle tea blanket letter library flower',
  other:'journal library flower station postbox tea letter'
}
// Prefer concrete cues from the exchange over phrasing invented by the layout.
const quietCues=[
  [/没消气|生气|吵架|别扭|不理你|闹脾气|哼[！。]|(?:不想|不愿|没法|不能)(?:和好|原谅)/,'pout umbrella tears rain listen'],
  [/难过|想哭|委屈|眼泪|失落|伤心|心疼/,'tears rain cuddle blanket listen'],
  [/和好|道歉|对不起|原谅|消气了/,'flower letter tea postbox cuddle'],
  [/晚安|睡觉|睡着|月亮|月光|星空|梦里|困了/,'moon sleep blanket tea library'],
  [/抱抱|抱住|陪我|拥抱|累了|安慰/,'cuddle blanket listen tea rain'],
  [/日记|读书|论文|作业|笔记/,'library journal tea listen letter'],
  [/心事|聊天|谈心|倾诉|陪着|下雨/,'listen rain tea blanket cuddle'],
  [/喜欢你|写信|情书|告白|爱你/,'letter postbox bashful flower tea']
]
const otherCues=[
  [/生日|纪念日|蛋糕|庆祝|恭喜|许愿/,'cake party flower wink bashful'],
  [/昵称|点名|叫我|称呼|喊我/,'call station bashful wink letter'],
  [/画了|画画|涂鸦|画笔|自画像|画成/,'sketch studio wink laugh oops'],
  [/捂脸|害羞|脸红|不好意思/,'bashful letter postbox wink'],
  [/出发|旅行|回来啦|想你了|车站|接你/,'station call flower postbox'],
  [/哈哈|笑死|气笑|笑到|逗我|搞怪|笨蛋/,'laugh wink oops bashful sketch']
]
const wideFormats=['ticket','illustration','photo','collage']
export function selectPreset(page,recent=[]){
  const messages=page.messages||[]
  const raw=messages.map(m=>m.text).join(' ')
  const prose=page.source==='local'?'':[page.title,page.caption,...(page.paragraphs||[])].join(' ')
  const category=Object.hasOwn(byCategory,page.category)?page.category:'other'
  const serious=category==='friction'||category==='heart'
  function match(words){
    const cleaned=words.replace(/(?:不再|没有|没|不)(?:真的|在)?生气了?/g,'消气了')
    const quiet=quietCues.find(([re])=>re.test(cleaned))
    if(quiet)return quiet
    if(serious&&!/气笑|笑死/.test(words))return
    return otherCues.find(([re])=>re.test(words))
  }
  // For a question about anger, use the explicit reply rather than the question.
  const reply=messages.at(-1)
  const reaction=reply?.role==='user'&&/生气.{0,4}[吗嘛么？?]/.test(raw)&&/气笑|委屈|原谅|没消气|不生气/.test(reply.text)
  const hit=(reaction&&match(reply.text))||match(raw)||match(prose)
  const main=(hit?.[1]||byCategory[category]).split(' ')
  const compatible=Array.from(new Set([...main,...(hit?['tea','journal','letter','library']:[])]))
  // On a nickname ticket, the calling gesture is more meaningful than a generic station.
  const preferScene=wideFormats.includes(page.format)&&!(page.format==='ticket'&&main[0]==='call')
  const score=id=>{
    const age=recent.indexOf(id)
    const promptFit=page.suggestedArt===id&&main.includes(id)
    return (promptFit?24:0)+(main.includes(id)?12:0)+(preferScene===(presetById(id).kind==='scene')?6:0)
      -compatible.indexOf(id)-(age<0?0:age<4?120-age*12:Math.max(0,14-age))
  }
  return compatible.slice().sort((a,b)=>score(b)-score(a))[0]
}

// Use this for archives written before the first preset pack. Insertion order is oldest first.
export function fillPresets(pages){
  const recent=[]
  return pages.map(p=>{
    const autoArt=presetById(p.autoArt)?p.autoArt:selectPreset(p,recent)
    // Real images do not consume a place in the rotation.
    if(presetById(p.chosenArt))recent.unshift(p.chosenArt)
    else if(!p.media||!['photo','collage','illustration'].includes(p.format))recent.unshift(autoArt)
    recent.length=Math.min(10,recent.length)
    return p.autoArt===autoArt?p:{...p,autoArt}
  })
}
