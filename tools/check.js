const one=s=>root.querySelector(s),all=s=>[...root.querySelectorAll(s)]
const assert=(v,msg)=>{if(!v)throw Error(msg)}
const input=(s,v)=>{const f=one(s);f.value=v;f.dispatchEvent(new Event(f.tagName==='SELECT'?'change':'input'))}
const show=(s)=>{const entry=one(s);assert(entry,s);entry.click()}
const tick=async()=>{await Promise.resolve();await Promise.resolve();await Promise.resolve()}
const q=new URLSearchParams(location.search)
try{
  const formats=['photo','letter','chat','ticket','collage','illustration']
  const pen=s=>getComputedStyle(one(s)).fontFamily.includes('FTM Ink')
  const fontSelect='.ftm-header .ftm-typeface'
  const checkWidth=()=>assert(root.scrollWidth<=root.clientWidth+1,'overflow '+innerWidth+' '+root.scrollWidth)
  const inner=one(fontSelect)
  assert(inner?.getAttribute('aria-label')==='手账字体','font switch')
  let storage
  try{storage=localStorage}catch{}
  assert(inner.value===(storage?.getItem('fish-time-museum:reading-face')==='print'?'print':'hand'),'persisted font')
  input(fontSelect,'hand')
  const faces=await document.fonts.load('20px "FTM Ink"','鱼鱼时光馆晞音星咪，。！？')
  await document.fonts.ready
  assert(faces.length===1&&faces[0].status==='loaded','embedded font loaded')
  assert(!pen('.ftm-entry')&&!pen('.ftm-meta')&&!pen('.ftm-artpick')&&!pen(fontSelect),'UI stays in print')
  assert(pen('.ftm-title')&&pen('.ftm-heading')&&pen('.ftm-line')&&pen('.ftm-sign'),'handwriting')
  const initialText=one('.ftm-stage .ftm-story').textContent
  input(fontSelect,'print')
  assert(!pen('.ftm-heading')&&!pen('.ftm-line')&&!pen('.ftm-sign')&&!pen('.fm-art-photo-title'),'print switch')
  assert(one('.ftm-stage .ftm-story').textContent===initialText,'presentation only')
  if(storage)assert(storage.getItem('fish-time-museum:reading-face')==='print','font preference saved')
  checkWidth()
  input(fontSelect,'hand')
  const matchesType=(container)=>{
    const el=one(container+' .ftm-line')
    const style=getComputedStyle(el)
    assert(pen(container+' .ftm-line'),'handwriting in '+container)
    assert(parseFloat(style.lineHeight)>=1.7*parseFloat(style.fontSize),'leading')
    assert(el.scrollWidth<=el.clientWidth+1,'line wrapping '+container)
  }
  assert(all('.ftm-entry').length===6,'sample count')
  const versions=samplePages()
  const checkNoStyles=area=>{
    assert(!area.querySelector('.ftm-writing,.ftm-draft,[name="writingMode"]'),'no style control')
    assert(!/原味手记|轻度润笔|文学手记|手记的写法/.test(area.textContent),'no style label')
  }
  for(const [idx,format] of formats.entries()){
    all('.ftm-entry')[idx].click()
    assert(one('.ftm-stage .fm-art-'+format),format)
    checkNoStyles(root)
    assert(one('.ftm-stage .ftm-copy').textContent===versions[idx].paragraphs.join(''),'single story '+format)
    assert(one('.ftm-stage .ftm-margin-text').textContent===versions[idx].innerVoice,'authored margin '+format)
    assert(one('.ftm-stage .ftm-sign').textContent.includes(versions[idx].petName),'signed by actual pet')
    checkWidth()
    matchesType('.ftm-stage')
    assert(pen('.ftm-stage :is(.fm-art-title,.fm-art-photo-title)'),'memento title '+format)
    show('.ftm-artbutton')
    assert(one('dialog.ftm-gallery[open] .fm-art-'+format),'gallery '+format)
    matchesType('.ftm-gallery')
    checkNoStyles(one('.ftm-gallery'))
    assert(one('.ftm-gallery .ftm-copy').textContent===versions[idx].paragraphs.join(''),'gallery writing')
    assert(one('.ftm-gallery .ftm-margin-text').textContent===versions[idx].innerVoice,'gallery margin '+format)
    assert(one('.ftm-gallery').scrollWidth<=one('.ftm-gallery').clientWidth+1,'gallery wrap '+format)
    one('.ftm-gallery').close()
  }
  input('.ftm-rail input','星咪')
  assert(all('.ftm-entry').length===3,'search by author')
  input('.ftm-rail input','昵称')
  assert(all('.ftm-entry').length===1&&one('.ftm-heading').textContent.includes('老大'),'nickname search')
  input('.ftm-rail input','')
  input('.ftm-rail select','2026-11')
  assert(all('.ftm-entry').length===2,'month')
  input('.ftm-rail select','')
  input('.ftm-rail input','没有这么一篇')
  assert(one('.ftm-empty'),'empty')
  show('.ftm-empty button')
  all('.ftm-entry')[0].click()
  all('.ftm-tools button')[2].click()
  show('.ftm-only');assert(all('.ftm-entry').length===1,'favorite')
  show('.ftm-only')
  all('.ftm-tools button')[3].click()
  assert(one('.ftm-dialog[open] .ftm-user'),'conversation')
  assert(!pen('.ftm-dialog[open] .ftm-user'),'original conversation in print')
  one('.ftm-dialog').close()
  const artId=(target='.ftm-stage')=>one(target+' .ftm-tile')?.dataset.art
  const picker='.ftm-artbook[open]'
  const switchKind=kind=>show(picker+' .ftm-artgroup[data-kind="'+kind+'"]')
  const pick=id=>show(picker+' .ftm-shelf:not([hidden]) [data-art="'+id+'"]')
  const ids=all('.ftm-entry').map(b=>{b.click();return artId()})
  assert(ids.every(Boolean)&&new Set(ids).size===6,'sample preset diversity')
  all('.ftm-entry')[1].click()
  show('.ftm-stage .ftm-artpick')
  assert(all(picker+' .ftm-pick').length===25,'25 choices')
  assert(all(picker+' .ftm-tile-scene').length===9&&all(picker+' .ftm-tile-sticker').length===16,'preset shelves')
  assert(one(picker).scrollWidth<=one(picker).clientWidth+1,'picker horizontal overflow')
  for(const kind of ['sticker','scene']){
    assert(one(picker+' .ftm-artgroup[aria-pressed=true]').dataset.kind===kind,'active '+kind)
    const visible=all(picker+' .ftm-shelf:not([hidden]) .ftm-swatch')
    assert(visible.length===(kind==='scene'?9:16)&&visible.every(s=>s.clientWidth>45&&s.clientHeight>35),'visible '+kind)
    assert(visible.every(s=>getComputedStyle(s.firstChild).backgroundImage.includes('data:image/jpeg;base64')),'embedded art '+kind)
    if(kind==='sticker')switchKind('scene')
  }
  assert(one(picker+' .ftm-primary').disabled,'automatic selection')
  pick('moon')
  assert(artId()==='moon'&&one('.ftm-stage .fm-art-illustration'),'scene on letter')
  all('.ftm-entry')[3].click()
  all('.ftm-entry')[1].click()
  assert(artId()==='moon','page selection survives')
  show('.ftm-stage .ftm-artbutton')
  assert(artId('.ftm-gallery')==='moon','gallery matches')
  show('.ftm-gallery .ftm-artpick')
  assert(one(picker+' [aria-pressed=true] [data-art=moon]'),'selection marked')
  switchKind('sticker')
  pick('journal')
  assert(artId('.ftm-gallery')==='journal'&&artId()==='journal','gallery applied')
  assert(one('.ftm-stage .fm-art-letter'),'letter sticker')
  one('.ftm-gallery').close()
  show('.ftm-stage .ftm-artpick')
  show(picker+' .ftm-primary')
  assert(artId()===ids[1]&&one('.ftm-stage .fm-art-letter'),'automatic layout restored')
  const body=one('.ftm-stage .ftm-line'), heading=one('.ftm-stage .ftm-heading')
  heading.textContent='晞音和星咪的一个有些特别的星期六午后'
  body.textContent='“画好了！”\n'+('鲸鱼日记 ABC2026 · '+ 'longword'.repeat(10)+' ✨。').repeat(3)
  for(const mode of ['hand','print']){
    input(fontSelect,mode)
    checkWidth()
    for (const node of [body,heading])assert(node.scrollWidth<=node.clientWidth+1,'long text '+mode)
  }
  const fixture=samplePages()[0]
  const realFixture={...fixture,source:'local',media:'123',originalRef:'123',imageUrl:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO1j3XwAAAAASUVORK5CYII='}
  const api={options:{enabled:false,nicknames:[],port:8788,sources:[]},petName:'体验鱼',pages:[],
    route:{kind:'coo',label:'Coo 当前模型 · 虚构演示',key:'fixture-key',confirmed:false},canWrite:true,available:{native:true,qq:true,studio:true}}
  const second=document.createElement('main')
  const stop=new AbortController()
  document.body.append(second)
  await demo.panels.museum.mount({root:second,signal:stop.signal,invoke:async(method,args)=>{
    if(method==='configure'){api.options=args[0];api.pages.push({...realFixture});return api}
    if(method==='page')return {...realFixture}
    if(method==='setArt'){
      if(args[0].id!==fixture.id)throw Error('wrong page')
      realFixture.chosenArt=args[0].art
      return {ok:true}
    }
    return api
  }})
  assert(second.querySelector('.ftm-empty'),'empty panel')
  if(storage)assert(second.querySelector('.ftm-typeface').value==='print','second mount remembers preference')
  input(fontSelect,'hand')
  assert(second.querySelector('.ftm-empty .ftm-primary').textContent==='找回过去的回忆','history is the first action')
  assert(getComputedStyle(second.querySelector('.ftm-rail')).display==='none','no empty filters')
  second.querySelector('.ftm-empty .ftm-primary').click()
  const recall=second.querySelector('.ftm-dialog[open] .ftm-recovery')
  assert(recall.querySelector('[name="native"]').checked&&!recall.querySelector('[name="qq"]').checked,'scoped preview defaults')
  recall.querySelector('[data-range="month"]').click()
  assert(!recall.querySelector('[name="month"]').disabled,'month can be selected')
  recall.querySelector('[name="native"]').click()
  assert(recall.querySelector('button[type=submit]').disabled,'no unscoped requests')
  recall.querySelector('[name="studio"]').click()
  assert(recall.querySelector('[name="keyword"]').disabled,'artwork has no keywords')
  recall.querySelector('[name="qq"]').click()
  assert(!recall.querySelector('[name="peer"]').disabled,'review QQ scope')
  assert(recall.closest('dialog').scrollWidth<=recall.closest('dialog').clientWidth+1,'recall dialog width')
  second.querySelector('.ftm-dialog .ftm-bar button').click()
  second.querySelector('.ftm-empty [data-setup]').click()
  assert(second.querySelector('.ftm-dialog[open]'),'settings')
  const field=name=>second.querySelector('.ftm-settings [name="'+name+'"]')
  assert(field('native').checked&&!field('qq').checked&&field('peer').disabled,'QQ optional')
  field('enabled').click()
  field('qq').click()
  assert(!field('peer').disabled,'contact available')
  field('peer').value='123456'
  field('qq').click()
  assert(field('peer').disabled,'contact disabled')
  field('studio').click()
  const settingsForm=second.querySelector('.ftm-settings')
  const writeBox=settingsForm.querySelector('.ftm-writerbox')
  const writeEnabled=field('write')
  const otherModel=writeBox.querySelector('.ftm-independent .ftm-check')
  assert(writeBox.hidden&&!writeEnabled.checked&&otherModel.disabled,'off by default')
  field('native').click()
  assert(writeEnabled.disabled&&!writeEnabled.checked&&field('draw').disabled,'only artwork needs no writing')
  field('native').click()
  assert(!writeEnabled.disabled&&!writeEnabled.checked,'restoring interaction does not reenable paid services')
  writeEnabled.click()
  assert(!writeBox.hidden&&!writeBox.open&&!otherModel.checked,'no extra choice required')
  writeBox.querySelector('summary').click()
  checkNoStyles(second)
  assert(writeBox.open&&!otherModel.disabled,'independent service opt in')
  otherModel.click()
  const modelId=writeBox.querySelector('.ftm-modelinfo input[type=text]')
  assert(!modelId.disabled&&modelId.value==='','empty model')
  modelId.value='example-local'
  assert(second.querySelector('.ftm-dialog').scrollWidth<=second.querySelector('.ftm-dialog').clientWidth+1,'writer form width')
  otherModel.click()
  assert(modelId.disabled&&!otherModel.checked,'independent model opted out')
  second.querySelector('.ftm-settings .ftm-primary').click()
  await tick();await tick()
  assert(second.querySelector('.ftm-flyleaf')&&api.options.enabled,'opening with only excerpts')
  assert(getComputedStyle(second.querySelector('.ftm-rail')).display==='none','no filters on flyleaf')
  second.querySelector('.ftm-preface .ftm-primary').click()
  await new Promise(r=>setTimeout(r,30))
  assert(second.querySelector('.ftm-heading'),'archive after turning flyleaf')
  const live=s=>second.querySelector(s)
  assert(api.options.sources.join(',')==='native,studio'&&!api.options.peer&&api.options.directKey==='fixture-key','source choice without QQ')
  assert(api.options.allowWrite&&!('writingMode' in api.options)&&!api.options.separateWriter&&!api.options.writerModel,'writing save')
  checkNoStyles(second)
  assert(live('.ftm-stage .ftm-asset')&&live('.ftm-serial').textContent.includes('聊天原图'),'original first')
  const reading=live('.ftm-typeface')
  reading.value='hand';reading.dispatchEvent(new Event('change'))
  assert(getComputedStyle(live('.ftm-stage .ftm-line')).fontFamily.includes('FTM Ink'),'local entry font')
  live('.ftm-stage .ftm-artpick').click()
  live('.ftm-artbook [data-art=party]').click()
  await tick();await tick()
  assert(realFixture.chosenArt==='party'&&!live('.ftm-stage .ftm-asset'),'manual override')
  second.querySelectorAll('.ftm-stage .ftm-tools button')[3].click()
  assert(live('.ftm-dialog[open] .ftm-original'),'original still in conversation')
  live('.ftm-dialog').close()
  live('.ftm-stage .ftm-artpick').click()
  live('.ftm-artbook .ftm-primary').click()
  await tick();await tick()
  assert(realFixture.chosenArt===''&&live('.ftm-stage .ftm-asset'),'original restored')
  if(q.has('settings')){
    api.options.nicknames=[]
    api.route.confirmed=true
    const settingsButton=[...second.querySelectorAll('.ftm-header .ftm-btn')].find(el=>el.textContent==='日记设置')
    assert(settingsButton,'settings entry')
    settingsButton.click()
    assert(field('native')?.checked&&field('write')?.checked,'settings restored')
    if(q.has('qq'))field('qq').click()
    if(q.has('lower'))settingsForm.ownerDocument.querySelector('.ftm-dialog[open]').scrollTop=9999
  }else {stop.abort();second.remove()}
  all('.ftm-entry')[Number(q.get('n')||0)].click()
  if(q.has('print'))input(fontSelect,'print')
  if(!q.has('favorite')&&one('.ftm-stage .ftm-tools').textContent.includes('♥ 已珍藏'))all('.ftm-stage .ftm-tools button')[2].click()
  root.dataset.size=innerWidth+'x'+innerHeight
  if(q.has('hall'))show('.ftm-artbutton')
  if(q.has('picker')){
    show((q.has('hall')?'.ftm-gallery':'.ftm-stage')+' .ftm-artpick')
    if(q.has('stickers'))switchKind('sticker')
  }
  document.title='MUSEUM_UI_PASS'
}catch(error){document.title='MUSEUM_UI_FAIL_'+error.message}
if(window!==parent)parent.postMessage(document.title+' · '+innerWidth,'*')
