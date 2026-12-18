import {hash} from './source.mjs'
import {canDraft,foldIndex,sealPages,propose} from './curation.mjs'

const DAY=86400000, STEP=15*60000
const scope=m=>hash(JSON.stringify([m.pet,m.cfg.peer]))
const MAX=12
const validId=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v)
const pending=e=>e.state==='waiting'||e.state==='writing'
const active=p=>!!p?.jobs.some(pending)
const valid=p=>p?.v===1&&[1,2].includes(p.rate)&&validId(p.scope)&&validId(p.key)
  &&Array.isArray(p.jobs)&&p.jobs.length>0&&p.jobs.length<=MAX
  &&p.jobs.every(e=>validId(e?.seal)&&Array.isArray(e.ids)&&e.ids.length>=1&&e.ids.length<=3
    &&e.ids.every(validId)&&['waiting','writing','written','skipped','cancelled','interrupted'].includes(e.state)
    &&(e.at==null||Number.isFinite(e.at)))
  &&Number.isFinite(p.started)

export class Backfill {
  constructor(m,read,save){
    this.m=m
    this.read=read
    this.save=save
    this.running=false
    this.fault=false
    this.plan=null
    let prev
    try{prev=read()}catch{this.fault=true;return}
    if(prev==null)return
    if(!valid(prev)){this.fault=true;return}
    // A restart must never repeat a request of uncertain outcome.
    const interrupted=prev.jobs.filter(e=>e.state==='writing')
    for(const row of interrupted)row.state='interrupted'
    this.plan=prev
    try{
      if(prev.scope!==scope(m)){this.cancel();return}
      if(interrupted.length)this.commit()
    }catch{this.fault=true}
  }
  commit(){
    try{this.save(this.plan)}catch(error){this.fault=true;throw error}
  }
  // Retry only after storage is readable and writable. Never replace a corrupt
  // file, or resume requests from a plan whose last durable state is uncertain.
  recover(){
    if(!this.fault)return true
    if(this.running)return false
    try{
      const stored=this.read()
      if(stored!=null&&!valid(stored))return false
      const previous=stored??this.plan
      const plan=previous?{...previous,jobs:previous.jobs.map(job=>({...job,ids:job.ids.slice(),
        state:job.state==='writing'?'interrupted':job.state==='waiting'?'cancelled':job.state}))}:null
      this.stop()
      this.save(plan)
      this.plan=plan
      this.fault=false
      return true
    }catch{return false}
  }
  schedule(){
    clearTimeout(this.alarm)
    this.alarm=setTimeout(()=>this.run().catch(()=>{this.fault=true}),1200)
    this.alarm.unref?.()
  }
  stop(){
    clearTimeout(this.alarm)
    this.abort?.abort()
  }
  cancel(){
    this.stop()
    if(this.fault){
      this.recover()
      return
    }
    if(this.plan){
      for(const job of this.plan.jobs){
        if(job.state==='writing')job.state='interrupted'
        if(job.state==='waiting')job.state='cancelled'
      }
      this.commit()
    }
  }
  holds(id){
    return this.plan?.jobs.some(e=>pending(e)&&e.ids.includes(id))||false
  }
  next(){
    const {m,plan}=this,now=m.clock()
    const times=[...new Set([...(m.book.backfilled||[]),...plan.jobs.filter(e=>Number.isFinite(e.at)).map(e=>e.at)])].sort((a,b)=>b-a)
    const all=[...m.book.writing].sort((a,b)=>b-a)
    return Math.max(now,(times[0]??now-STEP)+STEP,(times[plan.rate-1]??now-DAY)+DAY,(all[1]??now-DAY)+DAY)
  }
  status(route){
    const {m,plan}=this,enabled=active(plan)&&plan.scope===scope(m)
    const changed=enabled&&plan.key!==route.key
    const jobs=plan&&plan.scope===scope(m)?plan.jobs.map(({ids,state,at})=>({ids,state,at})):[]
    const groups=enabled?[]:propose(m.book.pages,m.book.attempted,m.clock(),[],m.cfg)
    return {active:enabled,rate:plan?.rate,jobs,groups,changed,problem:!!this.fault,
      nextAt:enabled&&!changed&&!this.fault?this.next():null}
  }
  start(input){
    const m=this.m,route=m.singleRoute()
    if(m.busy||this.running||(!this.fault&&active(this.plan)))return {error:'已有写作进行中，请先查看进度。'}
    if(!input||input.approve!==true||!route.key||input.key!==route.key||![1,2].includes(input.rate))
      return {error:'请先核对写作通道、篇数和每天的上限。'}
    const picks=input.seals
    if(!Array.isArray(picks)||!picks.length||picks.length>MAX||!picks.every(validId)||new Set(picks).size!==picks.length)
      return {error:'请勾选准备补写的片段。'}
    if(!this.recover())return {error:'补写记录异常，请检查存储与备份后重试。已有手账可继续查看。'}
    const pool=propose(m.book.pages,m.book.attempted,m.clock(),[],m.cfg)
    const jobs=pool.filter(e=>picks.includes(e.seal)).map(({ids,seal})=>({ids,seal,state:'waiting'}))
    if(jobs.length!==picks.length)return {error:'素材有变化，请刷新后重新选择。'}
    const plan={v:1,key:route.key,scope:scope(m),rate:input.rate,jobs,started:m.clock()}
    try{this.save(plan)}catch{
      this.fault=true
      return {error:'补写记录无法保存，请检查存储后重试。'}
    }
    this.plan=plan
    this.schedule()
    return m.status()
  }
  async run(){
    const {m,plan}=this
    if(!m.live||this.running||this.fault||m.busy||!active(plan))return
    const route=m.singleRoute()
    if(plan.scope!==scope(m)||route.key!==plan.key||!route.remaining||this.next()>m.clock())return
    const job=plan.jobs.find(e=>e.state==='waiting')
    if(!job)return
    const index=new Map(m.book.pages.map(p=>[p.id,p])),folded=foldIndex(m.book.pages)
    const group=job.ids.map(id=>index.get(id))
    const tried=m.book.attempted?.some(e=>e.at>m.clock()-DAY&&job.ids.includes(e.key))
    const stale=tried||group.some(p=>!p||!canDraft(p,m.cfg)||folded.has(p.id))||sealPages(group)!==job.seal
    if(stale){job.state='skipped';this.commit();return}
    this.running=true
    this.abort=new AbortController()
    try{
      job.state='writing'
      job.at=m.clock()
      this.commit()
      const result=await m.writeHistory(group[0],{approve:true,key:plan.key},group,this.abort.signal)
      if(job.state==='writing')job.state=result?.error?'skipped':'written'
    }catch{
      if(job.state==='writing')job.state='interrupted'
    }finally{
      if(!m.live||this.abort.signal.aborted){
        if(job.state==='writing'||job.state==='skipped')job.state='interrupted'
      }
      this.abort=null
      this.running=false
      if(m.live&&this.plan===plan)this.commit()
    }
  }
}
