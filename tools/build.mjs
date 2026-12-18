import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
const path=s=>new URL('../'+s,import.meta.url)
const read=s=>readFileSync(path(s),'utf8').replace(/^\uFEFF/,'')
const write=(s,v)=>writeFileSync(path(s),v)
mkdirSync(path('dist/'),{recursive:true})
import {portraitUrl} from './mascot.mjs'
const atlases=['sticker','scene'].map(kind=>{
  const bytes=readFileSync(path('assets/whale-'+kind+'s.jpg'))
  return '.ftm-museum .ftm-tile-'+kind+'{background-image:url("data:image/jpeg;base64,'+bytes.toString('base64')+'")}'
})
const ink=readFileSync(path('assets/ftm-ink.woff2'))
if(ink.toString('ascii',0,4)!=='wOF2')throw Error('Missing WOFF2 handwriting font')
const ofl=read('assets/OFL-FTM-Ink.txt')
if(!ofl.includes('SIL OPEN FONT LICENSE')||/\*\/|<\/style/i.test(ofl))throw Error('Font license not inline-safe')
const face='/* FTM Ink, a subset of Yozai Medium v0.868.\n'+ofl+'\n*/\n'+
  '@font-face{font-family:"FTM Ink";font-style:normal;font-weight:400;font-display:swap;'+
  'src:url("data:font/woff2;base64,'+ink.toString('base64')+'") format("woff2")}'
const css=['panel','memento','presets','handwriting','voice','recovery','photo-frame','journal','flyleaf','margins','worlds'].map(k=>read('src/'+k+'.css')).concat(face,atlases).join('\n')
const registry=['presets','margins','world-kind'].map(k=>read('src/'+k+'.mjs').replace(/^export /gm,'')).join('\n')
const js='const ftmPortrait='+JSON.stringify({face:portraitUrl(true)})+'\n'+registry+'\n'+
  ['samples','memento','photo-frame','recovery','batch-dialog','world-panel','panel'].map(k=>read('src/'+k+'.js').replace(/^export function samplePages/m,'function samplePages')).join('\n')
write('dist/webui.css',css)
write('dist/webui.js',js)
const preview='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>鱼鱼时光馆 · 试阅</title><style>body{margin:0;background:#e4dbc9}main{max-width:1250px;margin:0 auto}'+css+'</style><body><main></main><script type="module">'+js.replace('export default {panels:', 'const demo={panels:')+
'\nconst root=document.querySelector("main");await demo.panels.museum.mount({root,signal:new AbortController().signal,sampleOnly:true});\n'
write('鱼鱼时光馆-试阅.html',preview+'</script></body></html>')
if(process.argv.includes('--qa'))write('design/check.html',preview+read('tools/check.js')+'</script></body></html>')
const sandbox=preview.slice(0,preview.indexOf('\nconst root=document.querySelector("main");')).replace(
  '<title>鱼鱼时光馆 · 试阅</title>',
  '<title>鱼鱼时光馆 · 晞音的日记</title><meta http-equiv="Content-Security-Policy" content="default-src \'none\';script-src \'unsafe-inline\';style-src \'unsafe-inline\';img-src data:;font-src data:;connect-src \'none\';form-action \'none\';base-uri \'none\'">')
  .replace('<body><main>', '<body><aside style="font:14px/1.65 system-ui;color:#fffaf0;background:#244b4b;padding:10px 16px;text-align:center">离线体验　·　日记与旧片段均为虚构。不会读取聊天或调用模型。</aside><main>')
const demoImage='data:image/png;base64,'+readFileSync(path('assets/painting.png')).toString('base64')
write('鱼鱼时光馆-体验.html',sandbox+'\nconst demoImage='+JSON.stringify(demoImage)+'\n'+read('tools/demo.js')+'</script></body></html>')
write('鱼鱼时光馆-世界体验.html',sandbox.replace('<main>','<main data-worlds>').replace('晞音的日记','她去过的世界')+'\nconst demoImage='+JSON.stringify(demoImage)+'\n'+read('tools/demo.js')+'</script></body></html>')
if(process.argv.includes('--qa')){
  write('design/worlds-check.html',sandbox.replace('<main>','<main data-worlds>')+'\nconst demoImage='+JSON.stringify(demoImage)+'\n'+read('tools/demo.js')+'\n'+read('tools/worlds-check.js')+'</script></body></html>')
  write('design/journal-check.html',sandbox+'\nconst demoImage='+JSON.stringify(demoImage)+'\n'+read('tools/demo.js')+'\n'+read('tools/journal-check.js')+'</script></body></html>')
  write('design/qa-matrix.html',read('tools/qa-matrix.html'))
}
console.log('WebUI, sample & offline experience built.')
