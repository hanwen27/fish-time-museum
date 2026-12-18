import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const file=path=>readFileSync(new URL('../'+path,import.meta.url))
const font=file('assets/ftm-ink.woff2')
const css=file('dist/webui.css').toString()
const preview=file('鱼鱼时光馆-试阅.html').toString()

test('both distributions include the exact same offline reading font once and the complete font license',()=>{
  const license=file('assets/OFL-FTM-Ink.txt').toString()
  assert.match(license,/SIL OPEN FONT LICENSE Version 1.1/)
  assert.match(license,/LXGW/)
  for(const bundle of [css,preview]){
    const payloads=[...bundle.matchAll(/data:font\/woff2;base64,([\w+/=]+)/g)]
    assert.equal(payloads.length,1)
    assert.deepEqual(Buffer.from(payloads[0][1],'base64'),font)
    assert.ok(bundle.includes(license))
    assert.match(bundle,/@font-face\{font-family:"FTM Ink"/)
    assert.doesNotMatch(bundle,/url\(["']?https?:/i)
  }
  assert.ok(JSON.parse(file('package.json')).files.includes('assets/OFL-FTM-Ink.txt'))
})

test('the WOFF2 is a complete subset and the preview contains no QA-only code',()=>{
  assert.equal(font.toString('ascii',0,4),'wOF2')
  assert.equal(font.readUInt32BE(8),font.length)
  assert.ok(font.length<3*1024*1024,'the untrimmed source font should not ship')
  assert.match(preview,/手账字体/)
  assert.doesNotMatch(preview,/MUSEUM_UI_PASS|checkWidth\(\)/)
  assert.ok(preview.includes('sampleOnly:true'))
})
