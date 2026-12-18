// Runs exclusively inside the generated, disconnected demo with its synthetic records.
{
  const $=s=>root.querySelector(s),all=s=>[...root.querySelectorAll(s)]
  const assert=(flag,why)=>{if(!flag)throw Error(why)}
  const click=async s=>{assert($(s),s);$(s).click();await settle()}
  const settle=async()=>{await new Promise(resolve=>setTimeout(resolve,12))}
  const key=selector=>$(selector)?.textContent||''
  const width=()=>{assert(root.scrollWidth<=root.clientWidth+1,'root width '+root.scrollWidth)
    for(const n of all('.ftm-stage,.ftm-spread,.ftm-story,.ftm-margin,.ftm-margin-text,dialog[open],.ftm-batch-card,.ftm-shelves,.ftm-header')){
      if(!n.clientWidth)continue
      assert(n.scrollWidth<=n.clientWidth+2,'overflow '+n.className+' '+n.scrollWidth+'/'+n.clientWidth)
    }
  }
  try{
    await settle()
    const phase=new URLSearchParams(location.search).get('view')
    const noAssignment=()=>{
      assert(!/写这一页|补写|写一页|交给|写好后/.test(key('.ftm-shelves')+key('.ftm-stage')+key('.ftm-status')),'writing prompt in reader')
      assert(!$('.ftm-progress')&&!$('.ftm-one-write'),'jobs in reader')
    }
    const manage=async()=>{
      if(!$('.ftm-more').open)await click('.ftm-more summary')
      await click('.ftm-manage')
    }
    noAssignment()
    if(phase==='cover'){
      assert($('.ftm-flyleaf')&&$('.ftm-keepsake img')&&!$('.ftm-story'),'keepsake cover')
      width()
      throw 'rendered'
    }
    if(phase==='diary'||phase==='hall'){
      if(phase==='hall')await click('.ftm-shelves .ftm-primary')
      width()
      throw 'rendered'
    }
    assert(key('.ftm-heading')==='借我一小块月亮','diary first')
    assert(all('.ftm-entry').length===3,'only journals')
    assert(key('.ftm-stage .ftm-thought .ftm-margin-text').includes('讨一句夸'),'thought on diary page')
    assert($('.ftm-stage .ftm-photo-ready'),'photo loaded')
    width()
    await click('.ftm-entry[data-page=tea]')
    assert(key('.ftm-meta').includes('2026.12.14')&&key('.ftm-meta').includes('记起'),'both dates')
    assert(key('.ftm-thought .ftm-margin-text').length>45,'longer note on a personal talk')
    width()
    if(phase==='tea')throw 'rendered'
    await click('.ftm-entry[data-page=late]')
    assert(key('.ftm-copy').includes('第五次留给你说')&&key('.ftm-thought').includes('第六次'),'tiny memoir')
    assert(!key('.ftm-stage .ftm-artbutton').includes('第五次留给你说'),'avoid duplicate reply across the spread')
    width()
    if(phase==='tiny')throw 'rendered'
    const box=$('.ftm-find input[type=search]')
    box.value='我算过的'
    box.dispatchEvent(new Event('input'))
    await settle()
    assert(all('.ftm-entry').length===1&&key('.ftm-heading')==='第五个晚安','discover by inner voice')
    box.value=''
    box.dispatchEvent(new Event('input'))
    await settle()
    await click('.ftm-entry[data-page=portrait]')
    const img=$('.ftm-asset')
    assert(img.complete&&img.naturalWidth>0,'preview decoded')
    for(const [w,h,mode] of [[320,480,'portrait'],[640,380,'landscape'],[450,450,'square']]){
      const tmp=document.createElement('canvas')
      tmp.width=w;tmp.height=h
      const complete=new Promise((resolve,reject)=>{img.addEventListener('load',resolve,{once:true});img.addEventListener('error',()=>reject(Error('fixture load')),{once:true})})
      img.src=tmp.toDataURL()
      await complete
      await settle()
      const area=$('.ftm-stage .ftm-photo-ready')
      assert(area?.classList.contains('ftm-photo-'+mode),mode+' ready')
      const b=img.getBoundingClientRect()
      assert(b.width>80&&b.height>60,mode+' is visible')
      if(phase==='portrait'&&mode==='portrait')throw 'rendered'
      if(mode==='portrait'&&innerWidth>950)assert(b.height>280,'portrait height '+b.height)
      assert(b.width<area.clientWidth*1.05,mode+' contained')
      width()
    }
    await click('.ftm-shelves .ftm-primary')
    assert($('dialog.ftm-gallery[open]'),'diary exhibit')
    assert(key('.ftm-gallery .ftm-thought .ftm-margin-text').includes('讨一句夸'),'same thought in gallery')
    width()
    await click('.ftm-gallery .ftm-bar button')
    await click('.ftm-shelf-tab:nth-child(2)')
    assert(key('.ftm-stage .ftm-quote .ftm-margin-text')==='就两下呀？','exact quote')
    assert(!key('.ftm-stage .ftm-copy').includes('就两下呀？'),'no duplicate in transcript preview')
    assert(!$('.ftm-stage .ftm-thought'),'local excerpt not a thought')
    width()
    if(phase==='materials')throw 'rendered'
    await click('.ftm-entry[data-page=studio]')
    assert(!$('.ftm-stage .ftm-margin'),'artwork-only stays silent')
    await click('.ftm-entry[data-page=native]')
    assert(all('.ftm-entry').length===4,'four snippets')
    assert(!key('.ftm-shelves').includes('展厅'),'gallery excludes materials')
    assert(!$('.ftm-stage .ftm-sign'),'no diary signature on raw materials')
    assert(!$('.ftm-stage .fm-art-photo-title'),'no redundant title')
    await click('.ftm-stage .ftm-artbutton')
    assert($('.ftm-dialog[open]')&&!$('.ftm-gallery[open]'),'evidence only')
    await click('.ftm-dialog .ftm-bar button')
    noAssignment()
    assert(demoActions.every(method=>['list','page'].includes(method)),'reading only')
    await click('.ftm-more summary')
    await click('.ftm-more-body button')
    const setting=name=>$('.ftm-settings input[name="'+name+'"]')
    assert(!setting('revisit').checked&&setting('revisit').disabled,'requires model consent')
    setting('write').click()
    assert(!setting('revisit').disabled&&!setting('revisit').checked,'no inherited permission')
    setting('revisit').click()
    if(phase==='settings'){width();throw 'rendered'}
    await click('.ftm-settings .ftm-primary')
    assert(state.options.revisit&&!state.options.enabled,'separate from scanning')
    assert(!demoActions.some(m=>['startBackfill','writeHistory','collect'].includes(m)),'no writes on settings')
    await manage()
    assert(!$('.ftm-manual').open,'advanced mode collapsed')
    await click('.ftm-manual summary')
    if(phase==='batch')throw 'rendered'
    assert(all('.ftm-batch-choice').length===2,'two available groups')
    assert(all('.ftm-batch-choice input:checked').length===2,'selection')
    await click('.ftm-batch-detail summary')
    assert(all('.ftm-batch-detail[open] .ftm-batch-excerpt small').length===2,'two days shown')
    width()
    for(const check of all('.ftm-batch-choice input'))check.click()
    assert($('.ftm-batch-foot .ftm-primary').disabled,'no empty confirmation')
    await click('.ftm-batch-choice input')
    await click('.ftm-batch-foot .ftm-primary')
    assert(pages.filter(p=>p.source==='pet').length===4,'one group one page')
    noAssignment()
    await click('.ftm-shelf-tab')
    await click('.ftm-entry[data-page=native]')
    assert(all('.ftm-stage .ftm-thought').length===2,'one dated thought per remembered day')
    if(phase==='woven')throw 'rendered'
    assert(key('.ftm-heading')==='呆毛的立场变了','woven diary')
    assert(key('.ftm-provenance').includes('跨 2 天合写'),'dated manuscript')
    await click('.ftm-tools button:nth-of-type(4)')
    assert(all('.ftm-scene-day').length===2,'two original dates')
    width()
    await click('.ftm-dialog .ftm-bar button')
    await click('.ftm-shelf-tab:nth-child(2)')
    await click('.ftm-entry[data-page=qq]')
    noAssignment()
    assert(!$('.ftm-stage .ftm-tools .ftm-primary'),'no immediate write action')
    const n=demoActions.length
    await click('.ftm-stage .ftm-tools button:nth-of-type(3)')
    assert(demoActions.slice(n).every(op=>['favorite','page'].includes(op)),'pin does not request story')
    width()
    await manage()
    if(!$('.ftm-batchlog').open)await click('.ftm-batchlog summary')
    await click('.ftm-batchlog .ftm-jump')
    assert(key('.ftm-heading')==='呆毛的立场变了','batch links to manuscript')
    // In-flight cases use only this demo's local state.
    const older=pages.find(p=>p.id==='again')
    const other=pages.find(p=>p.id==='studio')
    state.batch={jobs:[{state:'written',ids:['native',older.id]},{state:'waiting',ids:[other.id]}],active:true,changed:true,groups:[]}
    await click('.ftm-shelf-tab:nth-child(2)')
    noAssignment()
    await manage()
    assert(key('.ftm-batch').includes('暂停'),'paused queue switch')
    width()
    await click('.ftm-dialog .ftm-bar button')
    // A new page may remember an earlier month. Loading it must not ask for prose.
    const p=pages.find(p=>p.id==='tea')
    p.writtenOn='2027-01-01'
    const mark=demoActions.length
    await click('.ftm-shelf-tab')
    const months=$('.ftm-find select')
    assert([...months.options].some(o=>o.value==='2027-01'),'writing month visible')
    for(const value of ['2027-01','2026-12']){
      months.value=value
      months.dispatchEvent(new Event('change'))
      await settle()
      await click('.ftm-entry[data-page=tea]')
      assert(key('.ftm-meta').includes('2027.01.01')&&key('.ftm-meta').includes('2026.12.13'),'both months find the same page')
    }
    assert(demoActions.slice(mark).every(method=>method==='page'||method==='list'),'search never writes')
    width()
    document.title='JOURNAL_PASS'
  }catch(e){document.title=e==='rendered'?'JOURNAL_RENDER':'JOURNAL_FAIL '+String(e.message).slice(0,145)}
  if(window!==parent)parent.postMessage(document.title+' · '+innerWidth,'*')
}
