// Appended to the fictional world reader only by --qa.
{
 const $=s=>root.querySelector(s),all=s=>[...root.querySelectorAll(s)]
 const assert=(pass,msg)=>{if(!pass)throw Error(msg)}
 const wait=async()=>{await new Promise(done=>setTimeout(done,28))}
 async function click(s){
  const n=typeof s==='string'?$(s):s
  assert(n&&!n.disabled,'missing control '+String(s))
  n.click();await wait()
 }
 const named=(s,id)=>$(s+' input[name="'+id+'"]')
 const visible=()=> {
  for(const n of [root,...all('.ftm-worlds,.ftm-world-card,.ftm-world-only,.ftm-world-info,.ftm-pick-source,.ftm-story,.ftm-recovery,.ftm-bundle,.ftm-stage,.ftm-recall-grid,dialog[open]')]){
    if(n.clientWidth>0)assert(n.scrollWidth<=n.clientWidth+3,'width '+n.className+' '+n.clientWidth+'/'+n.scrollWidth)
  }
 }
 const preview=new URLSearchParams(location.search).get('view')
 const more=async i=>{
  if(!$('.ftm-more').open)await click('.ftm-more summary')
  await click(all('.ftm-more-body button')[i])
 }
 const section='.ftm-settings'
 try{
   await wait()
   assert(all('.ftm-entry').length===3,'fictional world stories')
   assert($('.ftm-heading').textContent==='过桥费'&&$('.ftm-stage .ftm-thought'),'first page')
   assert(!$('.ftm-stage').textContent.includes('那时她说'),'not a quote')
   visible()
   if(preview==='first')throw 'render'
   await click('.ftm-entry[data-page=mint]')
   assert($('.ftm-stage .ftm-margin-text').textContent.includes('单独留一页'),'diary')
   await more(0)
   if(!$('.ftm-worlds').open)await click('.ftm-world-summary')
   assert(all('.ftm-world-card').length===5,'discovery')
   const memo=$('.ftm-world-other textarea')
   assert(memo.readOnly&&memo.value.includes('museum.moment'),'author handoff')
   await click(memo.parentElement.querySelector('summary'))
   memo.focus()
   assert(memo.selectionEnd===memo.value.length&&memo.selectionStart===0,'selectable instructions')
   assert(JSON.parse(memo.value.split('\n').at(-1)).moments[0].status==='happened','copyable contract')
   visible()
   await click(memo.parentElement.querySelector('summary'))
   assert(!named(section,'life:numen').checked&&!named(section,'write:life:numen').checked,'no automatic selection')
   await click(named(section,'life:numen'))
   assert(!named(section,'write:life:numen').disabled,'permission')
   await click(named(section,'write:life:numen'))
   if(!named(section,'write').checked)await click(named(section,'write'))
   assert(!named(section,'revisit').disabled,'revisit needs a willing source')
   assert(!named(section,'enabled').checked,'separate automatic toggle')
   await click('.ftm-worlds button')
   assert(all('.ftm-world-card').length===6&&!named(section,'ext:bookshop').checked,'unfamiliar world')
   assert(named(section,'life:numen').checked&&named(section,'write:life:numen').checked,'preserve edits')
   visible()
   if(preview==='prefs'){$('.ftm-worlds').scrollIntoView({block:'center'});await wait();throw 'render'}
   await click(named(section,'life:numen'))
   assert(!named(section,'write:life:numen').checked,'remove permission')
   await click(named(section,'life:numen'))
   await click('.ftm-settings .ftm-primary')
   assert(state.options.sources.includes('life:numen')&&!state.options.worldWriting.length,'local only setting')
   await more(1)
   const recovery='.ftm-recovery'
   await click('.ftm-world-only button')
   assert(named(recovery,'life:numen').checked&&!named(recovery,'qq').checked&&!named(recovery,'native').checked,'world scope')
   for(const c of all('.ftm-pick-source input'))if((c.name.startsWith('life:')||c.name.startsWith('feed:'))&&!c.checked)await click(c)
   assert(!named(recovery,'keyword').disabled,'world keywords')
   visible()
   if(preview==='pick')throw 'render'
   await click('.ftm-restore-form .ftm-primary')
   assert(all('.ftm-recall-card').length===5,'five world records')
   assert(!$('.ftm-recall-grid').textContent.includes('晞音：'),'no fake speaker')
   visible()
   if(preview==='cards')throw 'render'
   await click('.ftm-recovered .ftm-primary')
   assert(state.pages.filter(p=>p.source==='local').length===3,'three saved')
   assert(!state.batch.groups.length,'no writing after review')
   assert(!demoActions.some(m=>['writeHistory','startBackfill','collect'].includes(m)),'no side effects')
   visible()
   document.title='WORLDS_PASS'
 }catch(e){document.title=e==='render'?'WORLDS_RENDER':'WORLDS_FAIL '+String(e.message).slice(0,145)}
 if(window!==parent)parent.postMessage(document.title+' · '+innerWidth,'*')
}
