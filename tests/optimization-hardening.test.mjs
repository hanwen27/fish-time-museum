import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { safeImageSrc } from '../src/panel.js';
import { fishdailyRows } from '../src/life-fishdaily.mjs';

test('package.json is publish-ready with zh/en locales and screenshots', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.private, false);
  assert.equal(pkg.author, 'zaocan');
  assert.equal(pkg.cortico.kind, 'world');
  assert.equal(pkg.cortico.api, 6);
  assert.ok(pkg.cortico.locales.zh?.displayName);
  assert.ok(pkg.cortico.locales.en?.displayName);
  assert.equal(pkg.cortico.screenshots?.length, 3);
});

test('safeImageSrc allows safe image data URIs and relative paths while rejecting unsafe schemes', () => {
  assert.equal(safeImageSrc('data:image/png;base64,AAAA'), 'data:image/png;base64,AAAA');
  assert.equal(safeImageSrc('https://example.com/a.png'), 'https://example.com/a.png');
  assert.equal(safeImageSrc('assets/painting.png'), 'assets/painting.png');
  assert.equal(safeImageSrc('javascript:alert(1)'), '');
  assert.equal(safeImageSrc('data:text/html,<script>alert(1)</script>'), '');
});

test('fishdailyRows keeps newest 366 dates even when ascending archive exceeds 366 days', () => {
  const days = {};
  for (let i = 0; i < 380; i += 1) {
    const d = new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10);
    days[d] = {
      events: [{ id: `ev_${i}`, at: Date.UTC(2025, 0, 1 + i), time: '12:00', kind: 'life_done', title: `第${i}天记录`, detail: '散步', badge: '日常' }],
    };
  }
  const rows = fishdailyRows({ days });
  assert.equal(rows.length, 366);
  assert.ok(rows.some((r) => r.key.endsWith(':ev_379')));
  assert.ok(!rows.some((r) => r.key.endsWith(':ev_0')));
});

test('0.2.0 expressive journal marks and left sticker note are compiled safely with zero innerHTML', () => {
  const js = readFileSync(new URL('../dist/webui.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../dist/webui.css', import.meta.url), 'utf8');
  assert.doesNotMatch(js, /innerHTML|outerHTML|document\.write/);
  assert.match(js, /appendInkMarks/);
  assert.match(js, /left-note/);
  assert.match(css, /\.ftm-hl\b/);
  assert.match(css, /\.ftm-wavy\b/);
  assert.match(css, /\.ftm-del\b/);
  assert.match(css, /\.ftm-left-note\b/);
});
