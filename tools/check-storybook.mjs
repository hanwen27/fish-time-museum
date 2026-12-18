// Local, read-only author preflight. No host, network, model or bot configuration required.
import {resolve,dirname,basename} from 'node:path'
import {worldMoments} from '../src/world-stories.mjs'
import {validWorld} from '../src/world-kind.mjs'

function check(file){
  if(!file||process.argv.length!==3)throw Error('usage')
  const path=resolve(file),dir=dirname(path)
  const name=basename(path),id=basename(path,'.json')
  if(basename(dir)!=='museum-exports'||!validWorld(id)||name!==id+'.json')throw Error('name')
  const stats={counts:{}}
  const rows=worldMoments({dataDir:dirname(dir)},null,'feed:'+id,1,8640000000000000,stats)
  const invalid=stats.invalid||0,repeated=stats.repeatedIds||0
  const now=Date.now(),future=rows.filter(x=>Date.parse(x.messages[0].ts)>now).length
  console.log('格式有效且 ID 唯一 '+rows.length+' 条，跳过 '+invalid+' 条，重复 ID '+repeated+' 条，未来时间 '+future+' 条。')
  if(invalid||repeated||future)process.exitCode=1
  if(!rows.length&&!invalid)console.log('空故事簿。没有可预览的事件。')
}
try{check(process.argv[2])}
catch(e){
  console.error(e.message==='usage'||e.message==='name'?
    '用法   node tools/check-storybook.mjs examples/museum-exports/garden.json':
    '无法校验。请检查普通文件、大小、JSON 格式、版本、世界 ID 与文件名。')
  process.exitCode=2
}
