import test from 'node:test';
import assert from 'node:assert/strict';
import { keepsakeLabel } from '../src/keepsake.mjs';

test('returns stable neutral labels for an unspecified keepsake', () => {
  assert.deepEqual(keepsakeLabel({}), { title: '桌边小事', topic: '桌边小事' });
});

test('recognizes explicit local studio artwork and touch events', () => {
  assert.deepEqual(keepsakeLabel({ channel: 'studio', messages: [] }), { title: '工作室新画', topic: '工作室' });
  assert.deepEqual(keepsakeLabel({ messages: [{ kind: 'touch', text: '[互动：戳一戳 ×1]' }] }),
    { title: '戳一戳的小互动', topic: '戳一戳' });
});

test('uses multiple cues for a specific photo memory', () => {
  assert.deepEqual(keepsakeLabel({ hasImage: true, messages: [{ text: '阳台上试穿这套穿搭' }] }),
    { title: '阳台穿搭照', topic: '阳台穿搭照' });
  assert.deepEqual(keepsakeLabel({ hasImage: true, messages: [{ text: '发来一张图片' }] }),
    { title: '留住这一张', topic: '照片与画' });
});

test('recognizes everyday exchanges without treating every picture as funny', () => {
  assert.deepEqual(keepsakeLabel({ messages: [{ text: '晚安，早点睡，做个好梦' }] }),
    { title: '说晚安的时候', topic: '晚安' });
  assert.deepEqual(keepsakeLabel({ messages: [{ text: '今天好累，陪你聊聊' }] }),
    { title: '把心事说开了', topic: '谈心' });
  assert.notEqual(keepsakeLabel({ hasImage: true }).topic, '搞怪互动');
});

test('does not quote message text or expose names, numbers, prompts, or links', () => {
  const label = keepsakeLabel({ messages: [{ text: '叫我小鱼 13800138000 https://example.test prompt: secret' }] });
  assert.deepEqual(label, { title: '商量怎么称呼', topic: '昵称' });
  assert.doesNotMatch(JSON.stringify(label), /小鱼|13800138000|https|secret/i);
});
