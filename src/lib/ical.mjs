import {romeOffset} from './time.mjs';

// Lettura (sola lettura) dell'indirizzo segreto iCal di Google Calendar.
const unescape = s => String(s ?? '').replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();

function toEpoch(value, params = {}) {
 const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(value ?? '');
 if (!m) return null; // giornate intere: non sono fasce orarie
 const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
 if (m[7] === 'Z' || params.TZID === 'UTC') return Math.floor(wall / 1000);
 let guess = wall - romeOffset(wall);
 guess = wall - romeOffset(guess);
 return Math.floor(guess / 1000);
}

export function parseIcs(text) {
 const lines = String(text).replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
 const events = [];
 let cur = null;
 for (const line of lines) {
  if (line === 'BEGIN:VEVENT') { cur = {}; continue; }
  if (line === 'END:VEVENT') {
   if (cur?.UID && cur.DTSTART && cur.DTEND && cur.STATUS?.val !== 'CANCELLED' && !cur.RECURRENCE) {
    const s = toEpoch(cur.DTSTART.val, cur.DTSTART.params), e = toEpoch(cur.DTEND.val, cur.DTEND.params);
    if (s !== null && e !== null && e > s) events.push({id: `ical:${cur.UID.val}`, summary: unescape(cur.SUMMARY?.val), start: s, end: e, recurring: !!cur.RRULE});
   }
   cur = null; continue;
  }
  if (!cur) continue;
  const i = line.indexOf(':');
  if (i < 0) continue;
  const [name, ...rest] = line.slice(0, i).split(';');
  cur[name.toUpperCase()] = {val: line.slice(i + 1), params: Object.fromEntries(rest.map(p => p.split('=')))};
  if (name.toUpperCase() === 'RECURRENCE-ID') cur.RECURRENCE = true;
 }
 return events;
}

export async function readIcal(url, fromSec, toSec, fetcher = fetch) {
 const res = await fetcher(url, {headers: {Accept: 'text/calendar'}});
 if (!res.ok) throw new Error(`iCal ${res.status}`);
 return parseIcs(await res.text())
  .filter(e => e.end > fromSec && e.start < toSec)
  .map(e => ({id: e.id, summary: e.summary, start: {dateTime: new Date(e.start * 1000).toISOString()}, end: {dateTime: new Date(e.end * 1000).toISOString()}}));
}
