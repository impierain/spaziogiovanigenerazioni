import {fail, json, readJson} from '../lib/http.mjs';
import {allowedEndpoint, vapidKeys, sendPush, testAll, b64u} from '../lib/webpush.mjs';
import {newToken, tokenHash} from '../tokens.mjs';

const MAX_DEVICES = 5;

export async function key({env, db}) {
 return json({publicKey: (await vapidKeys(env, db)).publicKey});
}

// Attiva le notifiche su un dispositivo e manda una notifica di prova con un codice monouso.
// Il Tumazzu arriva solo quando il socio conferma di averla ricevuta (vedi confirm).
export async function subscribe({request, env, db, member}) {
 const body = await readJson(request);
 const endpoint = typeof body.endpoint === 'string' ? body.endpoint : '';
 const p256dh = body.keys?.p256dh, auth = body.keys?.auth;
 if (!allowedEndpoint(endpoint)) fail(400, 'Questo browser non è supportato per le notifiche.');
 try {
  if (b64u.dec(p256dh).length !== 65 || b64u.dec(auth).length < 16) throw new Error();
 } catch { fail(400, 'Dati del dispositivo non validi.'); }
 const count = await db.prepare('SELECT COUNT(*) AS n FROM push_subscriptions WHERE member_id = ? AND endpoint <> ?').bind(member.id, endpoint).first();
 if (count.n >= MAX_DEVICES) fail(409, `Puoi attivare le notifiche su al massimo ${MAX_DEVICES} dispositivi.`);
 const before = await db.prepare('SELECT member_id, confirmed_at FROM push_subscriptions WHERE endpoint = ?').bind(endpoint).first();
 const sameOwner = before?.member_id === member.id;
 await db.prepare(`INSERT INTO push_subscriptions (member_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)
  ON CONFLICT(endpoint) DO UPDATE SET member_id = excluded.member_id, p256dh = excluded.p256dh, auth = excluded.auth,
   confirmed_at = CASE WHEN push_subscriptions.member_id = excluded.member_id THEN push_subscriptions.confirmed_at ELSE NULL END,
   received_at = CASE WHEN push_subscriptions.member_id = excluded.member_id THEN push_subscriptions.received_at ELSE NULL END`).bind(member.id, endpoint, p256dh, auth).run();
 if (sameOwner && before.confirmed_at) return json({ok: true, confirmed: true, testSent: false}, 201);
 const {token, hash} = await newToken();
 await db.prepare('UPDATE push_subscriptions SET test_token = ?, received_at = NULL WHERE endpoint = ?').bind(hash, endpoint).run();
 const delivered = await sendPush(env, db, member.id, {
  title: 'Notifiche attive ✓', body: 'Ti è arrivata la notifica? Toccala per confermare e ricevere 1 Tumazzu.',
  url: `/#notifiche-ok/${token}`, token, tag: 'cca-prova', actions: [{action: 'ok', title: 'Sì, tutto ok'}]
 }, {endpoint});
 return json({ok: true, confirmed: false, testSent: delivered > 0}, 201);
}

// Il socio conferma di aver ricevuto la notifica di prova: il codice è nel messaggio cifrato, quindi prova la ricezione.
// Il service worker del dispositivo lo chiama appena la notifica arriva, senza bisogno di toccarla.
export async function received({request, db, member}) {
 const body = await readJson(request);
 const token = typeof body.token === 'string' ? body.token : '';
 if (!/^[0-9a-f]{64}$/.test(token)) fail(400, 'Codice non valido.');
 const res = await db.prepare('UPDATE push_subscriptions SET received_at = COALESCE(received_at, unixepoch()) WHERE member_id = ? AND test_token = ?').bind(member.id, await tokenHash(token)).run();
 if (!res.meta.changes) fail(400, 'Codice non valido.');
 return json({ok: true});
}

// Il telefono avvisa il sito ogni volta che mostra una notifica (la chiama il service worker): così si vede se le notifiche arrivano davvero.
export async function shown({request, db, member}) {
 const body = await readJson(request);
 const endpoint = typeof body.endpoint === 'string' ? body.endpoint : '';
 const lid = Number.isInteger(body.lid) ? body.lid : null;
 if (lid) await db.prepare('UPDATE push_log SET shown_at = COALESCE(shown_at, unixepoch()) WHERE id = ? AND member_id = ?').bind(lid, member.id).run();
 await db.prepare('UPDATE push_subscriptions SET unseen = 0, last_shown_at = unixepoch() WHERE member_id = ? AND endpoint = ?').bind(member.id, endpoint).run();
 return json({ok: true});
}

// Conferma: col codice contenuto nella notifica (tocco o pulsante) oppure, se il dispositivo ha già segnalato la ricezione,
// col pulsante «Sì, mi è arrivata» nell'app. In ogni caso serve la prova che il messaggio è davvero arrivato al dispositivo.
export async function confirm({request, db, member}) {
 const body = await readJson(request);
 const token = typeof body.token === 'string' && body.token ? body.token : '';
 let row;
 if (token) {
  if (!/^[0-9a-f]{64}$/.test(token)) fail(400, 'Conferma non valida.');
  row = await db.prepare('SELECT id FROM push_subscriptions WHERE member_id = ? AND test_token = ?').bind(member.id, await tokenHash(token)).first();
 } else {
  row = await db.prepare('SELECT id FROM push_subscriptions WHERE member_id = ? AND received_at IS NOT NULL AND confirmed_at IS NULL ORDER BY received_at DESC LIMIT 1').bind(member.id).first();
 }
 if (!row && !token) {
  // Seconda chiamata dopo una conferma già riuscita (es. pagina aperta dal tocco + pulsante nell'app): non è un errore.
  const done = await db.prepare('SELECT id FROM push_subscriptions WHERE member_id = ? AND confirmed_at IS NOT NULL LIMIT 1').bind(member.id).first();
  if (done) return json({ok: true, reward: null});
 }
 if (!row) fail(400, token ? 'Conferma non valida o già usata. Dal profilo puoi rimandare la notifica di prova.' : 'La notifica di prova non risulta ancora arrivata su questo dispositivo. Rimandala dal profilo.');
 await db.prepare('UPDATE push_subscriptions SET confirmed_at = unixepoch(), test_token = NULL WHERE id = ?').bind(row.id).run();
 // Un Tumazzu una sola volta in assoluto (chiave: socio + tipo + riferimento).
 const gift = await db.prepare("INSERT OR IGNORE INTO joy_rewards (member_id, kind, ref, cheese, payload) VALUES (?, 'micro', 'notifiche', 1, ?)")
  .bind(member.id, JSON.stringify({title: 'Notifiche verificate'})).run();
 return json({ok: true, reward: gift.meta.changes > 0 ? {cheese: 1} : null});
}

export async function unsubscribe({request, db, member}) {
 const body = await readJson(request);
 await db.prepare('DELETE FROM push_subscriptions WHERE member_id = ? AND endpoint = ?').bind(member.id, String(body.endpoint ?? '')).run();
 return json({ok: true});
}

// Stato per il socio: ha almeno un dispositivo verificato?
export async function status({db, member}) {
 const row = await db.prepare('SELECT COUNT(*) AS devices, COALESCE(SUM(confirmed_at IS NOT NULL), 0) AS confirmed, COALESCE(SUM(received_at IS NOT NULL AND confirmed_at IS NULL), 0) AS received, COALESCE(SUM(unseen >= 2 AND last_shown_at IS NOT NULL), 0) AS silent FROM push_subscriptions WHERE member_id = ?').bind(member.id).first();
 return json({devices: row.devices, confirmed: row.confirmed > 0, received: row.received > 0, silent: row.silent > 0});
}

// Per i referenti: manda subito una notifica di prova a ogni dispositivo e restituisce l'esito di ciascuno.
export async function diagnostic({env, db}) {
 const devices = await testAll(env, db);
 return json({devices, sent: devices.filter(d => d.ok).length, failed: devices.filter(d => !d.ok).length});
}

// Per i referenti: registro delle notifiche degli ultimi giorni, con il riepilogo per tipo di telefono.
export async function log({url, db}) {
 const days = Math.min(Math.max(Number(url.searchParams.get('days')) || 7, 1), 30);
 const since = Math.floor(Date.now() / 1000) - days * 86400;
 const {results} = await db.prepare(`SELECT l.id, m.pseudonym AS name, l.service, l.title, l.status, l.error, l.sent_at AS sentAt, l.shown_at AS shownAt
  FROM push_log l JOIN members m ON m.id = l.member_id WHERE l.sent_at >= ? ORDER BY l.sent_at DESC, l.id DESC LIMIT 60`).bind(since).all();
 const {results: byService} = await db.prepare(`SELECT service, COUNT(*) AS sent, SUM(status BETWEEN 200 AND 299) AS accepted, SUM(shown_at IS NOT NULL) AS shown,
   SUM(NOT (status BETWEEN 200 AND 299)) AS failed
  FROM push_log WHERE sent_at >= ? GROUP BY service`).bind(since).all();
 return json({days, entries: results, byService});
}

// Per i referenti: chi ha attivato le notifiche e se la prova è andata a buon fine (mai l'identificativo del dispositivo).
export async function overview({db}) {
 const {results} = await db.prepare(`SELECT m.pseudonym AS name, COUNT(*) AS devices, SUM(p.confirmed_at IS NOT NULL) AS confirmed, SUM(p.received_at IS NOT NULL) AS received, SUM(p.unseen >= 2 AND p.last_shown_at IS NOT NULL) AS silent, MIN(p.created_at) AS since
  FROM push_subscriptions p JOIN members m ON m.id = p.member_id WHERE m.status = 'approved' GROUP BY m.id ORDER BY since`).all();
 const total = await db.prepare("SELECT COUNT(*) AS n FROM members WHERE status = 'approved'").first();
 return json({members: results.map(r => ({name: r.name, devices: r.devices, verified: r.confirmed > 0, received: r.received > 0, silent: r.silent > 0, since: r.since})), totalMembers: total.n});
}
