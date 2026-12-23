/* CCA SIEMMU · 06-tv-e-router.js — parte 6 di 7. I file si caricano in ordine (index.html) e condividono le variabili globali. */
/* ---- bacheca notifiche ---- */
const missionWording=text=>String(text??'').replace(/\bmansioni?\b/gi,word=>word[0]+(word.endsWith('i')?'issioni':'issione'));
const levelIcon={ok:'✓',error:'✕',info:'ℹ'};
async function notifiche(){
 if(!S.me)return needLogin();
 const d=await api('/notifications');
 const items=d.notifications;
 const fb=isOrganizer()?await api('/feedback/summary').catch(()=>null):null;
 const fbCard=fb&&fb.count?section('Valutazioni della webapp',card(`<p><strong>${String(fb.average).replace('.',',')}</strong> su 5 · ${fb.count} ${fb.count===1?'valutazione':'valutazioni'} (anonime)</p>${[5,4,3,2,1].map(n=>bar(fb.spread[n]||0,Math.max(...Object.values(fb.spread)),n+' stelle')).join('')}${fb.comments.length?`<h3>Ultimi commenti</h3><ul>${fb.comments.map(c=>`<li>${c.rating}/5 · ${esc(c.message)} <span class="muted">${dateShort(c.createdAt)}</span></li>`).join('')}</ul>`:''}`)):'';
 const pv=isOrganizer()?await api('/push/overview').catch(()=>null):null;
 const pl=isOrganizer()?await api('/push/log').catch(()=>null):null;
 const pvCard=pv?section('Notifiche sul telefono',card(`<p><strong>${pv.members.length}</strong> su ${pv.totalMembers} soci hanno attivato le notifiche (${pv.members.filter(m=>m.verified).length} verificate).</p>${pv.members.length?`<ul>${pv.members.map(m=>`<li>${esc(m.name)} · ${m.silent?'⚠ le notifiche non risultano mostrate':m.verified?'✓ verificata':m.received?'notifica ricevuta, manca la conferma':'in attesa di conferma'}${m.devices>1?' · '+m.devices+' dispositivi':''}</li>`).join('')}</ul>`:''}${pl?pushLogHtml(pl):''}${btn('Prova invio a tutti','push-diagnostic','',{secondary:true})}`)):'';
 const html=title('Notifiche','Esiti delle operazioni e avvisi che ti riguardano.')+fbCard+pvCard+
  section('Bacheca',items.length?`<div class="notice-list">${items.map(n=>`<article class="card notice-item notice-${n.level} ${n.read?'':'notice-unread'}"><span class="notice-icon" aria-hidden="true">${levelIcon[n.level]||'ℹ'}</span><div><h3>${esc(missionWording(n.title))}${n.read?'':' '+badge('Nuova')}</h3>${n.body?`<p>${esc(missionWording(n.body))}</p>`:''}<p class="muted">${dateShort(n.createdAt)}</p></div></article>`).join('')}</div>`:card('<p>Nessuna notifica per ora. Qui compariranno gli esiti degli invii email e gli avvisi su prenotazioni e missioni.</p>'));
 if(d.unread){api('/notifications/read',{method:'POST',body:{all:true}}).then(r=>{S.unread=r.unread??0;if(location.hash==='#notifiche')renderChrome('notifiche');}).catch(()=>{});}
 return html;
}

/* ---- QR d'ingresso, presenza personale, modalità TV ---- */
const loadQr=()=>window.qrcode?Promise.resolve():new Promise((ok,ko)=>{const s=document.createElement('script');s.src='qrcode.js';s.onload=ok;s.onerror=ko;document.head.append(s);});
function qrSvg(text,label){const q=window.qrcode(0,'M');q.addData(text);q.make();return `<div class="qr-box" role="img" aria-label="${esc(label||'QR code')}">${q.createSvgTag({scalable:true,margin:2})}</div>`;}
const checkinUrl=code=>`${location.origin}/#ingresso/${code}`;
let scan=null;
// Registro delle notifiche (referenti): riepilogo per telefono e ultime notifiche con esito (inviata → mostrata).
function pushLogHtml(pl){
 const state=e=>e.status>=200&&e.status<300?(e.shownAt?'✓ mostrata':'… inviata, non confermata'):'⚠ errore '+e.status+(e.error?' · '+esc(String(e.error).slice(0,50)):'');
 const sum=pl.byService.length?`<table><thead><tr><th>Telefono</th><th>Inviate</th><th>Accettate</th><th>Mostrate</th><th>Errori</th></tr></thead><tbody>${pl.byService.map(r=>`<tr><td>${esc(r.service)}</td><td>${r.sent}</td><td>${r.accepted}</td><td>${r.shown}</td><td>${r.failed}</td></tr>`).join('')}</tbody></table>`:'<p class="muted">Nessuna notifica inviata negli ultimi giorni.</p>';
 const list=pl.entries.slice(0,25).map(e=>`<li>${fmt(e.sentAt,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})} · ${esc(e.name)} (${esc(e.service)}) · ${esc(e.title)} · ${state(e)}</li>`).join('');
 return `<h4>Registro ultimi ${pl.days} giorni</h4>${sum}<details><summary>Ultime notifiche</summary><ul>${list}</ul></details><p class="muted">«Accettata» = il servizio push (Apple/Google) l’ha presa in carico; «mostrata» = il telefono ha confermato di averla visualizzata. Tra le due c’è il passaggio che può perdersi (telefono spento, Non disturbare, app non aggiornata).</p>`;
}
// Uscita registrata in automatico: il socio la conferma o scrive l'ora vera. Stesso modulo in home, in pagina e nel pop-up.
const hm=ts=>fmt(ts,{hour:'2-digit',minute:'2-digit'});
function autoOutText(o){return `${fmt(o.inAt,{weekday:'long',day:'numeric',month:'long'})} non hai risposto all’avviso «Sei ancora in sede?», quindi abbiamo registrato la tua uscita alle <strong>${hm(o.outAt)}</strong>. Se non è giusta, scrivi a che ora sei uscito davvero.`;}
function autoOutForm(o){return `<p>${autoOutText(o)}</p>${form('autoout-fix',field('time','Ora di uscita','time',`required value="${hm(o.outAt)}"`),'Correggi l’ora',{id:o.id})}<p>${btn('Va bene così','autoout-ok',o.id,{secondary:true})}</p>`;}
async function autoOutPrompt(page){
 const o=S.autoOut;
 if(!o||!S.me||page==='correggi-uscita'||popupUsed||document.querySelector('dialog[open]')||snoozed('autoout-later',0.25))return;
 popupUsed=true;
 const dialog=document.createElement('dialog');dialog.className='confirm-dialog';dialog.setAttribute('aria-labelledby','autoout-title');
 dialog.innerHTML=`<h2 id="autoout-title">Uscita registrata in automatico</h2><p>${autoOutText(o)}</p><label>Ora di uscita<input type="time" name="time" required value="${hm(o.outAt)}"></label><form method="dialog"><button type="button" data-do="fix">Correggi l’ora</button><button type="button" data-do="ok">Va bene così</button><button value="later" class="secondary">Più tardi</button></form>`;
 dialog.addEventListener('click',async e=>{
  const what=e.target.closest('[data-do]')?.dataset.do;if(!what)return;
  try{
   await api('/sede/uscita-automatica',{method:'POST',body:{id:o.id,answer:what==='fix'?'ora':'ok',time:dialog.querySelector('input[name=time]').value}});
   S.autoOut=null;dialog.dataset.done='1';dialog.close();say(what==='fix'?'Ora di uscita corretta. Grazie!':'Va bene, grazie!');render();
  }catch(err){say(err.message||'Non sono riuscito a salvare.',true);}
 });
 dialog.addEventListener('close',()=>{if(!dialog.dataset.done)pref.set('autoout-later',String(Date.now()));dialog.remove();},{once:true});
 document.body.append(dialog);dialog.showModal();
}
async function correggiUscita(){
 if(!S.me)return needLogin();
 const {pending}=await api('/sede/uscita-automatica');S.autoOut=pending;
 return title('Uscita registrata in automatico','')+card(pending?autoOutForm(pending):'<p>Non c’è nessuna uscita da controllare. Grazie!</p>'+link('Vai alla home','#home'));
}
const availabilityDate=at=>fmt(at,{weekday:'long',day:'numeric',month:'long'});
const availabilityHours=(start,end)=>`${hm(start)}–${hm(end)}`;
async function disponibilitaPage(){
 if(!S.me)return needLogin();
 const result=await api('/disponibilita').catch(error=>{if(error.status===401)throw error;return null;});
 const slots=result?.slots??[];
 const mine=slots.filter(slot=>slot.mine);
 const byDay=new Map();
 for(const slot of slots){
  const day=availabilityDate(slot.startsAt);
  if(!byDay.has(day))byDay.set(day,[]);
  byDay.get(day).push(slot);
 }
 const next=slots.find(slot=>slot.endsAt>Date.now()/1000);
 const upcoming=byDay.size?`<ul class="availability-days" role="list">${[...byDay].map(([day,items])=>`<li><strong>${esc(day)}</strong><ul>${items.map(x=>`<li>${availabilityHours(x.startsAt,x.endsAt)} · ${esc(x.name)}</li>`).join('')}</ul></li>`).join('')}</ul>`:
  '<p>Nessuna disponibilità in programma.</p>';
 const personal=mine.length?`<ul class="availability-days" role="list">${mine.map(x=>{
  const label=`${availabilityDate(x.startsAt)} · ${availabilityHours(x.startsAt,x.endsAt)}`;
  return `<li><span>${label}</span> ${btn('Rimuovi','disp-remove',x.id,{secondary:true,extra:`aria-label="Rimuovi disponibilità di ${esc(label)}"`})}</li>`;
 }).join('')}</ul>`:'<p>Non hai disponibilità in programma.</p>';
 const today=romeDate.format(new Date());
 const tomorrow=new Date(Date.parse(today)+86400000).toISOString().slice(0,10);
 const earliest=romeDate.format(Date.now()-6*3600000);
 const fields=`<div id="availability-error" class="availability-error" tabindex="-1" hidden></div>
  ${field('date','Giorno','date',`id="availability-date" required min="${earliest}" value="${tomorrow}"`)}
  <div class="availability-times">
   ${field('from','Dalle','time','id="availability-from" required value="16:00"')}
   ${field('to','Alle','time','id="availability-to" required value="20:00"')}
  </div><p id="availability-time-error" class="availability-error" hidden></p>`;
 return `<div class="member-page">${title('Disponibilità per aprire la sede','Gli orari che segni compaiono anche in Scopri. Ti avvisiamo un’ora prima.')}
  ${result?`<section class="card member-availability" aria-label="Disponibilità in programma">
   <p>${next?`<strong>${next.startsAt<=Date.now()/1000?'Disponibilità in corso':'Prossima disponibilità'}</strong> · ${availabilityDate(next.startsAt)} · ${availabilityHours(next.startsAt,next.endsAt)}`:'Nessuna disponibilità in programma.'}</p>
   <details class="disclosure" id="availability-mine"><summary id="availability-mine-summary">Le mie disponibilità (${mine.length})</summary>${personal}</details>
   <details class="disclosure member-more" id="availability-more"><summary>Altro</summary>
    <h2>Chi apre nei prossimi giorni</h2>${upcoming}
    <details class="disclosure" id="availability-sync"><summary>Collegamento a Google Calendar</summary>
     <p>Nel calendario condiviso scrivi «disponibile» o «aula studio» nel titolo. L’app aggiorna gli orari entro 15 minuti.</p>
     ${result.calendarWrite?'<p>Quello che segni qui compare anche sul Google Calendar.</p>':'<p><strong>Il collegamento è in sola lettura</strong>: le disponibilità segnate qui restano nell’app e non vanno sul Google Calendar.</p>'}
     ${isOrganizer()?btn('Aggiorna da Google Calendar','disp-sync','',{secondary:true}):''}
    </details>
   </details>
  </section>`:'<p>Non riusciamo a mostrare le disponibilità già segnate. <a class="member-text-link" href="#home">Controlla gli orari della sede</a>.</p>'}
  <section class="card member-availability" aria-labelledby="availability-heading">
   <h2 id="availability-heading" tabindex="-1">Segna quando puoi aprire</h2>
   ${form('disp-add',fields,'Salva disponibilità',{cls:'availability-form'})}
  </section>
 </div>`;
}
// Pagina aperta dal promemoria «Sei ancora in sede?».
async function ancoraInSede(){
 if(!S.me)return needLogin();
 const d=await api('/sede/stato');
 if(!d.inside)return title('Sei ancora in sede?','')+card('<p>Risulti già fuori dalla sede: non serve fare altro. Grazie!</p>'+link('Vai alla home','#home'));
 return title('Sei ancora in sede?','')+card(`<p>Hai registrato l’ingresso alle ${fmt(d.at,{hour:'2-digit',minute:'2-digit'})}. Sei ancora dentro?</p><div class="actions">${btn('Sì, sono ancora dentro','sede-ancora',d.id)} ${btn('No, sono uscito','sede-uscito',d.id,{secondary:true})}</div>`);
}
async function ingressoPage(code){
 if(!code)return title('Ingresso in sede','')+card('<p>Inquadra il QR code all’ingresso con la fotocamera del telefono: il sito segna il tuo ingresso o la tua uscita.</p>');
 if(!S.me){
  try{sessionStorage.setItem('cca-after-login',location.hash);}catch{}
  return accedi().replace(/<header class="page-title">[\s\S]*?<\/header>/,title('Ingresso in sede','Accedi per registrare la tua presenza: ci pensa il sito.'));
 }
 if(!scan||scan.code!==code){scan={code,p:api('/checkin',{method:'POST',body:{code}}).then(r=>({r}),e=>({e}))};setTimeout(()=>{scan=null;},8000);}
 const {r,e}=await scan.p;
 if(e){scan=null;return title('Ingresso in sede','')+failCard(e);}
 history.replaceState(null,'','#home');
 const a=r.access,mins=a.sinceMinutes;
 const dur=mins?` dopo ${mins>=60?`${Math.floor(mins/60)} h ${mins%60} min`:`${mins} min`}`:'';
 const msg=a.direction==='IN'?`Ingresso registrato. Benvenutə, ${S.me.pseudonym}!`:`Uscita registrata${dur}. A presto, ${S.me.pseudonym}!`;
 await refreshTotals();renderChrome('home');
 const memberHome=await homeMember();
 if(location.hash==='#home'){
  if(a.direction==='IN')taskFeedback('✓ Sei in sede!',msg,{action:link('Scegli una missione','missioni')});
  else say(msg);
 }
 return memberHome;
}
async function cartello(kind){
 if(!isOrganizer())return needLogin();
 if(kind==='sito'){
  await loadQr();
  return `<div class="poster"><span class="eyebrow">CAMMARATA + SAN GIOVANNI GEMINI</span><h1>CCA SIEMMU</h1><p class="poster-lead">Scopri cosa facciamo: inquadra il QR.</p>${qrSvg(location.origin+'/#home','QR code del sito')}<ol><li>Apri la fotocamera del telefono e inquadra il QR.</li><li>Guarda calendario, attività, orari e spazio, senza account.</li><li>Sei socio? Accedi per prenotare, giocare e segnare la presenza.</li></ol><p>E boni siemmu · Spazio Giovani Generazioni</p></div><p class="no-print">${btn('Stampa','print')} ${link('Torna alle presenze','referenti/presenze')}</p>`;
 }
 const [{code}]=[await api('/checkin-code'),await loadQr()];
 return `<div class="poster"><span class="eyebrow">CAMMARATA + SAN GIOVANNI GEMINI</span><h1>CCA SIEMMU</h1><p class="poster-lead">Sei entratə o uscitə? Inquadra il QR.</p>${qrSvg(checkinUrl(code),'QR code per registrare ingresso e uscita')}<ol><li>Apri la fotocamera del telefono e inquadra il QR.</li><li>Accedi, se non l’hai già fatto.</li><li>Il sito segna il tuo ingresso. Quando esci, inquadralo di nuovo.</li></ol><p>E boni siemmu · Spazio Giovani Generazioni</p></div><p class="no-print">${btn('Stampa','print')} ${link('Torna alle presenze','referenti/presenze')}</p>`;
}
const tvTips=['Prenota un posto dal calendario: ti aspettiamo!','Apri una missione per vedere i dettagli.','Hai un’idea per lo spazio? Scrivila nelle Proposte e fai votare il gruppo.','Un’ora del tuo tempo vale un’ora di un altro socio: guarda la Banca del tempo.','Inquadra il QR all’ingresso per segnare la tua presenza.','Scopri le prossime aperture prima di venire in sede.'];
const tvTime=()=>new Intl.DateTimeFormat('it-IT',{timeZone:'Europe/Rome',hour:'2-digit',minute:'2-digit'}).format(new Date());
const tvDate=()=>new Intl.DateTimeFormat('it-IT',{timeZone:'Europe/Rome',weekday:'long',day:'numeric',month:'long'}).format(new Date());
// La bacheca TV non richiede tocchi: mostra soltanto informazioni pubbliche.
const tvZoom=value=>Math.min(1.15,Math.max(.85,Number(value)||1));
function tvActivity(a,withDescription){
 const access=a.access_mode==='open'?'Accesso libero':a.available>0?`${a.available} posti liberi`:'Posti esauriti';
 return `<li><strong>${esc(a.name)}</strong><div class="tv-activity-date">${activityDate(a.starts_at)}</div>${withDescription&&a.description?`<p class="tv-activity-description">${esc(a.description)}</p>`:''}<div class="tv-activity-access">${esc(access)}</div></li>`;
}
async function tvPage(){
 const [st,acts]=await Promise.all([getStatus(),api('/activities').catch(()=>({activities:[],unavailable:true})),loadQr().catch(()=>{})]);
 const next=acts.activities.filter(a=>a.starts_at>Date.now()/1000-3600).sort((a,b)=>a.starts_at-b.starts_at).slice(0,3);
 const tip=st?.open&&Math.floor(Date.now()/60000)%3===0?'Siamo aperti: entra, ti aspettiamo!':tvTips[Math.floor(Date.now()/60000)%tvTips.length];
 try{navigator.wakeLock?.request('screen').catch(()=>{});}catch{}
 const z=tvZoom(pref.get('tvzoom',1));
 return `<div class="tv-frame"><div class="tv-screen" style="--tvz:${z}">
 <div class="tv-tools no-print" aria-label="Impostazioni della schermata TV">${btn('A−','tvzoom','down',{secondary:true})}${btn('A+','tvzoom','up',{secondary:true})}${btn('Tema','theme','',{secondary:true})}</div>
 <header class="tv-top"><div class="tv-brand"><img src="icon.svg?v=shop-recap-01" alt=""><div>CCA SIEMMU<small>e boni siemmu · Spazio Giovani Generazioni</small></div></div>
 <div class="tv-opening"><div class="tv-live ${st?.open?'live-on':'live-off'}"><span class="live-dot" aria-hidden="true"></span>${typeof st?.open==='boolean'?st.open?'Aperto ora':'Chiuso al momento':'Stato non disponibile'}</div><p class="tv-hours"><span>Orari di oggi</span><strong>${esc(todayHours(st?.plan))}</strong></p></div>
 <div class="tv-clock"><strong id="tv-time">${tvTime()}</strong><span id="tv-date">${esc(tvDate())}</span></div></header>
 <div class="tv-main"><section class="tv-left tv-panel" aria-labelledby="tv-activities-title"><h2 id="tv-activities-title">Prossime attività</h2>
 ${next.length?`<ul class="tv-acts" data-count="${next.length}">${next.map(a=>tvActivity(a,next.length<3)).join('')}</ul>`:`<div class="tv-empty">${pixelIcon(shapes.calendario)}<p>${acts.unavailable?'Il calendario non è disponibile al momento.':'Presto altri appuntamenti da vivere insieme.'}</p><span>Inquadra il QR per consultare il sito.</span></div>`}
 <p class="tv-calendar-note">Il calendario completo è sul tuo telefono.</p></section>
 <section class="tv-right tv-panel" aria-labelledby="tv-opening-title"><h2 id="tv-opening-title">Orari dei prossimi 7 giorni</h2>
 ${nextHours(st?.plan)}</section></div>
 <footer class="tv-foot"><aside class="tv-tip">${cowMascot('curioso',tip)}<span class="tv-territory">Cammarata + San Giovanni Gemini</span></aside>
 <div class="tv-join">${window.qrcode?qrSvg(location.origin+'/#home','QR code per aprire Cca Siemmu'):''}<div><strong>Entra nella nostra piazza</strong><p>Inquadra e scopri attività, missioni e idee.</p><span>${esc(location.host)}</span></div></div></footer>
 </div></div>`;
}
// La TV è 16:9: la scena è un riquadro fisso 1920×1080 che si adatta allo schermo senza deformarsi.
function fitTv(){const st=document.querySelector('.tv-screen');if(!st)return;st.style.transform=`translate(-50%,-50%) scale(${Math.min(innerWidth/1920,innerHeight/1080)})`;}
window.addEventListener('resize',fitTv);
setInterval(()=>{if(location.hash!=='#tv'||document.hidden)return;const t=document.querySelector('#tv-time');if(t)t.textContent=tvTime();const d=document.querySelector('#tv-date');if(d)d.textContent=tvDate();},15000);
setInterval(()=>{if(location.hash==='#tv'&&!document.hidden)render();},60000);

/* ---- router ---- */
const redirects={benvenuto:'accedi',formaggi:'putia',tumazzi:'putia',vasceddi:'missioni',paisi:'home',paese:'scopri',condividi:'profilo',mercato:'comunita'};
let renderId=0;
const routeTrail=[location.hash||'#scopri'];
let goingBack=false;
const memberTaskRoute=()=>/^#(?:home|disponibilita)(?:\/|$)/.test(location.hash);
async function render(focus=false){
 const openOptions=focus?[]:[...main.querySelectorAll('.member-page details[open][id], #learning-journal[open], #avatar-settings[open]')].map(panel=>panel.id);
 const id=++renderId;
 const [raw,detail,extra]=location.hash.slice(1).split('/');
 let page=raw&&raw!=='main'?raw:'scopri';
 if(redirects[page]){location.replace('#'+redirects[page]);return;}
 if(!S.loaded)await loadSession();
 else if(S.me&&page!=='scopri')await refreshTotals();
 if(id!==renderId)return;
 if(page==='home'&&!S.me)page='scopri';
 const discovery=page==='scopri';
 if(S.me&&!discovery)checkLevelUp();
 document.body.classList.toggle('tv',page==='tv');
 document.body.classList.toggle('discovery',discovery);
 document.body.dataset.page=page;
 const known=['scopri','comunita','assemblea','trofei','putia','banca','proposte','notifiche','home','calendario','spazio','accedi','missioni','presenze','profilo','referenti','privacy','suggerimenti','notifiche-ok','imposta-password','impostazioni','ancora-in-sede','correggi-uscita','disponibilita','guida-notifiche'];
 const active=known.includes(page)?page:'';
 renderChrome(active);
 await recordAppDay();
 if(id!==renderId)return;
 if(!['scopri','tv','cartello'].includes(page)){
  await window.CCAJoy?.sync();
  if(id!==renderId)return;
  renderChrome(active);
 }
 main.setAttribute('aria-busy','true');
 let html;
 try{
  if(discovery)html=await home();
  else if(page==='home')html=await homeMember();
  else if(page==='calendario')html=await calendario(detail,extra);
  else if(page==='impostazioni')html=await impostazioni(detail==='avatar');
  else if(page==='notifiche')html=await notifiche();
  else if(page==='spazio')html=await spazio();
  else if(page==='comunita')html=await comunita();
  else if(page==='assemblea')html=await assemblea();
  else if(page==='trofei')html=await trofei();
  else if(page==='putia')html=await putia();
  else if(page==='banca')html=await banca();
  else if(page==='proposte')html=await proposte();
  else if(page==='privacy')html=privacy();
  else if(page==='guida-notifiche')html=guidaNotifiche();
  else if(page==='suggerimenti')html=await suggerimenti();
  else if(page==='notifiche-ok')html=await notificheOk(detail);
  else if(page==='tv')html=await tvPage();
  else if(page==='ancora-in-sede')html=await ancoraInSede();
  else if(page==='disponibilita')html=await disponibilitaPage();
  else if(page==='correggi-uscita')html=await correggiUscita();
  else if(page==='ingresso')html=await ingressoPage(detail);
  else if(page==='cartello')html=await cartello(detail);
  else if(page==='accedi')html=accedi(detail,extra);
  else if(page==='imposta-password')html=await impostaPassword(detail);
  else if(page==='missioni')html=await missioni();
  else if(page==='presenze')html=await presenze();
  else if(page==='profilo')html=await profilo(detail==='diario');
  else if(page==='referenti')html=await referenti(detail,extra);
  else html=title('Ti pirdisti?','Questa pagina non c’è.')+card(link('Torna alla Home','home'));
 }catch(e){
  if(id!==renderId)return;
  if(e.status===401){S.me=null;renderChrome(active);html=needLogin();}
  else html=title('Ops','')+failCard(e);
 }
 if(id!==renderId)return;
 main.innerHTML=(!['scopri','home','calendario','missioni','comunita','spazio','tv','cartello'].includes(page)?'<div class="back-row"><button type="button" class="secondary" data-action="back">← Indietro</button></div>':'')+html;
 updateDateIndicators();
 if(!['tv','cartello'].includes(page))main.insertAdjacentHTML('beforeend',`<footer class="foot site-foot">${document.querySelector('#project-logos').innerHTML}${S.me&&!discovery&&!memberTaskRoute()?feedbackLink+' · ':''}${privacyLink}</footer>`);
 main.removeAttribute('aria-busy');
 for(const option of openOptions){const panel=document.getElementById(option);if(panel)panel.open=true;}
 if(page==='home'||page==='disponibilita')document.querySelector('#feedback-box')?.remove();
 if(!['scopri','home','disponibilita','tv','cartello','ingresso','imposta-password'].includes(page))autoOutPrompt(page).catch(()=>{}).then(feedbackPrompt);
 if(page==='tv')fitTv();
 if(discovery){
  document.querySelector('#journey-bar')?.remove();
  document.body.classList.remove('has-journey');
 }else window.CCAJoy?.afterRender();
 const presenceTarget=discovery&&detail==='presenza';
 const profileTarget=page==='profilo'&&detail==='diario'?'learning-journal-title':
  page==='impostazioni'&&detail==='avatar'?'avatar-settings-title':
  page==='presenze'&&detail==='competenze'?'skill-path-title':'';
 const trophyTarget=page==='trofei'&&detail;
 const directTarget=page==='calendario'&&detail||page==='spazio'&&detail==='accesso'||presenceTarget||profileTarget||trophyTarget;
 if(focus||directTarget){
  let target=profileTarget||(page==='banca'&&(detail==='offri'?'time-offer':detail==='scambi'?'time-exchanges':null));
  if(trophyTarget)try{target=trophyHeadingId(decodeURIComponent(detail));}catch{}
  if(page==='spazio'&&detail==='accesso')target='checkin-istruzioni';
  if(presenceTarget)target='discover-presence-action';
  if(page==='calendario'&&detail){
   if(detail==='filtro')target='calendar-filter-'+extra;
   else try{target=activityHeadingId(decodeURIComponent(detail));}catch{}
  }
  const node=target&&document.getElementById(target);
  if(node){node.focus({preventScroll:true});node.scrollIntoView();}
  else{window.scrollTo(0,0);main.focus({preventScroll:true});}
 }
}
function banner(level,message,{sticky=false}={}){
 let box=document.querySelector('#banner');
 if(!box){box=document.createElement('div');box.id='banner';document.body.append(box);}
 const bad=level==='error';
 box.className='banner '+(bad?'banner-error':'banner-ok');
 box.setAttribute('role',bad?'alert':'status');
 box.innerHTML=`<span class="banner-icon" aria-hidden="true"><img src="art/mu/${bad?'triste':'felice'}.svg" alt="" width="48" height="48"></span><span class="banner-text">${esc(message)}</span><button type="button" class="banner-close" aria-label="Chiudi avviso">×</button>`;
 box.hidden=false;
 box.querySelector('button').onclick=()=>{box.hidden=true;};
 clearTimeout(banner.t);
 if(!bad&&!sticky)banner.t=setTimeout(()=>{box.hidden=true;},6000);
}
function say(message,error=false){
 banner(error?'error':'ok',message);
 if(!error)playSound('success');
}
// Esito di un invio email, mostrato come banner e salvato anche nella bacheca.
function emailBanner(invite,who){
 if(invite.emailSent)banner('ok',`Email inviata a ${who}.`);
 else banner('error',`Email non inviata a ${who}${invite.emailNote?` (${invite.emailNote})`:''}. Copia il link qui sotto o mandalo su WhatsApp.`);
}
async function run(task,okMessage,{rerender=true}={}){
 try{await task();if(okMessage)say(okMessage);}
 catch(e){
  if(e.status===401){S.me=null;say('La sessione è scaduta. Accedi di nuovo.',true);location.hash='#accedi';render(true);return false;}
  say(e.message,true);return false;
 }
 if(rerender){const y=window.scrollY;await render();window.scrollTo(0,y);}
 return true;
}
async function refreshTotals(){try{const d=await api('/auth/me');if(d.member){S.me=d.member;S.totals=d.totals;S.unread=d.unread??0;S.autoOut=d.autoOut||null;S.pushSilent=!!d.pushSilent;}}catch{}}
