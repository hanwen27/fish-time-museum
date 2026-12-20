// Only image data, explicit HTTP(S), and same-origin relative asset paths.
export function safeImageSrc(value){
  if(typeof value!=='string'||/[\u0000-\u001f\u007f]/.test(value))return ''
  const src=value.trim()
  if(/^data:image\/[a-z0-9][a-z0-9.+-]*(?:;[^,]*)?,/i.test(src))return src
  if(!src||src.includes('\\')||src.startsWith('//')||/^[?#]/.test(src))return ''
  try{
    if(/^https?:\/\//i.test(src))return new URL(src).hostname?src:''
    if(/^[^/?#]*:/.test(src))return ''
    const base='https://ftm.invalid/'
    return new URL(src,base).origin===new URL(base).origin?src:''
  }catch{return ''}
}

export function debounceSearch(run,signal){
  let timer
  const cancel=()=>{clearTimeout(timer);timer=undefined}
  const immediate=()=>{cancel();if(!signal.aborted)run()}
  const oninput=e=>{
    // Real typing (including InputEvent-based tests) waits; direct calls and
    // legacy programmatic Event('input') remain synchronous.
    if(!e?.isTrusted&&typeof e?.inputType!=='string')return immediate()
    cancel()
    if(!signal.aborted)timer=setTimeout(immediate,180)
  }
  signal.addEventListener('abort',cancel,{once:true})
  return {immediate,oninput}
}

export function bindMoreMenu(menu,summary,book,signal){
  const root=book.getRootNode(),doc=book.ownerDocument
  const inside=e=>e.composedPath().includes(menu)
  const outside=e=>{if(menu.open&&!inside(e))menu.open=false}
  const options={capture:true,signal}
  root.addEventListener('click',outside,options)
  // The document sees a retargeted host for clicks inside a closed shadow root.
  // Let that root handle its own clicks instead of dismissing the menu twice.
  if(root!==doc)doc.addEventListener('click',e=>{
    if(!e.composedPath().includes(root.host))outside(e)
  },options)
  doc.addEventListener('keydown',e=>{
    if(menu.open&&e.key==='Escape'){
      e.preventDefault();menu.open=false;summary.focus({preventScroll:true})
    }
  },options)
}

export function writingChannelText(data){
  const opts=data.options||{},route=data.route
  if(!opts.allowWrite)return '当前写作通道：未开启自主日记（只留摘录）。'
  if(opts.separateWriter)return '当前写作通道：独立模型代笔'+(opts.writerModel?' · '+opts.writerModel:'')+'。'
  if(route?.changed||(route?.kind==='coo'&&!route.confirmed))return '当前写作通道：待重新确认桌宠模型，暂时只留摘录。'
  if(route?.kind==='none'||data.canWrite===false)return '当前写作通道：没有可用的桌宠模型，暂时只留摘录。'
  return '当前写作通道：'+(route?.label||'Coo 人格接口')+'。'
}

// Coo WebUI offers an isolated root and a per-panel RPC.
async function mount(ctx) {
  const el=(tag,cls='',text='')=>{
    const node=document.createElement(tag)
    if(cls)node.className='ftm-'+cls
    if(text!=='')node.textContent=text
    return node
  }
  const appendInkMarks=(parent,raw)=>{
    const s=String(raw??'')
    const re=new RegExp('\\*\\*([^*]+)\\*\\*|__([^_]+)__|~~([^~]+)~~','g')
    let last=0,m
    while((m=re.exec(s))!==null){
      if(m.index>last)parent.append(document.createTextNode(s.slice(last,m.index)))
      if(m[1])parent.append(el('span','hl',m[1]))
      else if(m[2])parent.append(el('span','wavy',m[2]))
      else if(m[3])parent.append(el('span','del',m[3]))
      last=re.lastIndex
    }
    if(last<s.length)parent.append(document.createTextNode(s.slice(last)))
    return parent
  }
  const add=(node,...children)=>{node.append(...children.filter(Boolean));return node}
  const button=(text,action,cls='btn')=>{
    const b=el('button',cls,text);b.type='button'
    b.addEventListener('click',action);return b
  }
  const tagNames={art:'照片与画',nickname:'特别称呼',heart:'谈心',friction:'小别扭',fun:'气笑了',other:'小事情'}
  const sourceName=id=>id==='studio'?'生图工作室':id==='native'?'桌面互动':worldName(id)||'QQ 私聊'
  const event=m=>['artwork','touch','figure','event'].includes(m.kind)
  const diaryDay=p=>p.source==='pet'&&p.writtenOn||p.date
  const topic=p=>p.topic||(p.channel==='studio'?'工作室原作':p.channel==='native'&&p.category==='other'?'桌边小事':tagNames[p.category])||'日常'
  const book=el('section','museum'),header=el('header','header'),layout=el('div','layout')
  const rail=el('aside','rail'),list=el('div','list'),stage=el('section','stage')
  const search=el('input','field'),month=el('select','field'),status=el('div','status')
  const alert=el('div','alert'),badge=el('span','badge'),headButtons=el('div','actions')
  const dialog=el('dialog','dialog'),gallery=el('dialog','gallery')
  const mine=button('♡ 只看珍藏',()=>{favorite=!favorite;filter()},'only')
  const channel=el('select','field')
  channel.setAttribute('aria-label','回忆来源')
  let shelf='',openFilters=false
  const shelves=el('nav','shelves'),diary=button('日记本',()=>switchShelf('diary'),'shelf-tab')
  const materials=button('旧片段',()=>switchShelf('materials'),'shelf-tab')
  shelves.setAttribute('aria-label','时光馆分册')
  const bulk=button('旧事管理',async()=>{
    bulk.disabled=true
    try{
      const latest=await invoke('list')
      if(!ctx.signal.aborted&&!sample&&!dialog.open)backfillDialog({...reviewContext(),real:latest})
    }catch(e){warn(e)}finally{bulk.disabled=false}
  },'manage')
  const filterKey=button('筛选',()=>{
    openFilters=!openFilters;syncFilters()
    if(openFilters)search.focus()
  },'find-btn')
  const toolsMenu=el('details','more')
  const menuHead=el('summary','','更多')
  const menuBody=el('div','more-body')
  toolsMenu.append(menuHead,menuBody)
  menuBody.addEventListener('click',e=>{if(e.target.closest('button'))toolsMenu.open=false})
  const enter=button('✧  收藏展厅',()=>showHall(),'primary')
  const refresh=button('刷新',()=>load())
  const settings=button('日记设置',()=>configure())
  const recover=button('找回旧事',()=>recoveryDialog(reviewContext()))
  const preview=button('翻看样册',()=>switchMode())
  // Presentation only. No changes to stored entries or the pet's settings.
  const preference='fish-time-museum:reading-face'
  const typeSelect=el('select','typeface')
  typeSelect.setAttribute('aria-label','手账字体')
  typeSelect.title='切换手账字体'
  for(const [id,label] of [['hand','手写体'],['print','印刷体']]){
    const option=el('option','',label)
    option.value=id
    typeSelect.append(option)
  }
  try{if(localStorage.getItem(preference)==='print')typeSelect.value='print'}catch{}
  book.dataset.typeface=typeSelect.value
  typeSelect.onchange=()=>{
    book.dataset.typeface=typeSelect.value
    try{localStorage.setItem(preference,typeSelect.value)}catch{}
  }
  const brand=add(el('div','brand'),badgeArt(),el('h2','title','鱼鱼时光馆'),badge)
  search.type='search';search.placeholder='搜原话、标题、昵称'
  search.setAttribute('aria-label','搜索回忆');month.setAttribute('aria-label','选择月份')
  function badgeArt(){
    const img=el('img','seal')
    img.src=ftmPortrait.face
    img.alt=''
    return img
  }
  status.setAttribute('role','status');alert.setAttribute('role','alert')
  const find=add(el('div','find'),search,month,channel,mine)
  add(rail,el('h3','index','时光索引'),find,list)
  add(book,add(header,brand,headButtons),alert,shelves,add(layout,rail,stage),status,gallery,dialog)
  ctx.root.replaceChildren(book)
  bindMoreMenu(toolsMenu,menuHead,book,ctx.signal)
  const {immediate:filter,oninput:searchInput}=debounceSearch(applyFilter,ctx.signal)
  let current,matched=[],favorite=false,selected='',active=null,epoch=0,sample=!!ctx.sampleOnly,real=null,working=false
  const examples=samplePages()
  async function invoke(method,arg){
    const result=await ctx.invoke(method,arg===undefined?[]:[arg])
    if(result?.error)throw Error(result.error)
    return result
  }
  function warn(e){alert.textContent=e?.message||'读取失败，请刷新再试。'}
  function switchMode(){
    sample=!sample;selected='';search.value='';month.value='';favorite=false
    display()
  }
  async function load(){
    try{
      refresh.disabled=true;alert.textContent=''
      if(!ctx.sampleOnly)real=await invoke('list')
      if(!ctx.signal.aborted)display()
    }catch(e){warn(e);headButtons.replaceChildren(refresh)}
    finally{refresh.disabled=false}
  }
  function switchShelf(to,id=''){
    shelf=to;selected=id;favorite=false;openFilters=false;search.value='';month.value='';channel.value=''
    if(gallery.open)gallery.close()
    display()
  }
  function syncFilters(){
    const count=[search.value.trim(),month.value,channel.value,favorite].filter(Boolean).length
    filterKey.textContent=(openFilters?'收起旧账 ▴':'🔍 翻旧账 ▾')+(count?' · '+count:'')
    filterKey.setAttribute('aria-expanded',String(openFilters))
    rail.hidden=!openFilters
    find.classList.toggle('ftm-expanded',openFilters)
  }
  function display(){
    const pages=sample?examples:real.pages
    const total=pages.length
    const drafts=pages.filter(p=>p.source==='local').length
    const written=total-drafts
    if(!sample&&total&&!shelf)shelf='diary'
    const inBox=!sample&&shelf==='materials'
    current=sample?{pages:examples}:{...real,pages:pages.filter(p=>(p.source==='local')===inBox)}
    if(!sample&&!inBox)current.pages.sort((a,b)=>diaryDay(b).localeCompare(diaryDay(a))||
      (b.writtenAt||0)-(a.writtenAt||0))
    badge.textContent=sample?'虚构样册':current.petName
    preview.textContent=sample?'返回我的馆':'翻看样册'
    toolsMenu.open=false
    headButtons.replaceChildren()
    shelves.replaceChildren()
    shelves.hidden=sample||!total
    const flyleaf=!sample&&!!total&&!written&&!inBox
    book.classList.toggle('ftm-flyleaf-open',flyleaf)
    book.classList.toggle('ftm-box-open',inBox)
    if(sample)headButtons.append(...(ctx.sampleOnly?[]:[preview]),typeSelect,enter)
    else if(total){
      menuBody.replaceChildren(settings,recover)
      if(real.batch){
        bulk.textContent=real.batch.active?'旧事整理进度':'旧事管理'
        menuBody.append(bulk)
      }
      menuBody.append(refresh,preview,typeSelect)
      headButtons.append(toolsMenu)
      diary.textContent=written?'日记本 · '+written:'日记本'
      materials.textContent=drafts?'旧片段 · '+drafts:'旧片段'
      diary.setAttribute('aria-pressed',String(!inBox))
      materials.setAttribute('aria-pressed',String(inBox))
      shelves.append(diary,materials)
      if(!flyleaf)shelves.append(filterKey)
      if(!inBox&&written)shelves.append(enter)
    }else{
      headButtons.append(refresh,preview,settings,typeSelect)
    }
    book.classList.toggle('ftm-first-visit',!sample&&!total)
    const previous=channel.value
    channel.replaceChildren()
    const keys=sample?[]:[...new Set(current.pages.map(p=>p.channel||'qq'))]
    for(const value of ['',...keys]){
      const option=el('option','',value?sourceName(value):'全部来源')
      option.value=value;channel.append(option)
    }
    channel.hidden=keys.length<2
    channel.value=keys.length>1&&keys.includes(previous)?previous:''
    const old=month.value
    month.replaceChildren()
    for(const key of ['',...new Set(current.pages.flatMap(p=>[diaryDay(p).slice(0,7),p.date.slice(0,7)]).sort().reverse())]){
      const opt=el('option','',key?key.replace('-',' 年 ')+' 月':'全部月份')
      opt.value=key;month.append(opt)
    }
    month.value=old; if(month.selectedIndex<0)month.selectedIndex=0
    status.textContent=sample?'都是虚构的小故事。点左页看展，按 ← → 翻页。':real.problem||''
    filter()
  }
  function stateText(data){
    if(data.problem)return data.problem
    if(!data.options.enabled)return data.options.revisit?'新互动收藏已关闭。只回看允许的旧片段。':'没有自动收藏新互动。'
    if(data.busy)return '正在装订回忆，稍后刷新查看。'
    const l=data.last
    const origins=(data.options.sources||[]).map(sourceName).join('、')
    const route=data.options.allowWrite&&!data.options.separateWriter&&(data.route?.changed||data.route?.kind==='coo'&&!data.route.confirmed)?
      '请重新确认桌宠模型，当前只留摘录。':''
    if(!l)return [origins||'已开启','每 15 分钟检查一次',route].filter(Boolean).join('　·　')
    const counts=Object.entries(l.counts||{}).map(([id,count])=>sourceName(id)+' '+count+(id==='studio'?' 幅':' 条')).join(' / ')
    return [new Date(l.at).toLocaleString('zh-CN'), counts,route,
      l.added?'新装订 '+l.added+' 篇':l.note, l.partial?'采样达到上限，记录可能不完整。':'',
      l.logsMissing?'未找到 QQ 发送记录。':'',l.studioMissing?'暂未找到工作室画作目录。':'',
      l.unavailable?.length?'暂时无法读取 '+l.unavailable.join('、'):''].filter(Boolean).join('　·　')
  }
  function opening(){
    const pieces=real.pages.filter(p=>p.source==='local')
    const p=pieces.find(q=>q.media||q.imageUrl)||pieces[0]
    const hero=el('section','flyleaf')
    const slip=button('',()=>switchShelf('materials',p.id),'keepsake')
    const stamp=add(el('span','swatch'),presetTile(presetById(p.chosenArt)||presetById(p.autoArt)||presetById('library')))
    const line=el('small','',p.date.replaceAll('-','.')+'　·　'+p.title)
    slip.setAttribute('aria-label','翻到旧片段 '+p.date+' '+p.title)
    add(slip,stamp,line)
    const open=button('翻翻旧片段',()=>switchShelf('materials'),'primary')
    const text=add(el('div','preface'),el('small','','扉　页'),el('h3','',real.petName+'的日记'),
      el('p','','第一页还空着。以前留下的 '+pieces.length+' 段小事，都好好收着。'),
      el('p','writing-channel',writingChannelText(real)),open)
    add(hero,slip,text)
    // No scan and no inference. Only fetch a cover that already belongs to the archive.
    if(p.media||p.imageUrl){
      const openingEpoch=epoch
      invoke('page',p.id).then(full=>{
        const src=safeImageSrc(full?.imageUrl)
        if(ctx.signal.aborted||openingEpoch!==epoch||!hero.isConnected||!src||full.source!=='local')return
        const photo=el('img')
        photo.alt='当时留下的图片'
        photo.onload=()=>{if(!ctx.signal.aborted&&openingEpoch===epoch&&hero.isConnected)stamp.replaceWith(photo)}
        photo.src=src
      }).catch(()=>{})
    }
    return hero
  }
  function applyFilter(){
    syncFilters()
    const query=search.value.trim().toLowerCase()
    matched=current.pages.filter(p=>(!favorite||p.favorite)&&(p.date.startsWith(month.value)||diaryDay(p).startsWith(month.value))&&(!channel.value||(p.channel||'qq')===channel.value)&&
      [p.title,p.petName,p.date,diaryDay(p),p.caption,topic(p),sample?'':sourceName(p.channel),p.category==='nickname'?'昵称':'',...p.paragraphs,p.excerpt,
        p.innerVoice,...(p.innerVoices||[]).map(row=>row.text)].join(' ').toLowerCase().includes(query))
    if(!matched.some(p=>p.id===selected))selected=matched[0]?.id
    mine.textContent=favorite?'♥ 只看珍藏':'♡ 只看珍藏'
    mine.setAttribute('aria-pressed',String(favorite))
    list.replaceChildren()
    let group=''
    for(const p of matched){
      const day=month.value&&p.date.startsWith(month.value)?p.date:diaryDay(p)
      const key=day.slice(0,7)
      if(group!==key){group=key;list.append(el('div','year',key.replace('-',' / ')))}
      const b=button('',()=>{openFilters=false;syncFilters();choose(p.id)},'entry')
      b.dataset.page=p.id
      add(b,el('small','',day.slice(5).replace('-','.')+'　'+(topic(p)===p.title?sourceName(p.channel):topic(p))+(p.favorite?' ♥':'')),el('span','',p.title))
      list.append(b)
    }
    if(selected)choose(selected)
    else{
      ++epoch
      active=null;enter.disabled=true
      stage.removeAttribute('aria-busy')
      if(book.classList.contains('ftm-flyleaf-open')){stage.replaceChildren(opening());return}
      const empty=el('div','empty')
      if(!sample&&real.pages.length&&!current.pages.length){
        add(empty,badgeArt(),el('h3','','还没有旧片段'),el('p','','以前的画和说过的话，可以收在这里。'),
          button('找回旧事',()=>recoveryDialog(reviewContext()),'primary'))
      }else if(current.pages.length){
        add(empty,el('h3','','没有找到这段回忆'),button('清空筛选',()=>{favorite=false;month.value='';channel.value='';search.value='';filter()}))
      }else{
        const photos=el('div','first-photos')
        photos.setAttribute('aria-hidden','true')
        for(const id of ['rain','postbox','library']){
          const item=el('span','first-picture')
          item.append(add(el('span','swatch'),presetTile(presetById(id))))
          photos.append(item)
        }
        const title=el('h3','','和'+current.petName+'的故事，早就开始了')
        const intro=el('p','',current.options.enabled?'新故事正在等你们的下一次互动。也可以先翻翻从前。':'以前的画、第一次喊的昵称，还有那句让你气笑的话。可以先翻翻过去，也可以从今天开始。')
        const fromNow=button(current.options.enabled?'查看日记设置':'从今天开始收藏',configure)
        fromNow.dataset.setup='true'
        add(empty,photos,title,intro,add(el('div','first-actions'),
          button('找回过去的回忆',()=>recoveryDialog(reviewContext()),'primary'),fromNow),
          button('先翻翻样册',switchMode,'first-sample'))
      }
      if(!sample)empty.append(el('p','writing-channel',writingChannelText(real)))
      stage.replaceChildren(empty)
    }
  }
  async function choose(id){
    const token=++epoch
    selected=id;enter.disabled=true;active=null
    for(const b of list.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.page===id))
    stage.setAttribute('aria-busy','true')
    try{
      const page=sample?examples.find(p=>p.id===id):await invoke('page',id)
      if(token!==epoch||ctx.signal.aborted)return
      active=page;enter.disabled=page.source==='local'
      paint()
    }catch(e){if(token===epoch){stage.replaceChildren();warn(e)}}
    finally{if(token===epoch)stage.removeAttribute('aria-busy')}
  }
  function move(n){
    const p=matched[matched.findIndex(p=>p.id===selected)+n]
    if(p)choose(p.id)
  }
  function controls(p){
    const index=matched.findIndex(item=>item.id===p.id)
    const back=button('← 上一页',()=>move(-1)),next=button('下一页 →',()=>move(1))
    back.disabled=index<=0;next.disabled=index===matched.length-1
    const pin=button(p.favorite?'♥ 已珍藏':'♡ 珍藏',async()=>{
      pin.disabled=true
      try{
        if(sample)p.favorite=!p.favorite
        else real=await invoke('favorite',p.id)
        if(gallery.open)gallery.close()
        display()
      }catch(e){warn(e)}finally{pin.disabled=false}
    })
    return add(el('div','tools'),back,el('small','',(index+1)+' / '+matched.length),next,pin,button(p.messages.some(event)?'看当时的记录':'看当时的对话',()=>conversation(p)),button('换配图',()=>chooseArt(p),'artpick'),
      p.foldedInto?button('翻到那篇日记',()=>switchShelf('diary',p.foldedInto),'primary'):null)
  }
  function reviewContext(){
    const done=(state,id,notice)=>{
      dialog.close()
      real=state
      const dest=id&&state.pages.find(p=>p.id===id)
      if(dest)switchShelf(dest.source==='local'?'materials':'diary',id)
      else display()
      status.textContent=notice+' '+status.textContent
    }
    return {real,ctx,el,add,button,pop,invoke,done,dialog,sourceName,topic,event}
  }
  function chooseArt(p){
    const original = Boolean(p.imageUrl)
    const auto = presetById(p.autoArt)||presetById(selectPreset(p))
    const intro=el('p','hint','选场景看大画，选贴纸点缀手账。'+(sample?'样册仅供试选，重新打开后恢复默认。':'仅替换本页配图，原始对话和图片仍保留。'))
    const error=el('p','alert')
    error.setAttribute('role','alert')
    const content=el('section','chooser')
    const restore=button(original?'恢复原配图':'恢复自动 · '+auto.label,()=>applyArt(''),'primary')
    restore.disabled=!p.chosenArt
    let saving=false
    async function applyArt(id){
      if(saving||active?.id!==p.id)return
      saving=true
      try{
        if(!sample){
          await invoke('setArt',{id:p.id,art:id})
          const summary=real.pages.find(entry=>entry.id===p.id)
          if(summary)summary.chosenArt=id
        }
        p.chosenArt=id
        if(dialog.open&&dialog.contains(content))dialog.close()
        if(active===p){
          paint()
          const area=gallery.open?gallery:stage
          area.querySelector('.ftm-artpick')?.focus({preventScroll:true})
        }
      }catch(e){error.textContent=e.message}
      finally{saving=false}
    }
    const selected=p.chosenArt||(original?null:auto.id)
    const nav=el('div','artnav')
    nav.setAttribute('role','group')
    nav.setAttribute('aria-label','选择配图类别')
    const shelves=new Map()
    function switchShelf(activeKind){
      for(const [kind,{shelf,tab}] of shelves){
        shelf.hidden=kind!==activeKind
        tab.setAttribute('aria-pressed',String(kind===activeKind))
      }
      dialog.scrollTop=0
    }
    for(const [kind,label] of [['scene','场景画'],['sticker','表情贴纸']]){
      const rows=artPresets.filter(a=>a.kind===kind)
      const shelf=el('div','shelf')
      const tab=button(label+' '+rows.length,()=>switchShelf(kind),'artgroup')
      tab.dataset.kind=kind
      shelves.set(kind,{shelf,tab})
      nav.append(tab)
      for(const art of rows){
        const b=button('',()=>applyArt(art.id),'pick')
        b.setAttribute('aria-pressed',String(art.id===selected))
        add(b,add(el('span','swatch'),presetTile(art)),el('span','artname',art.label))
        shelf.append(b)
      }
      content.append(shelf)
    }
    nav.append(restore)
    pop('换一张配图',intro,error,content)
    dialog.querySelector('.ftm-bar').append(nav)
    switchShelf(presetById(selected)?.kind||'scene')
  }
  function marginBlock(p,notes){
    if(!notes.length)return null
    const margin=el('div','margins')
    for(const {kind,text,date} of notes){
      const mark=el('aside','margin')
      mark.classList.add(kind==='thought'?'ftm-thought':'ftm-quote')
      const day=p.entries?.length?date.replaceAll('-','.')+'　':''
      const independent=(p.voiceProvider||p.writingProvider)==='independent'
      const name=kind==='quote'?'那时她说':independent?'心里话 · 独立模型代笔':'心里话'
      mark.setAttribute('aria-label',day+name)
      const marginBody=el('p','margin-text')
      appendInkMarks(marginBody,text)
      margin.append(add(mark,el('small','margin-title',day+name),marginBody))
    }
    return margin
  }
  function article(p){
    const a=el('article','story')
    const record=(p.messages||[]).some(event)||p.channel==='studio'
    const localLabel=p.channel==='studio'?'本地画夹':isWorldChannel(p.channel)?'世界记录':record?'事件摘录':'原话摘录'
    const source=p.source==='local'?localLabel:sample||ctx.offlineDemo?'虚构样稿':p.writingProvider==='independent'?'独立模型代笔 · AI':p.petName+'的手账 · AI'
    const category=topic(p)
    const recalled=diaryDay(p)!==p.date
    const when=recalled?'记起 '+p.date.replaceAll('-','.'):category!==p.title?category:''
    add(a,el('small','meta',[diaryDay(p).replaceAll('-','.'),when,sample?'':sourceName(p.channel)].filter(Boolean).join('　·　')),
      el('h3','heading',p.title))
    const body=el('div','copy'),notes=marginNotes(p)
    if(p.shortEntry&&notes.some(n=>n.kind==='thought')){
      const said=marginNotes({...p,innerVoice:'',innerVoices:[]}).find(n=>n.kind==='quote')
      if(said)add(body,el('small','meta','那时她说'),el('p','line','「'+said.text+'」'))
      else if(p.worldTag&&p.messages?.[0])add(body,el('small','meta','当时的记录'),el('p','line',p.messages[0].text))
    }
    const quote=p.source==='local'&&notes.find(n=>n.kind==='quote')?.text
    // Lift the selected pet line into the margin. The complete transcript,
    // including the user's own lines, remains untouched in the source viewer.
    const lines=quote?p.paragraphs.filter(t=>t!==p.petName+'：'+quote&&
      !(t===quote&&p.messages.some(event)&&!p.messages.some(m=>m.role==='user'&&m.text===quote))):p.paragraphs
    body.append(...lines.map(t=>{
      const node=el('p','line')
      appendInkMarks(node,p.source==='local'?t.replace(/^\[互动：([^\s\]]+) ×(\d+)\]$/u,'桌面互动 · $1 $2 次'):t)
      return node
    }))
    const sign=p.source==='local'?null:el('div','sign','—— '+p.petName)
    const linked=p.entries?.length?'跨 '+p.entries.length+' 天合写':p.foldedInto?'已合写成日记':''
    add(a,body,marginBlock(p,notes),sign,el('small','provenance',[source,linked,p.recovered&&!recalled?'从旧记录找回':'',p.note].filter(Boolean).join(' · ')))
    return a
  }
  function art(p,hall){
    const isMaterial=!sample&&p.source==='local'
    const wrapper=hall?el('div','frame'):button('',isMaterial?()=>conversation(p):showHall,'artbutton')
    if(!hall)wrapper.setAttribute('aria-label',isMaterial?'查看当时的原话和原图':'放大这件藏品')
    const usingImage=p.imageUrl&&!p.chosenArt
    const framed=usingImage&&!['photo','illustration','collage'].includes(p.format)
    let view=isMaterial?{...p,format:'photo',messages:[],caption:p.date.replaceAll('-',' · ')}:
      framed?{...p,format:'photo'}:p
    // If the right page already preserves this reply in full, the opposing
    // keepsake shows the prompt or picture, not a second copy of the reply.
    if(!isMaterial&&['chat','letter','ticket'].includes(view.format)){
      if(!hall&&!usingImage){
        view={...view,format:'illustration'}
      }else{
        const notes=marginNotes(p.shortEntry?{...p,innerVoice:'',innerVoices:[]}:p)
        const quotes=new Set(notes.filter(n=>n.kind==='quote').map(n=>n.text))
        if(quotes.size){
          const context=view.messages.filter(m=>m.role!=='pet'||!quotes.has(m.text?.trim()))
          if(context.length!==view.messages.length)view={...view,messages:context,format:context.length?view.format:'illustration'}
        }
      }
    }
    const piece=renderMemento(view)
    if(isMaterial){
      piece.querySelector('.fm-art-photo-title')?.remove()
      piece.querySelector('.fm-art-photo-caption')?.remove()
    }else if(!sample&&piece.querySelector('.fm-art-photo-title')){
      const title=piece.querySelector('.fm-art-photo-title')
      title.textContent=p.caption&&p.caption!==p.title?p.caption:p.date.replaceAll('-',' · ')
      piece.querySelector('.fm-art-photo-caption')?.remove()
    }
    const serial=el('figcaption','serial')
    const asset=presetById(p.chosenArt)||presetById(p.autoArt)||presetById(selectPreset(p))
    const describe=label=>{
      wrapper.title=label
      serial.textContent='N° '+p.serial+'　·　'+label
      if(!hall)wrapper.setAttribute('aria-label',(isMaterial?'查看原始记录，':'放大这件藏品，')+label)
    }
    const presetLabel='预设 · '+asset.label
    const frame=piece.querySelector('.fm-art-photo-window,.fm-art-illustration-panel,.fm-art-collage-picture')
    if(!p.chosenArt && frame && /^data:image\/(png|jpeg|gif|webp);base64,/.test(p.imageUrl)){
      const photo=el('img','asset')
      photo.alt=p.caption||p.title
      describe(p.channel==='studio'?'工作室原作':p.format==='illustration'&&p.originalRef!==p.media?'工作室插画':'聊天原图')
      photo.addEventListener('error',()=>{photo.remove();describe(presetLabel)},{once:true})
      fitMuseumPhoto(piece,frame,photo)
      photo.src=p.imageUrl
      frame.prepend(photo)
    }else describe(presetLabel)
    wrapper.append(piece)
    if(hall)return add(el('figure','picture'),wrapper,serial)
    const stickerId=presetById(p.sticker)?.kind==='sticker'?p.sticker:(p.category==='friction'?'pout':p.category==='fun'?'laugh':p.category==='heart'?'tea':'bashful')
    const st=presetById(stickerId)||presetById('bashful')
    let leftNote=null
    if(st){
      const tile=el('span','tile ftm-tile-sticker')
      tile.style.backgroundPosition=(st.slot%4*(100/3))+'% '+(Math.floor(st.slot/4)*(100/3))+'%'
      tile.setAttribute('aria-hidden','true')
      const badge=add(el('div','left-sticker ftm-swatch'),tile)
      const info=el('div','left-note-meta')
      const slips=(p.messages||[]).filter(m=>m&&typeof m.text==='string'&&m.text.trim()&&!/^\[互动/.test(m.text)).slice(0,2)
      if(slips.length){
        for(const m of slips){
          const row=el('div','left-slip')
          row.append(el('span','left-slip-role'+(m.role==='pet'?' pet':''),m.role==='pet'?p.petName:'你'),el('span','left-slip-text',m.text.trim().slice(0,36)+(m.text.trim().length>36?'…':'')))
          info.append(row)
        }
      }else info.append(el('div','left-slip-empty',p.caption||st.label))
      leftNote=add(el('div','left-note'),badge,info)
    }
    return add(el('figure','picture'),wrapper,serial,leftNote)
  }
  function paint(){
    const p=active
    if(!p)return
    const spread=add(el('div','spread'),el('span','ribbon','✧'),art(p,false),article(p))
    stage.replaceChildren(spread,controls(p))
    if(gallery.open)showHall()
  }
  function showHall(){
    if(!active||(!sample&&active.source==='local'))return
    const p=active
    gallery.replaceChildren(add(el('div','bar'),el('span','',p.petName+'的私人珍藏　 /　 '+p.serial),button('回到手账 ×',()=>gallery.close())),
      add(el('div','exhibit'),art(p,true),article(p)),controls(p))
    if(!gallery.open)gallery.showModal()
  }
  function pop(title,...items){
    const head=add(el('div','bar'),el('h3','',title),button('关闭 ×',()=>dialog.close()))
    dialog.setAttribute('aria-label',title)
    dialog.replaceChildren(head,...items)
    dialog.classList.toggle('ftm-artbook',items.some(node=>node.classList.contains('ftm-chooser')))
    dialog.classList.toggle('ftm-timebox',items.some(node=>node.classList.contains('ftm-recovery')||node.classList.contains('ftm-batch')))
    dialog.classList.toggle('ftm-preferences',items.some(node=>node.classList.contains('ftm-settings')))
    if(!dialog.open)dialog.showModal()
    dialog.scrollTop=0
  }
  function conversation(p){
    const rows=(p.entries?.length?p.entries:[{messages:p.messages}]).flatMap(entry=>[
      ...(entry.date?[el('h4','scene-day',entry.date)]:[]),
      ...entry.messages.map(m=>add(el('div',event(m)?'eventrow':m.role==='pet'?'pet':'user'),
      el('small','',event(m)?sourceName(p.channel):m.role==='pet'?p.petName:m.kind==='voice'?'我 · 语音转写':'我'),el('div','',m.text||'［图片］')))])
    const original=safeImageSrc(p.originalUrl||((p.originalRef && p.originalRef===p.media)||p.format==='photo'?p.imageUrl:null))
    if(original){
      const pic=el('img','original')
      pic.src=original;pic.alt='收藏的原图'
      rows.push(pic)
    }
    pop(sample?'虚构对话':p.messages.some(event)?'当时的记录':'当时的对话摘录',...rows,el('small','muted',(p.reasons||[]).join(' · ')))
  }
  function configure(){
    const opts=real.options
    const form=el('form','settings')
    function field(title,type,value,extra='',parent=form){
      const input=el('input',type==='checkbox'?'check':'field')
      input.type=type
      if(type==='checkbox')input.checked=value
      else {input.value=value;input.placeholder=extra}
      const label=el('label','option')
      if(type==='checkbox')add(label,input,el('span','',title))
      else add(label,el('span','',title),input)
      parent.append(label)
      return input
    }
    const hint=(t,parent=form)=>add(parent,el('p','hint',t))
    const enabled=field('自动收藏新互动','checkbox',opts.enabled)
    enabled.name='enabled'
    hint('只从开启后开始。每 15 分钟检查一次，互动安静 12 分钟后再挑选。')
    const group=title=>{const node=el('fieldset','bundle');node.append(el('legend','',title));form.append(node);return node}
    const picks=group('回忆从哪里来')
    const list=opts.sources||[],available=real.available||{}
    const all=new Map()
    function source(id,title,description){
      const box=el('div','sourcebox')
      const choose=field(title,'checkbox',list.includes(id),'',box)
      choose.name=id
      hint(description,box)
      if(available[id]===false&&!list.includes(id))box.hidden=true
      if(available[id]===false&&list.includes(id))hint('这项来源暂不可用，旧页仍保留。',box)
      picks.append(box)
      all.set(id,choose)
      return choose
    }
    const native=source('native','桌面互动','文字、语音转写、桌宠回应，还有值得记下的触摸和换装。')
    if(!list.length&&available.native!==false&&!opts.enabled)native.checked=true
    const qq=source('qq','QQ 私聊','仅读取指定对象的来信、本地发送回执和对应图片，不含群聊。')
    const peer=field('你的 QQ 号','text','',real.tail?'当前尾号 '+real.tail+'，留空不变':'和桌宠聊天的账号',qq.closest('.ftm-sourcebox'))
    peer.inputMode='numeric';peer.autocomplete='off';peer.name='peer'
    source('studio','工作室新画','只收本机'+(available.custom?'指定目录':'工作室')+'的新作品，可能含其他用途的图。每天至多一幅，不读取提示词或参考库，不调用生图。')
    const extra=el('details','extras')
    const worlds=worldPicker({real,el,add,button,field,hint,invoke,list,all,picks,onChange:()=>sync()})
    extra.append(el('summary','','手动接入其他插件'))
    const ids=list.filter(id=>id.startsWith('ext:')&&!all.has(id)).map(id=>id.slice(4))
    const plugins=field('已授权的插件 ID','text',ids.join('，'),'例如 garden，多个用逗号分隔',extra)
    plugins.name='extensions';plugins.autocomplete='off'
    hint('手动填写支持 museum.moment 的 World ID，保存后会出现在世界列表。其他作者也可导出 museum-exports 目录下的标准故事簿。世界来源合计最多 8 个。',extra)
    extra.open=ids.length>0
    picks.append(extra)
    const names=field('想留意的称呼','text',opts.nicknames.join('，'),'例如 老大，多个用逗号分隔',picks)
    names.name='nicknames'
    const author=group('日记习惯')
    const direct=real.route?.kind==='coo'
    const needsConsent=(real.route?.changed||direct&&!real.route.confirmed)&&!opts.separateWriter&&opts.allowWrite
    const write=field('让'+real.petName+'自己挑喜欢的小事写进日记','checkbox',opts.allowWrite&&!needsConsent,'',author)
    write.name='write'
    if(needsConsent)hint('写作通道已变化。重新勾选并保存后，才会使用当前模型。',author)
    if(real.batch?.active)hint('已有一批素材等待补写。切换联系人或调整模型与写作设置会停止这一批。',author)
    hint('有想记的才写，也可以留白。开启后，入选的文字与语气提示会交给下方模型，可能经过远程服务并计费。新旧合计每 24 小时最多 2 次。',author)
    const old=field('偶尔翻翻已收好的旧片段','checkbox',opts.revisit===true&&write.checked,'',author)
    old.name='revisit'
    const oldScope=el('p','hint')
    oldScope.setAttribute('aria-live','polite')
    author.append(oldScope)
    if(real.revisitPaused)hint('之前的写作通道已变化，旧事回看已暂停。',author)
    const writerBox=el('details','writerbox')
    const advanced=el('summary','','写作模型设置')
    writerBox.open=opts.separateWriter===true
    const route=el('p','hint')
    route.setAttribute('aria-live','polite')
    writerBox.append(advanced)
    const independent=el('div','independent')
    const separate=field('改用独立写作模型','checkbox',opts.separateWriter===true,'',independent)
    const details=el('div','modelinfo')
    const model=field('本机模型标识（请勿填密钥）','text',opts.writerModel||'','例如 qwen3:8b',details)
    const modelPort=field('本机写作服务端口','number',String(opts.writerPort||11434),'',details)
    model.maxLength=100;model.autocomplete='off'
    modelPort.min='1024';modelPort.max='65535'
    details.append(el('p','hint','仅支持 127.0.0.1 的免密 /v1/chat/completions 接口。入选文字、语气提示和桌宠名称将发送给此服务，它可能转发并计费。不会传递 Coo 人格档案，失败时只留原话。'))
    independent.append(details)
    writerBox.append(independent)
    route.className='ftm-route'
    author.append(route,writerBox)
    const imageSettings=el('div','drawsettings')
    const draw=field('允许工作室为手账另画插图','checkbox',opts.allowDraw&&!needsConsent,'',imageSettings)
    draw.name='draw'
    author.append(imageSettings)
    const port=field('本机工作室端口','number',String(opts.port),'',imageSettings)
    port.min='1024';port.max='65535'
    hint('仅适用于新互动。默认使用 25 张离线预设。勾选后可另发画面描述给工作室和它的图像服务，可能计费，每 24 小时至多一张。',imageSettings)
    const sync=()=>{
      const hasStory=native.checked||qq.checked||worlds.approved().length>0
      write.disabled=!hasStory
      if(!hasStory)write.checked=false
      if(!write.checked)draw.checked=false
      const own=write.checked&&separate.checked
      const oldSources=[native.checked?'桌面互动':'',qq.checked?'QQ 私聊':'',...worlds.approved().map(sourceName)].filter(Boolean)
      const different=own!==!!opts.separateWriter||(own&&(model.value.trim()!==opts.writerModel||Number(modelPort.value)!==opts.writerPort))||
        (qq.checked&&!!peer.value.trim())
      old.disabled=!write.checked||!oldSources.length||different||!real.onePage?.key
      if(old.disabled)old.checked=false
      oldScope.textContent=!write.checked?'开启自主日记后，可单独允许回看旧片段。':!oldSources.length?
        '请选桌面互动、QQ 私聊或允许写日记的世界。':different||!real.onePage?.key?
        '需先保存联系人和可用的模型，再回来开启旧事回看。':
        '只回看从「找回旧事」收好的'+oldSources.join('和')+'，包括以后收进来的。不开新互动收藏也可用。至少一小时后才会挑选，每 24 小时最多 1 次，失败或跳过不重试。不传图、不另画。'
      peer.parentElement.hidden=peer.disabled=!qq.checked
      writerBox.hidden=route.hidden=!write.checked
      details.hidden=!own
      separate.disabled=!write.checked
      model.disabled=modelPort.disabled=!own
      route.textContent=own?'新稿将标注为独立模型代笔。':direct?
        real.route.label+'。使用当前人格的性格与说话片段，不读取记忆档案。':
        real.canWrite?'当前使用 Coo 人格接口。':'暂时没有可用的桌宠模型。可以改用独立模型，或关闭撰写只留摘录。'
      imageSettings.hidden=!write.checked||(!native.checked&&!qq.checked)
      port.parentElement.hidden=!draw.checked
      draw.disabled=!write.checked
      port.disabled=!write.checked||!draw.checked
    }
    native.onchange=qq.onchange=write.onchange=draw.onchange=separate.onchange=sync
    plugins.oninput=model.oninput=modelPort.oninput=sync
    peer.oninput=()=>{if(peer.value.trim())separate.checked=false;sync()}
    sync()
    const error=el('p','alert')
    error.setAttribute('role','alert')
    async function action(method,input){
      if(working)return
      working=true;save.disabled=true;collect.disabled=true
      try{
        real=await invoke(method,input)
        dialog.close()
        if(method==='configure'&&input.peer){shelf='';selected='';favorite=false;search.value='';month.value='';channel.value=''}
        if(method==='configure'&&ctx.offlineDemo)alert.textContent='体验页的设置只在本页有效，不会发起写作。'
        display()
      }catch(e){error.textContent=e.message}
      finally{working=false;save.disabled=false;collect.disabled=false}
    }
    const save=button('保存设置',()=>{
      const sources=[...all].filter(([,node])=>node.checked).map(([id])=>id)
      const ext=plugins.value.split(/[,，、\s]+/).map(t=>t.trim()).filter(Boolean)
      if(ext.length>8){error.textContent='最多接入 8 个其他插件。';return}
      for(const id of new Set(ext))if(!sources.includes('ext:'+id))sources.push('ext:'+id)
      if(sources.filter(isWorldChannel).length>8){error.textContent='最多选择 8 个世界来源。';return}
      if((enabled.checked||old.checked)&&write.checked&&!separate.checked&&!real.canWrite){
        error.textContent='请先选择可用的写作模型，或关闭撰写只留摘录。';return
      }
      return action('configure',{enabled:enabled.checked,sources,worldWriting:write.checked?worlds.approved():[],peer:qq.checked?peer.value.trim():'',
      directKey:direct&&write.checked&&!separate.checked?real.route.key:'',
      revisit:old.checked&&!old.disabled,revisitKey:old.checked&&!old.disabled?real.onePage.key:'',
      nicknames:names.value,allowWrite:write.checked,allowDraw:write.checked&&!imageSettings.hidden&&draw.checked,port:Number(port.value),
      separateWriter:!separate.disabled&&separate.checked,
      writerModel:model.disabled?'':model.value.trim(),writerPort:modelPort.disabled?11434:Number(modelPort.value)})},'primary')
    const collect=button('按已保存设置立即检查',()=>action('collect'))
    form.onsubmit=e=>{e.preventDefault();save.click()}
    hint(stateText(real))
    add(form,add(el('div','savebar'),error,add(el('div','actions'),save,opts.enabled?collect:null)))
    pop('日记设置',form)
  }
  search.oninput=searchInput
  month.onchange=channel.onchange=filter
  book.addEventListener('keydown',e=>{
    if(!active||dialog.open||e.target.matches('input,select,textarea')||e.ctrlKey||e.altKey||e.metaKey)return
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();move(e.key==='ArrowLeft'?-1:1)
      if(gallery.open)gallery.focus();else book.focus({preventScroll:true})
    }
  })
  book.tabIndex=0
  ctx.signal.addEventListener('abort',()=>{epoch++;dialog.close();gallery.close();book.remove()},{once:true})
  await load()
}
export default {panels:{museum:{mount}}}
