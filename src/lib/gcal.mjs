// Collegamento a Google Calendar con un account di servizio (chiave nel segreto GOOGLE_SA_KEY del Worker).
export const CALENDAR_ID = '130987f11ba5732676c38faabcbe266e09343a0f799617a3f530f64669dcbf04@group.calendar.google.com';
// Colore degli eventi che sono disponibilità (1 lavanda … 10 basilico, 11 pomodoro). Gli altri eventi non vengono toccati.
export const AVAILABILITY_COLOR = '10';
const SCOPE = 'https://www.googleapis.com/auth/calendar';
const API = 'https://www.googleapis.com/calendar/v3';

const b64u = input => {
 const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : new Uint8Array(input);
 let s = '';
 for (const b of bytes) s += String.fromCharCode(b);
 return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

export function credentials(env) {
 if (!env?.GOOGLE_SA_KEY) return null;
 try {
  const key = JSON.parse(env.GOOGLE_SA_KEY);
  return key.client_email && key.private_key ? key : null;
 } catch { return null; }
}
export const configured = env => credentials(env) !== null;

let cached = null;
async function accessToken(env, fetcher) {
 const now = Math.floor(Date.now() / 1000);
 if (cached && cached.exp > now + 60) return cached.token;
 const key = credentials(env);
 const pem = key.private_key.replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, '');
 const der = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
 const signer = await crypto.subtle.importKey('pkcs8', der, {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'}, false, ['sign']);
 const head = b64u(JSON.stringify({alg: 'RS256', typ: 'JWT'}));
 const claims = b64u(JSON.stringify({iss: key.client_email, scope: SCOPE, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600}));
 const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', signer, new TextEncoder().encode(`${head}.${claims}`));
 const res = await fetcher('https://oauth2.googleapis.com/token', {
  method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'},
  body: new URLSearchParams({grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claims}.${b64u(signature)}`})
 });
 if (!res.ok) throw new Error(`Google token ${res.status}`);
 const data = await res.json();
 cached = {token: data.access_token, exp: now + (data.expires_in ?? 3600)};
 return cached.token;
}

async function call(env, path, init = {}, fetcher = fetch, strict = false) {
 const token = await accessToken(env, fetcher);
 const res = await fetcher(`${API}/calendars/${encodeURIComponent(CALENDAR_ID)}${path}`, {
  ...init, headers: {Authorization: `Bearer ${token}`, 'Content-Type': 'application/json'}
 });
 // Per la lettura un 404 vuol dire «calendario non condiviso con l'account di servizio»: mai scambiarlo per «calendario vuoto».
 if (!strict && (res.status === 404 || res.status === 410)) return null;
 if (!res.ok) throw new Error(res.status === 404 ? 'Google Calendar 404: calendario non condiviso con l’account di servizio' : res.status === 403 ? 'Google Calendar 403: API Calendar non abilitata o permessi insufficienti' : `Google Calendar ${res.status}`);
 return res.status === 204 ? {} : res.json();
}

export async function listEvents(env, fromSec, toSec, fetcher = fetch) {
 const events = [];
 let pageToken = '';
 do {
  const q = new URLSearchParams({timeMin: new Date(fromSec * 1000).toISOString(), timeMax: new Date(toSec * 1000).toISOString(), singleEvents: 'true', showDeleted: 'false', maxResults: '250'});
  if (pageToken) q.set('pageToken', pageToken);
  const page = await call(env, `/events?${q}`, {}, fetcher, true);
  events.push(...(page?.items ?? []));
  pageToken = page?.nextPageToken ?? '';
 } while (pageToken);
 return events.filter(e => e.status !== 'cancelled' && e.start?.dateTime && e.end?.dateTime);
}

const body = (summary, startSec, endSec) => ({
 summary, colorId: AVAILABILITY_COLOR,
 start: {dateTime: new Date(startSec * 1000).toISOString(), timeZone: 'Europe/Rome'},
 end: {dateTime: new Date(endSec * 1000).toISOString(), timeZone: 'Europe/Rome'}
});
export const insertEvent = async (env, summary, startSec, endSec, fetcher = fetch) =>
 (await call(env, '/events', {method: 'POST', body: JSON.stringify(body(summary, startSec, endSec))}, fetcher))?.id ?? null;
export const deleteEvent = (env, id, fetcher = fetch) => call(env, `/events/${encodeURIComponent(id)}`, {method: 'DELETE'}, fetcher);
