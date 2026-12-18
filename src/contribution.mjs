const RESERVED_SOURCES = new Set([
  'desktop-pet',
  'qqbot',
  'imggen',
  'fish-time-museum',
  'console',
  '__proto__',
  'prototype',
  'constructor',
]);

const WORLD_ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const UNSAFE_CHARACTERS = /[\p{Cc}\p{Cf}\p{Cs}\u2028\u2029]/u;
const PATH_OR_LINK = /[\/\\]|(?:^|\s)[.~]{1,2}(?:$|\s)|[a-z][a-z0-9+.-]*:|www\.|(?:[\p{L}\p{N}-]+\.)+[\p{L}]{2,63}|(?:\d{1,3}\.){3}\d{1,3}/iu;
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

function ownValue(object, key) {
  if (object === null || typeof object !== 'object' || Array.isArray(object)) {
    return undefined;
  }
  return Object.getOwnPropertyDescriptor(object, key)?.value;
}

function validTime(timestamp) {
  if (typeof timestamp === 'number') {
    return Number.isSafeInteger(timestamp) && timestamp >= 0 && timestamp <= 8.64e15;
  }
  if (typeof timestamp !== 'string' || !ISO_TIME.test(timestamp)) {
    return false;
  }
  const milliseconds = Date.parse(timestamp);
  if (!Number.isFinite(milliseconds)) {
    return false;
  }
  const local = timestamp.replace(/[+-]\d{2}:\d{2}$/, 'Z');
  const canonical = local.includes('.') ? local : local.replace('Z', '.000Z');
  return new Date(local).toISOString() === canonical;
}

export function contributionLine(event, allowed = []) {
  try {
    const worldId = ownValue(event, 'source');
    const cursor = ownValue(event, 'cursor');
    const timestamp = ownValue(event, 'ts');
    const museum = ownValue(ownValue(event, 'meta'), 'museum');
    const summary = ownValue(museum, 'summary');

    if (
      ownValue(event, 'type') !== 'museum.moment' ||
      typeof worldId !== 'string' ||
      !WORLD_ID.test(worldId) ||
      UNSAFE_CHARACTERS.test(worldId) ||
      RESERVED_SOURCES.has(worldId) ||
      !Array.isArray(allowed) ||
      !Array.prototype.includes.call(allowed, worldId) ||
      ownValue(event, 'contextDelivery') !== 'archive-only' ||
      !Number.isSafeInteger(cursor) ||
      cursor <= 0 ||
      !validTime(timestamp) ||
      ownValue(museum, 'version') !== 1 ||
      typeof summary !== 'string' ||
      summary.trim().length === 0 ||
      Array.from(summary).length > 180 ||
      UNSAFE_CHARACTERS.test(summary) ||
      PATH_OR_LINK.test(summary.normalize('NFKC'))
    ) {
      return null;
    }

    return {
      id: `x${cursor}`,
      role: 'pet',
      kind: 'event',
      source: `ext:${worldId}`,
      ts: timestamp,
      text: summary,
    };
  } catch {
    return null;
  }
}
