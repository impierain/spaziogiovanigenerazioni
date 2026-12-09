import {HttpError, json} from './lib/http.mjs';
import {currentMember} from './lib/session.mjs';
import {handleParticipation} from './participation.mjs';
import * as activities from './routes/activities.mjs';
import * as accessi from './routes/accessi.mjs';
import * as ingresso from './routes/ingresso.mjs';
import * as auth from './routes/auth.mjs';
import * as chores from './routes/chores.mjs';
import * as learning from './routes/learning.mjs';
import * as members from './routes/members.mjs';
import * as notifications from './routes/notifications.mjs';
import * as space from './routes/space.mjs';
import * as stats from './routes/stats.mjs';
import * as trophies from './routes/trophies.mjs';
import * as engagement from './routes/engagement.mjs';
import * as adventures from './routes/adventures.mjs';
import * as assignments from './routes/assignments.mjs';
import * as putia from './routes/putia.mjs';
import * as banca from './routes/banca.mjs';
import * as proposte from './routes/proposte.mjs';
import * as feedback from './routes/feedback.mjs';
import * as joy from './routes/joy.mjs';
import * as push from './routes/push.mjs';
import * as aula from './routes/aula.mjs';
import * as disponibilita from './routes/disponibilita.mjs';
import * as sede from './routes/sede.mjs';
import * as errori from './routes/errori.mjs';
import * as privacy from './routes/privacy.mjs';
import {runDaily, runFrequent} from './jobs.mjs';

// access: 'public' = senza accesso, 'member' = socio o referente, 'organizer' = solo referenti.
const routes = [
 ['GET','/api/my/joy','member',joy.state],
 ['POST','/api/my/joy/greeting','member',joy.greet],
 ['POST','/api/my/joy/weekly','member',joy.claimWeek],
 ['POST','/api/my/joy/bundle','member',joy.bundle],
 ['POST','/api/my/joy/seen','member',joy.seen],
 ['PUT','/api/my/joy/decoration','member',joy.equip],
 ['GET','/api/my/assignments','member',assignments.list],
 ['POST','/api/my/assignments','member',assignments.take],
 ['POST','/api/my/assignments/:id/finish','member',assignments.finish],
 ['POST','/api/my/assignments/:id/abandon','member',assignments.abandon],
 ['GET','/api/my/daily-wheel','member',adventures.daily],
 ['POST','/api/my/daily-wheel','member',adventures.spin],
 ['GET','/api/team-quests','member',adventures.teams],
 ['POST','/api/team-quests','organizer',adventures.createTeam],
 ['POST','/api/team-quests/:id/join','member',adventures.join],
 ['POST','/api/team-quests/:id/leave','member',adventures.leave],
 ['POST','/api/team-quests/:id/complete','organizer',adventures.complete],
 ['POST','/api/team-quests/:id/cancel','organizer',adventures.cancel],
 ['POST','/api/my/app-visit','member',engagement.visit],
 ['GET','/api/my/streaks','member',engagement.streaks],
 ['PUT','/api/my/achievement-sharing','member',engagement.share],
 ['GET','/api/achievement-board','public',engagement.board],
 ['POST', '/api/auth/login', 'public', auth.login],
 ['POST', '/api/auth/logout', 'public', auth.logout],
 ['GET', '/api/auth/me', 'public', auth.me],
 ['GET', '/api/status', 'public', accessi.status],
 ['POST', '/api/client-error', 'public', errori.report],
 ['GET', '/api/community', 'public', stats.community],
 ['GET', '/api/space/visit', 'public', space.visit],
 ['PUT', '/api/space/visit', 'organizer', space.saveVisit],
 ['GET', '/api/calendar/assembly', 'public', space.calendarAssembly],
 ['GET', '/api/assembly', 'member', space.assembly],
 ['PUT', '/api/assembly/meeting', 'organizer', space.saveAssembly],
 ['POST', '/api/assembly/notify', 'organizer', space.notifyAssembly],
 ['PUT', '/api/assembly/reminders', 'organizer', space.saveAssemblyReminders],
 ['POST', '/api/assembly/decisions', 'organizer', space.saveDecision],
 ['PUT', '/api/assembly/decisions/:id', 'organizer', space.saveDecision],
 ['GET', '/api/auth/token', 'public', auth.checkToken],
 ['POST', '/api/auth/set-password', 'public', auth.setPassword],
 ['POST', '/api/auth/change-password', 'member', auth.changePassword],
 ['PATCH', '/api/auth/profile', 'member', auth.updateProfile],
 ['GET', '/api/me/export', 'member', privacy.exportData],
 ['POST', '/api/me/delete', 'member', privacy.deleteAccount],

 ['POST', '/api/auth/request-access', 'public', members.requestAccess],
 ['POST', '/api/members/:id/approve', 'organizer', members.approve],
 ['GET', '/api/members', 'organizer', members.list],
 ['POST', '/api/members', 'organizer', members.create],
 ['PATCH', '/api/members/:id', 'organizer', members.update],
 ['POST', '/api/members/:id/invite', 'organizer', members.reinvite],

 ['POST', '/api/access', 'organizer', accessi.create],
 ['GET', '/api/checkin', 'member', ingresso.mine],
 ['POST', '/api/checkin', 'member', ingresso.checkin],
 ['POST', '/api/checkout', 'member', ingresso.checkout],
 ['GET', '/api/checkin-code', 'organizer', ingresso.getCode],
 ['POST', '/api/checkin-code/rotate', 'organizer', ingresso.rotateCode],
 ['GET', '/api/access', 'member', accessi.list],
 ['GET', '/api/inside', 'organizer', accessi.presenti],

 ['GET', '/api/chore-types', 'member', chores.listTypes],
 ['POST', '/api/chore-types', 'organizer', chores.createType],
 ['PATCH', '/api/chore-types/:id', 'organizer', chores.updateType],
 ['DELETE', '/api/chore-types/:id', 'organizer', chores.deleteType],
 ['GET', '/api/chores', 'member', chores.listLogs],
 ['POST', '/api/chores', 'member', chores.createLog],
 ['POST', '/api/chores/:id/verify', 'organizer', chores.verify],
 ['POST', '/api/chores/:id/reject', 'organizer', chores.reject],

 ['GET', '/api/stats/sede', 'organizer', stats.sede],
 ['GET', '/api/stats/members/:id', 'member', stats.socio],

 ['GET', '/api/activities/manage', 'organizer', activities.manage],
 ['POST', '/api/activities/manage', 'organizer', activities.create],
 ['PATCH', '/api/activities/manage/:id', 'organizer', activities.update],
 ['GET', '/api/activities/manage/:id/bookings', 'organizer', activities.bookings],
 ['POST', '/api/activities/manage/:id/notify', 'organizer', activities.notifyAll],
 ['GET', '/api/my/bookings', 'member', activities.mine],
 ['GET', '/api/my/progress', 'member', stats.progress],
 ['GET', '/api/my/learning-journal', 'member', learning.get],
 ['PUT', '/api/my/learning-journal', 'member', learning.save],
 ['GET', '/api/trophies', 'member', trophies.list],

 ['GET', '/api/rewards', 'member', putia.list],
 ['POST', '/api/rewards', 'organizer', putia.create],
 ['PATCH', '/api/rewards/:id', 'organizer', putia.update],
 ['POST', '/api/rewards/:id/redeem', 'member', putia.redeem],
 ['GET', '/api/redemptions', 'member', putia.redemptions],
 ['POST', '/api/redemptions/:id/deliver', 'organizer', putia.deliver],
 ['POST', '/api/redemptions/:id/cancel', 'member', putia.cancel],

 ['GET', '/api/time-offers', 'member', banca.list],
 ['POST', '/api/time-offers', 'member', banca.createOffer],
 ['POST', '/api/time-offers/:id/close', 'member', banca.closeOffer],
 ['POST', '/api/time-offers/:id/request', 'member', banca.requestOffer],
 ['POST', '/api/time-exchanges/:id/accept', 'member', banca.accept],
 ['POST', '/api/time-exchanges/:id/decline', 'member', banca.decline],
 ['POST', '/api/time-exchanges/:id/done', 'member', banca.done],
 ['POST', '/api/time-exchanges/:id/cancel', 'member', banca.cancel],

 ['GET', '/api/proposals', 'member', proposte.list],
 ['POST', '/api/proposals', 'member', proposte.create],
 ['POST', '/api/proposals/:id/vote', 'member', proposte.vote],
 ['POST', '/api/proposals/:id/schedule', 'organizer', proposte.schedule],
 ['POST', '/api/proposals/:id/decline', 'organizer', proposte.decline],

 ['GET', '/api/orari', 'public', disponibilita.publicHours],
 ['GET', '/api/disponibilita', 'member', disponibilita.list],
 ['POST', '/api/disponibilita', 'member', disponibilita.create],
 ['DELETE', '/api/disponibilita/:id', 'member', disponibilita.remove],
 ['POST', '/api/disponibilita/sincronizza', 'organizer', disponibilita.syncNow],
 ['GET', '/api/aula/preferenza', 'member', aula.get],
 ['PUT', '/api/aula/preferenza', 'member', aula.set],
 ['GET', '/api/sede/stato', 'member', sede.stato],
 ['POST', '/api/sede/risposta', 'member', sede.risposta],
 ['GET', '/api/sede/uscita-automatica', 'member', sede.autoOutGet],
 ['POST', '/api/sede/uscita-automatica', 'member', sede.autoOutAnswer],
 ['GET', '/api/push/key', 'member', push.key],
 ['POST', '/api/push/subscribe', 'member', push.subscribe],
 ['POST', '/api/push/received', 'member', push.received],
 ['POST', '/api/push/shown', 'member', push.shown],
 ['POST', '/api/push/diagnostic', 'organizer', push.diagnostic],
 ['GET', '/api/push/log', 'organizer', push.log],
 ['POST', '/api/push/confirm', 'member', push.confirm],
 ['GET', '/api/push/status', 'member', push.status],
 ['GET', '/api/push/overview', 'organizer', push.overview],
 ['DELETE', '/api/push/subscribe', 'member', push.unsubscribe],
 ['GET', '/api/feedback/prompt', 'member', feedback.prompt],
 ['POST', '/api/feedback/snooze', 'member', feedback.snooze],
 ['POST', '/api/feedback/rating', 'member', feedback.rate],
 ['POST', '/api/feedback/suggestions', 'member', feedback.suggest],
 ['GET', '/api/feedback/summary', 'organizer', feedback.summary],

 ['GET', '/api/notifications', 'member', notifications.list],
 ['POST', '/api/notifications/read', 'member', notifications.markRead]
].map(([method, pattern, access, handler]) => ({method, access, handler, parts: pattern.split('/')}));

function match(route, method, parts) {
 if (route.method !== method || route.parts.length !== parts.length) return null;
 const params = {};
 for (let i = 0; i < parts.length; i++) {
  if (route.parts[i].startsWith(':')) params[route.parts[i].slice(1)] = decodeURIComponent(parts[i]);
  else if (route.parts[i] !== parts[i]) return null;
 }
 return params;
}

async function handle(request, env) {
 const url = new URL(request.url);
 const parts = url.pathname.replace(/\/+$/, '').split('/');
 const db = env.DB;

 for (const route of routes) {
  const params = match(route, request.method, parts);
  if (!params) continue;
  if (request.method !== 'GET' && request.headers.get('Origin') !== url.origin) {
   return json({error: 'Origine della richiesta non valida.'}, 403);
  }
  const member = await currentMember(request, db);
  if (route.access !== 'public' && !member) return json({error: 'Accedi per continuare.'}, 401);
  if (route.access === 'organizer' && member.role !== 'organizer') return json({error: 'Operazione riservata ai referenti.'}, 403);
  return route.handler({request, env, db, url, params, member});
 }

 // Attività e prenotazioni del pilota (elenco, prenota, annulla, conferma, convalida).
 if (parts[1] === 'api' && parts[2] === 'activities') return handleParticipation(request, db, env);
 return json({error: 'Percorso non trovato.'}, 404);
}

export default {
 async scheduled(event, env, ctx) {
  // Ogni 15 minuti: promemoria di uscita. Una volta al giorno: promemoria attività e riepiloghi.
  ctx.waitUntil(event.cron === '*/15 * * * *' ? runFrequent(env) : runDaily(env));
 },
 async fetch(request, env) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
  try {
   return await handle(request, env);
  } catch (error) {
   if (error instanceof HttpError) return json({error: error.message}, error.status);
   console.error('Errore API', request.method, url.pathname, error?.stack ?? error);
   return json({error: 'Errore interno. Riprova tra poco.'}, 500);
  }
 }
};
