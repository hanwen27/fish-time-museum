function backfillDialog({real,ctx,el,add,button,pop,invoke,done,sourceName,dialog}){
  const batch=real.batch,route=real.onePage
  const errors=el('div','alert')
  errors.setAttribute('role','alert')
  const box=el('section','batch')
  const rows=new Map(real.pages.map(p=>[p.id,p]))
  const hint=str=>el('p','hint',str)
  const label=p=>p?p.date.slice(5).replace('-','.')+'　'+p.title:'保留原始摘录'
  const stateText={writing:'正在写',written:'已入手账',waiting:'等待中',skipped:'保留原稿',interrupted:'已中断',cancelled:'已取消'}
  const statuses=batch.jobs||[]
  let locked=false
  async function run(method,input,msg){
    if(locked)return
    locked=true;errors.textContent=''
    try{
      const result=await invoke(method,input)
      if(!ctx.signal.aborted)done(result,'',msg)
    }catch(e){errors.textContent=e.message}
    finally{locked=false}
  }
  if(batch.problem)box.append(hint('补写记录异常，自动请求已停。可检查存储空间后刷新。'))
  if(statuses.length){
    const log=el('details','batchlog')
    log.open=batch.active
    log.append(el('summary','', (batch.active?'这一批':'上次补写')+' · '+statuses.filter(j=>j.state==='written').length+' / '+statuses.length+' 篇已写好'))
    for(const job of statuses){
      const row=el('div','logline')
      const target=rows.get(job.ids[0])
      const name=label(target)+(job.ids.length>1?' · 合写':'')
      const jump=target?button(name,()=>done(real,target.id,''),'jump'):el('span','',name)
      add(row,jump,el('small','',stateText[job.state]))
      log.append(row)
    }
    box.append(log)
  }
  if(batch.active){
    const writing=statuses.some(j=>j.state==='writing')
    const next=batch.nextAt&&new Date(batch.nextAt).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})
    const explain=batch.changed?'写作通道已变化，任务已暂停。可停止这批，刷新后重新确认。':
      writing?'正在写这一页。停止后会忽略未返回的成稿，已经发出的请求可能仍会计费。':
      '每 24 小时至多 '+batch.rate+' 次。'+(next?'下次最早 '+next+'，每 15 分钟检查一次。':'')+'关闭 Coo 期间暂停。'
    add(box,hint(explain),hint('停止会保留已写好的页和原始素材。失败或中断的请求不会自动重试。'),errors,
      add(el('div','batch-foot'),button('停止这一批',()=>run('cancelBackfill',{},'已停止本批补写。')),button('刷新进度',async()=>{
        try{
          const state=await invoke('list')
          if(!ctx.signal.aborted)done(state,'','补写进度已更新。')
        }catch(e){errors.textContent=e.message}
      },'primary')))
    pop('补写进度',box)
    return
  }
  if(batch.problem){
    pop('补写记录',box)
    return
  }
  if(!batch.groups.length||!route.key){
    add(box,hint(!route.key?'暂时没有可用的写作通道。可在日记设置里确认模型，原话和图片会留在本机。':
      '还没有合适的片段。过去 24 小时用过的片段会暂时跳过。'))
    pop('旧事管理',box)
    return
  }
  const manual=el('details','manual')
  add(box,hint(real.options.revisit?'已开启旧事回看。合适的片段会由后台挑选，不需要逐篇操作。':'可在「更多」的「日记设置」中允许回看旧片段。'),manual)
  add(manual,el('summary','','手动整理旧片段'),
    hint('只写这次勾选的素材。相似互动可以跨天合成一篇，每一天的原话都能翻看。'))
  const cards=el('div','batch-list'),choices=[]
  for(const group of batch.groups){
    const entry=el('div','batch-card')
    const check=el('input','check')
    check.type='checkbox';check.checked=!!group.recommended
    check.onchange=update
    const names=group.ids.map(id=>label(rows.get(id))).join('  /  ')
    check.setAttribute('aria-label','补写 '+names)
    const desc=el('span','batch-desc')
    desc.append(el('strong','',names),el('small','',sourceName(group.channel)+' · '+group.reason))
    const wrap=add(el('label','batch-choice'),check,desc)
    const view=el('details','batch-detail')
    const show=el('summary','',isWorldChannel(group.channel)?'当时的记录':'原话')
    view.append(show)
    view.addEventListener('toggle',async()=>{
      if(!view.open||view.dataset.loaded)return
      view.dataset.loaded='true'
      const excerpt=el('div','batch-excerpt')
      view.append(excerpt)
      try{
        for(const id of [...group.ids].reverse()){
          const p=await invoke('page',id)
          if(ctx.signal.aborted||!view.isConnected)return
          excerpt.append(el('small','',p.date))
          for(const m of p.messages)excerpt.append(el('p','',(['touch','event','figure'].includes(m.kind)?'':m.role==='pet'?p.petName+'：':'我：')+m.text))
        }
      }catch{excerpt.textContent='未能读取原话，请刷新后再试。'}
    })
    cards.append(add(entry,wrap,view))
    choices.push({check,seal:group.seal})
  }

  const rate=el('select','field')
  rate.setAttribute('aria-label','本批补写上限')
  for(const n of [1,2]){
    const opt=el('option','','每 24 小时最多 '+n+' 次')
    opt.value=String(n);rate.append(opt)
  }
  const picks=()=>choices.filter(c=>c.check.checked).map(c=>c.seal)
  const terms=el('p','hint')
  const ok=button('',()=>run('startBackfill',{approve:true,key:route.key,seals:picks(),rate:Number(rate.value)},
    ctx.offlineDemo?'离线演示已完成，未调用模型。':'补写已开始，写好后会出现在日记本里。'),'primary')
  function update(){
    const total=picks().length
    ok.disabled=total===0
    ok.textContent=(ctx.offlineDemo?'演示补写 ':'确认补写 ')+total+' 篇'
    terms.textContent=ctx.offlineDemo?'离线演示使用虚构样稿，不会访问聊天或调用模型。':
      '使用'+route.label+'，这批最多请求 '+total+' 次。仅发送选中片段的文字、日期和语气提示，可能经过远程服务并消耗额度。不会上传图片或请求配图。'
  }
  add(manual,cards,add(el('label','batch-rate'),el('span','','补写速度'),rate),terms,
    ctx.offlineDemo?null:hint('与其他写作共用 24 小时 2 次上限，当前剩 '+route.remaining+' 次。失败也计次，不自动重试。每次至少间隔 15 分钟，重启后继续。'),errors,
    add(el('div','batch-foot'),button('先不写',()=>dialog.close()),ok))
  update()
  pop('旧事管理',box)
}
