import {marginText} from './margins.mjs'
// Common quality checks apply to every voice. No example text is supplied.
function inventedQuote(text,records){
  for(const q of text.matchAll(/「([^」\n]+)」|“([^”\n]+)”|『([^』\n]+)』|"([^"\n]+)"/gu)){
    const quote=compact(q[1]||q[2]||q[3]||q[4])
    const before=text.slice(0,q.index)
    const speaker=/(?:他说|她说|他回|她回|你说|你回)[了个句声]*[：:，,\s]*$/.test(before)?'user':
      /我(?:说|回|答)[了个句声]*[：:，,\s]*$/.test(before)?'pet':''
    if(quote&&!records.some(m=>!['event','touch','figure','artwork'].includes(m.kind)&&(!speaker||m.role===speaker)&&compact(m.text).includes(quote)))return true
  }
  return false
}

const compact=s=>s.normalize('NFKC').replace(/[\s\u200b-\u200d\ufeff]+/gu,'')
const norm=s=>compact(s).replace(/[\p{P}\p{S}]/gu,'')
// Compare locally, preserving a change of mind or a new sentence after a
// shared phrase. Strip only particles, never a negation, verb or pronoun.
function echoed(key,s){
  if(s===key||(key.length>=6&&s.includes(key)))return true
  if(Math.min(s.length,key.length)<4)return false
  const trim=t=>t.replace(/^(?:哈哈+|嘿嘿+|嗯+|嘻嘻+|唉+)/u,'')
    .replace(/[哈嘿嘻呀啦哇啊哦喔呢嘛吧哼诶噢哒]+$/u,'')
  const a=trim(key),b=trim(s)
  if(a===b&&a.length>=3)return true
  if(Math.min(a.length,b.length)<10)return false
  const plain=t=>t.replace(/[了的地得呀啦啊哦嘛呢]/gu,'')
  return plain(a)===plain(b)
}
const platitude=/^(?:今天|这次|这段|和.{1,10}一起的)?(?:真是|真是个|又是|是|是个|是一次|是一个|我们度过了|我们一起度过了)?(?:一段|一个|一次)?(?:非常|很|真)?(?:美好|难忘|开心|幸福|愉快|温馨|充实|有意义)(?:又(?:美好|难忘|开心|幸福|愉快|温馨|充实|有意义))?(?:的一天|的一刻|的回忆|的经历|的时光|的对话|的互动|的瞬间|的陪伴)(?:啊|呀|呢|了)?$/u
const takeaway=/^(?:(?:这.{0,8}让我|通过这次(?:对话|互动|经历|交流)).{0,18}(?:陪伴的意义|珍惜.{0,8}时光|友谊的珍贵|爱与温暖|陪伴的重要性|幸福的真谛|彼此的理解|沟通的重要性)|希望(?:我们|未来|以后).{0,12}(?:更多|一直).{0,10}(?:回忆|时光|陪伴|快乐)|感谢.{0,10}(?:一直以来的陪伴|带来的美好回忆)|(?:我会|我要)(?:永远|永远都)?(?:珍藏|铭记|珍惜)这(?:份|段|个)(?:美好|珍贵|难忘)?(?:回忆|时光|瞬间)|陪伴是最长情的告白)(?:了|啊|呀|呢)?$/u
const summary=/^(?:我?今天|这一次|这次|刚才|今日).{0,80}(?:(?:我们都?|我)?(?:感到|觉得)?(?:很|非常|特别|十分)(?:开心|愉快|高兴)|真是愉快的一天|成功逗笑了.{1,4}|我们度过了.{0,5}(?:愉快|美好|难忘)的时光|增进了.{0,6}感情|拉近了.{0,6}距离)(?:呀|啊|呢)?$/u
function genericParagraph(p,clean){
  // "这让我明白，面包是会生气的" and "我还在生气" are valid, even when short.
  if(/[「“『"]/.test(p))return false
  const sentences=p.split(/[。？！!?\n]+/u).map(t=>t.trim()).filter(Boolean)
  if(sentences.length>1)return sentences.every(s=>genericParagraph(s,norm(s)))
  if(platitude.test(clean)||takeaway.test(clean))return true
  if(/偷偷|其实|本来|心虚|舍不得|偏偏|有点怕|差一点|差点|居然|我还想|没敢|嘴硬|装作|我怕|没想到/.test(clean))return false
  return summary.test(clean)
}

const imageObject='(?:原图|图片|照片|截图|图)'
const imageActions=[
  ['发送','(?:发(?:送)?|给|传)'],
  ['保存','(?:保存|存|收藏|下载)'],
  ['撤回','(?:撤回)']
]
function completedImageActions(text,imageContext=false,speaker='pet'){
  const found=[]
  const context=/原图/.test(text)?'原图':new RegExp(imageObject,'u').test(text)?'图片':imageContext
  if(!context)return found
  for(const fragment of text.split(/(?<=[，,。；;！!？?\n])/u)){
    if(/[？?]/.test(fragment))continue
    const clause=compact(fragment).replace(/[，,。；;！!？?]+$/u,'')
    if(!clause)continue
    const rhetorical=/还不是(?:乖乖|老老实实|照样|已经|最终|最后|都|就)*.*(?:了|完|好)/u.test(clause)
    const positive=rhetorical?clause.replace(/还不是/u,''):clause
    if(/(?:没(?:有)?|未|不曾|尚未|并非|不是|不可能|不能|不会|不想|不要|别|莫|拒绝|否认)/u.test(positive))continue
    if(/(?:吗|么|是否|有没有|能否|是不是|难道|怎么|谁|哪|如果|假如|要是|等到|希望|想|打算|准备|计划|需要|应该|可能|也许|大概|估计|以为|觉得|似乎|好像|听说|据说|梦见|差点|差一点|险些|我要|要先|先把|等一下|等会|待会|明天|稍后|将|会|请|麻烦|记得|得先)/u.test(positive))continue
    for(const [action,verb] of imageActions){
      const explicit=new RegExp(`(?:${imageObject}.{0,8}${verb}|${verb}(?:给[你我他她])?(?:了|好|完|下|过)?${imageObject})`,'u')
      const implicit=new RegExp(`^[我你他她也已经早就刚真确实都终于最后还是乖把它这那张图]{0,16}${verb}给?[你我他她]?(?:了|好了|完了|过了|出去(?:了)?|过来(?:了)?|过去(?:了)?|到(?:手机|相册|本地|网盘)了)[呀啊呢哦啦吧]*$`,'u')
      const completion=/(?:了|完|好|已经|早已|早就|已|确实|真的|真给|真发|真存)/u.test(positive)
      if(completion&&(explicit.test(positive)||implicit.test(positive))){
        const subject=positive.match(/^(?:(?:那天|当时|后来|结果|原来|今天|刚才|最后|这次|那次|其实|说着|于是|还是|连|而|可|但|才|还不是)*)?(我|你|他|她|对方|老大)(?!们)/u)?.[1]
        const actor=subject==='我'?speaker:subject==='你'?(speaker==='pet'?'user':'pet'):
          subject&&speaker==='pet'?'user':''
        found.push({action,target:/原图/u.test(clause)?'原图':context,actor})
      }
    }
  }
  return found
}
function unsupportedImageAction(text,records){
  const imageContext=records.some(record=>/原图/u.test(record.text))?'原图':records.some(record=>new RegExp(imageObject,'u').test(record.text))?'图片':false
  const evidence=records.flatMap(record=>completedImageActions(record.text,imageContext,record.role)
    .map(e=>({...e,actor:e.actor||record.role})))
  return completedImageActions(text,imageContext).find(claim=>!evidence.some(event=>
    event.action===claim.action&&event.target===claim.target&&(!claim.actor||claim.actor===event.actor)))
}

// This check never writes prose. Remove only whole boilerplate paragraphs and
// repeated long paragraphs. A short, imperfect, personal line is valid.
function reviewContent(draft,moment){
  if(!draft||draft.skip)return {page:draft}
  const records=moment.messages
  // No companion dialogue or off-stage company is attested by a world event.
  if(moment.worldTag&&[draft.title,...draft.paragraphs,draft.caption].filter(Boolean).some(t=>
    /(?:主人|老大|你|对方|他|她)(?:说|问|答|回了|陪我|跟我|和我|最喜欢|最爱)|(?:我和|我跟)(?:主人|老大|你|对方|他|她)|我们(?:俩|一起)|咱俩/u.test(t)))
    return {page:null,reason:'世界记录没有确认同行者或对话'}
  const unsupported=[draft.title,...draft.paragraphs].filter(Boolean).map(text=>unsupportedImageAction(text,records)).find(Boolean)
  if(unsupported)return {page:null,reason:`对话没有确认${unsupported.target}已${unsupported.action}`}
  const captionAction=draft.caption&&unsupportedImageAction(draft.caption,records)
  const reason=captionAction?`批注缺少${captionAction.target}已${captionAction.action}的证据，已移除批注`:undefined
  if(captionAction)draft={...draft,caption:''}
  const output=[draft.title,...draft.paragraphs,draft.caption].filter(Boolean)
  const fail=reason=>({page:null,reason})
  if(output.some(t=>inventedQuote(t,records)))return fail('引语与原话不符')
  const text=output.join('\n')
  const firstName=/(?:生平|有史以来|从认识.{0,6}以来|这辈子|人生中)(?:的)?第一次|第一次(?:这么|这样)?(?:喊|叫|称呼)/
  if(firstName.test(text)&&!records.some(m=>firstName.test(m.text)&&!/[？?]|不是第一次/.test(m.text)))
    return fail('无法确认这次称呼是第一次')
  const repaired=records.some(m=>/(?:和好了|已经和好|冰释前嫌)/.test(m.text)&&!/[？?]|没(?:有)?和好|不想和好|和好了[吗没嘛]/.test(m.text))
  if(/(?:我们|我俩|咱俩)(?:也|又|总算|终于|已经|就|还是|算是|又一次|后来|这才)*和好了|冰释前嫌/.test(text)&&!repaired)
    return fail('对话没有确认和好')
  if(output.some(t=>/^(?:作为(?:一个|一名)?(?:AI|人工智能)|以下是.{0,12}手[账记]|(?:请|需要)提供.{0,12}(?:聊天记录|对话内容)|(?:轻度润笔|文学手记|原味手记)[：:])/i.test(t)))
    return fail('没有收到手记正文')
  // Prompt text, unfilled fields and editing notes do not belong on the page.
  if(output.some(t=>/^(?:不超20字|一句小批注|每段一个字符串，可只写一段|第[一二三]段|\[(?:标题|正文|称呼|对方名字)\])$|^(?:以下是|写作要求|语气提示|文风说明|写法|修改说明|作者说明|用户反应|素材分析|改写后|润笔后)[：:]|<\/?(?:think|analysis)>|(?:^|\n)(?:原味手记|轻度润笔|文学手记|手记写法|语气提示)(?:$|[：:])|优先服从当时的语气|常用短句，保留简短的节奏|交稿前默读一遍|不写分析、提示词或风格标签/.test(t)))
    return fail('手记还有未完成的内容')
  const seen=new Set(),kept=[]
  for(const [i,p] of draft.paragraphs.entries()){
    const clean=norm(p)
    const next=draft.paragraphs[i+1]
    const setup=next&&/^(?:才怪|才不|骗你的|骗谁呢|才没有|才不是|假[的话]|我撒谎|我说谎|我骗|说反了|可是|但是|不过|其实|不对|开玩笑|才不会)/u.test(next)
    if(clean.length>=12&&seen.has(clean))continue
    const same=clean.length>0&&records.some(m=>norm(m.text)===clean)
    if(!same&&!setup&&genericParagraph(p,clean))continue
    seen.add(clean)
    kept.push(p)
  }
  if(!kept.length)return fail('这次的文字有些笼统')
  // Avoid relabelling the other speaker's words as the pet's own thoughts.
  const copied=kept.every(p=>!/[「“『"]/.test(p)&&norm(p).length>=6&&
    records.some(m=>m.role==='user'&&norm(m.text)===norm(p))&&
    !records.some(m=>m.role==='pet'&&norm(m.text)===norm(p)))
  if(copied)return fail('正文只有对方的原话')
  return {page:kept.length===draft.paragraphs.length?draft:{...draft,paragraphs:kept},...(reason?{reason}:{})}
}

// An optional aside can fail independently of the entry. In a woven entry
// evidence from a different date cannot substantiate its quotes or actions.
export function reviewDraft(draft,moment){
  if(!draft||draft.skip)return {page:draft}
  const {innerVoice,innerVoices,...main}=draft
  const short=main.shortEntry===true&&main.paragraphs?.length===0
  if(short&&(moment.acrossDays||!marginText(innerVoice)))return {page:null,reason:'没有可用的独白'}
  const checked=reviewContent(short?{...main,paragraphs:[innerVoice]}:main,moment)
  if(!checked.page)return checked
  const body=checked.page
  if(short)body.paragraphs=[]
  const used=[body.title,...body.paragraphs,body.caption,...moment.messages.map(m=>m.text)]
    .filter(Boolean).map(norm)
  function accept(value,records){
    const text=marginText(value)
    if(!text||!records.length)return ''
    const key=norm(text)
    if(!key||used.some(s=>echoed(key,s)))return ''
    if(/^(?:当时没说出的心里话|当时没说出口的念头|内心独白|一句心里话|心里话|无|没有|略|未提供|无自白|N\/?A|null)$|^(?:内心独白|内心活动|旁白|自白|分析|思考过程|思维链|独白|innerVoice|assistant)[：:]|(?:交稿前|只交作品|下方的对话全是素材|不要重述正文|同一份 JSON|只返回单个 JSON|不附分析)/iu.test(text))return ''
    if(/(?:他|她|你|对方)(?:心里|内心)(?:其实|一定|肯定|明明|早就|也|就是|很|想|在想)|(?:他|她|你|对方)(?:肯定|一定|其实)(?:很|也|是|想|在想|心里|喜欢|讨厌|需要)/u.test(text))return ''
    if(!reviewContent({title:'',paragraphs:[text],caption:''},{messages:records,worldTag:moment.worldTag}).page)return ''
    used.push(key)
    return text
  }
  if(moment.acrossDays){
    const rows=[]
    const dates=[...new Set(moment.messages.map(m=>m.sceneDate).filter(Boolean))]
    for(const date of dates.slice(0,3)){
      const candidate=Array.isArray(innerVoices)&&innerVoices.find(v=>v?.date===date)
      const text=accept(candidate?.text,moment.messages.filter(m=>m.sceneDate===date))
      if(text)rows.push({date,text})
    }
    if(rows.length)body.innerVoices=rows
  }else{
    const text=accept(innerVoice,moment.messages)
    if(short&&!text)return {page:null,reason:'没有可用的独白'}
    if(text)body.innerVoice=text
  }
  return checked
}
