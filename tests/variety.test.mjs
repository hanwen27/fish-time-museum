import test from 'node:test'
import assert from 'node:assert/strict'
import {recentStories,storyKind,rankLive,reflectionGuide,repetition} from '../src/variety.mjs'
import {makeBrief} from '../src/writer.mjs'
import {marginNotes} from '../src/margins.mjs'
import {reviewDraft} from '../src/ink-editor.mjs'

const pet=text=>({role:'pet',text})
const art=(text='都好看',ask='两种画法，你会选哪张？')=>({
  category:'art',channel:'qq',messages:[pet(ask),{role:'user',text}]
})
const page=(writtenAt,p=art(),extra={})=>({...p,source:'pet',writtenAt,...extra})
const text='我已经把那个红色的气球系好了。'
const moment={messages:[pet('要听我说完再走呀。'),{role:'user',text:'我在这里等你。'}]}
const check=innerVoice=>reviewDraft({title:'气球',paragraphs:[text],caption:'',innerVoice},moment).page

test('同为发图，辨别简短夸奖、细节、不同意见和打趣',()=>{
  assert.equal(storyKind(art()),'art:praise')
  assert.equal(storyKind(art('我都超级喜欢呀！')),'art:praise')
  assert.equal(storyKind(art('窗沿那一小块橘色特别好看。')),'art:detail')
  assert.equal(storyKind(art('不是很喜欢，换个颜色？')),'art:change')
  assert.equal(storyKind(art('哈哈哈你故意的吧，明明画错边了！')),'art:change')
  assert.equal(storyKind(art('你是要把我气笑，好看是好看')),'art:tease')
  assert.equal(storyKind(art('生日快乐！这次也画得真好')),'milestone')
  assert.equal(storyKind({...art(),category:'heart'}),'heart')
  assert.doesNotMatch(reflectionGuide(art('不太好看'),['art:change']),/被夸|高兴|得意/)
})

test('顺序看写下来的时间，只取所选来源最新三篇，忽略尚未写过的素材',()=>{
  const rows=[page(5,art('看不清'),{channel:'native'}),page(1),page(4,art('不喜欢')),page(2),
    page(6,art('好可爱'),{source:'local'}),page(3,art('我好喜欢那块蓝色'),{savedAt:30})]
  const snapshots=structuredClone(rows)
  assert.deepEqual(recentStories(rows,['qq']),['art:change','art:detail','art:praise'])
  assert.deepEqual(recentStories(rows,[]),[])
  assert.deepEqual(rows,snapshots)
})

test('相似的题材换了反应仍有机会，重要的日子不受降权',()=>{
  const fresh={...art('这回不太好看'),score:68}
  const usual={...art(),score:76}
  const recent=['art:praise','art:praise']
  assert.deepEqual(rankLive([usual,fresh],recent),[fresh,usual])
  assert.equal(repetition('milestone',['milestone']),0)
  assert.deepEqual(rankLive([usual],recent),[usual])
})

test('给写作者的提示随眼前回应而变，避免传递旧日原话、事实及编号',()=>{
  const a=art(),b=art('月亮旁边那一点留白真好看。')
  const old=page(55,art('真好看','绝不外传的旧原话'),{title:'旧页标题',id:'only-here-771',innerVoice:'之前的心事'})
  const recent=recentStories([old],['qq'])
  const before=makeBrief(a,'小盐',true,false)
  const after=makeBrief(a,'小盐',true,false,[],recent)
  assert.notEqual(before,after)
  assert.match(after,/原本等着听见/)
  assert.doesNotMatch(after,/绝不外传|旧页标题|only-here-771|之前的心事|art:praise/)
  assert.notEqual(reflectionGuide(a),reflectionGuide(b))
  assert.deepEqual(JSON.parse(after.split('\n对话：').at(-1)),[['自己',a.messages[0].text],['对方','都好看']])
})

test('嘴硬、改口与原话之后的新心思都保留，不靠长度判好坏',()=>{
  for(const thought of ['我才没有把那个红色的气球系好。','我还没把那个红色的气球系好。','要听我说完再走呀。其实我怕说完了你就走。','才怪。']){
    assert.equal(check(thought)?.innerVoice,thought)
  }
  assert.equal(check('要听我说完再走呀。哈哈')?.innerVoice,undefined)
  assert.equal(check('我已经把那个红色气球系好了。')?.innerVoice,undefined)
})

test('页边原话优先补充正文，没有其他可选时仍保留那句完整的原话',()=>{
  const quoted=pet('我还想靠近一点。'),other=pet('这儿没风。')
  const p={source:'pet',date:'2026-11-02',paragraphs:['我小声说「我还想靠近一点。」'],messages:[other,quoted]}
  assert.equal(marginNotes(p)[0]?.text,other.text)
  assert.equal(marginNotes({...p,messages:[quoted]})[0]?.text,quoted.text)
  assert.deepEqual(marginNotes({...p,messages:[{role:'user',text:'我还在'}]}),[])
})
