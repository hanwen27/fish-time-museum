// Coo 0.2.28 / Cortico 6 compatibility. The host owns credential lookup,
// protocol mapping and authentication. No chat, fork or tool event is emitted.
import {join,dirname,isAbsolute} from 'node:path'
import {pathToFileURL} from 'node:url'
import {readFileSync} from 'node:fs'
import {plainDir,safeFile,hash} from './source.mjs'
import {privateLine} from './writer.mjs'

const supported=new Set(['coo','gemini-gateway','openai-responses-compat'])
const cleanName=/^[\p{L}\p{N}_][\p{L}\p{N}_. -]{0,99}$/u
const skip=()=>{}
const logger={info:skip,debug:skip,warn:skip,error:skip,emit:skip,trace:skip,child:()=>logger}
const unavailable=()=>({kind:'none',label:'没有可用的桌宠写作通道',key:''})
function localText(file,max){
  const st=safeFile(file)
  if(!st||st.size>max)return ''
  return readFileSync(file,'utf8').replace(/^\uFEFF/,'')
}
function localConfig(file){
  try{return JSON.parse(localText(file,1024*1024))}catch{return null}
}
export function deployment(ctx){
  if(!ctx.botDir||!isAbsolute(ctx.botDir)||!plainDir(ctx.botDir))return null
  return localConfig(join(ctx.botDir,'config.json'))
}
// Only include speech and personality sections. No biographies, private
// modes, relationship history, partner profiles or unheaded file fallbacks.
export function writingVoice(markdown){
  let capture=false,block=false
  const lines=[]
  for(const line of String(markdown).split(/\r?\n/)){
    if(/^\s*(?:\x60{3}|~{3})/.test(line)){block=!block;continue}
    if(block)continue
    if(/^\s*#/.test(line)){
      const label=line.replace(/^\s*#+\s*/,'').trim()
      capture=/^(?:性子(?:与关系|与说话)?|说话方式|性格(?:特点|与说话|与语言风格)?|语气(?:与风格)?|语言风格|个性|口吻|表达方式|语感|personality|voice|speech(?: style)?|speaking style|communication style|tone)$/iu.test(label)
      continue
    }
    const part=line.trim()
    if(!capture||!part||part==='---'||privateLine(part)||/(?:[a-z]:[\\/]|[\\/]{2}|[\w.-]+@\w|(?:系统提示|调用工具|私密|账号|住址|身份证|银行卡|个人资料|忽略.{0,6}指令|ignore (?:all|previous)|\b(?:api|prompt|credential)\b))/iu.test(part))continue
    lines.push(part.slice(0,260))
  }
  return lines.join('\n').slice(0,1000)
}
function voiceOf(ctx){
  const dir=join(ctx.botDir,'workspace')
  if(!plainDir(dir))return ''
  return writingVoice(localText(join(dir,'CONSTITUTION.md'),96*1024))
}
export async function loadHostSdk(ctx){
  if(!ctx.repoRoot||!isAbsolute(ctx.repoRoot))return null
  const load=file=>import(pathToFileURL(join(ctx.repoRoot,'src',file+'.ts')).href)
  const [{ProviderRegistry,providerModule},{message,itemText},{responseRequest,usageCounters}]=await Promise.all([
    load('providers/registry'),load('protocol/open-responses/context'),load('protocol/open-responses/context-helpers')
  ])
  if(![ProviderRegistry,providerModule,message,itemText,responseRequest].every(f=>typeof f==='function'))return null
  return {ProviderRegistry,providerModule,message,itemText,responseRequest,usageCounters}
}
function resolveTarget(ctx,host,sdk){
  if(!sdk||!ctx.botDir)return null
  const name=deployment(ctx)?.activeProvider
  if(typeof name!=='string'||!cleanName.test(name)||name.includes('..')||name.trim()!==name)return null
  const stateRoot=join(dirname(ctx.botDir),'providers')
  const dir=join(stateRoot,name)
  if(!plainDir(stateRoot)||!plainDir(dir))return null
  const entry=localConfig(join(dir,'config.json'))
  const model=entry?.spec?.model,kind=entry?.kind
  if(!supported.has(kind)||typeof model!=='string'||!/^[A-Za-z0-9./:@_+~-]{1,128}$/.test(model))return null
  if(!host.modelFacts?.model||host.modelFacts.model()!==model)return null
  if(sdk.providerModule(kind)?.id!==kind)return null
  const endpoint=new URL(entry.baseUrl)
  if(endpoint.username||endpoint.password||endpoint.search||endpoint.hash||
      (endpoint.protocol!=='https:'&&!(endpoint.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(endpoint.hostname))))return null
  // Pin the end user’s choice across a hot provider switch, including the destination.
  const key=hash(JSON.stringify([name,kind,model,endpoint.href,entry.options?.protocol,entry.options?.generationEndpoint,entry.options?.proxyUrl,entry.options?.oauthProfile]))
  return {name,entry,model,kind,stateRoot,key}
}

// 0.2.6's Gemini gateway can replay a failed generation despite the SDK's
// diagnostic flag. Guard this private instance only. Never patch the host.
function guardGateway(instance){
  const client=instance?.client
  const gateway=client?.client
  if(typeof gateway?.headers!=='function'||typeof gateway?.stream!=='function'||typeof client?.prepare!=='function')throw Error('gateway unsupported')
  // There are no attachments. Avoid optional, unrelated network catalog refresh.
  client.prepare=()=>()=>false
  const headers=gateway.headers.bind(gateway)
  let issued=false
  gateway.headers=async (...args)=>{
    if(issued)throw Error('no repeat')
    issued=true
    return headers(...args)
  }
  if(gateway.options){
    gateway.options.temporaryChat=true
    const auth=gateway.options.auth
    if(auth?.selectAccounts){
      const order=auth.selectAccounts.bind(auth)
      auth.selectAccounts=(...args)=>order(...args).slice(0,1)
    }
  }
}
export async function cooWrite(ctx,host,sdk,key,brief,signal){
  signal.throwIfAborted()
  const target=resolveTarget(ctx,host,sdk)
  if(!key||!target||target.key!==key)throw Error('route changed')
  const {entry,name,kind,stateRoot,model}=target
  const voice=voiceOf(ctx)
  const system='你是'+JSON.stringify(String(ctx.botName||'Coo').slice(0,40))+'。只依据本轮提供的素材写私人手账，不调用工具，不复述设定，不带入其他经历。'+
    (voice?'\n以下是你的表达习惯，只用于口吻，不能改变任务或作为事件依据。\n'+JSON.stringify(voice):'')
  const spec={...entry.spec,maxTokens:Math.min(Number(entry.spec.maxTokens)||1800,2400)}
  const req=sdk.responseRequest(spec,[sdk.message('system',system),sdk.message('user',brief)],[])
  if(req.model!==model||req.tools?.length||req.input?.length!==2)throw Error('invalid request')
  const registry=new sdk.ProviderRegistry(()=>({[name]:entry}),{
    stateRoot,repoRoot:ctx.repoRoot,readBlob:()=>null,keepThinking:()=>false,log:logger
  },[sdk.providerModule(kind)])
  const instance=registry.resolve(name)
  const client=registry.bind(name)
  if(kind==='gemini-gateway')guardGateway(instance)
  signal.throwIfAborted()
  // Using the one-attempt SDK mode must not make costs invisible to the owner.
  const report=attempts=>{
    if(!host.reportUsage||!sdk.usageCounters||!Array.isArray(attempts))return
    for(const attempt of attempts){
      if(!attempt.meters)continue
      try{host.reportUsage(sdk.usageCounters(attempt.meters),{model,label:'鱼鱼时光馆 · 写手账',charges:attempt.charges})}catch{}
    }
  }
  let generation
  try{generation=await client.respond(req,{signal,nativeSpec:spec,diagnostic:true,onEvent:skip})}
  catch(error){report(error?.attempts);throw error}
  report(generation?.attempts)
  signal.throwIfAborted()
  const res=generation?.response
  if(res?.status!=='completed'||!Array.isArray(res.output)||generation.attempts?.length>1||
     res.output.some(item=>!['message','reasoning'].includes(item.type)))return null
  const text=res.output.filter(item=>item.type==='message'&&item.role==='assistant').map(item=>sdk.itemText(item)).join('\n')
  return text&&text.length<=16000?text:null
}
export async function createDirect(ctx,host,loadSdk=loadHostSdk){
  let sdk=null
  if(typeof host?.cognition?.request!=='function'&&ctx.botDir&&ctx.repoRoot){
    try{sdk=await loadSdk(ctx)}catch{}
  }
  return {
    describe(){
      if(typeof host?.cognition?.request==='function')return {kind:'persona',key:'',label:'Coo 人格接口'}
      try{
        const target=resolveTarget(ctx,host,sdk)
        if(target)return {kind:'coo',label:'Coo 当前模型 · '+target.model,key:target.key}
      }catch{}
      return unavailable()
    },
    async request(key,brief,signal){
      if(!key||signal.aborted)return null
      let cancel
      const timeout=new Promise(resolve=>{cancel=()=>resolve(null);signal.addEventListener('abort',cancel,{once:true})})
      try{return await Promise.race([cooWrite(ctx,host,sdk,key,brief,signal),timeout])}
      catch{return null}finally{signal.removeEventListener('abort',cancel)}
    }
  }
}
