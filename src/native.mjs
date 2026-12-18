const MAX_TEXT_LENGTH = 2000;
const MAX_NAME_LENGTH = 80;
const MAX_BEATS = 64;
const TOUCH_NAMES = new Map([
  ['poke', '戳一戳'],
  ['pet', '抚摸'],
  ['throw', '抛出'],
  ['drop', '放下'],
]);
const NAME_KEYS = ['zh-CN', 'zh_CN', 'zh-Hans', 'zh', 'en', 'en-US', 'en_US'];
const FAILED_STATUSES = new Set(['failed', 'failure', 'error', 'cancelled', 'canceled']);

function record(value) {
  if (value === null || typeof value !== 'object') return null;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return null;
  const descriptors = Object.getOwnPropertyDescriptors(value);
  if (Reflect.ownKeys(descriptors).some((key) => !Object.hasOwn(descriptors[key], 'value'))) {
    return null;
  }
  const result = Object.create(null);
  for (const key of Object.keys(descriptors)) result[key] = descriptors[key].value;
  return result;
}

function safeText(value, limit = MAX_TEXT_LENGTH) {
  if (typeof value !== 'string' || value.length > limit) return null;
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069<>]/u.test(value)) {
    return null;
  }
  const text = value.trim();
  return text.length > 0 ? text : null;
}

function validTime(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 && !Number.isNaN(new Date(value).getTime());
  }
  if (typeof value !== 'string' || value.length > 40) return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/u.exec(value);
  if (!match || !Number.isFinite(Date.parse(value))) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1];
}

function failed(value) {
  return value.ok === false || value.success === false || value.failed === true
    || (value.error !== undefined && value.error !== null && value.error !== false)
    || FAILED_STATUSES.has(value.status);
}

function sayText(beats) {
  if (!Array.isArray(beats) || beats.length === 0 || beats.length > MAX_BEATS) return null;
  const texts = [];
  for (let index = 0; index < beats.length; index += 1) {
    const descriptor = Object.getOwnPropertyDescriptor(beats, String(index));
    if (!descriptor || !Object.hasOwn(descriptor, 'value')) return null;
    const beat = record(descriptor.value);
    const text = beat && safeText(beat.text);
    if (!text) return null;
    texts.push(text);
  }
  return safeText(texts.join('\n'));
}

function figureName(value) {
  const names = record(value);
  if (!names) return null;
  for (const key of NAME_KEYS) {
    if (!Object.hasOwn(names, key)) continue;
    const text = safeText(names[key], MAX_NAME_LENGTH);
    if (text) return text;
  }
  return null;
}

export function desktopLine(e) {
  try {
    const event = record(e);
    if (!event || event.source !== 'desktop-pet'
      || !Number.isSafeInteger(event.cursor) || event.cursor <= 0
      || !validTime(event.ts)) return null;
    const meta = record(event.meta);
    if (!meta) return null;
    let role = 'user';
    let kind;
    let text;
    switch (event.type) {
      case 'desktop-pet.message':
      case 'desktop-pet.speech':
        kind = event.type === 'desktop-pet.speech' ? 'voice' : 'chat';
        text = safeText(meta.text);
        break;
      case 'desktop-pet.answer':
        if ((meta.dismissed !== undefined && meta.dismissed !== false)
          || meta.kind === 'dismissed' || meta.status === 'dismissed'
          || !safeText(meta.askId, 200)) return null;
        kind = 'chat';
        text = safeText(meta.text);
        break;
      case 'desktop-pet.self':
        if (meta.own !== undefined && meta.own !== true) return null;
        role = 'pet';
        kind = 'chat';
        if (meta.kind === 'say') {
          text = sayText(meta.beats);
          if (!text && (meta.beats === undefined || (Array.isArray(meta.beats) && meta.beats.length === 0))
            && Array.isArray(event.blobs) && event.blobs.some(blob => {
              const b = record(blob);
              return b && typeof b.handle === 'string' && b.handle.length > 0 && b.handle.length <= 240
                && typeof b.mime === 'string' && /^image\/(png|jpe?g|webp|gif)$/i.test(b.mime);
            })) text = '[图片]';
        }
        else if (meta.kind === 'ask') text = safeText(meta.question);
        else return null;
        break;
      case 'desktop-pet.touch': {
        const touch = record(meta.touch);
        if (!touch || !TOUCH_NAMES.has(touch.kind)
          || !Number.isSafeInteger(touch.count) || touch.count <= 0) return null;
        kind = 'touch';
        text = `[互动：${TOUCH_NAMES.get(touch.kind)} ×${touch.count}]`;
        break;
      }
      case 'desktop-pet.figure': {
        const figure = record(meta.figure);
        if (!figure || failed(meta) || failed(figure)
          || (figure.kind !== 'figure' && figure.kind !== 'dress')) return null;
        const name = figureName(figure.name);
        if (!name) return null;
        kind = 'figure';
        text = `[${figure.kind === 'figure' ? '形象' : '装扮'}：${name}]`;
        break;
      }
      default:
        return null;
    }
    if (!text) return null;
    return { role, id: `n${event.cursor}`, ts: event.ts, text, kind, source: 'native' };
  } catch {
    return null;
  }
}
