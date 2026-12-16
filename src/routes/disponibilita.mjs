import {fail, integer, json, readJson} from '../lib/http.mjs';
import {romeDay, romeDayStart, romeWall, romeWeekStart, romeWeekday} from '../lib/time.mjs';
import {notify, notifyOrganizers} from '../lib/notify.mjs';
import {sendPush} from '../lib/webpush.mjs';
import {readIcal} from '../lib/ical.mjs';
import {configured, listEvents, insertEvent, deleteEvent, AVAILABILITY_COLOR} from '../lib/gcal.mjs';

const DAYS_AHEAD = 90;
const DAY_NAMES = ['lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica'];
const hhmm = sec => { const w = romeWall(sec * 1000); return `${String(w.getUTCHours()).padStart(2, '0')}:${String(w.getUTCMinutes()).padStart(2, '0')}`; };

// Orari reali della sede nei prossimi 14 giorni: fasce unite, senza nomi (è la pagina che vede chiunque).
export async function publicHours({db}) {
 const now = Math.floor(Date.now() / 1000);
 const start = romeDayStart(now * 1000);
 const {results} = await db.prepare('SELECT starts_at AS s, ends_at AS e FROM availability WHERE ends_at > ? AND starts_at < ? ORDER BY starts_at').bind(now, start + 14 * 86400).all();
 const days = new Map();
 for (const r of results) {
  const day = romeDay(r.s * 1000);
  const list = days.get(day) ?? [];
  const last = list.at(-1);
  if (last && r.s <= last.e) last.e = Math.max(last.e, r.e); else list.push({s: r.s, e: r.e});
  days.set(day, list);
 }
 const out = [];
 for (let i = 0; i < 14; i++) {
  const ms = (start + i * 86400 + 43200) * 1000;
  const date = romeDay(ms);
  out.push({date, weekday: romeWeekday(ms), slots: (days.get(date) ?? []).map(x => ({from: hhmm(x.s), to: hhmm(x.e)}))});
 }
 return json({days: out});
}

// Per i soci: chi apre, con i nomi.
export async function list({env, db, member}) {
 const now = Math.floor(Date.now() / 1000);
 const start = romeDayStart(now * 1000);
 const {results} = await db.prepare(`SELECT a.id, a.starts_at AS startsAt, a.ends_at AS endsAt, a.member_id AS memberId,
   COALESCE(m.pseudonym, NULLIF(a.label, ''), 'Qualcuno') AS name FROM availability a LEFT JOIN members m ON m.id = a.member_id
   WHERE a.ends_at > ? AND a.starts_at < ? ORDER BY a.starts_at`).bind(now, start + 28 * 86400).all();
 return json({slots: results.map(r => ({...r, mine: r.memberId === member.id, memberId: undefined})), calendarWrite: configured(env)});
}

export async function create({request, env, db, member}) {
 const body = await readJson(request);
 const now = Math.floor(Date.now() / 1000);
 const startsAt = integer(body.startsAt, 'Inizio', {min: now - 6 * 3600, max: now + DAYS_AHEAD * 86400});
 const endsAt = integer(body.endsAt, 'Fine', {min: startsAt + 1800, max: startsAt + 14 * 3600});
 if (endsAt <= now) fail(400, 'La fascia è già passata.');
 const clash = await db.prepare('SELECT 1 AS x FROM availability WHERE member_id = ? AND starts_at < ? AND ends_at > ?').bind(member.id, endsAt, startsAt).first();
 if (clash) fail(409, 'Hai già una disponibilità in quella fascia.');
 const res = await db.prepare(`INSERT INTO availability (member_id, starts_at, ends_at, source) VALUES (?, ?, ?, 'app')`).bind(member.id, startsAt, endsAt).run();
 const id = res.meta.last_row_id;
 if (configured(env)) {
  try {
   const gcal = await insertEvent(env, `${member.pseudonym} disponibile`, startsAt, endsAt);
   if (gcal) await db.prepare('UPDATE availability SET gcal_id = ? WHERE id = ?').bind(gcal, id).run();
  } catch (error) { console.warn('Calendar: scrittura non riuscita', String(error)); }
 }
 return json({id}, 201);
}

export async function remove({env, db, member, params}) {
 const row = await db.prepare('SELECT id, member_id, gcal_id FROM availability WHERE id = ?').bind(Number(params.id)).first();
 if (!row) fail(404, 'Disponibilità non trovata.');
 if (row.member_id !== member.id && member.role !== 'organizer') fail(403, 'Puoi togliere solo le tue disponibilità.');
 if (row.gcal_id && !configured(env)) fail(409, 'Questa disponibilità arriva dal Google Calendar: toglila da lì e sparirà anche qui.');
 await db.prepare('DELETE FROM availability WHERE id = ?').bind(row.id).run();
 if (row.gcal_id && configured(env)) {
  try { await deleteEvent(env, row.gcal_id); } catch (error) { console.warn('Calendar: cancellazione non riuscita', String(error)); }
 }
 return json({ok: true});
}

// Finestra di apertura di oggi, se qualcuno ha dato la disponibilità (altrimenti vale l'orario di sempre).
export async function todaysWindow(db, ms) {
 const start = romeDayStart(ms);
 const row = await db.prepare('SELECT MIN(starts_at) AS f, MAX(ends_at) AS t FROM availability WHERE starts_at >= ? AND starts_at < ?').bind(start, start + 86400).first();
 return row?.f ? {from: row.f, to: row.t} : null;
}

const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const FILLER = new Set(['aula', 'studio', 'apertura', 'apro', 'aprire', 'sede', 'di', 'per', 'da', 'e', 'in']);

// «Giandisponibile», «Giorgia disponibile»: si toglie la parola disponibile e si cerca il nome fra i soci.
export function whoIs(summary, creatorEmail, members) {
 const cleaned = norm(summary).replace(/disponibilita|disponibile/g, ' ').split(' ').filter(w => w && !FILLER.has(w));
 const hits = new Set();
 for (const word of cleaned.filter(w => w.length >= 3)) {
  for (const m of members) {
   const names = [...norm(m.pseudonym).split(' '), norm(m.full_name).split(' ')[0]].filter(n => n.length >= 3);
   if (names.some(n => n === word || n.startsWith(word) || word.startsWith(n))) hits.add(m.id);
  }
 }
 if (hits.size === 1) return {memberId: [...hits][0], label: ''};
 const byEmail = creatorEmail ? members.filter(m => m.email.toLowerCase() === String(creatorEmail).toLowerCase()) : [];
 if (byEmail.length === 1) return {memberId: byEmail[0].id, label: ''};
 return {memberId: null, label: String(summary ?? '').replace(/disponibil\w*/gi, '').trim().slice(0, 40)};
}

// Una disponibilità è un evento verde oppure con «disponibile» o «aula studio» nel titolo: così nessuno deve cambiare abitudini.
export const isAvailability = e => e.colorId === AVAILABILITY_COLOR || /disponibil|aula studio/i.test(e.summary ?? '');

// Ogni 15 minuti: il Calendar entra nell'app, e ciò che è nato nell'app e non è ancora nel Calendar ci va.
export async function syncCalendar(env, nowMs = Date.now(), fetcher = fetch) {
 let writable = configured(env);
 let warning = '';
 if (!writable && !env.GOOGLE_ICAL_URL) return {skipped: true};
 const now = Math.floor(nowMs / 1000);
 const from = romeDayStart(nowMs);
 const to = from + DAYS_AHEAD * 86400;
 let all;
 if (writable) {
  try { all = await listEvents(env, from, to, fetcher); } catch (error) {
   // Collegamento in scrittura rotto: si continua a leggere dal link iCal, se c'è, e si dice perché la scrittura non va.
   if (!env.GOOGLE_ICAL_URL) throw error;
   warning = String(error.message ?? error).slice(0, 120);
   writable = false;
  }
 }
 if (!all) all = await readIcal(env.GOOGLE_ICAL_URL, from, to, fetcher);
 const events = all.filter(isAvailability);
 const {results: members} = await env.DB.prepare(`SELECT id, email, pseudonym, COALESCE(full_name, '') AS full_name FROM members WHERE status = 'approved'`).all();
 const {results: rows} = await env.DB.prepare('SELECT id, gcal_id, starts_at, ends_at FROM availability WHERE starts_at >= ? AND starts_at < ?').bind(from, to).all();
 const known = new Map(rows.filter(r => r.gcal_id).map(r => [r.gcal_id, r]));
 const seen = new Set();
 let added = 0, changed = 0, removed = 0, pushed = 0;
 for (const e of events) {
  const s = Math.floor(Date.parse(e.start.dateTime) / 1000), t = Math.floor(Date.parse(e.end.dateTime) / 1000);
  if (!(t > s) || t - s > 86400) continue;
  seen.add(e.id);
  const row = known.get(e.id);
  if (!row) {
   const who = whoIs(e.summary, e.creator?.email, members);
   await env.DB.prepare(`INSERT OR IGNORE INTO availability (member_id, label, starts_at, ends_at, source, gcal_id) VALUES (?, ?, ?, ?, 'calendar', ?)`).bind(who.memberId, who.label, s, t, e.id).run();
   added++;
  } else if (row.starts_at !== s || row.ends_at !== t) {
   await env.DB.prepare('UPDATE availability SET starts_at = ?, ends_at = ? WHERE id = ?').bind(s, t, row.id).run();
   changed++;
  }
 }
 for (const [gcal, row] of known) {
  if (!seen.has(gcal)) { await env.DB.prepare('DELETE FROM availability WHERE id = ?').bind(row.id).run(); removed++; }
 }
 const {results: pending} = !writable ? {results: []} : await env.DB.prepare(`SELECT a.id, a.starts_at, a.ends_at, COALESCE(m.pseudonym, NULLIF(a.label, ''), 'Disponibilità') AS name
  FROM availability a LEFT JOIN members m ON m.id = a.member_id WHERE a.gcal_id IS NULL AND a.ends_at > ?`).bind(now).all();
 for (const r of pending) {
  const gcal = await insertEvent(env, `${r.name} disponibile`, r.starts_at, r.ends_at, fetcher);
  if (gcal) { await env.DB.prepare('UPDATE availability SET gcal_id = ? WHERE id = ?').bind(gcal, r.id).run(); pushed++; }
 }
 return {added, changed, removed, pushed, ...(warning ? {warning} : {})};
}

// Un'ora prima: chi ha dato la disponibilità riceve il promemoria per aprire.
export async function sendOpenerReminders(env, nowMs = Date.now()) {
 const now = Math.floor(nowMs / 1000);
 const {results} = await env.DB.prepare(`SELECT a.id, a.member_id AS memberId, a.starts_at AS startsAt FROM availability a JOIN members m ON m.id = a.member_id
  WHERE m.status = 'approved' AND a.starts_at > ? AND a.starts_at <= ?`).bind(now + 45 * 60, now + 60 * 60).all();
 let sent = 0;
 for (const r of results) {
  const claim = await env.DB.prepare(`INSERT OR IGNORE INTO reminders_sent (kind, ref, member_id, sent_at) VALUES ('apertura-1h', ?, ?, ?)`).bind(String(r.id), r.memberId, now).run();
  if (!claim.meta.changes) continue;
  const text = `Fra un'ora, alle ${hhmm(r.startsAt)}, ti sei messo a disposizione per aprire la sede. Non dimenticare le chiavi!`;
  await notify(env.DB, r.memberId, {kind: 'promemoria', level: 'info', title: 'Tocca a te aprire la sede', body: text});
  await sendPush(env, env.DB, r.memberId, {title: 'Tocca a te aprire la sede', body: text, url: '/#disponibilita'});
  sent++;
 }
 return sent;
}

// Il sabato alle 10: chi si occupa delle aperture riceve i giorni della settimana dopo ancora senza nessuno.
export async function sendWeeklyAvailabilityReminder(env, nowMs = Date.now()) {
 const wall = romeWall(nowMs);
 if (romeWeekday(nowMs) !== 5 || wall.getUTCHours() !== 10 || wall.getUTCMinutes() >= 15) return 0;
 const now = Math.floor(nowMs / 1000);
 const monday = romeWeekStart(nowMs) + 7 * 86400;
 const {results: slots} = await env.DB.prepare('SELECT starts_at AS s FROM availability WHERE starts_at >= ? AND starts_at < ?').bind(monday, monday + 7 * 86400).all();
 const covered = new Set(slots.map(r => romeDay(r.s * 1000)));
 const missing = [];
 for (let i = 0; i < 7; i++) {
  const ms = (monday + i * 86400 + 43200) * 1000;
  if (!covered.has(romeDay(ms))) missing.push(DAY_NAMES[i]);
 }
 if (!missing.length) return 0;
 const list = missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(', ')} e ${missing.at(-1)}`;
 const {results: people} = await env.DB.prepare(`SELECT DISTINCT m.id FROM members m WHERE m.status = 'approved' AND (m.role = 'organizer'
   OR EXISTS (SELECT 1 FROM availability a WHERE a.member_id = m.id AND a.starts_at > ?))`).bind(now - 60 * 86400).all();
 const ref = romeDay(monday * 1000);
 let sent = 0;
 for (const p of people) {
  const claim = await env.DB.prepare(`INSERT OR IGNORE INTO reminders_sent (kind, ref, member_id, sent_at) VALUES ('disponibilita-sett', ?, ?, ?)`).bind(ref, p.id, now).run();
  if (!claim.meta.changes) continue;
  const text = `Per la prossima settimana nessuno ha ancora dato la disponibilità per: ${list}. Segna la tua!`;
  await notify(env.DB, p.id, {kind: 'promemoria', level: 'info', title: 'Disponibilità della prossima settimana', body: text});
  await sendPush(env, env.DB, p.id, {title: 'Disponibilità della prossima settimana', body: text, url: '/#disponibilita'});
  sent++;
 }
 return sent;
}

// Per i referenti: «Sincronizza ora» mostra subito se il collegamento con il Calendar funziona.
export async function syncNow({env}) {
 if (!configured(env) && !env.GOOGLE_ICAL_URL) return json({ok: false, message: 'Il collegamento con Google Calendar non è ancora impostato.'});
 try {
  const r = await syncCalendar(env);
  return json({ok: true, mode: configured(env) && !r.warning ? 'lettura e scrittura' : 'sola lettura', ...r});
 } catch (error) {
  return json({ok: false, message: `Il Calendar non risponde: ${String(error.message ?? error).slice(0, 80)}`});
 }
}
