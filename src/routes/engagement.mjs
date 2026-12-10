import {json} from '../lib/http.mjs';
import {romeDay} from '../lib/time.mjs';
import {streakDays} from './stats.mjs';

export function calendarStreak(days, today) {
 const sorted=[...new Set(days)].filter(d=>d<=today).sort();
 const step=86400000;
 let best=0, run=0, previous=null;
 for(const day of sorted){const value=Date.parse(day);run=previous!==null&&value-previous===step?run+1:1;best=Math.max(best,run);previous=value;}
 const have=new Set(sorted);let cursor=Date.parse(today),current=0;
 if(!have.has(today))cursor-=step;
 while(have.has(new Date(cursor).toISOString().slice(0,10))){current++;cursor-=step;}
 return {current,best};
}
export async function visit({request, db, member}) {
 const today=romeDay(Date.now());
 // Se la visita arriva dall'app installata lo ricordiamo: dal browser, sullo stesso account, non si propone più di installarla.
 const body=await request.json().catch(()=>({}));
 if(body?.standalone===true)await db.prepare("INSERT OR IGNORE INTO reminders_sent (kind, ref, member_id) VALUES ('app-installata', 'si', ?)").bind(member.id).run();
 await db.prepare('INSERT OR IGNORE INTO app_visit_days (member_id, day) VALUES (?, ?)').bind(member.id,today).run();
 return json({saved:true,day:today});
}
export async function streaks({db, member}) {
 const [opens,visits]=await Promise.all([
  db.prepare('SELECT day FROM app_visit_days WHERE member_id = ? ORDER BY day').bind(member.id).all(),
  db.prepare("SELECT at FROM accessi WHERE member_id = ? AND direction = 'IN' ORDER BY at").bind(member.id).all()
 ]);
 const now=Date.now(),today=romeDay(now);
 const appDays=opens.results.map(r=>r.day);
 const sedeDays=new Set(visits.results.map(r=>romeDay(r.at*1000)));
 return json({
  app:{...calendarStreak(appDays,today),today:appDays.includes(today)},
  sede:{...streakDays(sedeDays,now),today:sedeDays.has(today)}
 });
}
