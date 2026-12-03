import {fail} from './http.mjs';

// Limite di richieste per chi non è ancora socio. L'IP non viene salvato: si tiene solo un'impronta (SHA-256).
async function fingerprint(request, name) {
 const ip = (request.headers.get('CF-Connecting-IP') || 'sconosciuto').slice(0, 64);
 const bytes = new TextEncoder().encode(`${name}|${ip}`);
 const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
 return `${name}:${Array.from(hash.slice(0, 12), b => b.toString(16).padStart(2, '0')).join('')}`;
}

// Al massimo `max` richieste in `seconds` per ogni IP; `globalMax` (facoltativo) vale per tutti insieme.
export async function limit(db, request, name, {max, seconds, globalMax = null}) {
 const now = Math.floor(Date.now() / 1000);
 const since = now - seconds;
 const bucket = await fingerprint(request, name);
 const mine = await db.prepare('SELECT COUNT(*) AS n FROM rate_limits WHERE bucket = ? AND at > ?').bind(bucket, since).first();
 if (mine.n >= max) fail(429, 'Troppe richieste. Riprova più tardi.');
 if (globalMax !== null) {
  const all = await db.prepare('SELECT COUNT(*) AS n FROM rate_limits WHERE bucket LIKE ? AND at > ?').bind(`${name}:%`, since).first();
  if (all.n >= globalMax) fail(429, 'Troppe richieste in questo momento. Riprova più tardi.');
 }
 await db.prepare('INSERT INTO rate_limits (bucket, at) VALUES (?, ?)').bind(bucket, now).run();
}
