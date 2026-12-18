// The history reader never runs on mount. A button opens a scoped, local review.
function recoveryDialog(ui){
  const {real,ctx,el,add,button,pop,invoke,done,dialog,sourceName,topic,event}=ui
  const panel=el('div','recovery'),form=el('form','restore-form'),results=el('section','recovered')
  const msg=el('p','alert')
  msg.setAttribute('role','alert')
  const busy=el('p','hint')
  busy.setAttribute('role','status')
  const field=(label,node)=>add(el('label','restore-label'),el('span','',label),node)
  const hint=text=>el('p','hint',text)
  const picks=el('fieldset','recall-picks')
  picks.append(el('legend','','想翻看哪里？'))
  const selected=new Map(),active=real.options.sources||[]
  const worlds=(real.worlds?.sources||[]).filter(s=>s.available&&isWorldChannel(s.channel))
  const choices=[['native','桌边的对话、触摸与换装'],['qq','只查你的个人私聊'],['studio','只找本机保存的原画'],
    ...worlds.map(s=>[s.channel,s.detail])]
  for(const [id,detail] of choices){
    if(real.available?.[id]===false)continue
    const choose=el('input','check')
    choose.type='checkbox';choose.name=id
    choose.checked=active.includes(id)||(!active.length&&id==='native')
    selected.set(id,choose)
    picks.append(add(el('label','pick-source'),choose,add(el('span',''),el('strong','',sourceName(id)),el('small','',detail))))
  }
  if(worlds.length){
    const only=button('只看她自己的经历',()=>{
      const preferred=worlds.filter(s=>active.includes(s.channel))
      const scope=(preferred.length?preferred:worlds).slice(0,8).map(s=>s.channel)
      for(const [id,box] of selected)box.checked=scope.includes(id)
      sync()
    })
    const row=add(el('div','world-only'),only,hint('本次最多选 8 个世界。只预览勾选的经历，未开通的世界可在日记设置里检查投稿。'))
    picks.append(row)
  }
  const months=el('fieldset','timeframe')
  months.append(el('legend','','想回到什么时候？'))
  const fieldMonth=el('input','field')
  fieldMonth.type='month';fieldMonth.name='month';fieldMonth.min='2000-01'
  fieldMonth.max=real.localMonth||new Date().toISOString().slice(0,7)
  fieldMonth.value=fieldMonth.max
  fieldMonth.setAttribute('aria-label','回顾月份')
  let range='7',requestId='',loading=false
  const tabs=[]
  for(const [id,label] of [['7','近 7 天'],['30','近 30 天'],['month','指定月份']]){
    const b=button(label,()=>{range=id;sync()})
    b.dataset.range=id;tabs.push(b);months.append(b)
  }
  months.append(fieldMonth)
  const qq=el('input','field')
  qq.name='peer';qq.type='text';qq.maxLength=12;qq.inputMode='numeric';qq.autocomplete='off'
  qq.placeholder='和桌宠聊天的本人 QQ 号'
  const contact=real.tail?hint('仅查看尾号 '+real.tail+' 的私聊。要换联系人，请先到日记设置切换。'):field('你的 QQ 号',qq)
  const extra=el('input','field')
  extra.name='keyword';extra.type='search';extra.autocomplete='off';extra.maxLength=40
  extra.placeholder='例如一个昵称、气笑了、下雨'
  const keywords=field('还记得哪几个字？（可选）',extra)
  const studioNote=hint('工作室也可能保存其他用途的图片。画作按日期查找，不读取提示词。')
  const search=el('button','primary','在本机找一找')
  search.type='submit'
  const notice=hint('预览和收藏都在本机完成，不会调用模型。'+(real.options.revisit?'已开启旧事回看。所选来源的旧片段今后可能用于日记。':'收好的片段会按当时的日期保留。'))
  const footer=add(el('div','restore-foot'),notice,search)
  function sync(){
    for(const b of tabs)b.setAttribute('aria-pressed',String(b.dataset.range===range))
    fieldMonth.disabled=fieldMonth.hidden=range!=='month'
    contact.hidden=!selected.get('qq')?.checked
    qq.disabled=contact.hidden||!!real.tail
    studioNote.hidden=!selected.get('studio')?.checked
    keywords.hidden=extra.disabled=![...selected].some(([k,v])=>k!=='studio'&&v.checked)
    const any=[...selected.values()].some(n=>n.checked)
    search.disabled=!any||loading
    if(!any)busy.textContent=selected.size?'请先勾选一个来源。':'暂时没有能回顾的来源，请检查 Coo 中的桌面互动或插件是否启用。'
    else if(!loading)busy.textContent=''
  }
  for(const node of selected.values())node.onchange=sync
  function release(){
    if(!requestId)return
    const id=requestId;requestId=''
    invoke('historyClose',{requestId:id}).catch(()=>{})
  }
  // A queued close event from the previous settings view may arrive after this dialog reopens.
  function releaseReview(){
    if(dialog.open && panel.isConnected)return
    dialog.removeEventListener('close',releaseReview)
    release()
    panel.replaceChildren()
  }
  dialog.addEventListener('close',releaseReview)
  function again(){
    release()
    msg.textContent=''
    results.replaceChildren()
    results.hidden=true;form.hidden=false
    loading=false;sync();dialog.scrollTop=0
    tabs.find(b=>b.dataset.range===range)?.focus({preventScroll:true})
  }
  function showReview(data){
    const {cards,stats,token}=data,entries=[]
    form.hidden=true;results.hidden=false;results.replaceChildren()
    const count=cards.length
    const head=el('div','recall-lead')
    const found=Object.entries(stats.counts).map(([id,n])=>sourceName(id)+' '+n+(id==='studio'?' 幅':' 条')).join('　')
    add(head,el('small','',data.from+' — '+data.to),el('h4','',count?'找到 '+count+' 段值得翻看的旧事':stats.duplicate?'找过的这些片段，已经在馆里了':'这段时间没找到合适的片段'))
    if(found)head.append(hint(found))
    if(stats.invalid)head.append(hint('略过了部分不完整、含私密信息或不符合格式的记录。'))
    if(stats.repeatedIds)head.append(hint('同一件事重复发布时，只留一份。'))
    const gaps={keyword:'这几个字没有匹配，试试清空关键词。',dates:'没有这个时间段的记录，可以换个月份。',
      emptyFeed:'故事簿里暂时没有合格的事件。',unchanged:'未找到明确的生长、变化或离别。普通快照不会入册。',
      noJournal:'没有可用的小镇手账。单独的下线通知会跳过。',noPost:'还没有收到可用的纪念投稿。',
      noMilestone:'没找到可确认的里程碑。',noActivity:'这段时间没有可确认已发生的小事。'}
    for(const [key,explanation] of Object.entries(gaps)){
      const names=Object.entries(stats.worldGaps||{}).filter(([,k])=>k===key).map(([id])=>sourceName(id))
      if(names.length)head.append(hint(names.join('、')+' · '+explanation))
    }
    if(stats.duplicate&&count)head.append(hint('已跳过和馆中记录重合的片段。'))
    if(stats.partial)head.append(hint('读到采样上限或部分记录不完整，结果可能有遗漏。'))
    if(stats.logsMissing)head.append(hint('没找到这段时间的 QQ 发送回执。可以试着搜一句你当时说过的话。'))
    if(stats.studioMissing)head.append(hint('暂时没有找到工作室的本地画夹。'))
    if(stats.unreadable)head.append(hint('有些画作无法核对原件，已跳过。'))
    if(stats.artNotSearched)head.append(hint('关键词只查文字。要看工作室新画，可以清空关键词再找。'))
    if(stats.unavailable?.length)head.append(hint(stats.unavailable.join('、')+' 暂时读不到记录。'))
    if(stats.routine)head.append(hint('已略过 '+stats.routine+' 段相似或简单的互动，用关键词可单独找。'))
    if(stats.more)head.append(hint('本轮精选 24 段。可用月份和关键词缩小范围，或收藏后再找。'))
    results.append(head)
    const back=button('换个范围',again)
    if(!count){
      add(results,hint('可以换一个月份、试试当时的称呼，或勾选 QQ 私聊。这里只能找回 Coo 在本机留存的记录。'),add(el('div','restore-foot'),back))
      back.focus({preventScroll:true});return
    }
    const grid=el('div','recall-grid')
    const selectedCount=el('strong','')
    const pickThree=button('帮我挑三段',()=>{entries.forEach(({check},i)=>check.checked=i<3);showPage(0);update()})
    const clear=button('清空选择',()=>{for(const {check} of entries)check.checked=false;update()})
    const save=button('收进旧片段',commit,'primary')
    const binding=el('input','check')
    binding.type='checkbox';binding.name='bindPeer'
    const ask=add(el('label','bind-contact'),binding,el('span','','确认将尾号 '+(data.bindTail||'')+' 的 QQ 设为本馆联系人，不开启自动收藏。'))
    const selection=()=>entries.filter(x=>x.check.checked)
    function update(){
      const chosen=selection()
      selectedCount.textContent=chosen.length>12?'每次最多选 12 段':(count>6?'共选 ':'已选 ')+chosen.length+' 段'
      selectedCount.setAttribute('aria-live','polite')
      ask.hidden=!data.bindTail||!chosen.some(x=>x.card.channel==='qq')
      save.disabled=loading||chosen.length>12||chosen.length===0||(!ask.hidden&&!binding.checked)
      save.textContent=loading?'正在收好…':'收进旧片段'
      clear.disabled=!chosen.length||loading
    }
    binding.onchange=update
    const bar=add(el('div','recall-choose'),pickThree,clear)
    for(const card of cards){
      const tile=el('article','recall-card')
      const check=el('input','check')
      check.type='checkbox';check.name='story';check.checked=entries.length<3;check.onchange=update
      check.setAttribute('aria-label','收藏 '+card.date+' '+card.title)
      entries.push({card,check})
      const line=add(el('label','recall-check'),check,el('span','',card.date.slice(5).replace('-','.')+'　'+card.hour+' · '+sourceName(card.channel)))
      const body=el('div','recall-body')
      const details=el('details','recall-lines')
      details.append(el('summary','','查看全部 '+card.messages.length+' 条记录'))
      for(const [index,row] of card.messages.entries()){
        const speaker=event(row)?'记录':row.role==='pet'?real.petName:'我'
        const content=add(el('p','recall-quote'),el('strong','',speaker+'　'),el('span','',row.text))
        if(index<2)body.append(content.cloneNode(true))
        details.append(content)
      }
      add(tile,line,el('h5','',card.title||topic(card)),card.channel==='studio'?null:body)
      if(ctx.offlineDemo&&card.channel==='studio')tile.append(add(el('div','recall-art'),add(el('span','swatch'),presetTile(presetById('postbox')))))
      if(card.channel!=='studio'&&(!isWorldChannel(card.channel)||card.messages.length>2))tile.append(details)
      if(card.hasImage){
        const view=button('看原图',async()=>{
          view.disabled=true
          try{
            const pic=await invoke('historyPhoto',{token,id:card.id})
            const src=safeImageSrc(pic?.imageUrl)
            if(!src)throw Error('图片地址不可用')
            const img=el('img','recall-img')
            img.alt='当时保存的原图';img.src=src
            view.replaceWith(img)
          }catch{view.textContent='未找到本机原图'}
        })
        tile.append(view)
      }
      if(card.reason&&card.channel!=='studio')details.append(el('small','recall-why',card.reason))
      grid.append(tile)
    }
    let page=0
    const group=el('span','batch-count'),groups=Math.ceil(count/6)
    group.setAttribute('aria-live','polite')
    const prev=button('上一组',()=>showPage(page-1))
    const next=button('下一组',()=>showPage(page+1))
    const pager=add(el('div','batch-nav'),prev,group,next)
    pager.hidden=groups<2
    function showPage(index){
      page=Math.max(0,Math.min(groups-1,index))
      group.textContent=(page+1)+' / '+groups
      prev.disabled=page===0;next.disabled=page===groups-1
      Array.from(grid.children).forEach((tile,i)=>tile.hidden=Math.floor(i/6)!==page)
      if(dialog.open)dialog.scrollTop=0
    }
    showPage(0)
    async function commit(){
      const ids=selection().map(x=>x.card.id)
      if(save.disabled||loading||!ids.length)return
      loading=true;back.disabled=pickThree.disabled=binding.disabled=true
      for(const x of entries)x.check.disabled=true
      update()
      try{
        const out=await invoke('historySave',{token,ids,bindPeer:!ask.hidden&&binding.checked})
        requestId=''
        const text=[out.added?'按原日期找回了 '+out.added+' 段旧事。':'没有新增回忆。',out.missing?'部分画作已变更或缺失。':'',out.skipped?'已跳过重复片段。':''].join('')
        if(!ctx.signal.aborted)done(out.state,out.first,text)
      }catch(e){
        msg.textContent=e.message
        loading=false;back.disabled=pickThree.disabled=binding.disabled=false
        for(const x of entries)x.check.disabled=false
        update();dialog.scrollTop=0
      }
    }
    add(results,bar,pager,grid,hint('保留当时的原话和能找到的原图。预览保留 10 分钟。'+(real.options.revisit?'已允许回看所选来源的旧片段，日后可能发送文字给写作模型。':'')),ask,
      add(el('div','restore-foot'),back,selectedCount,save))
    update();pickThree.focus({preventScroll:true})
  }
  form.onsubmit=async e=>{
    e.preventDefault()
    if(loading||search.disabled)return
    msg.textContent=''
    const sources=[...selected].filter(([,n])=>n.checked).map(([k])=>k)
    const req={period:range==='month'?fieldMonth.value:range,sources,peer:qq.disabled?'':qq.value.trim(),
      keyword:extra.disabled?'':extra.value.trim(),requestId:Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')}
    if(!req.period){msg.textContent='请先选择月份。';return}
    requestId=req.requestId
    loading=true;busy.textContent='正在本机翻找这段时间的记录…'
    const frozen=[...form.elements].filter(n=>!n.disabled)
    for(const n of frozen)n.disabled=true
    try{
      const data=await invoke('historyPreview',req)
      if(requestId!==req.requestId||!dialog.open||!panel.isConnected)return
      busy.textContent='';loading=false;showReview(data)
    }catch(e){
      if(requestId===req.requestId){msg.textContent=e.message;release()}
    }finally{
      loading=false
      for(const n of frozen)n.disabled=false
      sync();dialog.scrollTop=0
    }
  }
  add(form,months,picks,contact,studioNote,keywords,footer)
  results.hidden=true
  add(panel,msg,busy,form,results)
  sync()
  pop('找回过去的回忆',panel)
}
