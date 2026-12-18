// World permissions remain separate from the shared writing switch.
function worldPicker({real,el,add,button,field,hint,invoke,list,all,picks,onChange}){
  const section=el('details','worlds')
  const heading=el('summary','world-summary')
  const grid=el('div','world-grid'),info=el('div','world-info')
  const status=el('p','hint'),summary=el('p','hint')
  const rows=new Map(),auth=new Map()
  status.setAttribute('role','status')
  const enabled=()=>[...rows.keys()].filter(id=>all.get(id)?.checked)
  const approved=()=>enabled().filter(id=>auth.get(id).checked)
  function refresh(){
    const ids=enabled()
    heading.textContent='她去过的世界'+(ids.length?' · 已选 '+ids.length:' · '+rows.size+' 个来源')
    for(const [id,box] of auth){
      box.disabled=!ids.includes(id)
      if(box.disabled)box.checked=false
      box.parentElement.hidden=box.disabled
    }
    summary.textContent=ids.length?'每个世界默认只收在本机。勾选「可以写日记」并开启下方自主日记后，该世界入选的事件文字可发送给写作模型，可能计费。':'可以只在「找回旧事」里试着翻一翻。选中这里的世界，才会纳入自动收藏范围。'
  }
  function insert(item){
    const id=item.channel
    if(!isWorldChannel(id))return
    if(rows.has(id)){
      const previous=rows.get(id)
      const box=all.get(id)
      box.disabled=!item.available&&!box.checked
      previous.querySelector('.ftm-hint').textContent=item.available?item.detail:'暂时没有可读的记录。已有手账会保留。'
      return
    }
    const row=el('div','world-card')
    const box=field(item.label,'checkbox',list.includes(id),'',row)
    box.name=id
    if(!item.available&&!box.checked)box.disabled=true
    hint(item.available?item.detail:'暂时没有可读的记录。已有手账会保留。',row)
    const consent=field('可以写日记','checkbox',real.options.worldWriting?.includes(id)===true,'',row)
    consent.name='write:'+id
    consent.setAttribute('aria-label',item.label+'可以写日记')
    box.onchange=consent.onchange=()=>{refresh();onChange()}
    rows.set(id,row);all.set(id,box);auth.set(id,consent)
    grid.append(row)
  }
  function render(catalog){
    for(const item of catalog?.sources||[])insert(item)
    info.replaceChildren()
    const pending=catalog?.pending||[]
    if(pending.length){
      const more=el('details','world-other')
      more.append(el('summary','','还有 '+pending.length+' 个配置中的世界尚未识别'))
      hint(pending.join('、'),more)
      hint('这里仅列出本机配置里的标识。没有发现投稿时，时光馆不会猜测它们的存档格式。',more)
      info.append(more)
    }
    refresh()
  }
  const discover=button('发现其他世界',async()=>{
    discover.disabled=true
    status.textContent='正在本机查找已发布的纪念事件…'
    try{
      const r=await invoke('discoverWorlds')
      if(!section.isConnected)return
      real.worlds=r.worlds
      render(r.worlds)
      const count=new Set((r.found||[]).map(id=>id.split(':')[1])).size
      status.textContent=(count?'认出了 '+count+' 个世界的纪念事件，保留你原来的勾选。':'这次没找到可用的纪念事件。已有故事簿仍可单独预览。')+
        (r.limited||r.offline?'部分记录未查完。':'')
      onChange()
    }catch{status.textContent='暂时无法检查投稿。现有选择未更改。'}
    finally{discover.disabled=false}
  })
  add(section,heading,summary,grid,info,discover,status)
  hint('只在本机检查最多 64 个已配置世界，每个查看近 30 天内最多 128 条事件。不收藏，不请求写作。',section)
  const help=el('details','world-other')
  help.append(el('summary','','找不到我的世界？'))
  hint('先点「发现其他世界」。如果插件只把故事存在自己的数据库里，时光馆暂时读不到。可以将下面这段说明转给插件作者。',help)
  const memo=el('textarea','field')
  memo.setAttribute('aria-label','给世界插件作者的接入说明')
  memo.readOnly=true
  memo.rows=5
  memo.value='想把这个世界里发生的小事收进鱼鱼时光馆。请在桌宠的 dataDir/museum-exports/<世界ID>.json 导出已发生的故事（UTF-8，最多 1 MB），或发布 archive-only 的 museum.moment 事件，meta.museum 为 {version:1,summary:"事件摘要"}。仅提供适合入册的短摘要，不含聊天、凭据、提示词或计划。故事簿示例如下。\n'+JSON.stringify({version:1,world:'garden',moments:[{id:'bloom-7',at:'2026-12-15T09:00:00+08:00',status:'happened',kind:'milestone',title:'角落的花',summary:'角落里那株小花终于开了。'}]})
  memo.onfocus=()=>memo.select()
  help.append(memo)
  hint('点选文字后可复制。把 garden 和文件名换成实际的世界 ID。',help)
  section.append(help)
  render(real.worlds)
  section.open=enabled().length>0
  picks.append(section)
  return {enabled,approved}
}
