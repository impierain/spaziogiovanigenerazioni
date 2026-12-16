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
const dbFile=join(mkdtempSync(join(tmpdir(),'cca-sicurezza-')),'local.sqlite');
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
const db={batch:async stmts=>stmts.map(s=>s.run()),prepare(sql){
 const build=(params=[])=>({bind:(...values)=>build(values),first:()=>query(sql,params,'first'),all:()=>query(sql,params,'all'),run:()=>query(sql,params)});
 return build();
}};
const env={DB:db,ASSETS:{fetch(request){
 const path=new URL(request.url).pathname;
 const mime={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',svg:'image/svg+xml',png:'image/png'};
 if(path!=='/'&&!/^\/[\w.-]+$/.test(path))return new Response('',{status:404});
 const name=path==='/'?'index.html':path.slice(1);
 try{return new Response(readFileSync(join(root,'dist',name)),{headers:{'Content-Type':mime[name.split('.').pop()]||'application/octet-stream'}});}catch{return new Response('',{status:404});}
}}};
const jobs=await import(pathToFileURL(join(root,'src/jobs.mjs')));
const T=1800000000;
const sentMails=[];
const origFetch=globalThis.fetch;
globalThis.fetch=async(url,options)=>{const b=JSON.parse(options.body);sentMails.push({to:b.to[0].email,subject:b.subject,text:b.textContent});return {ok:true};};
env.MAIL_FROM='Spazio <mail@example.test>';env.BREVO_API_KEY='test';
const mk=(id,status='approved',email=id+'@example.test')=>query('INSERT INTO members (id,email,pseudonym,role,status) VALUES (?,?,?,?,?)',[id,email,'Socio '+id,'participant',status]);
mk('senza');                       // nessuna app: riceve la versione «scarica l'app»
mk('app');                         // app installata, nessuna notifica
query("INSERT INTO reminders_sent (kind, ref, member_id) VALUES ('app-installata','x','app')");
mk('prova');                       // notifiche attive ma prova non confermata
query("INSERT INTO push_subscriptions (member_id,endpoint,p256dh,auth) VALUES ('prova','https://fcm.googleapis.com/x','p','a')");
mk('ok');                          // notifiche confermate: nessuna email
query("INSERT INTO push_subscriptions (member_id,endpoint,p256dh,auth,confirmed_at) VALUES ('ok','https://fcm.googleapis.com/y','p','a',unixepoch())");
mk('attesa','pending');            // non ancora approvato: niente
mk('demo','approved','demo@demo.test'); // indirizzo di prova: niente

assert.equal(await jobs.sendNotificationNudges(env,T*1000),3);
assert.deepEqual(sentMails.map(m=>m.to).sort(),['app@example.test','prova@example.test','senza@example.test']);
assert.match(sentMails.find(m=>m.to==='senza@example.test').subject,/Scarica l’app/);
assert.match(sentMails.find(m=>m.to==='app@example.test').subject,/Attiva le notifiche/);
assert.match(sentMails.find(m=>m.to==='prova@example.test').text,/Piero o a Giancarlo/);
assert.match(sentMails[0].text,/#guida-notifiche/);

// Non si ripete prima di 30 giorni, poi sì; chi conferma le notifiche non riceve più nulla.
assert.equal(await jobs.sendNotificationNudges(env,(T+20*86400)*1000),0);
query("UPDATE push_subscriptions SET confirmed_at = unixepoch() WHERE member_id = 'prova'");
assert.equal(await jobs.sendNotificationNudges(env,(T+31*86400)*1000),2);
assert.equal(sentMails.length,5);

// Tetto giornaliero: gli altri soci arrivano nei giorni successivi.
for(let i=0;i<25;i++)mk('m'+i);
assert.equal(await jobs.sendNotificationNudges(env,(T+90*86400)*1000),jobs.NOTIFICATION_MAIL_DAILY_LIMIT);
assert.ok(await jobs.sendNotificationNudges(env,(T+91*86400)*1000)>0);

// Senza servizio email non parte nulla e non si registra nulla.
const before=query("SELECT COUNT(*) AS n FROM reminders_sent WHERE kind='notifiche-mail'",[],'first').n;
assert.equal(await jobs.sendNotificationNudges({...env,BREVO_API_KEY:undefined,RESEND_API_KEY:undefined},(T+200*86400)*1000),0);
assert.equal(query("SELECT COUNT(*) AS n FROM reminders_sent WHERE kind='notifiche-mail'",[],'first').n,before);

// Se il servizio email non risponde, si ferma senza segnare nessuno come avvisato.
globalThis.fetch=async()=>({ok:false,status:500});
assert.equal(await jobs.sendNotificationNudges(env,(T+300*86400)*1000),0);
globalThis.fetch=origFetch;
console.log('notifiche-mail OK');
