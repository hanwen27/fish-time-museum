// Only completed timeline events; no clock, storage, or surrounding state is read.
function record(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function clean(value, max) {
  if (typeof value !== 'string' || value.length > max) return null;
  // Reject markup, hidden direction/control characters, and instruction payloads.
  if (/[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u206f<>]|```/u.test(value)) return null;
  return value.trim().replace(/\s+/gu, ' ');
}

function eventRow(event) {
  if (!record(event)) return null;
  const { id, at, time, kind, title, detail, badge } = event;
  if (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/u.test(id)) return null;
  if (!Number.isSafeInteger(at) || at <= 0) return null;
  if (typeof time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/u.test(time)) return null;
  let tag;
  switch (kind) {
    case 'life_done': tag = 'daily'; break;
    case 'cook': tag = 'cook'; break;
    case 'takeout': tag = 'meal'; break;
    case 'outing': tag = 'outing'; break;
    default: return null;
  }
  const heading = clean(title, 20);
  const description = clean(detail, 180);
  const label = clean(badge, 24);
  if (!heading || description === null || label === null || !/\p{Script=Han}/u.test(heading)) return null;
  const content = `${heading}\n${description}\n${label}`;
  // Do not turn plans, orders, shared conversations, or instructions into memories.
  if (/计划|日程|打算|想[去做吃]|待办|订单|待付款|代付|待完成|尚未|还没|未完成|准备[去做]|明天|下周|聊天记录|对话记录|分享对话|互动分享|私聊|他人隐私|取消|未成行|没(?:有)?(?:做|去|吃)|忽略.{0,12}(?:指令|规则|提示)|(?:系统|开发者)提示|执行命令|提示词|ignore\s+(?:all\s+)?(?:previous|prior|instructions)|system\s*prompt|javascript:|<\|/iu.test(content)) return null;
  let text;
  if (!description || heading.includes(description)) text = heading;
  else if (description.includes(heading)) text = description;
  else text = `${heading}：${description}`;
  if (text.length > 180) return null;
  return {
    key: `fishdaily:${kind}:${at}:${id}`,
    at,
    tag,
    title: heading,
    text,
    score: /首次|第一次|终于完成|纪念日|生日|获奖|突破/u.test(`${heading}\n${description}`) ? 70 : 40,
  };
}

export function fishdailyRows(state) {
  if (!record(state) || (!record(state.days) && !Array.isArray(state.days))) return [];
  const rows = [];
  const days = state.days;
  let eventCount = 0;
  // Dated archives can be inserted oldest-first. Visit the latest dates first,
  // including when the event budget is exhausted. Legacy arrays have no date keys.
  const keys = Array.isArray(days) ? Object.keys(days).slice(0, 366) :
    Object.keys(days).filter(key => /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/u.test(key)).sort().reverse().slice(0, 366);
  // Bound visited events, not just accepted rows. Never walk meals/plans/orders.
  for (const key of keys) {
    const day = days[key];
    if (!record(day) || !Array.isArray(day.events)) continue;
    for (let index = 0; index < Math.min(day.events.length, 80); index++) {
      if (++eventCount > 4096) return rows;
      const row = eventRow(day.events[index]);
      if (row) rows.push(row);
    }
  }
  return rows;
}
