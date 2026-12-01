import {fail, json, readJson, integer, text} from '../lib/http.mjs';
import {lastAccess, recordAccess} from './accessi.mjs';
import {romeDayStart} from '../lib/time.mjs';

// Risposta al promemoria «Sei ancora in sede?»: arriva dai due pulsanti della notifica o dalla pagina dell'app.
// «uscito» registra l'uscita adesso; «ancora» toglie l'uscita automatica per questo ingresso (il promemoria si ripete dopo qualche ora).
export async function stato({db, member}) {
 const last = await lastAccess(db, member.id);
 const row = last?.direction === 'IN' ? await db.prepare('SELECT id, at FROM accessi WHERE member_id = ? AND direction = ? AND at = ? ORDER BY id DESC LIMIT 1').bind(member.id, 'IN', last.at).first() : null;
 return json({inside: !!row, id: row?.id ?? null, at: row?.at ?? null});
}

export async function risposta({request, db, member}) {
 const body = await readJson(request);
 const answer = text(body.answer, 'Risposta', {max: 10});
 if (!['ancora', 'uscito'].includes(answer)) fail(400, 'Risposta non valida.');
 const id = integer(body.id, 'Ingresso', {min: 1, max: 1e12});
 const entry = await db.prepare(`SELECT id, at FROM accessi WHERE id = ? AND member_id = ? AND direction = 'IN'`).bind(id, member.id).first();
 if (!entry) fail(404, 'Ingresso non trovato.');
 const last = await lastAccess(db, member.id);
 // Se nel frattempo l'uscita è già stata registrata (da lui, da un referente o in automatico) non c'è più nulla da fare.
 if (!last || last.direction !== 'IN' || last.at !== entry.at) return json({ok: true, state: 'gia-uscito'});
 const now = Math.floor(Date.now() / 1000);
 if (answer === 'uscito') {
  await recordAccess(db, {memberId: member.id, direction: 'OUT', at: Math.max(now, entry.at), source: 'pannello', recordedBy: null});
  return json({ok: true, state: 'uscito'});
 }
 await db.prepare(`INSERT OR REPLACE INTO reminders_sent (kind, ref, member_id, sent_at) VALUES ('sede-ancora', ?, ?, ?)`).bind(String(entry.id), member.id, now).run();
 return json({ok: true, state: 'ancora'});
}

// L'ultima uscita registrata in automatico che il socio non ha ancora confermato o corretto (ultimi 7 giorni).
export async function pendingAutoOut(db, memberId) {
 return db.prepare(`SELECT c.out_id AS id, i.at AS inAt, o.at AS outAt FROM auto_checkouts c
  JOIN accessi i ON i.id = c.in_id JOIN accessi o ON o.id = c.out_id
  WHERE c.member_id = ? AND c.resolved_at IS NULL AND c.created_at > unixepoch() - 7 * 86400 ORDER BY o.at DESC LIMIT 1`).bind(memberId).first();
}

export async function autoOutGet({db, member}) {
 return json({pending: await pendingAutoOut(db, member.id)});
}

// «Va bene così» oppure l'ora vera di uscita (HH:MM): il giorno è quello che segue l'ingresso, entro 20 ore e prima del prossimo movimento.
export async function autoOutAnswer({request, db, member}) {
 const body = await readJson(request);
 const id = integer(body.id, 'Uscita', {min: 1, max: 1e12});
 if (!['ok', 'ora'].includes(body.answer)) fail(400, 'Risposta non valida.');
 const row = await db.prepare(`SELECT c.out_id AS id, c.resolved_at AS resolvedAt, i.at AS inAt, o.at AS outAt FROM auto_checkouts c
  JOIN accessi i ON i.id = c.in_id JOIN accessi o ON o.id = c.out_id WHERE c.out_id = ? AND c.member_id = ?`).bind(id, member.id).first();
 if (!row) fail(404, 'Uscita non trovata.');
 if (row.resolvedAt) return json({ok: true, state: 'gia-risolta'});
 let state = 'ok';
 if (body.answer === 'ora') {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(body.time ?? ''));
  if (!match) fail(400, 'Scrivi l\'ora come HH:MM, per esempio 21:30.');
  const now = Math.floor(Date.now() / 1000);
  let at = romeDayStart(row.inAt * 1000) + Number(match[1]) * 3600 + Number(match[2]) * 60;
  if (at <= row.inAt) at += 86400;
  if (at > now) fail(400, 'Quest\'ora è nel futuro.');
  if (at - row.inAt > 20 * 3600) fail(400, 'L\'uscita deve essere entro 20 ore dall\'ingresso.');
  const next = await db.prepare('SELECT MIN(at) AS at FROM accessi WHERE member_id = ? AND at > ? AND id <> ?').bind(member.id, row.inAt, row.id).first();
  if (next?.at && at >= next.at) fail(400, 'Dopo questa uscita hai un altro ingresso: l\'ora deve essere precedente.');
  try {
   await db.prepare(`UPDATE accessi SET at = ? WHERE id = ? AND member_id = ? AND direction = 'OUT'`).bind(at, row.id, member.id).run();
  } catch { fail(409, 'Esiste già una registrazione a quell\'ora.'); }
  await db.prepare('UPDATE auto_checkouts SET corrected_at = unixepoch() WHERE out_id = ?').bind(row.id).run();
  state = 'corretta';
 }
 // Rispondendo si chiudono anche le eventuali uscite automatiche più vecchie ancora in sospeso.
 await db.prepare('UPDATE auto_checkouts SET resolved_at = unixepoch() WHERE member_id = ? AND resolved_at IS NULL AND out_id <= ?').bind(member.id, row.id).run();
 return json({ok: true, state});
}
