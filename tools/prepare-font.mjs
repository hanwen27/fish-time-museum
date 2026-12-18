// Optional one-time asset preparation. The normal build uses the prepared WOFF2.
// Inputs under design/type-study: Yozai-Medium.ttf, Yozai-OFL.txt from lxgw/yozai-font v0.868,
// Unihan_Readings.txt from Unicode 16.0.0 Unihan.zip, npm:subset-font@2.10.0 and its dependencies.
import {readFileSync,writeFileSync,copyFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

const path=file=>new URL('../'+file,import.meta.url)
const input=file=>path('design/type-study/'+file)
const require=createRequire(input('deps.cjs'))
const subset=require('subset-font')
const converter=require('fontverter')
const {Face,Blob}=await import(pathToFileURL(require.resolve('harfbuzzjs')))
const source=readFileSync(input('Yozai-Medium.ttf'))
const characters=readFileSync(input('Unihan_Readings.txt'),'utf8')
const sha=b=>createHash('sha256').update(b).digest('hex')
assert.equal(sha(source),'05f50f252b45197d0d6148a4abc3e37c7cd4cfdf03c955b57c25d53d924f835f')
assert.equal(sha(characters),'c307b7358c73ca9d17c75c6b75a462f1797067b0ab5eccf0d7bed724bcd86ce6')
const common=[...characters.matchAll(/^U\+([0-9A-F]+)\tkTGHZ2013\t/gm)].map(m=>parseInt(m[1],16))
assert.equal(common.length,8105)
const points=new Set(common)
const gb=new TextDecoder('gb18030')
for(let a=0xb0;a<=0xf7;a++)for(let b=0xa1;b<=0xfe;b++){
  const value=gb.decode(Uint8Array.of(a,b)).codePointAt(0)
  if(value>=0x4e00&&value<=0x9fff)points.add(value)
}
for(const [a,b] of [[32,255],[0x2000,0x206f],[0x3000,0x303f],[0xff01,0xff60]])for(let i=a;i<=b;i++)points.add(i)
const required='鱼鱼时光馆晞音星咪老大小鲸女仆——，。！？「」“”'+
  (readFileSync(path('src/samples.js'),'utf8').match(/\p{Script=Han}/gu)||[]).join('')
for(const ch of required)points.add(ch.codePointAt(0))
const buffer=await subset(source,String.fromCodePoint(...points),{
  targetFormat:'truetype',preserveNameIds:[0,8,9,10,11,12,13,14],noHinting:true
})

// Give this OFL subset a separate family name, preserving credit and license records.
const n=buffer.readUInt16BE(4)
const table=tag=>{
  for(let at=12;at<12+n*16;at+=16)if(buffer.toString('ascii',at,at+4)===tag)
    return {at,offset:buffer.readUInt32BE(at+8),size:buffer.readUInt32BE(at+12)}
  throw Error(tag+' table missing')
}
const {offset:o,size,at}=table('name')
const storage=o+buffer.readUInt16BE(o+4)
const names={1:'FTM Ink',3:'FTM Ink 0.868',4:'FTM Ink',6:'FTMInk',16:'FTM Ink'}
const entries=[]
for(let i=0;i<buffer.readUInt16BE(o+2);i++){
  const m=o+6+i*12, id=buffer.readUInt16BE(m+6)
  const start=storage+buffer.readUInt16BE(m+10)
  const data=names[id]?Buffer.from(names[id],'utf16le').swap16():Buffer.from(buffer.subarray(start,start+buffer.readUInt16BE(m+8)))
  entries.push({m,data})
}
buffer.fill(0,storage,o+size)
const shared=new Map()
let cursor=0
for(const {m,data} of entries){
  const key=data.toString('hex')
  if(!shared.has(key)){
    assert.ok(storage+cursor+data.length<=o+size)
    shared.set(key,cursor)
    data.copy(buffer,storage+cursor)
    cursor+=data.length
  }
  buffer.writeUInt16BE(data.length,m+8)
  buffer.writeUInt16BE(shared.get(key),m+10)
}
function checksum(offset,length){
  let sum=0
  for(let i=0;i<length;i+=4)sum=(sum+buffer.readUInt32BE(offset+i))>>>0
  return sum
}
const adjustment=table('head').offset+8
buffer.writeUInt32BE(0,adjustment)
buffer.writeUInt32BE(checksum(o,size),at+4)
buffer.writeUInt32BE((0xb1b0afba-checksum(0,buffer.length))>>>0,adjustment)
assert.equal(checksum(0,buffer.length),0xb1b0afba)
const verify=data=>{
  const face=new Face(new Blob(data))
  const supported=new Set(face.collectUnicodes())
  assert.equal(face.getName(1,'en'),'FTM Ink')
  assert.match(face.getName(0,'en'),/LXGW/)
  const missing=Array.from(new Set([...required].filter(c=>!supported.has(c.codePointAt(0))))).join('')
  assert.equal(missing,'')
  const count=common.filter(n=>supported.has(n)).length
  console.log('Covered',count,'of',common.length,'common Han characters;',supported.size,'total codepoints')
}
verify(buffer)
const woff=await converter.convert(buffer,'woff2')
verify(await converter.convert(woff,'truetype'))
console.log('WOFF2',woff.length,sha(woff))
writeFileSync(path('assets/ftm-ink.woff2'),woff)
copyFileSync(input('Yozai-OFL.txt'),path('assets/OFL-FTM-Ink.txt'))
