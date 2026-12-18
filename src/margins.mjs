// Pure text handling shared by the offline reader and the world. No model or I/O.
export function privateLine(text) {
  return /(?:密码|验证码|密钥|口令|[a-z_]*(?:token|secret|password|api[_-]?key|authorization|cookie)\b|https?:\/\/|\d{7,}|[\w.+-]+@[\w.-]+\.[a-z]{2,}|[a-zA-Z0-9_=-]{28,})/iu.test(text)
}

export function marginText(value){
  if(typeof value!=='string')return ''
  const text=value.trim()
  if(!text||text.length>180||privateLine(text)||!/[^\s\p{P}\p{S}]/u.test(text))return ''
  if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u202a-\u202e\u2066-\u2069]|<\/?[a-z][^>]*>|^\s*(?:system|assistant|user|工具调用|系统提示|内心自白|心里话|那时她说)\s*[:：]|(?:^|\n)\s*(?:~~~|```)/iu.test(text))return ''
  return text
}

const foldedText=text=>String(text||'').normalize('NFKC').replace(/[\s\p{P}\p{S}]/gu,'').toLowerCase()
const disposable=/^(?:好[的吧嘞哒啊呀哦]?|嗯+|哦+|噢+|啊+|哈+|收到[啦了]?|知道了|明白[了啦]?|ok|yes|no|图片|表情包?|动图|画作|贴纸|语音|文件|已发送|消息已撤回|无内容)$/iu

function passage(messages,avoid){
  let best='',high=-Infinity
  for(const m of messages||[]){
    if(m?.role!=='pet'||(m.kind&&!['chat','text','voice','say'].includes(m.kind)))continue
    const text=marginText(m.text)
    if(!text||/^(?:\[(?:图片|语音|表情|系统|文件|动画|CQ:|互动|事件)|【(?:系统|图片|互动)|[./!！]\w+|(?:系统|工具|转发消息|system|assistant|user)[：:])/iu.test(text))continue
    const clean=foldedText(text)
    if(clean.length<2||disposable.test(clean)||avoid.has(clean))continue
    // Preserve a complete utterance. Brevity, personal phrasing and concrete
    // reactions matter more than who happened to send the last message.
    // A line already quoted in the body is still a valid last resort.
    // Prefer a different complete utterance when it adds another detail.
    const repeated=clean.length>=5&&[...avoid].some(s=>s.includes(clean))
    const score=(repeated?-8:0)+(clean.length<=42?3:clean.length<=80?1:0)+(clean.length>=4?1:0)+
      (/[？?!！…]|怎么|我|你|还想|偷偷|哼|别闹|在呢|就两下/u.test(text)?2:0)
    if(score>=high){high=score;best=text}
  }
  return best
}

export function marginNotes(page){
  if(!page||page.channel==='studio'||(page.channel?.startsWith('ext:')&&!page.worldTag))return []
  const many=!!page.entries?.length
  const parts=many?page.entries:[{date:page.date,messages:page.messages}]
  const written=page.source!=='local'||!!page.foldedInto
  const seen=new Set(),out=[]
  if(page.source!=='local'){
    for(const s of [page.title,page.caption,...(page.paragraphs||[])])seen.add(foldedText(s))
  }
  for(const part of parts){
    const date=part.date||''
    const perDay=page.innerVoices?.find?.(n=>n.date===date)?.text
    const proposed=written?marginText(perDay||(!many?page.innerVoice:'')):''
    const quoted=(part.messages||[]).some(m=>foldedText(m?.text)===foldedText(proposed))
    const thought=proposed&&!quoted&&!seen.has(foldedText(proposed))?proposed:''
    const text=thought||passage(part.messages,seen)
    if(!text)continue
    seen.add(foldedText(text))
    out.push({kind:thought?'thought':'quote',date,text})
  }
  return out
}
