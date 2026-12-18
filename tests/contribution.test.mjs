import test from 'node:test';
import assert from 'node:assert/strict';
import { contributionLine } from '../src/contribution.mjs';

function moment(overrides = {}) {
  return {
    type: 'museum.moment',
    source: 'garden-world',
    contextDelivery: 'archive-only',
    cursor: 7,
    ts: '2026-12-16T12:30:00.000Z',
    meta: { museum: { version: 1, summary: '花园新增一件展品。' } },
    ...overrides,
  };
}

const allowed = ['garden-world'];

test('accepts an authorized archive event and returns only the public fields', () => {
  const event = moment({
    attachments: [{ path: 'private.txt' }],
    text: 'ignored',
    role: 'system',
    meta: { museum: { version: 1, summary: '花园新增一件展品。', secret: 'ignored' } },
  });
  const before = structuredClone(event);
  assert.deepEqual(contributionLine(event, allowed), {
    id: 'x7',
    role: 'pet',
    kind: 'event',
    source: 'ext:garden-world',
    ts: event.ts,
    text: '花园新增一件展品。',
  });
  assert.deepEqual(event, before);
});

test('requires explicit array authorization', () => {
  for (const authorization of [undefined, [], null, 'garden-world', {}, ['other-world']]) {
    assert.equal(contributionLine(moment(), authorization), null);
  }
});

test('rejects reserved, prototype, and malformed world names even when authorized', () => {
  for (const source of [
    'desktop-pet', 'qqbot', 'imggen', 'fish-time-museum', 'console',
    '__proto__', 'prototype', 'constructor', 'Garden', 'garden_world',
    '-garden', 'garden-', 'garden--world', '1garden', '../garden',
    'https://garden', 'garden\n', '', null, 12,
  ]) {
    assert.equal(contributionLine(moment({ source }), [source]), null, String(source));
  }
  assert.notEqual(contributionLine(moment({ source: 'world-2' }), ['world-2']), null);
});

test('rejects invalid envelopes, cursors, metadata, and delivery modes', () => {
  for (const event of [
    null, undefined, [], 'event', {},
    moment({ type: 'other' }), moment({ contextDelivery: 'live' }),
    moment({ contextDelivery: undefined }), moment({ meta: null }),
    moment({ meta: { museum: { version: '1', summary: '事实' } } }),
    moment({ meta: { museum: { version: 2, summary: '事实' } } }),
    moment({ meta: { museum: {} } }),
    ...[0, -1, 1.5, '7', NaN, Infinity, Number.MAX_SAFE_INTEGER + 1].map(
      (cursor) => moment({ cursor }),
    ),
  ]) {
    assert.equal(contributionLine(event, allowed), null);
  }
  assert.notEqual(contributionLine(moment({ cursor: Number.MAX_SAFE_INTEGER }), allowed), null);
});

test('validates timestamps without date rollover or coercion', () => {
  for (const ts of [
    null, undefined, {}, new Date(), '', 'yesterday', '2026-02-30T00:00:00Z',
    '2026-13-01T00:00:00Z', '2026-12-16T24:00:00Z',
    NaN, Infinity, -1, 1.5, 8.64e15 + 1,
  ]) {
    assert.equal(contributionLine(moment({ ts }), allowed), null, String(ts));
  }
  for (const ts of [0, 1797424200000, '2026-12-16T12:30:00Z']) {
    assert.equal(contributionLine(moment({ ts }), allowed)?.ts, ts);
  }
});

test('rejects nontext, oversized, path, link, and control-bearing summaries', () => {
  for (const summary of [
    null, 42, {}, ['事实'], '', '   ', '字'.repeat(181),
    '../secret', './secret', '/tmp/file', 'C:\\private', '~',
    'https://example.com', 'www.example.com', 'example.com',
    'user@example.com', '127.0.0.1', 'file:secret', 'javascript:alert(1)',
    'ｈｔｔｐｓ：／／example.com', '事实\n另一行', '事实\t',
    '事实\u0000', '事实\u007f', '事实\u0085', '事实\u202e',
    '事实\u200b', '事实\u2028', '事实\ud800',
  ]) {
    const event = moment({ meta: { museum: { version: 1, summary } } });
    assert.equal(contributionLine(event, allowed), null, String(summary));
  }
  for (const summary of ['字'.repeat(180), '🌸'.repeat(180), '展品数量为 1.5 万件。']) {
    assert.equal(
      contributionLine(moment({ meta: { museum: { version: 1, summary } } }), allowed)?.text,
      summary,
    );
  }
});

test('ignores inherited fields and does not invoke required-field getters', () => {
  assert.equal(contributionLine(Object.create(moment()), allowed), null);
  assert.equal(contributionLine(moment({ meta: Object.create(moment().meta) }), allowed), null);
  assert.equal(contributionLine(moment({
    meta: { museum: Object.create({ version: 1, summary: '事实' }) },
  }), allowed), null);
  const event = moment();
  Object.defineProperty(event, 'source', {
    get() { throw new Error('must not run'); },
  });
  assert.equal(contributionLine(event, allowed), null);
  const nullPrototypeEvent = Object.assign(Object.create(null), moment());
  assert.notEqual(contributionLine(nullPrototypeEvent, allowed), null);
});
