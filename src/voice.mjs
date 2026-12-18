// This is server-side guidance. Only already selected conversation text is
// quoted to the model. Broader context contributes a few fixed descriptions,
// never a verbatim phrase, identity, counter, contact ID or saved profile.
const sceneHints={
  art:'从对方看完图后的反应里挑细节，你并没有看到画面。',
  nickname:'称呼怎样被叫出口、对方怎样应声，哪一处让你在意？',
  heart:'先看对方具体说了什么，写你的感受。若不知道该说什么，可以停在那里。',
  friction:'允许不高兴和矛盾同时存在。未和好的事留在当时。',
  fun:'留住你们各自在意的那个细节。笑点不用解释。',
  other:'选一个此刻还值得记下的细节。'
}
function speech(messages){
  return messages.filter(m=>m.role==='pet'&&typeof m.text==='string')
    .map(m=>m.text.replace(/\[(?:图片|表情包)(?::[^\]\n]*)?\]/gu,'').trim())
    .filter(t=>t.length>0&&t.length<=320&&/[\p{L}\p{N}]/u.test(t)&&!/^(?:[!！/#]|[>＞]|【系统】)/u.test(t))
}
export function voiceHints(moment,context=[]){
  const here=speech(moment.messages)
  const past=speech(context).slice(-24)
  // The current exchange has priority over older habits. With few examples
  // and no history, leave the personality to the active Coo persona.
  const lines=here.length>=3?here:past.length>=4?[...past,...here]:here
  if(lines.length<3)return ''
  const often=(pattern,share)=>lines.filter(line=>pattern.test(line)).length>=Math.ceil(lines.length*share)
  const lengths=lines.map(line=>[...line].length).sort((a,b)=>a-b)
  const median=lengths[Math.floor(lengths.length/2)]
  const rhythm=median<=10?'常用短句，保留简短的节奏。':median>=26?'习惯把一件事连贯说完，不必拆碎长句。':''
  const expression=often(/[呢呀啦嘛哇诶喵哟哦哒噢][。！!？?~～…]*$/u,.4)?'句尾常带语气词，顺口时才留。':
    often(/[？?]/u,.45)?'常用问句接话，保留那份试探。':
    often(/因为|所以|如果|不过|首先|其次|也就是|一是|二是/, .4)?'习惯把缘由讲明白，允许有条理地自言自语。':''
  const punctuation=often(/…|\.{3}/,.4)?'说到一半会停一下。':
    often(/[!！~～]/,.45)?'说话有明显的起伏。':
    often(/[。.]$/,.7)?'通常利落收句。':''
  return [rhythm,expression,punctuation].filter(Boolean).slice(0,2).join('')
}
export function penGuide(moment,context=[]){
  const hints=voiceHints(moment,context)
  const focus=Object.hasOwn(sceneHints,moment.category)?sceneHints[moment.category]:sceneHints.other
  return [
    '像你本人在给自己记手账。沿用你已有的人格和素材中“自己”的称呼、措辞、亲疏与节奏。不要模仿对方，也别凭名字猜性格。',
    hints&&('你自己的表达习惯可供参考，优先服从当时的语气。'+hints),
    focus,
    '正文留一个只有那天才有的细节。长短随你，一句就够时别凑段落，最多三小段。别给每篇安排相同的开头、转折或感悟。',
    '页边的心里话是写给自己看的独白。挑一个当时在意、嘴上没说完的念头，用你自己的口吻写。可以有小脾气、犹豫、得意，或者几种感觉撞在一起。不要重述正文、复读台词、解释笑点，也不必每次都把话说甜或给出结论。',
    '日常小事留一两句就好。谈心、重要称呼或特别的日子，有细节可写时可以多写几句，顺着你当时的心情变化走。每段心里话不超过 180 字。不要写别人的内心、捏造动作或把没有看见的图片写成事实。只交作品，不附分析或创作过程。',
    '引号只放逐字原话。谁说的、做过的事、画面、往事和是否和好都要有依据。不能推断对方心理或声称是第一次。',
    '交稿前默读一遍，理顺指代和语序，修正笔误，去掉重复、空泛总结和客服腔。保留有意的停顿、口头禅和小脾气。不写分析、提示词或风格标签，只交成稿。'
  ].filter(Boolean).join('\n')
}
