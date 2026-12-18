// Create a small, inspectable author kit without any host or writing modules.
import {resolve,join,dirname} from 'node:path'
import {readFileSync as read,mkdirSync,writeFileSync,copyFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const [pkg,dest]=process.argv.slice(2).map(x=>resolve(x))
const file=rel=>read(join(pkg,rel),'utf8').replaceAll('\r\n','\n')
function part(src,from,to){
 const a=src.indexOf(from),b=to?src.indexOf(to,a+from.length):src.length
 assert(a>=0&&b>a,'missing validator source: '+from)
 return src.slice(a,b).trimEnd()
}
const source=file('src/source.mjs'),kinds=file('src/world-kind.mjs')
const parser=file('src/world-stories.mjs'),cli=file('tools/check-storybook.mjs')
const code=[
 '// Standalone, local UTF-8 JSON reader from fish-time-museum '+JSON.parse(file('package.json')).version,
 "import {closeSync,constants,fstatSync,openSync,readSync,lstatSync} from 'node:fs'",
 "import {resolve,dirname,basename,join} from 'node:path'",
 part(source,'export const safeFile','export function asImage'),
 part(file('src/margins.mjs'),'export function privateLine','export function marginText'),
 part(kinds,'const blockedWorlds','export const lifeAdapters'),
 part(kinds,'export const worldTopics','export function worldTopic'),
 part(parser,'const DAY=','const desc='),
 part(parser,'function load(','function postcard('),
 part(parser,'function readFeed(','function calendarDays('),
 part(cli,'function check(file)','  const rows=worldMoments'),
 "  const seen=new Set(),rows=[]",
 "  for(const row of readFeed(dirname(dir),id,stats)){",
 "    if(seen.has(row.key)){stats.repeatedIds=(stats.repeatedIds||0)+1;continue}",
 "    seen.add(row.key);rows.push(row)",
 "  }",
 part(cli,'  const invalid=').replace('Date.parse(x.messages[0].ts)','x.at')
].join('\n')+'\n'
assert(!/\b(?:fetch|spawn|eval|exec|process\.env|writeFileSync)\b/.test(code))
for(const rel of ['examples/museum-exports/garden.json','docs/世界接入.md']){
 const name=join(dest,rel)
 mkdirSync(dirname(name),{recursive:true})
 copyFileSync(join(pkg,rel),name)
}
mkdirSync(join(dest,'tools'),{recursive:true})
writeFileSync(join(dest,'tools/check-storybook.mjs'),code)
writeFileSync(join(dest,'README.md'),[
 '# 鱼鱼时光馆 · 世界接入包',
 '',
 '这是供世界插件作者使用的独立示例。有 Node.js 即可验证，不调用模型，无需安装 Coo 或时光馆。',
 '',
 '1. 阅读 [接入说明](docs/世界接入.md)。支持已有的结构化里程碑、主动归档投稿或 JSON 故事簿。',
 '2. 查看 [虚构的花园示例](examples/museum-exports/garden.json)。不必拷贝到用户目录。',
 '3. 在包含 package 文件夹的目录运行下面的命令。脚本只读指定的本地文件，输出各类记录的数量。',
 '',
 '    node package/tools/check-storybook.mjs package/examples/museum-exports/garden.json',
 '',
 '体验其他时间范围时，请按示例中的实际日期选择月份。只有已发生的事件才会在当前手账显示。'
].join('\n')+'\n')
console.log('Author kit generated')
