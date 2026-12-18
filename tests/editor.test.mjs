import test from 'node:test';
import assert from 'node:assert/strict';
import { selectMoments, localPage } from '../src/editor.mjs';

// 合成消息，时间以分钟为单位。图片引用没有路径或内容语义。
function chat(...rows) {
  return rows.map(([minute, role, text, image], i) => ({
    id: `m:${i}`, ts: new Date(Date.UTC(2026, 0, 1) + minute * 60_000).toISOString(),
    role, text, ...(image ? { image } : {}),
  }));
}
const pet = (minute, text, image) => [minute, 'pet', text, image];
const user = (minute, text, image) => [minute, 'user', text, image];

test('安静、单方、敷衍、泛笑和指令不成篇', () => {
  for (const rows of [
    [], [pet(0, '抱抱你'), pet(1, '我很委屈', 'x')],
    [user(0, '我今天很难过'), user(1, '好想你')],
    [pet(0, '早呀'), user(1, '早上好'), pet(2, '吃饭了吗'), user(3, '在吃了')],
    [pet(0, '', 'x'), user(1, '哈哈哈哈哈！😂'), user(2, '笑死我了')],
    [pet(0, '委屈巴巴'), user(1, '嗯嗯'), user(2, '收到')],
    [pet(0, '偷偷把被子卷走'), user(1, '哈哈哈'), user(2, 'ok')],
    [pet(0, '', 'x'), user(1, '/画一张超可爱的鱼'), pet(2, '好的')],
    [pet(0, '', 'x'), user(1, '帮我生成一张好看的壁纸')],
    [pet(0, '', 'x'), user(1, '这个')],
    [pet(0, '', 'x'), user(1, '这张')],
    [pet(0, '', 'x'), user(1, 'h'.repeat(1000) + '啊呀喂')],
    [user(0, '好漂亮！'), pet(1, '', 'x')],
    [user(0, '', 'x'), pet(1, '好漂亮！')],
  ]) assert.deepEqual(selectMoments(chat(...rows)), [], JSON.stringify(rows));
});

test('宠物发图要等具体回应，重复引用只留一幕，最高分优先', () => {
  const rows = chat(pet(0, '', 'A'), user(1, '好漂亮！'),
    pet(40, '', 'A'), user(41, '你把我画成面包了，气笑了'),
    pet(90, '', 'B'), user(91, '太可爱了，我要存下来'),
    pet(130, '', 'C'), user(131, '嗯'));
  const result = selectMoments(rows);
  assert.equal(result.length, 2);
  assert.deepEqual(result.map(m => m.messages[0].image), ['A', 'B']);
  assert.equal(result[0].messages[0], rows[2]);
  assert.equal(result[0].category, 'art');
  assert.equal(result[0].format, 'photo');
  assert.match(result[0].reasons.join(), /发图/);
  assert.ok(result[0].score > result[1].score);
});

test('不同图片可成拼贴，重复发送同一引用不算多图', () => {
  for (const [ref, format] of [['a', 'photo'], ['b', 'collage']]) {
    const [m] = selectMoments(chat(pet(0, '', 'a'), pet(1, '', ref), user(2, '配色真好看')));
    assert.equal(m.format, format);
    assert.equal(m.messages.length, ref === 'a' ? 2 : 3);
  }
});

test('无图的委屈、倾诉、安慰、气笑、动作和约定', () => {
  for (const [category, a, b] of [
    ['friction', pet(0, '哼，你都不理我，委屈！'), user(1, '刚才开会，对不起，抱抱你')],
    ['heart', user(0, '今天好累，压力好大'), pet(1, '我在呢，慢慢说')],
    ['heart', pet(0, '我也有点害怕'), user(1, '别怕，我陪着你')],
    ['heart', user(0, '最近真的有点累'), pet(1, '想说什么都可以，我在呢')],
    ['friction', pet(0, '你是不是忘了我'), user(1, '哪有，刚刚在开会呢')],
    ['fun', pet(0, '作业被我吃掉啦'), user(1, '你把我气笑了！')],
    ['fun', pet(0, '（偷偷叼来一朵花）'), user(1, '你也太可爱了吧')],
    ['other', user(0, '明年生日也来这里，好吗？'), pet(1, '拉钩，一言为定')],
  ]) {
    const rows = chat(a, b);
    const [m] = selectMoments(rows);
    assert.equal(m?.category, category, JSON.stringify(rows));
    assert.deepEqual(m.messages, rows);
    assert.ok(m.reasons.length && m.reasons.every(s => typeof s === 'string' && s.length));
  }
});

test('称呼只记本批首次观察，已知、重复、空称呼不加分', () => {
  const rows = chat(pet(0, '小泡泡！'), user(1, '到！'),
    pet(50, '小泡泡'), user(51, '怎么啦？'));
  assert.deepEqual(selectMoments(chat(user(0, '叫我小泡泡'), pet(1, '我在呢！')), {nicknames:['小泡泡']}), [])
  const opts = { nicknames: ['小泡泡', '', '   '] };
  const result = selectMoments(rows, opts);
  assert.equal(result.length, 1);
  assert.equal(result[0].category, 'nickname');
  assert.equal(result[0].format, 'ticket');
  assert.equal(result[0].messages[0], rows[0]);
  assert.match(result[0].reasons.join(), /本批.*观察.*小泡泡/);
  assert.doesNotMatch(result[0].reasons.join(), /第一次|有史以来/);
  assert.deepEqual(selectMoments(rows, { ...opts, seenNicknames: ['小泡泡'] }), []);
  assert.deepEqual(selectMoments(rows.slice(1), { nicknames: [''] }), []);
  const quiet = chat(pet(0, '小泡泡'), user(1, '嗯'), pet(50, '小泡泡'), user(51, '怎么了？'));
  assert.deepEqual(selectMoments(quiet, opts), []);
});

test('单个时间簇留一幕，指令、过期响应、超过十条的响应不拼接', () => {
  const same = chat(pet(0, '', 'a'), user(1, '好漂亮'), pet(2, '', 'b'), user(3, '好漂亮'));
  assert.equal(selectMoments(same).length, 1);
  for (const rows of [
    [pet(0, '', 'a'), user(16, '好漂亮')],
    [pet(0, '', 'a'), user(10, '嗯'), user(17, '好漂亮')],
    [pet(0, '', 'a'), user(1, '/reset'), user(2, '好漂亮')],
    [pet(0, '', 'a'), ...Array.from({ length: 9 }, (_, i) => user(i + 1, '嗯')), user(10, '好漂亮')],
  ]) assert.deepEqual(selectMoments(chat(...rows)), []);
  const exact = chat(pet(0, '', 'a'), ...Array.from({ length: 8 }, (_, i) => user(i + 1, '嗯')), user(15, '好漂亮'));
  assert.deepEqual(selectMoments(exact)[0].messages, exact);
});

test('连续聊天中，相邻的发图和回应不被整点或固定窗口拆开', () => {
  const rows = chat(user(0, '早'), pet(11, '早呀'), user(22, '嗯'),
    pet(30, '', 'photo'), user(31, '这张好漂亮！'));
  assert.deepEqual(selectMoments(rows)[0].messages, rows.slice(-2));
  const overlap = chat(pet(0, '偷偷叼来一朵花'), user(1, '好可爱'),
    user(14, '今天真的很难过'), pet(16, '抱抱你，我也很委屈'), user(17, '对不起，别哭'));
  const picked = selectMoments(overlap).flatMap(m => m.messages);
  assert.ok(picked.length >= 2);
  assert.equal(new Set(picked).size, picked.length);
});

test('降序、稳定键、原对象连续切片、默认上限和只读输入', () => {
  const rows = chat(pet(0, '我把枕头吃了'), user(1, '被你气笑了'),
    pet(40, '', 'x'), user(41, '好漂亮'),
    user(80, '难过，想哭'), pet(81, '抱抱你'),
    pet(120, '泡泡'), user(121, '怎么啦'));
  rows.forEach(Object.freeze);
  Object.freeze(rows);
  const opts = Object.freeze({ nicknames: Object.freeze(['泡泡']), seenNicknames: Object.freeze([]) });
  const all = selectMoments(rows, { ...opts, limit: 9 });
  assert.deepEqual(all.map(m => m.category), ['nickname', 'heart', 'art', 'fun']);
  assert.deepEqual(selectMoments(rows, opts), all.slice(0, 3));
  assert.deepEqual(selectMoments(rows, { ...opts, limit: 1 }), all.slice(0, 1));
  assert.deepEqual(selectMoments(rows, { limit: 0 }), []);
  assert.equal(new Set(all.map(m => m.key)).size, all.length);
  for (const [i, moment] of all.entries()) {
    assert.ok(Number.isFinite(moment.score) && (!i || moment.score <= all[i - 1].score));
    assert.ok(typeof moment.key === 'string' && moment.key);
    const start = rows.indexOf(moment.messages[0]);
    moment.messages.forEach((line, index) => assert.equal(line, rows[start + index]));
    assert.equal(selectMoments(moment.messages, opts)[0].key, moment.key);
  }
});

test('本地页保留原文、空格和换行，不解读或泄露图片引用', () => {
  const rows = chat(pet(0, '', 'opaque:secret'), user(1, '  配色好美！\n我收藏了。  '));
  const [moment] = selectMoments(rows);
  const page = localPage(Object.freeze(moment), '鱼鱼');
  assert.deepEqual(page.paragraphs, ['鱼鱼：［图片］', `我：${rows[1].text}`]);
  assert.equal(page.format, 'photo');
  assert.match(page.title, /鱼鱼/);
  assert.doesNotMatch(JSON.stringify(page), /opaque|secret/);
  assert.deepEqual(page, localPage(moment, '鱼鱼'));
  for (const category of ['art', 'nickname', 'heart', 'friction', 'fun', 'other']) {
    const p = localPage({ ...moment, category }, '小鱼');
    assert.ok(['honey', 'rose', 'sage', 'dusk'].includes(p.accent));
    assert.ok(['star', 'cloud', 'moon', 'flower', 'heart', 'none'].includes(p.sticker));
    assert.ok(p.title && p.caption);
  }
});
