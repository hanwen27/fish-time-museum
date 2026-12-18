import {mkdirSync,readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {hash,plainDir,safeFile,validPeer,readConversation} from './source.mjs'
import {Backfill} from './backfill.mjs'
import {canDraft,foldIndex,quietChoice} from './curation.mjs'
import {keepsakeLabel} from './keepsake.mjs'
import {reviewAction,discardReview} from './history.mjs'
import {createDirect} from './coo-writer.mjs'
import {channelOf,sourceList,gather,pickMoments,setupSources,isRecord,describeChannel} from './streams.mjs'
import {makeBrief,compose,parsePage,privateLine,illustrate} from './writer.mjs'
import {localPage} from './editor.mjs'
import {fillPresets,presetById} from './presets.mjs'
import {reviewDraft} from './ink-editor.mjs'
import {recentStories} from './variety.mjs'
import {isWorldChannel,permitsWorld} from './world-kind.mjs'
import {worldCatalog,discoverPostcards} from './world-stories.mjs'
import {usesWriter,requestWriter,defaultWriterPort,validWriter} from './local-model.mjs'

export const ID='fish-time-museum'
const DAY=86400000
const base=()=>({peer:'',sources:[],since:{},studioKey:'',directKey:'',enabled:false,nicknames:[],allowWrite:false,allowDraw:false,port:8788,from:0,
  separateWriter:false,writerPort:defaultWriterPort,writerModel:'',revisit:false,revisitKey:'',revisitAfter:0})
const fresh=()=>({pages:[],seen:[],ignored:[],writing:[],drawing:[],last:null})
function read(path,empty){
  if(!existsSync(path))return empty()
  if(!safeFile(path))throw Error('无法读取时光馆档案')
  return JSON.parse(readFileSync(path,'utf8'))
}
function write(path,data){
  const tmp=path+'.'+randomUUID()+'.tmp'
  writeFileSync(tmp,JSON.stringify(data),{flag:'wx',mode:0o600})
  renameSync(tmp,path)
}
function localDate(ts,tz) {
  return new Intl.DateTimeFormat('sv-SE',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ts))
}
const publicPage=({writingMode,...page})=>page
function presentation(page,folded,cfg){
  const {title,topic}=keepsakeLabel(page)
  const diary=folded.get(page.id)
  const innerVoice=diary?.innerVoices?.find(row=>row.date===page.date)?.text
  return {...publicPage(page),title:page.source==='local'&&page.channel!=='studio'?title:page.title,
    ...(innerVoice?{innerVoice,voiceProvider:diary.writingProvider}:{}),
    topic,foldedInto:diary?.id,canDraft:!diary&&canDraft(page,cfg)}
}
function summarize(page,folded,cfg){
  const {messages,...fields}=presentation(page,folded,cfg)
  return {...fields,excerpt:messages.map(m=>m.text).join(' ').slice(0,200)}
}
const unique=a=>[...new Set(a)]
const worldFields=m=>isWorldChannel(m.channel)?{worldTitle:m.worldTitle,worldTag:m.worldTag,worldScore:m.worldScore}:{}
const writingHistory=(pages,cfg)=>recentStories(pages,sourceList(cfg).filter(ch=>!isWorldChannel(ch)||permitsWorld(cfg,ch)))
export class Museum {
  id=ID
  constructor(ctx, deps={}){
    this.ctx=ctx
    this.loadSdk=deps.loadSdk
    this.root=ctx.dataDir
    this.pet=String(ctx.botName||'Coo').slice(0,40)
    this.tz=ctx.timezone||'Asia/Shanghai'
    this.dir=join(this.root,ID)
    this.clock=deps.clock||Date.now
    this.draw=deps.draw||illustrate
    this.sendToWriter=deps.sendToWriter
    this.scan=deps.scan||readConversation
    this.cfg=base()
    this.book=fresh()
    this.live=false
    this.busy=false
  }
  envPromptVars(){return null}
  tools(){return []}
  webUi(){
    return {label:'鱼鱼时光馆',panels:[{id:'museum',title:'时光手账'}],
      invoke:async(panel,method,args)=>{
        try{return await this.invoke(panel,method,args)}catch{return {error:'没有完成操作。请检查本地存储或重启扩展，已有手账不会被重置。'}}
      }}
  }
  path(peer){return join(this.dir,'book-'+hash(peer).slice(0,24)+'.json')}
  open(peer){
    const load=key=>{
      const book=read(this.path(key),fresh)
      if(!book||['pages','seen','ignored','writing','drawing'].some(k=>!Array.isArray(book[k])))throw Error('时光馆档案格式异常')
      return book
    }
    // Native/Studio records survive the first QQ binding. Another contact's
    // book is never selected, merged or reissued as a new local page.
    const local=load('@local'),qq=peer?load(peer):fresh()
    const pages=[...local.pages,...qq.pages].sort((a,b)=>a.savedAt-b.savedAt)
    const stamps=field=>{
      const current=local[field].slice()
      for(const value of qq[field])if(!current.includes(value))current.push(value)
      return current.sort((a,b)=>a-b)
    }
    return {...qq,pages:fillPresets(pages),nativeSeen:local.seen,
      backfilled:Array.isArray(local.backfilled)?local.backfilled.filter(Number.isFinite):[],attempted:Array.isArray(local.attempted)?local.attempted:[],ignored:unique([...local.ignored,...qq.ignored]).slice(-200),
      writing:stamps('writing'),drawing:stamps('drawing'),last:peer?qq.last:local.last}
  }
  // Long-running writers retain exclusive ownership across model/drawing awaits.
  // Synchronous writers use the same lock; page edits wait and re-read by id.
  lockBook(){
    if(this.busy)return null
    this.busy=true
    let done
    this.bookIdle=new Promise(resolve=>{done=resolve})
    const release=()=>{
      this.bookLock=null
      this.bookIdle=null
      this.busy=false
      done()
    }
    this.bookLock=release
    return release
  }
  save(book){
    const local={pages:book.pages.filter(p=>channelOf(p)!=='qq'),seen:book.nativeSeen||[],ignored:book.ignored,
      writing:book.writing,drawing:book.drawing,backfilled:book.backfilled||[],attempted:book.attempted||[],last:this.cfg.peer?null:book.last}
    write(this.path('@local'),local)
    if(this.cfg.peer){
      const {nativeSeen,attempted,backfilled,...qq}=book
      write(this.path(this.cfg.peer),{...qq,pages:book.pages.filter(p=>channelOf(p)==='qq')})
    }
    this.book=book
    // Healthy book writes may clear a transient queue-storage fault, but never
    // replace malformed queue data or resume work of uncertain outcome.
    if(this.backfill?.fault)this.backfill.recover()
  }
  async start(host){
    if(this.live)return
    if(this.busy)throw Error('正在整理手账，请稍后重试。')
    mkdirSync(this.dir,{recursive:true})
    if(!plainDir(this.dir))throw Error('存储路径不可用')
    this.cfg=read(join(this.dir,'settings.json'),base)
    const sources=sourceList(this.cfg||{})
    if(!this.cfg||((sources.includes('qq')||this.cfg.peer)&&!validPeer(this.cfg.peer))||
      (this.cfg.enabled&&(!sources.length||!(this.cfg.from>0))))throw Error('设置损坏')
    // Existing 0.1.4 prose remains intact. A stale mode must never enable another endpoint.
    const {writingMode,...saved}=this.cfg
    this.cfg={...base(),...saved,sources,separateWriter:saved.separateWriter===true&&
      (writingMode===undefined||writingMode==='literary')&&saved.allowWrite===true}
    const release=this.lockBook()
    if(!release)throw Error('正在整理手账，请稍后重试。')
    try{this.book=this.open(this.cfg.peer)}finally{release()}
    this.host=host
    this.direct=await createDirect(this.ctx,host,this.loadSdk)
    const queueFile=join(this.dir,'backfill.json')
    this.backfill=new Backfill(this,()=>read(queueFile,()=>null),plan=>write(queueFile,plan))
    this.live=true
    this.controller=new AbortController()
    const tick=()=>this.tick()
    this.timer=setInterval(tick,15*60000)
    this.timer.unref?.()
    this.first=setTimeout(tick,45000)
    this.first.unref?.()
  }
  async tick(){
    if(this.ticking||!this.live)return
    const {signal}=this.controller
    this.ticking=true
    try{
      // Honor previously approved work, then give today's interactions priority.
      try{await this.backfill.run()}catch{this.backfill.fault=true}
      if(signal.aborted)return
      try{if(this.cfg.enabled)await this.collect()}catch{this.problem='本次整理未完成，请检查本地记录与存储空间。'}
      if(signal.aborted)return
      try{await this.revisit()}catch{this.problem='回看旧片段未完成，已保留原始记录。'}
    }finally{this.ticking=false}
  }
  async stop(){
    discardReview(this)
    this.live=false
    clearInterval(this.timer)
    clearTimeout(this.first)
    this.backfill?.stop()
    this.controller?.abort()
  }

  configure(input){
    const prev=this.cfg
    const peer=String(input.peer||prev.peer||'').trim()
    const legacy=input.sources===undefined
    const sources=legacy?(input.peer?['qq']:sourceList(prev)):sourceList({sources:input.sources})
    if(!legacy&&(!Array.isArray(input.sources)||sources.length!==input.sources.length||sources.length>11))return {error:'请检查收藏来源。'}
    if(sources.filter(isWorldChannel).length>8)return {error:'最多选择 8 个世界来源。'}
    const requested=input.worldWriting??[]
    if(!Array.isArray(requested)||requested.length>8||requested.some(id=>!isWorldChannel(id)||!sources.includes(id)))
      return {error:'只能为已选择的世界单独开启写作。'}
    if((sources.includes('qq')||peer)&&!validPeer(peer))return {error:'请选择 QQ 私聊并填写自己的 QQ 号（5 到 12 位数字）。'}
    if(!sources.length&&input.enabled===true)return {error:'请至少选择一种回忆来源。'}
    const revoking=this.revisiting&&(input.revisit!==true||input.allowWrite!==true||
      prev.sources?.some(s=>(['qq','native'].includes(s)||permitsWorld(prev,s))&&!sources.includes(s))||
      prev.worldWriting?.some(s=>!requested.includes(s)))
    if(this.busy&&input.enabled!==false&&!revoking)return {error:'正在整理，请稍后更改。'}
    if(this.busy&&peer!==prev.peer)return {error:'请先暂停当前收藏。'}
    const catalog=setupSources(this.ctx)
    if(sources.includes('studio')&&!catalog.folderKey)return {error:'无法确认工作室的本地保存目录。'}
    const route=this.direct.describe()
    const allowWrite=input.allowWrite===true&&sources.some(id=>id!=='studio')
    const separateWriter=allowWrite&&input.separateWriter===true&&
      (input.writingMode===undefined||input.writingMode==='literary')
    const directKey=allowWrite&&!separateWriter&&route.kind==='coo'&&input.directKey===route.key?route.key:''
    if(input.enabled&&allowWrite&&!separateWriter&&input.directKey&&!directKey)return {error:'桌宠的模型已更换，请刷新后重新确认写作设置。'}
    const port=Number(input.port||8788)
    if(!Number.isInteger(port)||port<1024||port>65535)return {error:'工作室端口应为 1024 至 65535。'}
    const writerPort=separateWriter?Number(input.writerPort??defaultWriterPort):defaultWriterPort
    const writerModel=separateWriter&&typeof input.writerModel==='string'?input.writerModel.trim():''
    if(separateWriter&&!validWriter(writerPort,writerModel))return {error:'请检查独立模型名称和端口（1024 至 65535）。请勿填写网址或密钥。'}
    const now=this.clock(),was=sourceList(prev)
    const since={}
    for(const id of sources){
      const continuing=prev.enabled&&was.includes(id)&&(id!=='qq'||prev.peer===peer)&&
        (id!=='studio'||prev.studioKey===catalog.folderKey)
      since[id]=continuing?(prev.since?.[id]??prev.from??now):now
    }
    const worldWriting=allowWrite?unique(requested):[]
    const next={peer,sources,since,directKey,studioKey:sources.includes('studio')?catalog.folderKey:'',
      ...(worldWriting.length?{worldWriting}:{}),
      enabled:input.enabled===true,port,separateWriter,writerModel,writerPort,
      nicknames:unique(String(input.nicknames||'').split(/[,，、\n]/).map(s=>s.trim()).filter(s=>s.length&&s.length<21&&!privateLine(s))).slice(0,12),
      allowWrite,allowDraw:allowWrite&&input.allowDraw===true,from:Math.min(now,...Object.values(since)),
      revisit:false,revisitKey:'',revisitAfter:0}
    if(input.revisit===true&&allowWrite&&sources.some(id=>id==='native'||id==='qq'||permitsWorld(next,id))){
      const target=this.singleRoute(route,next)
      if(!target.key||
        peer!==prev.peer||input.revisitKey!==target.key||target.key!==this.singleRoute(route).key||
        (target.kind==='coo'&&!directKey))return {error:'请先保存联系人、来源和写作模型，再开启旧事回看。'}
      next.revisit=true
      next.revisitKey=target.key
      const unchanged=prev.revisit===true&&target.key===prev.revisitKey&&sources.every(id=>was.includes(id))&&worldWriting.every(id=>permitsWorld(prev,id))
      next.revisitAfter=unchanged&&prev.revisitAfter>0?prev.revisitAfter:now+60*60000
    }
    const book=peer===prev.peer?this.book:this.open(peer)
    const affectsQueue=['peer','separateWriter','writerModel','writerPort','directKey','allowWrite']
    if(this.backfill.running||affectsQueue.some(k=>prev[k]!==next[k])||prev.worldWriting?.some(id=>!worldWriting.includes(id)))this.backfill.cancel()
    write(join(this.dir,'settings.json'),next)
    discardReview(this)
    this.controller.abort()
    this.controller=new AbortController()
    this.book=book
    this.cfg=next
    this.problem=''
    return this.status()
  }
  status(){
    const {peer,studioKey,directKey,since,revisitKey,revisitAfter,...options}=this.cfg
    const route=this.direct.describe()
    const {folder,folderKey,...available}=setupSources(this.ctx)
    const confirmed=!!directKey&&route.kind==='coo'&&directKey===route.key
    const changed=!!directKey&&!confirmed
    const folded=foldIndex(this.book.pages)
    const pages=this.book.pages.map(p=>summarize(p,folded,this.cfg)).sort((a,b)=>b.date.localeCompare(a.date)||b.savedAt-a.savedAt)
    const onePage=this.singleRoute(route)
    const revisitPaused=options.revisit===true&&(!onePage.key||onePage.key!==revisitKey||!revisitAfter)
    if(revisitPaused)options.revisit=false
    return {petName:this.pet,options,available,onePage,batch:this.backfill.status(onePage),localMonth:localDate(this.clock(),this.tz).slice(0,7),route:{...route,confirmed,changed},tail:peer?peer.slice(-4):'',busy:this.busy,
      worlds:worldCatalog(this.ctx,this.publishers,this.cfg.sources),
      canWrite:route.kind!=='none',revisitPaused,last:this.book.last,problem:this.problem||'',pages}
  }
  async invoke(panel,method,args){
    if(panel!=='museum'||!this.live)return {error:'时光馆尚未开启'}
    const arg=args?.[0]
    if(method==='list')return this.status()
    if(method==='discoverWorlds'){
      const {signal}=this.controller
      if(!this.discovery){
        const stop=AbortSignal.any([signal,AbortSignal.timeout(30000)])
        this.discovery=discoverPostcards(this.ctx,this.host,this.clock(),stop).finally(()=>{this.discovery=null})
      }
      const {found,limited,offline}=await this.discovery
      if(signal.aborted||!this.live)return {error:'日记设置已更新，请重新检查。'}
      this.publishers=unique([...(this.publishers||[]),...found])
      return {worlds:worldCatalog(this.ctx,this.publishers,this.cfg.sources),found,limited,offline}
    }
    if(method==='startBackfill')return this.backfill.start(arg)
    if(method==='cancelBackfill'){
      this.backfill.cancel()
      return this.status()
    }
    if(['historyPreview','historySave','historyPhoto','historyClose'].includes(method))return reviewAction(this,method,arg)
    if(method==='configure'&&arg&&typeof arg==='object')return this.configure(arg)
    if(method==='collect'){
      if(!this.cfg.enabled)return {error:'请先在设置中开启自动收藏。'}
      if(this.busy)return {error:'上一轮整理尚未完成。'}
      await this.collect()
      return this.status()
    }
    const page=this.book.pages.find(p=>p.id===(method==='setArt'||method==='writeHistory'?arg?.id:arg))
    if(!page)return {error:'未找到这页手账。'}
    if(method==='writeHistory')return this.writeHistory(page,arg)
    if(method==='page'){
      let imageUrl=null
      if(/^[0-9a-f]{64}$/.test(page.media)){
        const file=join(this.dir,page.media+'.json')
        imageUrl=read(file,()=>null)
      }
      const originalUrl=page.originalRef&&page.originalRef!==page.media&&/^[0-9a-f]{64}$/.test(page.originalRef)
        ?read(join(this.dir,page.originalRef+'.json'),()=>null):null
      const entries=page.woven?.length?this.book.pages.filter(q=>q.id===page.id||page.woven.includes(q.id))
        .sort((a,b)=>a.date.localeCompare(b.date)).map(({date,messages})=>({date,messages})):null
      return {...presentation(page,foldIndex(this.book.pages),this.cfg),imageUrl,originalUrl,entries}
    }
    if(method==='setArt'||method==='favorite'){
      while(this.busy&&this.bookIdle)await this.bookIdle
      const latest=this.book.pages.find(p=>p.id===page.id)
      if(!latest)return {error:'未找到这页手账。'}
      const release=this.lockBook()
      if(!release)return {error:'正在整理手账，请稍后重试。'}
      try{
        if(method==='setArt'){
          const chosenArt=arg.art
          if(chosenArt!==''&&!presetById(chosenArt))return {error:'没有这张配图，请重新选择。'}
          this.save({...this.book,pages:this.book.pages.map(p=>p===latest?{...p,chosenArt}:p)})
          return {ok:true}
        }
        this.save({...this.book,pages:this.book.pages.map(p=>p===latest?{...p,favorite:!p.favorite}:p)})
        return this.status()
      }finally{release()}
    }
    return {error:'不支持的手账操作。'}
  }

  localStyle(moment,image){
    const {channel}=moment
    if(isWorldChannel(channel))return {title:moment.worldTitle,paragraphs:moment.messages.map(m=>m.text),
      caption:describeChannel(channel)+' · 当时的记录',format:'ticket',accent:'sage',sticker:'star'}
    let style=localPage(moment,this.pet)
    if(channel==='studio'){
      const date=localDate(moment.messages[0].ts,this.tz)
      const time=new Intl.DateTimeFormat('zh-CN',{timeZone:this.tz,hourCycle:'h23',hour:'2-digit',minute:'2-digit'}).format(new Date(moment.messages[0].ts))
      const title=Number(date.slice(5,7))+' 月 '+Number(date.slice(8))+' 日的画'
      style={title,paragraphs:[time+'　收进今日画夹'],format:'photo',caption:'工作室原作 · '+time,accent:'honey',sticker:'star'}
    }else if(channel!=='qq'){
      style.caption=describeChannel(channel)+' · 当时的记录'
      if(moment.messages.some(isRecord)){
        style.title=channel==='native'?'桌边的小事':'留在这一天'
        style.paragraphs=moment.messages.map(m=>isRecord(m)?m.text:((m.role==='pet'?this.pet:'我')+'：'+m.text))
      }
    }
    if(!image){
      const scene=moment.messages.some(m=>/晚安|月光|星空|画画|画了|画成|涂鸦|生日|吹蜡烛|车站|旅行/.test(m.text))
      if(['photo','collage'].includes(style.format)||(scene&&['fun','other'].includes(moment.category)))style.format='illustration'
    }
    return style
  }
  archive(url){
    if(!url)return ''
    const ref=hash(url),file=join(this.dir,ref+'.json')
    if(!existsSync(file))write(file,url)
    return ref
  }

  importPages(book,items,bind){
    const now=this.clock(),pages=book.pages.slice()
    for(const {moment,card,image} of items){
      const style=this.localStyle(moment,image),media=this.archive(image)
      const messages=moment.messages.map(({id,role,text,ts,kind})=>({id,role,text,ts,...(kind?{kind}:{})}))
      const note=card.hasImage&&!media?'原图暂不可用，保留当时的文字。':''
      if(card.channel==='studio')style.paragraphs=[card.hour+'　工作室保存的原画']
      pages.push({...style,...worldFields(moment),title:card.title,source:'local',recovered:true,note,
        channel:card.channel,id:card.id,petName:this.pet,media,originalRef:media,category:card.category,
        reasons:moment.reasons,messages,serial:String(pages.length+1).padStart(3,'0'),savedAt:now,
        date:card.date,favorite:false})
    }
    if(bind){
      // First contact only. It selects the right book without opting in to
      // QQ collection or changing the start time of any automatic source.
      this.backfill.cancel()
      const next={...this.cfg,peer:bind,revisit:false,revisitKey:'',revisitAfter:0}
      write(join(this.dir,'settings.json'),next)
      this.cfg=next
      this.book=book
    }
    this.save({...book,pages:fillPresets(pages)})
  }
  singleRoute(route=this.direct.describe(),cfg=this.cfg){
    const source=usesWriter(cfg)?{kind:'independent',label:'独立写作模型 · '+cfg.writerModel,
      key:hash(JSON.stringify([cfg.writerModel,cfg.writerPort]))}:route
    const remaining=Math.max(0,2-this.book.writing.filter(t=>t>this.clock()-DAY).length)
    return {kind:source.kind,label:source.label,remaining,
      key:source.kind==='none'?'':hash(JSON.stringify([source.kind,source.key,this.pet,cfg.peer]))}
  }
  // Timer only. Opening the book, changing a preference and importing excerpts
  // never run this path. No scanner, extra ranking model or drawing service.
  async revisit(){
    const {cfg,book,backfill}=this
    if(!this.live||this.busy||backfill.fault||backfill.running||
      cfg.revisit!==true||cfg.allowWrite!==true||!cfg.revisitKey||!cfg.revisitAfter)return
    const now=this.clock()
    if(!Number.isFinite(cfg.revisitAfter)||now<cfg.revisitAfter||
      book.backfilled?.some(at=>at>now-DAY)||book.writing.some(at=>at>now-30*60000))return
    const direct=this.direct.describe(),route=this.singleRoute(direct)
    if(!route.remaining||route.key!==cfg.revisitKey||
      (route.kind==='coo'&&(!cfg.directKey||cfg.directKey!==direct.key)))return
    const previous=backfill.plan?.jobs||[]
    if(previous.some(j=>j.state==='waiting'||j.state==='writing'))return
    const blocked=new Set(previous.flatMap(j=>j.ids))
    const sources=sourceList(cfg).filter(id=>id==='native'||(id==='qq'&&validPeer(cfg.peer))||permitsWorld(cfg,id))
    const group=quietChoice(book,sources,now,blocked,cfg)
    if(!group.length)return
    this.revisiting=true
    try{return await this.writeHistory(group[0],{approve:true,key:cfg.revisitKey},group,undefined,true)}
    finally{this.revisiting=false}
  }
  async writeHistory(page,input,group=[page],batchSignal,quiet=false){
    const confirmed=this.direct.describe(),route=this.singleRoute(confirmed)
    const folded=foldIndex(this.book.pages)
    if(!group.every(p=>canDraft(p,this.cfg)&&!folded.has(p.id)))return {error:'这页暂时只适合保留原始记录。'}
    if(!batchSignal&&this.backfill.holds(page.id))return {error:'这段素材已在补写清单里。'}
    if(this.busy)return {error:'正在整理手账，请稍后重试。'}
    if(input.approve!==true||!route.key||route.key!==input.key)return {error:'写作通道有变化，请刷新并重新确认。'}
    const now=this.clock(),key=page.id
    const attempted=(this.book.attempted||[]).filter(e=>e.at>now-DAY)
    if(attempted.some(e=>group.some(p=>p.id===e.key)))return {error:'这页在过去 24 小时已有一次写作请求，已保留原文。'}
    if(!route.remaining)return {error:'过去 24 小时的两次写作已用完，原始记录仍在。'}
    const writing=this.book.writing.filter(t=>t>now-DAY)
    const signal=AbortSignal.any([this.controller.signal,AbortSignal.timeout(90000),...(batchSignal?[batchSignal]:[])])
    const woven=group.slice(1).map(p=>p.id)
    const moment=woven.length?{...page,acrossDays:true,messages:group.slice().reverse()
      .flatMap(p=>p.messages.map(m=>({...m,sceneDate:p.date})))}:page
    const release=this.lockBook()
    if(!release)return {error:'正在整理手账，请稍后重试。'}
    try{
      const history=(this.book.backfilled||[]).filter(t=>t>now-DAY)
      // Record every attempted member before the request. Even a skip, crash
      // or failed call is final for automatic revisits of this excerpt.
      const tried=new Set(group.map(p=>p.id))
      this.save({...this.book,writing:[...writing,now],backfilled:batchSignal||quiet?[...history,now]:history,
        pages:this.book.pages.map(p=>tried.has(p.id)?{...p,historyTriedAt:now}:p),
        attempted:[...attempted,...group.map(p=>({at:now,key:p.id}))]})
      const brief=makeBrief({...moment,remembered:true},this.pet,!!page.media,false,[],
        writingHistory(this.book.pages,this.cfg))
      const raw=route.kind==='independent'?await requestWriter(this.cfg,brief,signal,this.sendToWriter):
        route.kind==='coo'?await this.direct.request(confirmed.key,brief,signal):
          await compose(this.host.cognition,brief,signal)
      if(signal.aborted||!this.live)return {error:'写作已停止或超时，原始记录已保留。'}
      const {page:result,reason}=reviewDraft(parsePage(raw,{hasPhoto:!!page.media,canDraw:false}),moment)
      if(!result||result.skip)return {error:(reason||'这次没有收到合适的成稿')+'，已保留原始记录。'}
      const {prompt,...fields}=result
      const writtenAt=this.clock()
      const pages=this.book.pages.map(p=>p.id===key?{...p,...fields,source:'pet',writingProvider:route.kind,
        writtenAt,writtenOn:localDate(writtenAt,this.tz),
        ...(woven.length?{woven}:{}),
        note:[p.note,reason].filter(Boolean).join(' '),autoArt:''}:p)
      this.save({...this.book,pages:fillPresets(pages)})
    }finally{release()}
    return batchSignal||quiet?{ok:true}:this.status()
  }

  async collect(){
    if(!this.live||!this.cfg.enabled)return
    const release=this.lockBook()
    if(!release)return
    const {signal}=this.controller
    try{
      const now=this.clock(), cfg=this.cfg
      const {candidates,stats}=gather(this.ctx,this.host,cfg,this.book,now,this.scan)
      const last={...stats,at:now,added:0,note:''}
      const sources=sourceList(cfg)
      const {chosen,room}=pickMoments({candidates,book:this.book,now,ctx:this.ctx,host:this.host,sources})
      for(const moment of chosen){
        if(signal.aborted)return
        const key=hash(moment.key)
        const {channel,context}=moment
        let image=moment.image
        const original=image
        const hasPhoto=!!original
        let style=this.localStyle(moment,image),source='local',note=''
        const world=isWorldChannel(channel)
        if(cfg.allowWrite&&channel!=='studio'&&(!world||permitsWorld(cfg,channel))){
          const separate=usesWriter(cfg)
          const route=this.direct.describe()
          const nativeModel=!separate&&!!cfg.directKey&&route.kind==='coo'&&route.key===cfg.directKey
          const writer=separate||route.kind!=='persona'||cfg.directKey?null:this.host.cognition
          const writing=this.book.writing.filter(t=>t>now-DAY)
          const drawing=this.book.drawing.filter(t=>t>now-DAY)
          const canDraw=!world&&cfg.allowDraw&&drawing.length===0
          const attempted=(this.book.attempted||[]).filter(entry=>entry.at>now-DAY)
          if(attempted.some(entry=>entry.key===key)){
            note='这段回忆已请求过写作，本次只保留摘录。'
          }else if((separate||writer||nativeModel)&&writing.length<2){
            // Persist reservations before invoking any service; a timeout never triggers a retry.
            this.save({...this.book,writing:[...writing,now],drawing,attempted:[...attempted,{at:now,key}]})
            const brief=makeBrief(moment,this.pet,hasPhoto,canDraw,context,writingHistory(this.book.pages,cfg))
            const deadline=AbortSignal.any([signal,AbortSignal.timeout(90000)])
            const raw=separate?await requestWriter(cfg,brief,deadline,this.sendToWriter):
              nativeModel?await this.direct.request(cfg.directKey,brief,deadline):await compose(writer,brief,deadline)
            if(signal.aborted)return
            const {page:result,reason}=reviewDraft(parsePage(raw,{hasPhoto,canDraw}),moment)
            if(result?.skip){
              this.save({...this.book,ignored:[...this.book.ignored.slice(-199),key]})
              last.note=world?'这件小事暂不收录。':'这段对话暂不收录。'
              continue
            }
            if(result){
              const {prompt,...fields}=result
              style={...fields,writingProvider:separate?'independent':nativeModel?'coo':'persona'}
              if(reason)note=reason
              source='pet'
              if(style.format==='illustration'&&canDraw&&prompt){
                this.save({...this.book,drawing:[now]})
                const drawn=await this.draw(cfg.port,prompt,AbortSignal.any([signal,AbortSignal.timeout(120000)]))
                if(signal.aborted)return
                if(drawn) image=drawn
                else{style.format=hasPhoto?'photo':'illustration';note=hasPhoto?'工作室没有返回可用插画，已保留原图。':'工作室没有返回可用插画，已用离线配图。'}
              }
            }else note=(reason||(separate?'独立模型未返回可用文字':'未收到可用的手账文字'))+'，保留原话。'
          }else note=(separate||writer||nativeModel)?'已达到本日整理次数，保留摘录。':
            route.kind==='coo'||cfg.directKey?'请在收藏设置重新确认当前模型，本页保留原话。':'当前人格未开放撰写接口，保留摘录。'
        }
        if(signal.aborted)return
        const media=this.archive(image),originalRef=this.archive(original)
        const messages=moment.messages.map(({id,role,text,ts,kind})=>({id,role,text,ts,...(kind?{kind}:{})}))
        const names=channel==='qq'?'seen':'nativeSeen'
        const seen=unique((this.book[names]||[]).concat(cfg.nicknames.filter(n=>messages.some(m=>!isRecord(m)&&m.role==='pet'&&m.text.toLowerCase().includes(n.toLowerCase())))))
        const writtenAt=this.clock()
        const page={...style,...worldFields(moment),source,note,channel,id:key,petName:this.pet,media,originalRef,category:moment.category,reasons:moment.reasons,
          ...(source==='pet'?{writtenAt,writtenOn:localDate(writtenAt,this.tz)}:{}),
          messages,serial:String(this.book.pages.length+1).padStart(3,'0'),savedAt:now,
          date:localDate(messages.at(-1).ts,this.tz),favorite:false}
        this.save({...this.book,[names]:seen,pages:fillPresets([...this.book.pages,page])})
        last.added++
      }
      if(!last.added&&!last.note)last.note=!room?'今天已收录两篇。':stats.pending?'最近还有互动，等安静后再整理。':'没有遇到需要装订的新片段。'
      this.save({...this.book,last})
      this.problem=''
    }finally{release()}
  }
}
export default {id:ID,label:'鱼鱼时光馆',defaults:()=>({enabled:false}),create:ctx=>new Museum(ctx)}
