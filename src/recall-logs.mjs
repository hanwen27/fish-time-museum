import {open,readdir} from 'node:fs/promises'
import {join} from 'node:path'
import {setImmediate as pause} from 'node:timers/promises'
import {outgoing,validPeer,plainDir,safeFile} from './source.mjs'

const DAY=86400000, block=256*1024
const runName=/^r-(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)-[a-f0-9]{4}$/
function canOverlap(name,until){
  const match=runName.exec(name)
  if(!match)return false
  const [,y,m,d,h,min,s]=match
  // A run id is stamped in Coo's local time. Allow the full UTC zone range.
  return Date.UTC(+y,+m-1,+d,+h,+min,+s)<=until+14*3600000
}
export async function historySent(root,peer,since,until,signal){
  if(!validPeer(peer)||!Number.isFinite(since)||!Number.isFinite(until)||since>until||until-since>32*DAY)
    throw Error('无效的回顾范围')
  signal?.throwIfAborted()
  const out={messages:[],partial:false,logsMissing:true},dir=join(root,'runs')
  if(!plainDir(dir))return out
  const target='private:'+peer,seen=new Set()
  let room=32*1024*1024,count=0
  // Always parse a complete line. Unrelated tools and other conversations are
  // screened out before parsing. No raw row or file name leaves this function.
  function line(bytes){
    if(bytes.length>block){out.partial=true;return}
    if(!bytes.length||(!bytes.includes(target)&&!bytes.includes('已发到私聊 '+peer)))return
    if(!bytes.includes('"qq_send"')&&!bytes.includes('"imggen_draw"')&&!bytes.includes('"imggen_send"'))return
    try{
      const row=JSON.parse(bytes.toString('utf8'))
      if(typeof row?.ts!=='string'||typeof row?.receipt!=='string'||!row.args||typeof row.args!=='object')return
      const at=Date.parse(row.ts)
      if(!(at>=since&&at<=until))return
      const msg=outgoing(row,target)
      if(msg&&!seen.has(msg.id)){seen.add(msg.id);out.messages.push(msg)}
    }catch{out.partial=true}
  }
  const runs=(await readdir(dir)).filter(n=>canOverlap(n,until)).sort().reverse()
  for(const [idx,run] of runs.entries()){
    signal?.throwIfAborted()
    if(idx%16===0)await pause()
    const sub=join(dir,run)
    if(!plainDir(sub))continue
    const file=join(sub,'toolcalls.jsonl'),st=safeFile(file)
    if(!st||st.nlink!==1||!st.size||st.mtimeMs<since-60000)continue
    if(++count>128||!room||out.messages.length>=3000){out.partial=true;break}
    let fd
    try{
      fd=await open(file,'r')
      const f=await fd.stat()
      if(!f.isFile()||f.nlink!==1||f.ino!==st.ino||f.dev!==st.dev){out.partial=true;continue}
      out.logsMissing=false
      const amount=Math.min(room,f.size),start=f.size-amount
      if(start)out.partial=true
      let rest=Buffer.alloc(0),skip=start>0
      for(let pos=start;pos<f.size;){
        signal?.throwIfAborted()
        const bytes=Buffer.allocUnsafe(Math.min(block,f.size-pos))
        const {bytesRead:n}=await fd.read(bytes,0,bytes.length,pos)
        if(!n){out.partial=true;break}
        pos+=n;room-=n
        const b=Buffer.concat([rest,bytes.subarray(0,n)])
        let left=0,right
        while((right=b.indexOf(10,left))>=0){
          if(!skip)line(b.subarray(left,right))
          skip=false;left=right+1
          if(out.messages.length>=3000){out.partial=true;break}
        }
        if(out.messages.length>=3000){rest=Buffer.alloc(0);break}
        rest=b.subarray(left)
        if(rest.length>block){skip=true;out.partial=true;rest=Buffer.alloc(0)}
      }
      if(!skip&&rest.length)line(rest)
    }catch{signal?.throwIfAborted();out.partial=true}
    finally{if(fd)await fd.close()}
  }
  out.messages.sort((a,b)=>Date.parse(a.ts)-Date.parse(b.ts))
  return out
}
