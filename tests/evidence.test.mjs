import test from 'node:test'
import assert from 'node:assert/strict'
import {reviewDraft} from '../src/ink-editor.mjs'

const request='等一下，先把原图发我，我要存。'
const body='我盯着那句话，偷偷翘起了嘴角。'
const draft=caption=>({title:'原图的小插曲',paragraphs:[body],caption})
const moment=(...texts)=>({messages:texts.map(text=>({role:'user',text}))})

for(const caption of ['撤回是不可能撤回的，原图倒是真给了','最后还不是乖乖存图了！','原图已经撤回了']){
  test(`仅索要不能支持批注：${caption}`,()=>{
    const original=draft(caption)
    const result=reviewDraft(original,moment(request))
    assert.equal(result.page.caption,'')
    assert.deepEqual(result.page.paragraphs,[body])
    assert.ok(result.reason)
    assert.equal(original.caption,caption)
  })
}

for(const field of ['title','paragraphs']){
  for(const claim of ['原图倒是真给了','最后还不是乖乖存图了！','原图已经撤回了']){
    test(`${field}无证据的完成态拒稿：${claim}`,()=>{
      const page=draft('我还在偷笑。')
      page[field]=field==='paragraphs'?[claim]:claim
      const result=reviewDraft(page,moment(request))
      assert.equal(result.page,null)
      assert.ok(result.reason)
    })
  }
}

for(const [evidence,claim] of [
  ['原图已经发给你了。','原图倒是真给了'],
  ['原图发你了。','原图已经发送了'],
  ['我已经存图了。','最后还不是乖乖存图了！'],
  ['原图已经保存到相册了。','原图存好了'],
  ['原图已经撤回了。','原图撤回了'],
  ['已经发你了。','原图发了']
]){
  test(`对应完成证据保留：${evidence}`,()=>{
    const page=draft(claim)
    assert.deepEqual(reviewDraft(page,moment(request,evidence)),{page})
  })
}

for(const [evidence,claim] of [
  ['原图已经发给你了。','最后还不是乖乖存图了！'],
  ['原图已经保存了。','原图倒是真给了'],
  ['原图已经发给你了。','原图已经撤回了'],
  ['表情包已经发了。','原图已经发了'],
  ['截图已经发了。','原图已经发了']
]){
  test(`不混淆事件：${evidence} / ${claim}`,()=>{
    const result=reviewDraft(draft(claim),moment(request,evidence))
    assert.equal(result.page.caption,'')
    assert.ok(result.reason)
  })
}

const nonFacts=[
  '原图没有发。','原图没发给你。','原图并未保存。','原图不是已经撤回了。',
  '撤回是不可能撤回的','原图发了吗？','你存图了吗','原图是不是已经发了',
  '我想存图。','我打算保存原图。','我要存图了。','明天原图就发给你了。',
  '如果原图已经发了就好了。','我以为原图已经保存了。','差点就把原图撤回了。'
]
for(const text of nonFacts){
  test(`非事实语气不误伤：${text}`,()=>{
    const page=draft(text)
    assert.deepEqual(reviewDraft(page,moment(request)),{page})
  })
  test(`非事实不能作完成证据：${text}`,()=>{
    const result=reviewDraft(draft('原图已经发了，原图已经保存了，原图已经撤回了。'),moment(request,text))
    assert.equal(result.page.caption,'')
    assert.ok(result.reason)
  })
}

test('不改变无关场景及既有检查',()=>{
  const page={title:'小插曲',paragraphs:[body],caption:'最后还不是乖乖吃饭了！'}
  assert.deepEqual(reviewDraft(page,moment('快吃饭。')),{page})
  assert.equal(reviewDraft({...page,title:'她说：“凭空捏造的话”'},moment(request)).page,null)
  assert.equal(reviewDraft({...page,paragraphs:['我们终于和好了']},moment(request)).page,null)
  assert.deepEqual(reviewDraft({skip:true},moment(request)),{page:{skip:true}})
})
