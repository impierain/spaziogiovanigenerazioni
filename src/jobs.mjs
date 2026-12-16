// Lavori pianificati (Cron Trigger giornaliero): promemoria delle attività e riepilogo settimanale ai referenti.
import {notify} from './lib/notify.mjs';
import {sendPush} from './lib/webpush.mjs';
import {recordAccess} from './routes/accessi.mjs';
import {announceIfAlreadyOpen} from './routes/aula.mjs';
import {syncCalendar, sendOpenerReminders, sendWeeklyAvailabilityReminder} from './routes/disponibilita.mjs';
import {getSetting} from './routes/space.mjs';
import {mailMember, stillInsideEmail, notificationsEmail} from './lib/emails.mjs';
import {romeDay, romeWeekday} from './lib/time.mjs';

const when = sec => new Intl.DateTimeFormat('it-IT', {timeZone: 'Europe/Rome', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit'}).format(new Date(sec * 1000));

export async function sendReminders(env, nowMs = Date.now()) {
 const db = env.DB;
 const now = Math.floor(nowMs / 1000);
 const {results} = await db.prepare(`SELECT a.id AS activityId, a.name, a.starts_at AS startsAt, b.member_id AS memberId
  FROM activities a JOIN bookings b ON b.activity_id = a.id AND b.status = 'confirmed'
  JOIN members m ON m.id = b.member_id AND m.status = 'approved'
  WHERE a.status = 'published' AND a.starts_at > ? AND a.starts_at <= ?
   AND a.reminder1_min IS NULL AND a.reminder2_min IS NULL`).bind(now, now + 36 * 3600).all();
 let sent = 0;
 for (const r of results) {
  const res = await db.prepare(`INSERT OR IGNORE INTO reminders_sent (kind, ref, member_id) VALUES ('activity', ?, ?)`).bind(r.activityId, r.memberId).run();
  if (!res.meta.changes) continue;
  sent++;
  await notify(db, r.memberId, {kind: 'promemoria', level: 'info', title: `Domani o oggi: ${r.name}`, body: when(r.startsAt)});
 }
 return sent;
}

const MISSED_AFTER = 3600; // un promemoria già scaduto da più di un'ora (es. impostato tardi) non parte

const lead = minutes => {
 if (minutes % 1440 === 0) { const d = minutes / 1440; return d === 1 ? 'tra 1 giorno' : `tra ${d} giorni`; }
 if (minutes % 60 === 0) { const h = minutes / 60; return h === 1 ? 'tra 1 ora' : `tra ${h} ore`; }
 return `tra ${minutes} minuti`;
};

// Promemoria personalizzati dai referenti (fino a due per attività), ai soci con prenotazione confermata.
export async function sendActivityReminders(env, nowMs = Date.now()) {
 const db = env.DB;
 const now = Math.floor(nowMs / 1000);
 const {results: activities} = await db.prepare(`SELECT id, name, starts_at AS startsAt, reminder1_min AS r1, reminder2_min AS r2
  FROM activities WHERE status = 'published' AND starts_at > ? AND (reminder1_min IS NOT NULL OR reminder2_min IS NOT NULL)`).bind(now).all();
 let sent = 0;
 for (const a of activities) {
  for (const [slot, minutes] of [[1, a.r1], [2, a.r2]]) {
   if (minutes === null) continue;
   const fireAt = a.startsAt - minutes * 60;
   if (fireAt > now || now - fireAt > MISSED_AFTER) continue;
   const {results: people} = await db.prepare(`SELECT b.member_id AS memberId FROM bookings b JOIN members m ON m.id = b.member_id
    WHERE b.activity_id = ? AND b.status = 'confirmed' AND m.status = 'approved'`).bind(a.id).all();
   for (const {memberId} of people) {
    // La chiave comprende l'orario di inizio: se l'attività viene spostata, i promemoria ripartono.
    const res = await db.prepare(`INSERT OR IGNORE INTO reminders_sent (kind, ref, member_id, sent_at) VALUES ('activity-custom', ?, ?, ?)`).bind(`${a.id}:${slot}:${a.startsAt}`, memberId, now).run();
    if (!res.meta.changes) continue;
    sent++;
    const title = `${a.name}: inizia ${lead(minutes)}`;
    await notify(db, memberId, {kind: 'promemoria', level: 'info', title, body: when(a.startsAt)});
    await sendPush(env, db, memberId, {title, body: when(a.startsAt), url: '/#home'});
   }
  }
 }
 return sent;
}

export async function sendWeeklySummary(env, nowMs = Date.now()) {
 const db = env.DB;
 const now = Math.floor(nowMs / 1000);
 const week = romeDay(nowMs);
 const n = async (sql, ...b) => (await db.prepare(sql).bind(...b).first())?.n ?? 0;
 const {results: organizers} = await db.prepare(`SELECT id FROM members WHERE role = 'organizer' AND status = 'approved'`).all();
 const visits = await n(`SELECT COUNT(*) AS n FROM accessi WHERE direction = 'IN' AND at > ?`, now - 7 * 86400);
 const people = await n(`SELECT COUNT(DISTINCT member_id) AS n FROM accessi WHERE direction = 'IN' AND at > ?`, now - 7 * 86400);
 const bookings = await n(`SELECT COUNT(*) AS n FROM bookings b JOIN activities a ON a.id = b.activity_id WHERE b.status = 'pending' AND a.status = 'published' AND a.starts_at > ?`, now);
 const proposals = await n(`SELECT COUNT(*) AS n FROM proposals WHERE status = 'open'`);
 let sent = 0;
 for (const {id} of organizers) {
  const res = await db.prepare(`INSERT OR IGNORE INTO reminders_sent (kind, ref, member_id) VALUES ('weekly', ?, ?)`).bind(week, id).run();
  if (!res.meta.changes) continue;
  sent++;
  const missions = await n(`SELECT COUNT(*) AS n FROM chore_logs WHERE status = 'pending' AND member_id <> ?`, id);
  const prizes = await n(`SELECT COUNT(*) AS n FROM redemptions WHERE status = 'pending' AND member_id <> ?`, id);
  const lines = [
   {title: `${visits} ${visits === 1 ? 'visita' : 'visite'} negli ultimi 7 giorni`, text: `${people} ${people === 1 ? 'persona diversa' : 'persone diverse'}`},
   {title: `${missions} ${missions === 1 ? 'missione' : 'missioni'} da verificare`},
   {title: `${bookings} ${bookings === 1 ? 'prenotazione' : 'prenotazioni'} in attesa`},
   {title: `${prizes} ${prizes === 1 ? 'premio' : 'premi'} da consegnare`},
   {title: `${proposals} ${proposals === 1 ? 'proposta aperta' : 'proposte aperte'} da guardare`}
  ];
  await notify(db, id, {kind: 'riepilogo', level: 'info', title: 'Riepilogo della settimana', body: lines.map(l => l.title).join(' · ')});
 }
 return sent;
}

// Una volta al mese, a chi non ha l'app o non ha confermato le notifiche: email con il tutorial.
// Al massimo 20 invii al giorno, così il carico resta leggero e i soci vengono raggiunti a scaglioni.
export const NOTIFICATION_MAIL_DAILY_LIMIT = 20;
export const NOTIFICATION_MAIL_EVERY_DAYS = 30;
export async function sendNotificationNudges(env, nowMs = Date.now()) {
 if (!env.MAIL_FROM || !(env.BREVO_API_KEY || env.RESEND_API_KEY)) return 0;
 const db = env.DB;
 const now = Math.floor(nowMs / 1000);
 const {results} = await db.prepare(`SELECT m.id,
    (EXISTS (SELECT 1 FROM reminders_sent a WHERE a.kind = 'app-installata' AND a.member_id = m.id)
      OR EXISTS (SELECT 1 FROM push_subscriptions p WHERE p.member_id = m.id)) AS hasApp
  FROM members m
  WHERE m.status = 'approved' AND m.email NOT LIKE '%@demo.test'
   AND NOT EXISTS (SELECT 1 FROM push_subscriptions p WHERE p.member_id = m.id AND p.confirmed_at IS NOT NULL)
   AND NOT EXISTS (SELECT 1 FROM reminders_sent r WHERE r.kind = 'notifiche-mail' AND r.member_id = m.id AND r.sent_at > ?)
  ORDER BY m.id LIMIT ?`).bind(now - NOTIFICATION_MAIL_EVERY_DAYS * 86400, NOTIFICATION_MAIL_DAILY_LIMIT).all();
 let sent = 0;
 for (const r of results) {
  const result = await mailMember(env, db, r.id, name => notificationsEmail(name, {hasApp: !!r.hasApp}));
  // Se il servizio email non risponde si smette per oggi; un indirizzo non valido si salta senza bloccare gli altri.
  if (!result.sent && result.reason !== 'indirizzo non valido') break;
  if (!result.sent) continue;
  await db.prepare(`INSERT INTO reminders_sent (kind, ref, member_id, sent_at) VALUES ('notifiche-mail', ?, ?, ?) ON CONFLICT(kind, ref, member_id) DO UPDATE SET sent_at = excluded.sent_at`).bind(romeDay(nowMs), r.id, now).run();
  sent++;
 }
 return sent;
}

// La chiave del servizio email (Brevo) scade dopo 90 giorni senza invii: a 85 giorni avvisiamo i referenti.
// L'avviso viene mostrato soltanto ai referenti nella webapp.
export const MAIL_IDLE_DAYS = 85;
export async function checkMailIdle(env, nowMs = Date.now()) {
 const db = env.DB;
 const now = Math.floor(nowMs / 1000);
 try {
  const get = async key => (await db.prepare('SELECT value FROM app_state WHERE key = ?').bind(key).first())?.value ?? null;
  const set = (key, value) => db.prepare(`INSERT INTO app_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = unixepoch()`).bind(key, value).run();
  const last = await get('mail_last_ok');
  if (last === null) { await set('mail_last_ok', now); return 0; }
  if (now - last < MAIL_IDLE_DAYS * 86400) return 0;
  const warned = await get('mail_idle_warned');
  if (warned !== null && now - warned < 7 * 86400) return 0;
  await set('mail_idle_warned', now);
  const days = Math.floor((now - last) / 86400);
  const {results: organizers} = await db.prepare(`SELECT id FROM members WHERE role = 'organizer' AND status = 'approved'`).all();
  for (const {id} of organizers) {
   await notify(db, id, {kind: 'riepilogo', level: 'error', title: 'Le email rischiano di fermarsi', body: `Nessuna email inviata da ${days} giorni: la chiave del servizio email scade dopo 90 giorni di inattività.`});

  }
  return organizers.length;
 } catch {
  return 0;
 }
}

const STILL_INSIDE_AFTER = 2 * 3600; // promemoria dopo due ore dall'ingresso
const STILL_INSIDE_UNTIL = 4 * 3600; // oltre le quattro ore non lo mandiamo più (cron saltato)
const hourMinute = sec => new Intl.DateTimeFormat('it-IT', {timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit'}).format(new Date(sec * 1000));

// Promemoria dell'assemblea a tutti i soci approvati, agli orari scelti dai referenti (una sola volta per socio, orario e data).
export async function sendAssemblyReminders(env, nowMs = Date.now()) {
 const db = env.DB;
 const now = Math.floor(nowMs / 1000);
 const meeting = await getSetting(db, 'next_assembly');
 if (!meeting || !Array.isArray(meeting.reminders) || meeting.startsAt <= now) return 0;
 let sent = 0;
 for (const minutes of meeting.reminders) {
  const fireAt = meeting.startsAt - minutes * 60;
  if (fireAt > now || now - fireAt > MISSED_AFTER) continue;
  const {results} = await db.prepare(`SELECT id FROM members WHERE status = 'approved'`).all();
  for (const {id} of results) {
   const res = await db.prepare(`INSERT OR IGNORE INTO reminders_sent (kind, ref, member_id, sent_at) VALUES ('assemblea-promemoria', ?, ?, ?)`).bind(`${meeting.startsAt}:${minutes}`, id, now).run();
   if (!res.meta.changes) continue;
   sent++;
   const title = `Assemblea: inizia ${lead(minutes)}`;
   const body = `${when(meeting.startsAt)} · ${meeting.location}`;
   await notify(db, id, {kind: 'promemoria', level: 'info', title, body});
   await sendPush(env, db, id, {title, body, url: '/#assemblea'});
  }
 }
 return sent;
}

const ASK_AGAIN_AFTER = 3 * 3600; // chi risponde «sono ancora dentro» riceve di nuovo la domanda dopo tre ore
const ASK_AGAIN_UNTIL = 14 * 3600;

// Notifica con i due pulsanti: «Sì, sono ancora dentro» / «No, sono uscito». Dove i pulsanti non ci sono (iPhone) si apre la pagina con gli stessi due pulsanti.
async function askStillInside(env, db, r, {again = false} = {}) {
 const since = hourMinute(r.at);
 const body = `Hai registrato l'ingresso alle ${since}. ${again ? 'Sei ancora in sede?' : 'Se sei già uscito, dillo qui: tra un\'ora lo registriamo noi.'}`;
 await notify(db, r.memberId, {kind: 'promemoria', level: 'info', title: 'Sei ancora in sede?', body: `Hai registrato l'ingresso alle ${since}. Rispondi dalla notifica o apri l'app: se sei già uscito, registra l'uscita con il QR o chiedi a un referente.${again ? '' : " Se entro un'ora non rispondi, la registriamo noi."}`});
 // Notifica sul telefono per chi l'ha attivata; l'email solo per gli altri.
 const pushed = await sendPush(env, db, r.memberId, {
  title: 'Sei ancora in sede?', body, url: '/#ancora-in-sede', tag: 'cca-sede', ref: String(r.id),
  actions: [{action: 'ancora', title: 'Sì, sono ancora dentro'}, {action: 'uscito', title: 'No, sono uscito'}]
 });
 if (!pushed && !again) await mailMember(env, db, r.memberId, name => stillInsideEmail(name, {since}));
}

// «Sei ancora in sede?»: una volta per ingresso, solo se l'ultimo movimento del socio è ancora quell'ingresso.
export async function sendStillInsideReminders(env, nowMs = Date.now()) {
 const db = env.DB;
 const now = Math.floor(nowMs / 1000);
 const {results} = await db.prepare(`SELECT a.id, a.member_id AS memberId, a.at FROM accessi a
  JOIN members m ON m.id = a.member_id AND m.status = 'approved'
  WHERE a.direction = 'IN' AND a.at <= ? AND a.at > ?
   AND a.id = (SELECT id FROM accessi WHERE member_id = a.member_id ORDER BY at DESC, id DESC LIMIT 1)`).bind(now - STILL_INSIDE_AFTER, now - STILL_INSIDE_UNTIL).all();
 let sent = 0;
 for (const r of results) {
  const res = await db.prepare(`INSERT OR IGNORE INTO reminders_sent (kind, ref, member_id, sent_at) VALUES ('sede', ?, ?, ?)`).bind(String(r.id), r.memberId, now).run();
  if (!res.meta.changes) continue;
  sent++;
  await askStillInside(env, db, r);
 }
 // Chi aveva risposto «sono ancora dentro» e lo è ancora dopo tre ore: nuova domanda (senza uscita automatica).
 const {results: again} = await db.prepare(`SELECT a.id, a.member_id AS memberId, a.at FROM reminders_sent r
  JOIN accessi a ON a.id = CAST(r.ref AS INTEGER) AND a.member_id = r.member_id
  JOIN members m ON m.id = a.member_id AND m.status = 'approved'
  WHERE r.kind = 'sede-ancora' AND r.sent_at <= ? AND a.direction = 'IN' AND a.at > ?
   AND a.id = (SELECT id FROM accessi WHERE member_id = a.member_id ORDER BY at DESC, id DESC LIMIT 1)`).bind(now - ASK_AGAIN_AFTER, now - ASK_AGAIN_UNTIL).all();
 for (const r of again) {
  await db.prepare(`UPDATE reminders_sent SET sent_at = ? WHERE kind = 'sede-ancora' AND ref = ? AND member_id = ?`).bind(now, String(r.id), r.memberId).run();
  sent++;
  await askStillInside(env, db, r, {again: true});
 }
 return sent;
}

const AUTO_OUT_AFTER_REMINDER = 3600; // se un'ora dopo il promemoria l'ingresso è ancora aperto, l'uscita si registra da sé

// Uscita automatica: scatta solo dopo un promemoria già mandato e solo se l'ultimo movimento è ancora quell'ingresso.
// Si registra all'orario in cui sono finite le due ore (non all'orario di chiusura) e senza «registrato da» (recorded_by vuoto).
export async function autoCheckouts(env, nowMs = Date.now()) {
 const db = env.DB;
 const now = Math.floor(nowMs / 1000);
 const {results} = await db.prepare(`SELECT a.id, a.member_id AS memberId, a.at FROM reminders_sent r
  JOIN accessi a ON a.id = CAST(r.ref AS INTEGER) AND a.member_id = r.member_id
  WHERE r.kind = 'sede' AND r.sent_at <= ? AND r.sent_at > ? AND a.direction = 'IN'
   AND NOT EXISTS (SELECT 1 FROM reminders_sent x WHERE x.kind = 'sede-ancora' AND x.ref = r.ref AND x.member_id = r.member_id)
   AND a.id = (SELECT id FROM accessi WHERE member_id = a.member_id ORDER BY at DESC, id DESC LIMIT 1)`).bind(now - AUTO_OUT_AFTER_REMINDER, now - 86400).all();
 let done = 0;
 for (const r of results) {
  const outAt = r.at + STILL_INSIDE_AFTER;
  try {
   await recordAccess(db, {memberId: r.memberId, direction: 'OUT', at: outAt, source: 'pannello', recordedBy: null});
  } catch { continue; }
  done++;
  // Resta segnata come automatica: il socio può confermarla o correggere l'ora quando riapre il sito.
  const out = await db.prepare(`SELECT id FROM accessi WHERE member_id = ? AND direction = 'OUT' AND at = ?`).bind(r.memberId, outAt).first();
  if (out) await db.prepare('INSERT OR IGNORE INTO auto_checkouts (out_id, in_id, member_id, estimated_at) VALUES (?, ?, ?, ?)').bind(out.id, r.id, r.memberId, outAt).run();
  const text = `Non hai risposto al promemoria, quindi abbiamo registrato la tua uscita alle ${hourMinute(outAt)}. Se non è l'ora giusta, apri il sito e scrivi a che ora sei uscito davvero.`;
  await notify(db, r.memberId, {kind: 'promemoria', level: 'info', title: 'Uscita registrata in automatico', body: text});
  await sendPush(env, db, r.memberId, {title: 'Uscita registrata in automatico', body: `Abbiamo registrato la tua uscita alle ${hourMinute(outAt)}. Tocca per correggere l'ora se è sbagliata.`, url: '/#correggi-uscita', tag: 'cca-sede'});
 }
 return done;
}

// Cron ogni 15 minuti.
export async function runFrequent(env, nowMs = Date.now()) {
 let calendar = null;
 try { calendar = await syncCalendar(env, nowMs); } catch (error) { console.warn('Calendar: sincronizzazione non riuscita', String(error)); }
 return {calendar, aperture: await sendOpenerReminders(env, nowMs), settimanale: await sendWeeklyAvailabilityReminder(env, nowMs), stillInside: await sendStillInsideReminders(env, nowMs), autoOut: await autoCheckouts(env, nowMs), aula: await announceIfAlreadyOpen(env, nowMs), custom: await sendActivityReminders(env, nowMs), assemblea: await sendAssemblyReminders(env, nowMs)};
}

export async function runDaily(env, nowMs = Date.now()) {
 const reminders = await sendReminders(env, nowMs);
 const weekly = romeWeekday(nowMs) === 0 ? await sendWeeklySummary(env, nowMs) : 0;
 const idle = await checkMailIdle(env, nowMs);
 const nudges = await sendNotificationNudges(env, nowMs);
 // Il registro delle notifiche si tiene 30 giorni.
 await env.DB.prepare('DELETE FROM rate_limits WHERE at < ?').bind(Math.floor(nowMs / 1000) - 86400).run();
 await env.DB.prepare('DELETE FROM push_log WHERE sent_at < ?').bind(Math.floor(nowMs / 1000) - 30 * 86400).run();
 return {reminders, weekly, idle, nudges};
}
