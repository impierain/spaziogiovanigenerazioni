// Integration checks: real Worker + isolated SQLite, Node and Python standard libraries only.
import {spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, readdirSync} from 'node:fs';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {webcrypto} from 'node:crypto';
import assert from 'node:assert/strict';
globalThis.crypto ??= webcrypto;
const root=process.cwd();
const worker=(await import(pathToFileURL(join(root,'src/worker.mjs')))).default;
const {newToken}=await import(pathToFileURL(join(root,'src/tokens.mjs')));
const dbFile=join(mkdtempSync(join(tmpdir(),'cca-review-')),'local.sqlite');
function query(sql,params=[],mode='run') {
 const result=spawnSync('python3',['-c',`
import sqlite3,sys,json
con=sqlite3.connect(sys.argv[1])
con.create_function('random',0,lambda:2147483647)  # niente colpi critici a caso nei test (15% di probabilità)
con.execute('PRAGMA foreign_keys=ON')
con.row_factory=sqlite3.Row
sql,params,mode=json.load(sys.stdin)
if mode=='script':
 con.executescript(sql)
 print('{}')
else:
 cur=con.execute(sql,params)
 if mode=='run': print(json.dumps({'meta':{'changes':max(cur.rowcount,0),'last_row_id':cur.lastrowid}}))
 elif mode=='first':
  row=cur.fetchone()
  print(json.dumps(dict(row) if row is not None else None))
 else: print(json.dumps({'results':[dict(r) for r in cur]}))
con.commit()
 `,dbFile],{input:JSON.stringify([sql,params,mode]),encoding:'utf8'});
 if(result.status!==0)throw new Error(result.stderr);
 return JSON.parse(result.stdout);
}
for(const file of readdirSync(join(root,'migrations')).filter(x=>x.endsWith('.sql')).sort())query(readFileSync(join(root,'migrations',file),'utf8'),[],'script');
const db={prepare(sql){
 const build=(params=[])=>({bind:(...values)=>build(values),first:()=>query(sql,params,'first'),all:()=>query(sql,params,'all'),run:()=>query(sql,params)});
 return build();
}};
db.batch=async statements=>statements.map(statement=>statement.run());
const env={DB:db,ASSETS:{fetch(request){
 const path=new URL(request.url).pathname;
 const mime={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',svg:'image/svg+xml',png:'image/png'};
 if(path!=='/'&&!/^\/[\w.-]+$/.test(path))return new Response('',{status:404});
 const name=path==='/'?'index.html':path.slice(1);
 try{return new Response(readFileSync(join(root,'dist',name)),{headers:{'Content-Type':mime[name.split('.').pop()]||'application/octet-stream'}});}catch{return new Response('',{status:404});}
}}};
const sessions={};
for(const [id,role] of [['a','participant'],['b','organizer']]){
 query('INSERT INTO members (id,email,pseudonym,role,status) VALUES (?,?,?,?,?)',[id,id+'@example.test','Esploratore',role,'approved']);
 const {token,hash}=await newToken();
 query('INSERT INTO sessions (token_hash, member_id, expires_at) VALUES (?,?,unixepoch()+1800)',[hash,id]);
 sessions[id]=token;
}
const request=(path,actor,method='GET',body)=>worker.fetch(new Request('https://cca.example.test/api'+path,{
 method,headers:{...(actor?{Cookie:'__Host-cca_session='+sessions[actor]}:{}),Origin:'https://cca.example.test'},
 body:body===undefined?undefined:JSON.stringify(body)
}),env);


const {syncCalendar,sendOpenerReminders,sendWeeklyAvailabilityReminder,whoIs}=await import(pathToFileURL(join(root,'src/routes/disponibilita.mjs')));
const {romeWeekStart,romeDayStart}=await import(pathToFileURL(join(root,'src/lib/time.mjs')));
query("UPDATE members SET pseudonym='Giorgia', full_name='Giorgia Mirabile', email='mirabilegiorgia83@gmail.com' WHERE id='a'");
query("UPDATE members SET pseudonym='Referente', full_name='Giancarlo Giarra', email='giarra@example.test' WHERE id='b'");
const members=[{id:'a',email:'mirabilegiorgia83@gmail.com',pseudonym:'Giorgia',full_name:'Giorgia Mirabile'},{id:'b',email:'giarra@example.test',pseudonym:'Referente',full_name:'Giancarlo Giarra'}];
assert.equal(whoIs('Giorgia disponibile','x@y.z',members).memberId,'a');
assert.equal(whoIs('Giandisponibile','x@y.z',members).memberId,'b');
assert.equal(whoIs('Ngele aula studio','nope@y.z',members).memberId,null);
assert.equal(whoIs('Boh','mirabilegiorgia83@gmail.com',members).memberId,'a');
// pubblico: nessuna fascia, nessun nome
let pub=await (await worker.fetch(new Request('https://cca.example.test/api/orari'),env)).json();
assert.equal(pub.days.length,14);assert.ok(pub.days.every(d=>d.slots.length===0));
// inserimento da app
const now=Math.floor(Date.now()/1000);
const start=now+3*86400;
assert.equal((await request('/disponibilita',null,'POST',{startsAt:start,endsAt:start+4*3600})).status,401);
assert.equal((await request('/disponibilita','a','POST',{startsAt:start,endsAt:start+600})).status,400);
const made=await request('/disponibilita','a','POST',{startsAt:start,endsAt:start+4*3600});assert.equal(made.status,201);
assert.equal((await request('/disponibilita','a','POST',{startsAt:start+3600,endsAt:start+5*3600})).status,409);
const listed=await (await request('/disponibilita','b')).json();assert.equal(listed.slots[0].name,'Giorgia');assert.equal(listed.slots[0].mine,false);
pub=await (await worker.fetch(new Request('https://cca.example.test/api/orari'),env)).json();
assert.equal(pub.days.filter(d=>d.slots.length).length,1);assert.ok(!JSON.stringify(pub).includes('Giorgia'));
const id=(await made.json()).id;
assert.equal((await request('/disponibilita/'+id,'b','DELETE')).status,200);
// sincronizzazione con un Calendar finto
const pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign']);
const pk=Buffer.from(await crypto.subtle.exportKey('pkcs8',pair.privateKey)).toString('base64');
env.GOOGLE_SA_KEY=JSON.stringify({client_email:'sa@x.iam.gserviceaccount.com',private_key:'-----BEGIN PRIVATE KEY-----\n'+pk+'\n-----END PRIVATE KEY-----\n'});
const when=new Date(Date.now()+2*86400000);when.setUTCHours(15,0,0,0);
const iso=h=>new Date(when.getTime()+h*3600000).toISOString();
let events=[
 {id:'ev1',status:'confirmed',summary:'Giorgia disponibile',colorId:'10',creator:{email:'q@q.q'},start:{dateTime:iso(0)},end:{dateTime:iso(4)}},
 {id:'ev2',status:'confirmed',summary:'Assemblea dei giovani',start:{dateTime:iso(5)},end:{dateTime:iso(6)}},
 {id:'ev3',status:'confirmed',summary:'Ngele aula studio',creator:{email:'zz@q.q'},start:{dateTime:iso(30)},end:{dateTime:iso(33)}}
];
const written=[];
const fake=async(url,init={})=>{
 url=String(url);
 if(url.includes('oauth2'))return Response.json({access_token:'t',expires_in:3600});
 if(init.method==='POST'){written.push(JSON.parse(init.body));return Response.json({id:'new'+written.length});}
 if(init.method==='DELETE')return new Response(null,{status:204});
 return Response.json({items:events});
};
let r=await syncCalendar(env,Date.now(),fake);assert.equal(r.added,2);
assert.equal(query('SELECT member_id FROM availability WHERE gcal_id=?',['ev1'],'first').member_id,'a');
assert.equal(query('SELECT member_id,label FROM availability WHERE gcal_id=?',['ev3'],'first').member_id,null);
assert.equal(query("SELECT COUNT(*) AS n FROM availability WHERE gcal_id='ev2'",[],'first').n,0);
// spostato e cancellato nel Calendar
events=[{...events[0],start:{dateTime:iso(1)},end:{dateTime:iso(4)}}];
r=await syncCalendar(env,Date.now(),fake);assert.equal(r.changed,1);assert.equal(r.removed,1);
// nata nell'app senza Calendar: viene scritta con il colore giusto
query("INSERT INTO availability (member_id,starts_at,ends_at,source) VALUES ('b',?,?,'app')",[now+9*86400,now+9*86400+3*3600]);
r=await syncCalendar(env,Date.now(),fake);assert.equal(r.pushed,1);assert.equal(written.at(-1).colorId,'10');assert.match(written.at(-1).summary,/Referente disponibile/);
// promemoria un'ora prima
const t0=now+3300+60;query("INSERT INTO availability (member_id,starts_at,ends_at,source) VALUES ('a',?,?,'app')",[t0+0,t0+3*3600]);
assert.equal(await sendOpenerReminders(env,Date.now()),1);assert.equal(await sendOpenerReminders(env,Date.now()),0);
// sabato: giorni scoperti
const sat=new Date();sat.setUTCDate(sat.getUTCDate()+((5-((sat.getUTCDay()+6)%7)+7)%7||7));sat.setUTCHours(9,5,0,0);
const sent=await sendWeeklyAvailabilityReminder(env,sat.getTime());
assert.ok(sent>=1);assert.equal(await sendWeeklyAvailabilityReminder(env,sat.getTime()),0);
assert.equal(await sendWeeklyAvailabilityReminder(env,sat.getTime()-86400000),0);
// sola lettura con indirizzo iCal (nessuna chiave): giorni, fusi orari e righe spezzate
const {parseIcs}=await import(pathToFileURL(join(root,'src/lib/ical.mjs')));
const ics=['BEGIN:VCALENDAR','BEGIN:VEVENT','UID:aa1@google.com','DTSTART:20261210T150000Z','DTEND:20261210T190000Z','SUMMARY:Giorgia dispo',' nibile','STATUS:CONFIRMED','END:VEVENT','BEGIN:VEVENT','UID:aa2@google.com','DTSTART;TZID=Europe/Rome:20261211T170000','DTEND;TZID=Europe/Rome:20261211T200000','SUMMARY:Assemblea','END:VEVENT','BEGIN:VEVENT','UID:aa3@google.com','DTSTART;VALUE=DATE:20261212','DTEND;VALUE=DATE:20261213','SUMMARY:Tutto il giorno disponibile','END:VEVENT','END:VCALENDAR'].join('\r\n');
const parsed=parseIcs(ics);assert.equal(parsed.length,2);assert.equal(parsed[0].summary,'Giorgia disponibile');assert.equal(parsed[1].start,Date.UTC(2026,11,11,16,0)/1000);
const saKey=env.GOOGLE_SA_KEY;delete env.GOOGLE_SA_KEY;query("DELETE FROM availability");
const t1=new Date(Date.now()+2*86400000);t1.setUTCHours(15,0,0,0);const z=d=>d.toISOString().replace(/[-:]/g,'').slice(0,15)+'Z';
const ics2=['BEGIN:VCALENDAR','BEGIN:VEVENT','UID:x1','DTSTART:'+z(t1),'DTEND:'+z(new Date(t1.getTime()+4*3600000)),'SUMMARY:Giorgia disponibile','END:VEVENT','END:VCALENDAR'].join('\r\n');
env.GOOGLE_ICAL_URL='https://calendar.example/secret.ics';
const fakeIcs=async()=>new Response(ics2);
r=await syncCalendar(env,Date.now(),fakeIcs);assert.equal(r.added,1);
const row=query("SELECT id,member_id,source FROM availability",[],'all').results[0];assert.equal(row.member_id,'a');assert.equal(row.source,'calendar');
assert.equal((await request('/disponibilita/'+row.id,'a','DELETE')).status,409);
// Account di servizio impostato ma calendario non condiviso (404): niente cancellazioni, si legge dal link iCal e si dice perché la scrittura non va.
env.GOOGLE_SA_KEY=saKey;
const notShared=async(url)=>{url=String(url);if(url.includes('oauth2'))return Response.json({access_token:'t',expires_in:3600});if(url.includes('googleapis.com/calendar'))return new Response('{}',{status:404});return new Response(ics2);};
r=await syncCalendar(env,Date.now(),notShared);assert.match(r.warning,/non condiviso/);assert.equal(r.removed,0);
assert.equal(query("SELECT COUNT(*) AS n FROM availability WHERE source='calendar'",[],'first').n,1);
delete env.GOOGLE_ICAL_URL;
await assert.rejects(()=>syncCalendar(env,Date.now(),notShared),/non condiviso/);
assert.equal(query("SELECT COUNT(*) AS n FROM availability WHERE source='calendar'",[],'first').n,1);
// Il tipo di collegamento è visibile alla pagina: lettura e scrittura solo con la chiave dell'account di servizio.
assert.equal((await (await request('/disponibilita','a')).json()).calendarWrite,true);
delete env.GOOGLE_SA_KEY;
assert.equal((await (await request('/disponibilita','a')).json()).calendarWrite,false);
console.log('ok disponibilita');
