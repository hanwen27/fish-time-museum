import {isWorldChannel} from './world-kind.mjs'
const CHANNELS = new Set(['qq', 'native', 'studio']);
const DEFAULT_TZ = 'Asia/Shanghai';

function dateFormatter(tz) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: typeof tz === 'string' ? tz : DEFAULT_TZ,
      year: 'numeric', month: '2-digit', day: '2-digit',
    });
  } catch {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: DEFAULT_TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    });
  }
}

function timestamp(value) {
  if (typeof value !== 'string') return NaN;
  // Require an explicit offset: never interpret input in the machine's timezone.
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!match) return NaN;
  const [, year, month, day, hour, minute, second = '0'] = match;
  const leap = +year % 4 === 0 && (+year % 100 !== 0 || +year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (+month < 1 || +month > 12 || +day < 1 || +day > days[+month - 1]
      || +hour > 23 || +minute > 59 || +second > 59) return NaN;
  return Date.parse(value);
}

function describe(candidate, index, formatter) {
  if (!candidate || typeof candidate !== 'object'
      || typeof candidate.key !== 'string' || !candidate.key.trim()
      || (!CHANNELS.has(candidate.channel)&&!isWorldChannel(candidate.channel))
      || typeof candidate.score !== 'number' || !Number.isFinite(candidate.score)
      || typeof candidate.category !== 'string' || !Array.isArray(candidate.messages)) return null;
  if (!candidate.messages.length) return null;

  const ids = new Set();
  let latest = -Infinity;
  for (const message of candidate.messages) {
    if (!message || typeof message !== 'object'
        || typeof message.id !== 'string' || !message.id.trim()
        || typeof message.text !== 'string'
        || (message.image !== undefined && typeof message.image !== 'string')) return null;
    const time = timestamp(message.ts);
    if (!Number.isFinite(time)) return null;
    ids.add(message.id);
    latest = Math.max(latest, time);
  }
  return {
    candidate, index, ids, latest,
    day: Number.isFinite(latest) ? formatter.format(latest) : null,
    artwork: candidate.channel === 'studio',
  };
}

function byQuality(a, b) {
  if (a.candidate.score !== b.candidate.score) return a.candidate.score > b.candidate.score ? -1 : 1;
  if (a.latest !== b.latest) return a.latest > b.latest ? -1 : 1;
  return a.index - b.index;
}

/**
 * Rank only supplied, already-redacted candidates; return their original references.
 * category is the caller's emotion/theme label; no emotions or stories are invented.
 * tz controls calendar-day diversity. Invalid timezones fall back to Asia/Shanghai.
 */
export function rankHistory(candidates, limit = 12, tz = DEFAULT_TZ) {
  if (!Array.isArray(candidates) || typeof limit !== 'number'
      || !Number.isFinite(limit) || limit < 1) return [];
  const capacity = Math.min(24, Math.floor(limit));
  const formatter = dateFormatter(tz);
  const entries = [];
  candidates.forEach((candidate, index) => {
    const entry = describe(candidate, index, formatter);
    if (entry) entries.push(entry);
  });
  entries.sort(byQuality);

  const result = [];
  const keys = new Set();
  const ids = new Set();
  const dates = new Map();
  const channels = new Map();
  const categories = new Map();
  const count = (map, key) => map.get(key) ?? 0;
  const add = (map, key) => map.set(key, count(map, key) + 1);
  const conflicts = entry => keys.has(entry.candidate.key) || [...entry.ids].some(id => ids.has(id));

  function select(pool, quota) {
    // Scale before subtracting to avoid overflow even for extreme finite scores.
    const scale = Math.max(1, ...pool.map(entry => Math.abs(entry.candidate.score)));
    const scores = pool.map(entry => entry.candidate.score / scale);
    const low = Math.min(0, ...scores);
    const high = Math.max(0, ...scores);
    const range = high - low || 1;
    let picked = 0;
    while (pool.length && result.length < capacity && picked < quota) {
      let bestIndex = -1;
      let bestValue = -Infinity;
      for (let index = 0; index < pool.length; index++) {
        const entry = pool[index];
        if (conflicts(entry)) continue;
        const value = (entry.candidate.score / scale - low) / range
          - (entry.day === null ? 0 : 0.75 * count(dates, entry.day))
          - 0.18 * count(channels, entry.candidate.channel)
          - 0.25 * count(categories, entry.candidate.category);
        if (value > bestValue) {
          bestIndex = index;
          bestValue = value;
        }
      }
      if (bestIndex < 0) break;
      const [entry] = pool.splice(bestIndex, 1);
      result.push(entry.candidate);
      keys.add(entry.candidate.key);
      entry.ids.forEach(id => ids.add(id));
      if (entry.day !== null) add(dates, entry.day);
      add(channels, entry.candidate.channel);
      add(categories, entry.candidate.category);
      picked++;
    }
  }

  // Preserve at least one standalone drawing when the user chose the archive.
  // Ordinary exchanges fill empty places after the stronger highlights.
  const art=entries.filter(entry=>entry.artwork)
  const stories=entries.filter(entry=>!entry.artwork&&!entry.candidate.soft)
  select(stories,art.length&&capacity>1?capacity-1:capacity)
  select(art,Math.ceil(capacity/4))
  select(entries.filter(entry=>entry.candidate.soft),capacity-result.length)
  select(art,capacity-result.length)
  return result;
}
