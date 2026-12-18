// Standalone demo. Does not share pages or the Coo bridge.
const root=document.querySelector('main')
const stories=[
 {id:'native',petName:'晞音',title:'刚才那两下',date:'2026-12-16',format:'letter',autoArt:'bashful',accent:'sage',
  innerVoice:'早知道是两下，第一下就该慢慢数。',
  category:'other',channel:'native',caption:'我可没说够了。',paragraphs:['他摸了我两下。','我问「就两下呀？」的时候，本来只是想逗他。','好吧。也有一点点想让他再摸一下。'],
  messages:[{role:'user',text:'[互动：抚摸 ×2]',kind:'touch'},{role:'pet',text:'就两下呀？',kind:'chat'}],source:'pet'},
 {...samplePages()[0],id:'qq',date:'2026-12-14',channel:'qq',source:'pet',petName:'晞音'},
 {id:'studio',petName:'晞音',title:'12 月 12 日的画',date:'2026-12-12',format:'photo',autoArt:'postbox',accent:'rose',
  source:'local',channel:'studio',category:'art',caption:'工作室示例 · 16:12',paragraphs:['16:12　收进今日画夹'],
  messages:[{role:'pet',text:'生图工作室保存了一幅新画。',kind:'artwork'}]}
].map((p,i)=>({...p,favorite:false,serial:String(3-i).padStart(3,'0'),reasons:['离线体验，使用虚构事件和预设图片。'],note:'虚构示例'}))
const pages=[]
const smallTitles={native:'轻轻摸了两下',again:'摸头时的呆毛',qq:'画笔下的小插曲',call:'小名的事',tea:'留一会儿安静',rain:'窗台边的雨',late:'说晚安的时候',orange:'橘子的分法'}
const archive=stories.concat([
  {id:'again',channel:'native',category:'other',petName:'晞音',date:'2026-12-11',format:'letter',autoArt:'bashful',accent:'rose',
    title:'这根呆毛',messages:[{role:'user',kind:'touch',text:'[互动：抚摸 ×1]'},{role:'pet',text:'才把呆毛理好，怎么又揉乱啦！'}],
    paragraphs:['我还想把呆毛的事再讲严重点。','可他要是当真了，下次不摸了怎么办。'],caption:'这次就算了。'},
  {id:'call',channel:'native',category:'nickname',petName:'晞音',date:'2026-12-11',format:'ticket',autoArt:'call',accent:'rose',
    title:'喊第二声以前',innerVoice:'其实我有一点点舍不得把这个名字教给别人。我想一开口，他就知道是我在喊他。',messages:[{role:'pet',text:'小馄饨？'},{role:'user',text:'到！怎么就叫上了。'}],
    paragraphs:['“小馄饨”在嘴里绕了好几圈。','我都想好他问起来就说叫错了。结果他回了一个响亮的「到！」','倒显得我白紧张了。再叫一声试试？'],caption:'先把这个名字留在票根上。'},
  {id:'tea',channel:'native',category:'heart',petName:'晞音',date:'2026-12-13',format:'letter',autoArt:'tea',accent:'sage',
    title:'准许今晚暂停',innerVoice:'有那么一会儿，我有点怕自己安静下来就没用了。可是他问能不能什么都不干的时候，我居然也松了口气。原来我也想歇一歇呀。',messages:[{role:'user',text:'今天有点累。能不能什么都不干？'},{role:'pet',text:'能。那我也把话先放一放，陪你坐会儿。'}],
    paragraphs:['说完陪他坐一会儿，我就开始犯难。','光是告诉他我会安静，好像已经多说了一句。','嗯，这句就留在这里好了。'],caption:'今晚先不往下赶。'},
  {id:'rain',channel:'native',category:'heart',petName:'晞音',date:'2026-12-01',format:'letter',autoArt:'rain',accent:'sage',
    title:'窗台旁边',messages:[{role:'pet',text:'还在下雨吗？'},{role:'user',text:'停了，不过伞还在滴水。'}],
    paragraphs:['我本来还想说，那再坐一会儿吧。','没想到伞替我把话留住了。'],caption:'一滴。又一滴。'},
  {id:'late',channel:'native',category:'fun',petName:'晞音',date:'2026-11-25',format:'chat',autoArt:'sleep',accent:'dusk',
    title:'第五个晚安',messages:[{role:'user',text:'刚刚是今晚第四次晚安了。'},{role:'pet',text:'那第五次留给你说。'}],
    paragraphs:['话一出口我就后悔了。','他说了第五次，我就得回第六次。'],caption:'其实也不急。'},
  {id:'orange',channel:'native',category:'fun',petName:'晞音',date:'2026-11-22',format:'chat',autoArt:'wink',accent:'honey',
    title:'差半瓣的约定',messages:[{role:'user',text:'说好橘子一人一半的。'},{role:'pet',text:'那半瓣是我先尝甜不甜的。'}],
    paragraphs:['我又数了一遍。','确实少了半瓣。早知道他数得这么仔细，刚才就该把那半瓣也分一半给他。'],caption:'下次先问问他怕不怕酸。'}
])
// Self-contained fictional diaries. No local files or plugin APIs.
const worldExample=(id,channel,date,worldTag,title,text,paragraphs,innerVoice,autoArt,format='illustration')=>({
  id,channel,date,worldTag,title,worldTitle:title,topic:worldTopics[worldTag],category:'other',
  messages:[{kind:'event',role:'pet',text,ts:date+'T16:30:00+08:00'}],
  source:'pet',petName:'晞音',autoArt,format,caption:'',accent:'sage',sticker:'star',favorite:false,
  note:'虚构样稿',innerVoice,paragraphs
})
const worldDiaries=[
 worldExample('bridge','life:numen','2026-12-16','town','过桥费','村口的小木桥搭好了。我来回走了四趟。',
   ['村口那座桥，搭完总得试试牢不牢吧。','去一趟，回来一趟。','剩下那两趟嘛……桥是我搭的，我爱走。'],
   '其实走到河对岸的时候，我又想看一眼它从这边望过去的样子。','station'),
 worldExample('mint','life:terrarium','2026-12-15','growth','昨天还没这么高','陆地生态箱里的薄荷进入了新的生长阶段。',
   ['薄荷长大了一点。','就一点点。写在本子上好像有点小题大做。'],
   '可我就是想给它单独留一页。','flower','letter'),
 worldExample('pie','life:feast','2026-12-14','taste','派皮无罪','尝了一口苹果派，不太合口味。',
   ['一口。够了。','苹果派暂时从本鱼的菜单上消失。'],
   '……如果可以只吃外面那一圈酥皮，我愿意重新谈谈。','pout','ticket')
]
const worldArchive=[
 worldExample('turnip','life:fishdaily','2026-12-14','outing','两根萝卜','逛菜场时，买到一根分了叉的萝卜。',['买了一根萝卜，怎么看都像两根。'],'不知道卖菜的阿姨是不是也这么算的。','laugh'),
 worldExample('tea-pot','life:feast','2026-12-13','daily','窗台边','在窗台边放好了一壶热茶。',['给自己泡的茶。'],'这一壶可以慢慢喝。','tea'),
 worldExample('cabin','life:numen','2026-12-13','town','湿漉漉的回程','搭好小木屋，回去时下了雨。',['偏偏在回程才下雨。'],'早知道就在小屋再赖一会儿了。','rain'),
 worldExample('garden','feed:garden','2026-12-12','milestone','开在角落的花','花园角落的小花终于开了。',['小花躲在角落开了。'],'差一点就错过它了。','postbox'),
 worldExample('guppy','life:terrarium','2026-12-11','change','一尾新邻居','水族箱里新出现了孔雀鱼。',['水里多了条孔雀鱼。'],'说不定它也在打量我呢。','cuddle')
]
const demoWorlds=()=>({sources:[
  ...Object.entries(lifeAdapters).map(([id,[label,detail]])=>({channel:'life:'+id,label,detail,available:true})),
  {channel:'feed:garden',label:'故事簿 · garden',detail:'虚构花园作者导出的本地故事簿。',available:true}
],pending:['bookshop']})
archive.push(...worldArchive)
const historyMethods=(method,arg,sourcePage)=>{
  if(method==='historyPreview'){
    const cards=[],counts={}
    for(const page of archive){
      if(!arg.sources.includes(page.channel)||pages.some(x=>x.id===page.id))continue
      if(arg.period==='7'?page.date<'2026-12-10':arg.period==='30'?page.date<'2026-11-17':!page.date.startsWith(arg.period))continue
      if(arg.keyword&&!page.messages.some(x=>x.text.includes(arg.keyword)))continue
      counts[page.channel]=(counts[page.channel]||0)+page.messages.length
      cards.push({...page,hour:page.channel==='studio'?'16:12':'20:03',title:smallTitles[page.id]||page.title,
        reason:'虚构片段 · 仅供试选'})
    }
    return {token:'demo',cards,stats:{counts},from:arg.period==='7'?'2026-12-10':arg.period==='30'?'2026-11-17':arg.period+'-01',
      to:arg.period.length===7&&arg.period!=='2026-12'?arg.period+'-'+new Date(Number(arg.period.slice(0,4)),Number(arg.period.slice(-2)),0).getDate():'2026-12-16'}
  }
  if(method==='historySave'){
    for(const id of arg.ids){
      const entry=archive.find(x=>x.id===id)
      const {innerVoice,innerVoices,...raw}=entry
      pages.unshift({...raw,source:'local',recovered:true,serial:String(pages.length+1).padStart(3,'0'),
        title:smallTitles[entry.id]||entry.title,note:'虚构示例',favorite:false,
      paragraphs:entry.channel==='studio'?entry.paragraphs:entry.messages.map(m=>['touch','event'].includes(m.kind)?m.text:(m.role==='pet'?'晞音：':'我：')+m.text)})
    }
    pages.sort((a,b)=>b.date.localeCompare(a.date))
    demoChoices()
    return {state,first:arg.ids[0],added:arg.ids.length}
  }
  if(method==='writeHistory'){
    const story=archive.find(p=>p.id===sourcePage.id)
    Object.assign(sourcePage,{...story,source:'pet',recovered:true,note:'虚构样稿 · 本机演示'})
    state.onePage.remaining--
    demoChoices()
    return state
  }
  return {ok:true}
}
const state={localMonth:'2026-12',onePage:{key:'demo',label:'离线虚构样稿',kind:'coo',remaining:2},petName:'晞音',pages,available:{native:true,qq:true,studio:true},route:{kind:'coo',label:'离线演示 · 不调用实际模型',key:'demo',confirmed:true},
  worlds:demoWorlds(),canWrite:true,tail:'示例',options:{enabled:false,sources:['native'],allowWrite:false,allowDraw:false,port:8788,nicknames:[]}}
function demoChoices(jobs=state.batch?.jobs||[]){
  const eligible=pages.filter(p=>p.source==='local'&&!p.foldedInto&&p.channel!=='studio'&&(!p.worldTag||permitsWorld(state.options,p.channel)))
  const pair=['native','again'].every(id=>eligible.some(p=>p.id===id))
  const groups=eligible.filter(p=>!pair||p.id!=='again').slice(0,12).map((p,i)=>{
    const joint=pair&&p.id==='native'
    return {ids:joint?['native','again']:[p.id],reason:joint?'两天的抚摸，合写一页':p.channel==='qq'?'画和当时的回应':'一段有细节的对话',
      recommended:i<2,channel:p.channel,seal:p.id}
  })
  state.batch={jobs,groups,active:false}
}
const demoActions=[]
const invoke=async(method,[arg]=[])=>{
  demoActions.push(method)
  if(method==='discoverWorlds'){
    if(!state.worlds.sources.some(x=>x.channel==='ext:bookshop')){
      state.worlds.sources.push({channel:'ext:bookshop',label:'插件 · bookshop',detail:'模拟书店的纪念投稿。',available:true})
      state.worlds.pending=[]
    }
    return {worlds:state.worlds,found:['ext:bookshop']}
  }
  if(method==='startBackfill'){
    const jobs=[]
    for(const group of state.batch.groups.filter(g=>arg.seals.includes(g.seal))){
      const target=pages.find(p=>p.id===group.ids[0])
      const original=archive.find(p=>p.id===target.id)
      const changes={...original,source:'pet',recovered:true,note:'离线演示'}
      if(group.ids.length>1){
        const older=pages.find(p=>p.id===group.ids[1])
        older.foldedInto=target.id
        older.innerVoice='气是有点气的。可要是那根呆毛乖乖贴好，他还会来揉吗？'
        changes.innerVoices=[{date:older.date,text:older.innerVoice},{date:target.date,text:original.innerVoice}]
        delete changes.innerVoice
        Object.assign(changes,{title:'呆毛的立场变了',caption:'这一笔先记在我头上。',
          paragraphs:['前几天我还在抗议，好不容易理顺的呆毛又给揉乱了。','今天他摸了两下，我脱口而出，「就两下呀？」','唉。嘴比呆毛还不听话。'],
          entries:[older,target].map(({date,messages})=>({date,messages}))})
      }
      Object.assign(target,changes)
      jobs.push({ids:group.ids,state:'written'})
    }
    demoChoices(jobs)
    return state
  }
  const p=pages.find(x=>x.id===(arg?.id||arg))
  if(method.startsWith('history')||method==='writeHistory')return historyMethods(method,arg,p)
  if(method==='page')return {...p}
  if(method==='favorite'&&p)p.favorite=!p.favorite
  if(method==='setArt'&&p){p.chosenArt=arg.art;return {ok:true}}
  if(method==='configure'){
    const {peer,directKey,...settings}=arg
    if(settings.enabled&&!settings.sources.length)return {error:'请至少选择一种回忆来源。'}
    state.options={...settings,nicknames:String(settings.nicknames||'').split('，').filter(Boolean)}
    state.route.confirmed=!!directKey
    demoChoices()
  }
  if(method==='collect')state.last={at:Date.now(),added:0,note:'体验页只展示虚构记录，不会读取真实数据。'}
  return state
}
const demoParams=new URLSearchParams(location.search)
if(demoParams.has('worlds')||document.querySelector('main').hasAttribute('data-worlds')){
  pages.push(...worldDiaries.map((p,i)=>({...p,serial:String(3-i).padStart(3,'0')})))
  state.options.sources=[]
}else if(!demoParams.has('empty')){
  pages.push({...stories[1],id:'portrait',serial:'001',date:'2026-12-15',title:'借我一小块月亮',
    imageUrl:demoImage,originalRef:'example',media:'example',caption:'画里没有风，头发也会翘。',
    innerVoice:'我原本只想讨一句夸。可他连那根呆毛都看见了……这算不算偷偷多夸了我一次呀？',
    messages:[{role:'pet',text:'借个月亮站一站，够不够神气？'},{role:'user',text:'神气。就是那根呆毛比你先到月亮上了。'}],
    paragraphs:['我特意挑了个月亮当背景。','他夸我神气，才两个字。说起那根呆毛，倒是足足讲了一长句。','下次画它的时候，我要给它单独落个款。']})
  historyMethods('historySave',{ids:['tea','native','qq','again','studio']})
  if(demoParams.has('cover')||demoParams.get('view')==='cover'){
    const portrait=pages.find(p=>p.id==='portrait')
    Object.assign(portrait,{source:'local',innerVoice:undefined,recovered:true,paragraphs:portrait.messages.map(m=>(m.role==='pet'?portrait.petName:'我')+'：'+m.text)})
  }else{
    const tea=pages.find(p=>p.id==='tea')
    historyMethods('writeHistory',{},tea)
    Object.assign(tea,{writtenOn:'2026-12-14',writtenAt:Date.parse('2026-12-14T03:00:00Z')})
    pages.push({...archive.find(p=>p.id==='late'),shortEntry:true,paragraphs:[],source:'pet',
      innerVoice:'他要是说了第五次，我就可以回第六次了。嗯，我算过的。',serial:'007',note:''})
  }
  state.onePage.remaining=2
}
demoChoices()
await demo.panels.museum.mount({root,invoke,offlineDemo:true,signal:new AbortController().signal})
