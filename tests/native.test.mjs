import test from 'node:test';
import assert from 'node:assert/strict';
import { desktopLine } from '../src/native.mjs';

const TS = '2026-12-16T12:00:00.000Z';
function event(type = 'message', meta = { text: '你好' }, extra = {}) {
  return { source: 'desktop-pet', cursor: 7, ts: TS, type: `desktop-pet.${type}`, meta, ...extra };
}

test('message and speech use only meta.text and preserve envelope fields', () => {
  for (const [type, kind] of [['message', 'chat'], ['speech', 'voice']]) {
    assert.deepEqual(desktopLine(event(type, { text: '  你好  ' }, { text: '伪造' })), {
      role: 'user', id: 'n7', ts: TS, text: '你好', kind, source: 'native',
    });
    assert.equal(desktopLine(event(type, {}, { text: '不能回退' })), null);
  }
});

test('rejects invalid envelopes, cursors, timestamps and unknown events', () => {
  for (const value of [null, undefined, [], 1, 'event', {}, new Date()]) {
    assert.equal(desktopLine(value), null);
  }
  for (const cursor of [0, -1, 1.5, '7', NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(desktopLine(event('message', { text: 'ok' }, { cursor })), null);
  }
  for (const ts of [null, '', 'today', '2026-02-30T00:00:00Z', '2026-13-01T00:00:00Z',
    '2026-01-01T24:00:00Z', NaN, Infinity, -1, {}, new Date()]) {
    assert.equal(desktopLine(event('message', { text: 'ok' }, { ts })), null);
  }
  assert.equal(desktopLine(event('message', { text: 'ok' }, { ts: 0 })).ts, 0);
  assert.equal(desktopLine(event('message', { text: 'ok' }, { ts: '2024-02-29T00:00:00+08:00' })).kind, 'chat');
  assert.equal(desktopLine(event('unknown')), null);
  assert.equal(desktopLine(event('message', { text: 'ok' }, { source: 'other' })), null);
  assert.equal(desktopLine(event('message', null)), null);
});

test('answers require a string askId and cannot be dismissed', () => {
  assert.equal(desktopLine(event('answer', { askId: 'ask-1', text: '好的' })).text, '好的');
  assert.equal(desktopLine(event('answer', { askId: 'ask-1', text: '好的', dismissed: false })).role, 'user');
  for (const askId of [undefined, '', ' ', 1, {}, 'x'.repeat(201)]) {
    assert.equal(desktopLine(event('answer', { askId, text: '好的' })), null);
  }
  for (const dismissed of [true, 'false', 1, null]) {
    assert.equal(desktopLine(event('answer', { askId: 'ask-1', text: '好的', dismissed })), null);
  }
  for (const field of ['kind', 'status']) {
    assert.equal(desktopLine(event('answer', { askId: 'ask-1', text: '好的', [field]: 'dismissed' })), null);
  }
});

test('self supports only own say beats and ask questions', () => {
  assert.deepEqual(desktopLine(event('self', { kind: 'say', beats: [{ text: '第一句' }, { text: '第二句' }] })), {
    role: 'pet', id: 'n7', ts: TS, text: '第一句\n第二句', kind: 'chat', source: 'native',
  });
  assert.equal(desktopLine(event('self', { kind: 'ask', question: '出发吗？' })).text, '出发吗？');
  for (const meta of [
    { kind: 'activity', text: '不可见' },
    { kind: 'say', own: false, beats: [{ text: '他人' }] },
    { kind: 'ask', own: false, question: '他人' },
    { kind: 'ask', own: 'true', question: '伪造标记' },
    { kind: 'say', text: '不可回退', beats: [] },
    { kind: 'say', beats: [{ text: 123 }] },
    { kind: 'say', beats: new Array(2) },
    { kind: 'say', beats: Array.from({ length: 65 }, () => ({ text: 'a' })) },
    { kind: 'say', beats: [{ text: 'a'.repeat(1200) }, { text: 'b'.repeat(1200) }] },
    { kind: 'ask', question: {} },
  ]) assert.equal(desktopLine(event('self', meta)), null);
});

test('touch accepts only the four interactions and positive integer counts', () => {
  for (const [kind, label] of [['poke', '戳一戳'], ['pet', '抚摸'], ['throw', '抛出'], ['drop', '放下']]) {
    const line = desktopLine(event('touch', { touch: { kind, count: 2, body: '头', mood: '开心' } }));
    assert.equal(line.text, `[互动：${label} ×2]`);
    assert.equal(line.role, 'user');
    assert.equal(line.kind, 'touch');
  }
  for (const count of [undefined, 0, -1, 1.1, '2', NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(desktopLine(event('touch', { touch: { kind: 'poke', count } })), null);
  }
  for (const kind of ['hug', 'toString', '__proto__', {}, null]) {
    assert.equal(desktopLine(event('touch', { touch: { kind, count: 1 } })), null);
  }
});

test('figure uses safe localized names and excludes failed changes', () => {
  for (const [kind, label] of [['figure', '形象'], ['dress', '装扮']]) {
    const line = desktopLine(event('figure', { figure: { kind, name: { 'zh-CN': '小猫', en: 'Cat' } } }));
    assert.equal(line.text, `[${label}：小猫]`);
    assert.equal(line.kind, 'figure');
  }
  assert.equal(desktopLine(event('figure', { figure: { kind: 'figure', name: { en: 'Cat' } } })).text, '[形象：Cat]');
  for (const name of ['Cat', {}, { fr: 'Chat' }, { zh: {} }, { en: '<script>' }, { en: 'x'.repeat(81) }]) {
    assert.equal(desktopLine(event('figure', { figure: { kind: 'figure', name } })), null);
  }
  for (const failure of [{ ok: false }, { success: false }, { failed: true }, { error: 'bad' }, { status: 'failed' }]) {
    assert.equal(desktopLine(event('figure', { ...failure, figure: { kind: 'dress', name: { en: 'Hat' } } })), null);
    assert.equal(desktopLine(event('figure', { figure: { ...failure, kind: 'dress', name: { en: 'Hat' } } })), null);
  }
  assert.equal(desktopLine(event('figure', { figure: { kind: 'unknown', name: { en: 'Cat' } } })), null);
});

test('unsafe text, inherited data and accessors are rejected without coercion', () => {
  for (const text of [undefined, null, 1, true, [], {}, ' ', 'x'.repeat(2001), '\u0000bad', '\u202eevil', '<b>bad</b>']) {
    assert.equal(desktopLine(event('message', { text })), null);
  }
  assert.equal(desktopLine(event('message', { text: 'x'.repeat(2000) })).text.length, 2000);
  assert.equal(desktopLine(Object.create(event())), null);
  assert.equal(desktopLine(event('message', Object.create({ text: '伪造' }))), null);
  let accessed = false;
  const meta = Object.defineProperty({}, 'text', { get() { accessed = true; throw new Error('getter'); } });
  assert.equal(desktopLine(event('message', meta)), null);
  assert.equal(accessed, false);
  assert.equal(desktopLine(new Proxy({}, { getPrototypeOf() { throw new Error('proxy'); } })), null);
});

test('mapping is deterministic and does not mutate frozen input', () => {
  const input = Object.freeze(event('message', Object.freeze({ text: '你好' })));
  assert.deepEqual(desktopLine(input), desktopLine(input));
  assert.equal(input.meta.text, '你好');
});
