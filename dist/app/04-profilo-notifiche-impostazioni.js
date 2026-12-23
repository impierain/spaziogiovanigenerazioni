/* CCA SIEMMU · 04-profilo-notifiche-impostazioni.js — parte 4 di 7. I file si caricano in ordine (index.html) e condividono le variabili globali. */
/* ---- accesso ---- */
function accedi(destination,activityId){
 if(S.me&&destination==='scopri')return title('Accesso già effettuato','')+card(link('Vai al comando di presenza','scopri/presenza'));
 if(S.me)return title('Sei già dentro',`Accesso effettuato come ${esc(S.me.pseudonym)}.`)+card(link('Vai alla Home','home'));
 const next=destination==='scopri'?'#scopri/presenza':destination==='banca'?'#banca':destination==='calendario'&&activityId?`#calendario/${activityId}`:'';
 return title('Accedi',destination==='scopri'?'Accedi per registrare ingresso o uscita dalla sede.':'Usa l’email con cui i referenti ti hanno registrato.')+
 grid([form('login',(next?`<input type="hidden" name="next" value="${esc(next)}">`:'')+field('email','Email','email','required autocomplete="username"')+field('password','Password','password','required autocomplete="current-password"'),'Accedi'),
  card('<h3>Non hai le credenziali?</h3><p>Chiedi di accedere a Cca Siemmu. Un referente esamina la richiesta e ti invia il link per scegliere la password.</p>'+form('request-access',field('fullName','Nome e cognome','text','required maxlength="80" autocomplete="name"')+field('email','Email','email','required maxlength="254" autocomplete="email"')+'<p>Usiamo questi dati per gestire la richiesta. '+privacyLink+'</p>','Richiedi le credenziali',{cls:'plain'})+'<p>Hai già ricevuto un invito? Apri il link nella tua email per impostare la password.</p>')],'two');
}
async function impostaPassword(token){
 if(!token)return title('Link non valido','')+card('<p>Il link è incompleto.</p>'+link('Accedi','accedi'));
 let info;
 try{info=await api('/auth/token?token='+encodeURIComponent(token));}
 catch(e){return title('Link non valido','')+card(`<p>${esc(e.message)}</p><p>Chiedi a un referente di generarne uno nuovo.</p>${link('Accedi','accedi')}`);}
 return title(info.purpose==='reset'?'Nuova password':'Benvenutə',`Ciao ${esc(info.name)}, scegli la tua password per completare il profilo.`)+
 form('setpw',`<input type="hidden" name="token" value="${esc(token)}">`+field('password','Password (almeno 10 caratteri)','password','required minlength="10" autocomplete="new-password"')+field('again','Ripeti la password','password','required minlength="10" autocomplete="new-password"'),'Salva e accedi');
}

/* ---- missioni ---- */
let missionCatalog=[];
let missionCategory='recommended',missionPage=0,missionSearch='';
const missionStates={
 ready:'Da iniziare',running:'In corso',waiting:'In attesa di verifica',
 completed:'Completata',rejected:'Non convalidata'
};
const missionSymbols={ready:'○',running:'▶',waiting:'◷',completed:'✓',rejected:'×'};
const missionSteps=['In carico','Svolta','Verificata'];
const missionStage={running:1,waiting:2,completed:3};
function missionProgress(state){
 const done=missionStage[state];
 if(done===undefined)return '';
 return `<ol class="quest-steps" aria-label="Passi della missione">
  ${missionSteps.map((label,i)=>`<li class="${i<done?'is-done':i===done?'is-current':'is-next'}" ${i===done?'aria-current="step"':''}>
   <span class="quest-step-mark" aria-hidden="true">${i<done?'✓':i===done?'•':'○'}</span><span>${label}<span class="sr"> · ${i<done?'Completato':i===done?'Prossimo passo':'Da fare'}</span></span>
  </li>`).join('')}
 </ol>`;
}
function missionReward(xp,cheese){
 if(xp===undefined||cheese===undefined)return '';
 return `<div class="quest-reward" role="group" aria-label="Ricompensa base dopo la verifica"><span class="quest-reward-label">Ricompensa base</span>
  <span class="quest-reward-item">${pixelIcon(shapes.star)} <strong>${xp} XP</strong></span>
  <span class="quest-reward-item">${pixelIcon(shapes.cheese)} <strong>${tumazzi(cheese)}</strong></span>
 </div>`;
}
function missionTask({name,state,path,xp,cheese,next='',details='',action=''}){
 const category=PATHS.find(p=>p[0]===path);
 const icon=category?shapes[category[2]]:navIcons.missioni;
 return `<li class="mission-task quest-task" data-state="${state}" data-path="${category?.[0]||'other'}">
  <div class="mission-task-head quest-task-head">
   <span class="quest-icon" aria-hidden="true">${pixelIcon(icon)}</span>
   <div class="quest-task-title"><h3>${esc(name)}</h3>${category?`<p class="quest-category">${esc(category[1])}</p>`:''}
    <span class="mission-state is-${state}"><span class="mission-state-icon" aria-hidden="true">${missionSymbols[state]}</span><span>${missionStates[state]}</span></span>
   </div>
  </div>
  ${next?'<p>'+next+'</p>':''}${missionProgress(state)}${missionReward(xp,cheese)}${details}
  ${action?`<div class="mission-task-actions">${action}</div>`:''}
 </li>`;
}
function missionSummary(active,waiting,available){
 const stats=[['missioni',active,'In corso'],['clock',waiting,'In verifica'],['star',available,'Disponibili']];
 const current=level(S.totals.xp);
 return `<section class="quest-summary" aria-label="Riepilogo missioni">
  <div class="quest-level"><span class="quest-level-number" aria-hidden="true">${current.number}</span><div><p><strong>Livello ${current.number} · ${esc(current.name)}</strong></p><progress value="${current.top?1:current.progress}" max="${current.range}" aria-label="Progresso del livello"></progress><p>${current.xp} XP · ${current.top?'livello massimo':`${current.left} XP al prossimo livello`}</p></div></div>
  <div class="quest-summary-grid">${stats.map(([icon,count,label])=>`<div class="quest-stat">${pixelIcon(icon==='missioni'?navIcons.missioni:shapes[icon])}<strong>${count}</strong><span>${label}</span></div>`).join('')}</div>
 </section>`;
}
const missionList=items=>`<ul class="mission-task-list" role="list">${items.join('')}</ul>`;
const missionResultsText=count=>count===1?'1 missione trovata':`${count} missioni trovate`;
const missionNote=note=>note?`<details class="disclosure"><summary>La tua nota</summary><p class="mission-task-note">${esc(note)}</p></details>`:'';
function availableMissions(){
 let choices=[...missionCatalog];
 if(missionCategory!=='recommended')choices=choices.filter(t=>t.path===missionCategory);
 const query=missionSearch.trim().toLocaleLowerCase('it');
 if(query)choices=choices.filter(t=>t.name.toLocaleLowerCase('it').includes(query));
 const interests=S.me.interests||[];
 choices.sort((a,b)=>Number(interests.includes(b.path))-Number(interests.includes(a.path))||a.name.localeCompare(b.name,'it'));
 const pages=Math.max(1,Math.ceil(choices.length/3));missionPage=Math.min(missionPage,pages-1);
 const items=choices.slice(missionPage*3,missionPage*3+3).map(t=>missionTask({
  name:t.name,state:'ready',path:t.path,xp:t.xp,cheese:t.cheese,next:esc(t.description||'Svolgi l’attività in sede e chiedi la verifica.'),
  details:`<details class="disclosure"><summary>Percorso e ricompensa</summary><p>${esc(pathInfo(t.path)[1])}. I premi arrivano dopo la verifica, nel rispetto dei limiti settimanali.</p></details>`,
  action:btn('Prendi in carico','assignment-take',t.id)
 }));
 const content=items.length?missionList(items):query||missionCategory!=='recommended'?
  '<p>Nessun risultato con questi filtri.</p>'+btn('Azzera filtri','joy-all-missions','',{secondary:true}):
  '<p>Non ci sono missioni disponibili al momento.</p>';
 const pager=pages>1?`<div class="mission-list-pager" role="group" aria-label="Pagine del catalogo">
  ${btn('Precedente','mission-page','prev',{secondary:true,extra:`aria-describedby="mission-page-number" ${missionPage===0?'disabled':''}`})}
  <span id="mission-page-number">Pagina ${missionPage+1} di ${pages}</span>
  ${btn('Successiva','mission-page','next',{secondary:true,extra:`aria-describedby="mission-page-number" ${missionPage>=pages-1?'disabled':''}`})}
 </div>`:'';
 return {html:content+pager,count:choices.length};
}
async function missioni(){
 if(!S.me)return needLogin();
 const [types,logs,jobs,pres]=await Promise.all([api('/chore-types'),api('/chores?limit=100&memberId='+encodeURIComponent(S.me.id)),api('/my/assignments'),api('/checkin').catch(()=>null)]);
 const progress=jobs.assignments.filter(j=>j.state==='in_progress'),submitted=jobs.assignments.filter(j=>j.state==='submitted');
 const pendingLogs=logs.chores.filter(log=>log.status==='pending');
 const linked=new Set(jobs.assignments.map(j=>j.log_id));
 const legacy=pendingLogs.filter(log=>!linked.has(log.id));
 const busy=new Set([...progress,...submitted].map(j=>j.type_id).concat(pendingLogs.map(log=>log.typeId)));
 missionCatalog=types.types.filter(t=>t.active&&!busy.has(t.id));
 const catalog=availableMissions();
 const doing=progress.map(j=>missionTask({
  name:j.name,state:'running',path:j.path,xp:j.xp,cheese:j.cheese,next:pres?.inside?'Quando hai finito, invia la missione al referente.':'Fai il check-in in sede prima di inviare la missione.',
  details:`<details class="disclosure"><summary>Dettagli e nota per il referente</summary>
   ${j.description?`<p class="mission-task-note">${esc(j.description)}</p>`:''}
   <p>I premi arrivano dopo la convalida.</p><label>Nota facoltativa<textarea id="assignment-note-${j.id}" maxlength="500"></textarea></label>
   ${btn('Abbandona missione','assignment-abandon',j.id,{secondary:true})}</details>`,
  action:pres?.inside?btn('Invia per la verifica','assignment-finish',j.id):''
 }));
 const pathsByType=new Map(types.types.map(t=>[t.id,t.path]));
 const waiting=[...submitted.map(j=>({name:j.name,note:j.note,path:j.path,xp:j.xp,cheese:j.cheese})),...legacy.map(j=>({name:j.choreName,note:j.note,path:pathsByType.get(j.typeId)}))].map(j=>missionTask({
  ...j,state:'waiting',next:'Il referente deve ancora verificare il lavoro.',
  details:missionNote(j.note)
 }));
 const history=logs.chores.filter(log=>log.status!=='pending').map(log=>{
  const completed=log.status==='verified';
  return missionTask({
   name:log.choreName,state:completed?'completed':'rejected',path:pathsByType.get(log.typeId),
   next:completed?`${log.xp} XP e ${tumazzi(log.cheese)} assegnati.`:'Se vuoi riprovarci, chiedi al referente cosa è mancato.',
   details:`<p class="muted">${log.decidedAt?'Valutata il '+dateShort(log.decidedAt):'Inviata il '+dateShort(log.requestedAt)}</p>${missionNote(log.note)}`
  });
 });
 return title('Missioni','Scegli una missione, svolgila in sede e chiedi la verifica.')+
 `<div class="mission-task-page">${presenceCta(pres,true)}
  ${missionSummary(doing.length,waiting.length,missionCatalog.length)}
  <section class="mission-group" aria-labelledby="mission-running">
   <h2 id="mission-running" tabindex="-1">Missioni in corso</h2>
   ${doing.length?missionList(doing):'<p>Non hai missioni in corso. Puoi sceglierne una dal catalogo.</p>'}
  </section>
  ${waiting.length?`<section class="mission-group" aria-labelledby="mission-waiting"><h2 id="mission-waiting" tabindex="-1">Richieste di verifica</h2>${missionList(waiting)}</section>`:''}
  <section class="mission-group" aria-labelledby="mission-catalog">
   <h2 id="mission-catalog" tabindex="-1">Catalogo delle missioni</h2>
   <details class="disclosure" ${missionCategory!=='recommended'||missionSearch?'open':''}><summary>Filtra e cerca</summary>
    <div class="mission-filter-fields">
     <label>Percorso<select id="mission-category">${[['recommended','Per te · tutti i percorsi'],...PATHS].map(([id,name])=>`<option value="${id}" ${missionCategory===id?'selected':''}>${name}</option>`).join('')}</select></label>
     <label>Cerca una missione<input type="search" id="mission-search" value="${esc(missionSearch)}"></label>
    </div>
   </details>
   <p id="mission-results" class="muted" role="status">${missionResultsText(catalog.count)}</p>
   <div id="mission-available">${catalog.html}</div>
  </section>
  <details class="disclosure mission-group"><summary>Storico delle missioni</summary>
   ${history.length?missionList(history):'<p>Nessuna missione è ancora stata verificata.</p>'}
  </details>
  <details class="disclosure mission-group"><summary>Imprese di squadra</summary>${await teamPanel()}</details>
  <details class="disclosure mission-group"><summary>Come funzionano XP e Tumazzi</summary>
   <p>I premi arrivano dopo la verifica. Puoi ottenere fino a ${tumazzi(WEEKLY_CHEESE)} ogni settimana dalle missioni ripetibili. Gli XP restano nel profilo.</p>
   <p>Alla convalida c’è il 15% di probabilità di ricevere altri XP, pari al premio base fino a un massimo di 50. Il bonus non si cumula con altri moltiplicatori.</p>
  </details>
 </div>`;
}

/* ---- presenze personali ---- */
const weekdayBars=(rows,key)=>{const max=Math.max(1,...rows.map(r=>r[key]));return rows.map(r=>bar(r[key],max,r.name.slice(0,3))).join('');};
async function presenze(){
 if(!S.me)return needLogin();
 const [stats,acc,prog,ctypes]=await Promise.all([api('/stats/members/'+S.me.id),api('/access?limit=40&memberId='+encodeURIComponent(S.me.id)),api('/my/progress').catch(()=>({counts:{}})),api('/chore-types').catch(()=>({types:[]}))]);
 const t=stats.totals,l=level(t.xp);
 const monthMax=Math.max(0.1,...stats.months.map(m=>m.hours));
 const pathRows=PATHS.map(([id,name])=>bar(prog.counts[id]||0,Math.max(1,...PATHS.map(([k])=>prog.counts[k]||0)),name.split(' ')[0]));
 return title('Le mie statistiche','Quanto tempo passi in sede, cosa hai guadagnato e come stai crescendo.')+
 section('Il mio livello',card(profileChip()+btn('Condividi progressi','share-progress')))+
 section('In breve',grid([
  card(`<span class="metric">${stats.visits}</span><h3>Visite</h3><p>${stats.insideNow?badge('Sei dentro adesso'):'Negli ultimi 12 mesi'}</p>`),
  card(`<span class="metric">${stats.hours}</span><h3>Ore in sede</h3><p>${stats.visits?`Media ${duration(stats.avgVisitMinutes)} a visita`:'Appena inizi a venire, le conteremo qui.'}</p>`)
 ],'two'))+
 section('I miei guadagni',grid([
  card(`<span class="metric">${t.xp}</span><h3>XP</h3><p>${stats.activitiesAttended} attività · ${stats.choresVerified} missioni verificate</p>`),
  card(`<span class="metric">${t.cheese}</span><h3>Tumazzi guadagnati</h3><p>Il saldo disponibile tiene conto dei premi già riscattati nella Putìa.</p>`)
 ],'two'))+
 section('Ore in sede per mese',stats.months.length?card(stats.months.map(m=>bar(m.hours,monthMax,m.month.slice(2),' h')).join('')):card('<p>Ancora nessun dato.</p>'))+
 section('Quando vieni',card(weekdayBars(stats.weekdays,'visits')))+
 skillPath(prog.counts,ctypes.types.filter(t=>t.active))+
 section('Ultime visite',stats.recent.length?card(`<ul class="list">${stats.recent.map(r=>`<li>${dateLong(r.start)} · ${duration(r.minutes)}</li>`).join('')}</ul>`):card('<p>Nessuna visita registrata.</p>'))+
 section('Registro ingressi e uscite',acc.accessi.length?card(`<ul class="list">${acc.accessi.map(a=>`<li>${a.direction==='IN'?'Ingresso':'Uscita'} · ${dateShort(a.at)}</li>`).join('')}</ul>`):card('<p>Ancora nessun movimento negli ultimi 30 giorni.</p>'));
}

/* ---- profilo ---- */
function learningJournal(entry){
 const prompts=[
  ['goal','Che cosa voglio imparare?','Es. Facilitare un confronto di gruppo'],
  ['evidence','Quale esperienza posso raccontare?','Es. Ho preparato i materiali e condotto un’attività'],
  ['reflection','Che cosa ho imparato? Cosa proverò la prossima volta?','Es. Ho imparato a spiegare il compito in piccoli passaggi']
 ];
 const fields=prompts.map(([key,label,example])=>`<label>${label}<textarea name="${key}" maxlength="1000" placeholder="${example}">${esc(entry[key])}</textarea></label>`).join('');
 return `<p>Raccogli esempi delle tue esperienze e delle competenze che stai sviluppando. Il diario è personale e ti aiuta a preparare la riflessione Youthpass.</p>
 <p class="muted">Premi Salva prima di uscire. Per svuotare il diario, cancella il testo e salva. Il diario non rilascia certificati.</p>`+
 form('learning',fields,'Salva la mia riflessione',{cls:'plain'});
}
async function journalCard(){
 try{
  const {entry}=await api('/my/learning-journal');
  return `<div class="learning-journal">${learningJournal(entry)}</div>`;
 }catch(e){
  if(e.status===401)throw e;
  return failCard(e);
 }
}
/* ---- notifiche push ---- */
const pushSupported=()=>'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
const keyBytes=text=>Uint8Array.from(atob(text.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(text.length/4)*4,'=')),c=>c.charCodeAt(0));
async function pushOn(){
 if(!pushSupported()||Notification.permission!=='granted')return false;
 try{return !!await (await navigator.serviceWorker.ready).pushManager.getSubscription();}catch{return false;}
}
const iosNotInstalled=()=>/iPhone|iPad|iPod/.test(navigator.userAgent)&&!(navigator.standalone||matchMedia('(display-mode: standalone)').matches);
async function notificheOk(token){
 if(!S.me)return needLogin();
 try{
  const d=await api('/push/confirm',{method:'POST',body:{token:token||''}});
  if(d.reward)await refreshTotals();
  return title('Notifiche verificate!','Ti è arrivata la notifica: funziona.')+card(`<p>${d.reward?'Ti abbiamo regalato <strong>1 Tumazzu</strong>. Grazie!':'Le notifiche su questo dispositivo sono verificate.'}</p>${link('Vai alla home','#home')}`);
 }catch(e){return title('Conferma non riuscita','')+card(`<p>${esc(e.message)}</p>${link('Vai al profilo','#profilo')}`);}
}
async function aulaCard(always){
 if(!S.me)return '';
 const d=await api('/aula/preferenza').catch(()=>null);
 if(!d||(!always&&!d.ask))return '';
 if(always)return card(`<h3>Avviso «aula studio aperta»</h3><p>${d.enabled?'Ricevi una notifica quando in sede arriva qualcuno e l’aula studio è aperta (da lunedì a venerdì pomeriggio, una volta al giorno).':'Vuoi sapere quando l’aula studio è aperta? Ti mandiamo una notifica sul telefono quando arriva qualcuno in sede.'}</p>${btn(d.enabled?'Disattiva l’avviso':'Attiva l’avviso',d.enabled?'aula-no':'aula-si','',{secondary:d.enabled})}`);
 return card(`<h3>Vuoi sapere quando l’aula studio è aperta? 📚</h3><p>Appena arriva qualcuno in sede nel pomeriggio ti mandiamo una notifica sul telefono: una al giorno, mai di più. Puoi cambiare idea dal profilo.</p>${btn('Sì, avvisami','aula-si')} ${btn('Non ora','aula-no','',{secondary:true})}`,'aula-ask');
}
/* ---- invito a installare l'app e ad attivare le notifiche ---- */
let installEvent=null;
addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e;});
addEventListener('appinstalled',()=>{pref.set('app-installed','1');if(S.me)S.appInstalled=true;});
// L'app è già sul telefono: lo sappiamo dall'account (visite fatte dall'app) o da questo browser.
const hasApp=()=>pref.get('app-installed','')==='1'||!!S.appInstalled;
const isStandalone=()=>!!(navigator.standalone||matchMedia('(display-mode: standalone)').matches);
const isIos=()=>/iPhone|iPad|iPod/.test(navigator.userAgent);
const snoozed=(key,days)=>Date.now()-Number(pref.get(key,0))<days*864e5;
// Con l'app installata ma senza notifiche, l'invito compare nelle opzioni dell'Area Soci.
async function wantsPushPrompt(){
 return isStandalone()&&pushSupported()&&Notification.permission!=='denied'&&!await pushOn();
}
async function pushNudge(){
 if(!S.me||!await wantsPushPrompt())return '';
 return card(`<h3>Attiva le notifiche 🔔</h3><p>Hai l’app: attiva le notifiche per non perdere promemoria, aula studio aperta e novità. Se ti arriva la notifica di prova e la confermi, ricevi <strong>1 Tumazzu</strong> in regalo.</p>${btn('Attiva le notifiche','push-toggle')}`,'push-nudge');
}
// Fuori dalle viste operative, mostra un solo avviso automatico per visita.
let popupUsed=false;
function claimPopup(){
 if(popupUsed)return false;
 popupUsed=true;return true;
}

async function pushCard(){
 if(iosNotInstalled())return card('<h3>Notifiche sul telefono</h3><p class="muted">Su iPhone funzionano dopo aver aggiunto il sito alla schermata Home: in Safari tocca Condividi → «Aggiungi alla schermata Home», poi apri CCA SIEMMU da lì.</p>');
 if(!pushSupported())return card('<h3>Notifiche sul telefono</h3><p class="muted">Questo browser non supporta le notifiche. Continuerai a ricevere i promemoria via email.</p>');
 const on=await pushOn();
 const st=on?await api('/push/status').catch(()=>({confirmed:true})):{confirmed:false,received:false};
 const text=!on?'Vuoi ricevere notifiche dall’app? Attivale: ti mandiamo una notifica di prova e, se ti arriva e la confermi, ricevi 1 Tumazzu in regalo (una sola volta). Poi i promemoria arrivano sul telefono, senza email, e puoi disattivarle quando vuoi.'
  :st.silent?'Sono attive, ma le ultime notifiche non risultano mostrate dal telefono. Controlla che l’app non sia silenziata o in «Non disturbare» e che le notifiche siano consentite nelle impostazioni del telefono; poi rimanda la prova.'
  :st.confirmed?'Sono attive e verificate su questo dispositivo: il promemoria «Sei ancora in sede?» arriva qui, senza email.'
  :st.received?'La notifica di prova è arrivata sul tuo dispositivo! Conferma per ricevere 1 Tumazzu.'
  :'Sono attive, ma la notifica di prova non risulta ancora arrivata. Se la vedi sul telefono toccala; altrimenti rimandala.';
 return card(`<h3>Notifiche sul telefono</h3><p>${text}</p>${btn(on?'Disattiva le notifiche':'Attiva le notifiche','push-toggle','',{secondary:on})}${on&&st.received&&!st.confirmed?' '+btn('Sì, mi è arrivata','push-confirm'):''}${on&&((!st.confirmed&&!st.received)||st.silent)?' '+btn('Rimanda la notifica di prova','push-resend'):''}`);
}
async function togglePush(){
 const reg=await navigator.serviceWorker.ready;
 const current=await reg.pushManager.getSubscription();
 if(current&&Notification.permission==='granted'){
  await api('/push/subscribe',{method:'DELETE',body:{endpoint:current.endpoint}}).catch(()=>{});
  await current.unsubscribe();
  return 'Notifiche disattivate su questo dispositivo.';
 }
 if(await Notification.requestPermission()!=='granted')throw Object.assign(new Error('Per attivarle devi consentire le notifiche nel browser.'),{status:0});
 const {publicKey}=await api('/push/key');
 const sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyBytes(publicKey)});
 const done=await api('/push/subscribe',{method:'POST',body:sub.toJSON()});
 return done.testSent?'Notifiche attivate. Ti abbiamo mandato una notifica di prova: toccala per ricevere 1 Tumazzu.':done.confirmed?'Notifiche attivate su questo dispositivo.':'Notifiche attivate, ma la prova non è partita. Riprova con «Rimanda la notifica di prova».';
}
/* ---- errori e rete ---- */
// Gli errori del sito vengono segnalati al server (finiscono nei log di Cloudflare), al massimo 5 per visita.
let reportedErrors=0;
function reportError(message,where=''){
 if(reportedErrors++>=5)return;
 try{fetch('/api/client-error',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:String(message).slice(0,500),where:String(where).slice(0,300),page:location.hash.slice(0,60),agent:navigator.userAgent.slice(0,160)}),keepalive:true}).catch(()=>{});}catch{}
}
addEventListener('error',e=>reportError(e.message,`${e.filename||''}:${e.lineno||''}:${e.colno||''}`));
addEventListener('unhandledrejection',e=>{const r=e.reason;if(r&&'status' in r)return;reportError(r?.message||r,r?.stack?.split('\n')[1]||'promise');});
function offlineBanner(){
 let b=document.querySelector('#offline-banner');
 if(navigator.onLine){b?.remove();return;}
 if(b)return;
 b=document.createElement('p');b.id='offline-banner';b.className='offline-banner';b.setAttribute('role','status');
 b.textContent='Sei offline: vedi i dati dell’ultima volta che hai aperto l’app.';
 document.body.prepend(b);
}
addEventListener('online',()=>{offlineBanner();render();});
addEventListener('offline',offlineBanner);
offlineBanner();

if('serviceWorker' in navigator){
 navigator.serviceWorker.register('sw.js').then(reg=>reg.update()).catch(()=>{});
 navigator.serviceWorker.addEventListener('message',e=>{if(e.data?.type==='cca-open'){try{const h=new URL(e.data.url).hash;if(h)location.hash=h;else render();}catch{}}});
}

function profileTrophies(personal,badges){
 const own=personal.filter(t=>t.earned);
 const team=badges.map(b=>({id:teamTrophyId(b.quest_id),name:b.name,awardedAt:b.awarded_at,team:true}));
 const latest=[...own,...team].reduce((last,t)=>!last||t.awardedAt>last.awardedAt?t:last,null);
 return latest?`<a class="profile-trophy" href="#trofei/${encodeURIComponent(latest.id)}">
  <span class="rpg-trophy-art" aria-hidden="true">${latest.team?pixelIcon(shapes.star):trophyArt(latest)}</span>
  <span><span class="profile-trophy-caption">Ultimo trofeo ottenuto</span><strong>${esc(latest.name)}</strong></span>
  <span aria-hidden="true">→</span>
 </a>`:`<a class="profile-trophy" href="#trofei"><span class="rpg-trophy-art" aria-hidden="true">${pixelIcon(shapes.crown)}</span><span><span class="profile-trophy-caption">Collezione</span><strong>I miei trofei</strong></span><span aria-hidden="true">→</span></a>`;
}
function profileSkills(progress){
 if(!progress)return `<details class="disclosure profile-panel"><summary>Percorso delle competenze</summary><p>Il riepilogo delle competenze non è disponibile al momento.</p><a class="profile-text-link" href="#presenze/competenze">Vedi il percorso completo <span aria-hidden="true">→</span></a></details>`;
 const skills=PATHS.map(([id,name,icon])=>({id,name,icon,progress:skillProgress(progress.counts[id]||0)}));
 const earned=skills.reduce((total,skill)=>total+skill.progress.achieved,0), max=skills.length*skillMilestones.length;
 return `<details class="disclosure profile-panel rpg-skill-panel">
  <summary aria-label="Percorso delle competenze, ${earned} corone su ${max}">
   <span class="rpg-skill-summary-heading"><span>Percorso delle competenze</span><span class="rpg-skill-chevron" aria-hidden="true">⌄</span></span>
   <span class="rpg-skill-total">${pixelIcon(shapes.crown)} <strong>${earned} / ${max} corone</strong></span>
   <span class="rpg-skill-preview" aria-hidden="true">${skills.map(({id,icon,progress})=>`<span class="rpg-skill-mini" data-skill="${id}"><span class="rpg-skill-mini-icon">${pixelIcon(shapes[icon])}</span><strong>${progress.achieved}/${skillMilestones.length}</strong></span>`).join('')}</span>
  </summary>
  <ul class="profile-skills rpg-skill-list" role="list">${skills.map(({id,name,icon,progress})=>`<li class="rpg-skill-row" data-skill="${id}"><span class="rpg-skill-icon" aria-hidden="true">${pixelIcon(shapes[icon])}</span><div class="rpg-skill-info"><strong>${esc(name)}</strong><p>${progress.count} ${progress.count===1?'esperienza verificata':'esperienze verificate'}</p>${skillCrowns(name,progress)}<p class="rpg-skill-next">${skillNext(progress)}</p></div></li>`).join('')}</ul>
  <a class="profile-text-link" href="#presenze/competenze">Vedi il percorso completo <span aria-hidden="true">→</span></a>
 </details>`;
}
async function profilo(diaryOpen=false){
 if(!S.me)return needLogin();
 const [progress,journal,trophies,adventures]=await Promise.all([
  api('/my/progress').catch(()=>null),journalCard(),api('/trophies').catch(()=>null),api('/team-quests').catch(()=>null)
 ]);
 const mine=S.me.interests||[];
 const interestsForm=`<p class="muted">Scegli cosa ti piace: ti consigliamo missioni e attività.</p><fieldset><legend>Percorsi</legend>${PATHS.map(([id,name])=>`<label><input type="checkbox" name="interest" value="${id}" ${mine.includes(id)?'checked':''}> ${esc(name)}</label>`).join('')}</fieldset>`;
 return `<div class="profile-page"><header><h1>Profilo</h1></header>
  <section class="profile-panel profile-overview" aria-labelledby="profile-character">
   <h2 id="profile-character">Il mio personaggio</h2>
   ${profileChip({compact:true})}
   ${profileTrophies(trophies?.trophies??[],adventures?.badges??[])}
   <div class="profile-links">
    <a class="btn" href="#impostazioni/avatar">Modifica personaggio</a>
    <a class="profile-text-link" href="#presenze">Le mie statistiche <span aria-hidden="true">→</span></a>
   </div>
   <details class="disclosure profile-sharing"><summary>Condividi il tuo percorso</summary>
    ${btn('Crea la mia card ↗','share-progress','',{extra:'aria-label="Crea e condividi la mia card dei progressi"'})}
    <p class="muted">Crea una card chibi con il tuo avatar, il livello e gli XP. Nome ed email restano privati.</p>
   </details>
  </section>
  ${profileSkills(progress)}
  <details class="disclosure profile-panel" id="learning-journal"${diaryOpen?' open':''}>
   <summary id="learning-journal-title">Diario di apprendimento Youthpass</summary>${journal}
  </details>
  <details class="disclosure profile-panel">
   <summary>I miei interessi</summary>${form('interests',interestsForm,'Salva interessi',{cls:'plain'})}
  </details>
 </div>`;
}

/* ---- impostazioni (account, notifiche, app, privacy, sede) ---- */
const gearIcon=()=>'<svg class="pixel-icon gear-icon" viewBox="0 0 16 16" width="20" height="20" aria-hidden="true" shape-rendering="crispEdges"><path fill="currentColor" d="M7 1h2v2h2V2h2v2h-1v2h2v2h-2v2h1v2h-2v-1h-2v2H7v-2H5v1H3v-2h1V8H2V6h2V4H3V2h2v1h2zM7 6v3h2V6z"/></svg>';
const installSteps=()=>isIos()?'<ol><li>Apri questo sito in <strong>Safari</strong>.</li><li>Tocca <strong>Condividi</strong> (il quadrato con la freccia).</li><li>Scegli <strong>«Aggiungi alla schermata Home»</strong>.</li><li>Apri <strong>CCA SIEMMU</strong> dalla Home: lì potrai anche attivare le notifiche.</li></ol>'
 :'<ol><li>Tocca il menu del browser (<strong>⋮</strong>).</li><li>Scegli <strong>«Installa app»</strong> o <strong>«Aggiungi a schermata Home»</strong>.</li><li>Apri <strong>CCA SIEMMU</strong> dalla Home.</li></ol>';
async function sedeCards(){
 const [codeInfo]=await Promise.all([api('/checkin-code'),loadQr().catch(()=>{})]);
 const qrCard=window.qrcode?card(`${qrSvg(checkinUrl(codeInfo.code),'QR code d’ingresso')}<p>Stampalo e attaccalo all’ingresso: i soci lo inquadrano per registrare ingresso e uscita.</p><p class="muted">Se il codice finisce in mani sbagliate, cambialo: il vecchio QR e i tag NFC smettono subito di funzionare: vanno ristampati e riscritti.</p><div class="row">${link('Stampa il cartello','cartello')}${btn('Cambia il codice','rotate','',{secondary:true})}</div>`):card('<p>Non riesco a creare il QR in questo momento. Riprova tra poco.</p>');
 const nfcCard=card(`<p>Scrivi sul tag NFC un record di tipo <strong>URL</strong> con questo indirizzo (è lo stesso del QR):</p><p><input readonly value="${esc(checkinUrl(codeInfo.code))}" aria-label="Indirizzo da scrivere sul tag NFC"></p><div class="row">${btn('Copia l’indirizzo','copy',checkinUrl(codeInfo.code))}</div><ol class="reading-copy"><li>Apri un’app come «NFC Tools» (gratis, iPhone e Android) → Scrivi → Aggiungi un record → URL.</li><li>Incolla l’indirizzo, scegli «Scrivi» e avvicina il telefono al tag.</li><li>Prova: avvicina il telefono, si apre il sito e registra ingresso o uscita.</li><li>Non bloccare il tag: se cambi il codice qui sopra va riscritto, e un tag bloccato non si può più cambiare.</li></ol>`);
 const siteUrl=location.origin+'/#home';
 const siteCard=window.qrcode?card(`${qrSvg(siteUrl,'QR code del sito')}<p>Per chiunque: apre il sito senza account e mostra calendario, spazio, orari e attività. Chi ha un account può accedere da lì.</p><p class="muted">${esc(siteUrl)}</p><div class="row">${link('Stampa il cartello','cartello/sito')}${btn('Copia il link','copy',siteUrl,{secondary:true})}</div>`):'';
 return section('QR d’ingresso',qrCard)+section('Tag NFC all’ingresso',nfcCard)+(siteCard?section('QR del sito, per tutti',siteCard):'');
}
async function impostazioni(avatarOpen=false){
 if(!S.me)return needLogin();
 const {avatarSpecies:species,avatarColor:color}=S.me;
 const picker=`<fieldset><legend>Avatar</legend><div class="animal-picker">${Object.entries(animals).map(([id,a])=>`<label><input type="radio" name="species" value="${id}" ${id===species?'checked':''}>${avatar(id,color)}<span>${a.name}</span></label>`).join('')}</div></fieldset><fieldset><legend>Colore</legend><div class="swatches">${Object.entries(avatarColors).map(([id,[name,hex]])=>`<label><input type="radio" name="color" value="${id}" ${id===color?'checked':''}><span class="swatch" style="background:${hex}"></span><span class="swatch-name">${name}</span></label>`).join('')}</div></fieldset>`;
 const install=isStandalone()?card('<h3>App installata ✓</h3><p class="muted">Stai usando CCA SIEMMU come app.</p>')
  :card(`<h3>Installa l’app</h3>${!isStandalone()&&hasApp()?'<p>Hai già l’app sul telefono: aprila dalla schermata Home per usarla a tutto schermo e ricevere le notifiche.</p>':`<p>Aggiungi CCA SIEMMU alla schermata Home: si apre come un’app e puoi ricevere le notifiche.</p>${installEvent?btn('Installa l’app','install-app'):installSteps()}`}`);
 return title('Impostazioni','Account, notifiche, app e privacy.')+
 section('Account',grid([
  card(`<h3>${esc(S.me.fullName||S.me.pseudonym)}</h3><p>${esc(S.me.email)}</p><p>${badge(isOrganizer()?'Referente':'Socio')}</p>${btn('Esci','logout','',{secondary:true})}`),
  form('nick','<h3>Nome utente</h3><p class="muted">È il nome che vedono gli altri soci.</p>'+field('pseudonym','Il tuo nome utente','text',`required maxlength="28" value="${esc(S.me.pseudonym)}"`),'Salva nome utente'),
  form('changepw','<h3>Cambia password</h3>'+field('current','Password attuale','password','required autocomplete="current-password"')+field('next','Nuova password (almeno 10 caratteri)','password','required minlength="10" autocomplete="new-password"'),'Cambia password')
 ],'two'))+
 section('Notifiche',await pushCard()+await aulaCard(true))+
 section('App e aspetto',install+card(`<fieldset class="theme-choice"><legend>Tema</legend>${[['auto','Come il telefono'],['day','Chiaro'],['night','Scuro']].map(([v,l])=>`<label><input type="radio" name="theme-mode" value="${v}" ${themeMode()===v?'checked':''}> ${l}</label>`).join('')}</fieldset><p class="muted">«Come il telefono» passa da solo allo scuro quando lo fa il telefono. Il pulsante con la luna in alto resta una scorciatoia.</p>`)+card(`<details class="disclosure" id="avatar-settings"${avatarOpen?' open':''}><summary id="avatar-settings-title">Aspetto del personaggio</summary>${form('avatar',picker,'Salva avatar',{cls:'plain'})}${window.CCAJoy?.avatarFrames()||''}</details>`)+
  card(`<label class="sound-setting"><input type="checkbox" id="sound-toggle" ${pref.get('sound','off')==='on'?'checked':''}> Suoni 8-bit</label><p class="muted">Suoni brevi per pulsanti, finestre e azioni completate. La scelta vale su questo browser.</p>${window.CCAJoy?.settings()||''}`))+
 section('Privacy',grid([
  card(`<h3>I miei dati</h3><p>Scarica in un file tutto quello che il sito conserva su di te: profilo, presenze, missioni, premi, notifiche e diario.</p><p><a class="btn" href="/api/me/export" download>Scarica i miei dati</a></p><p class="muted">${link('Leggi l’informativa privacy','privacy')}</p>`),
  form('delete-account',`<h3>Elimina il mio account</h3><p>Cancelliamo nome, email, telefono, password, notifiche, diario, proposte e suggerimenti. Presenze, missioni e premi restano solo come numeri, senza il tuo nome, per le statistiche della sede.</p><p class="muted">Non si può annullare. Per rientrare servirà un nuovo invito.</p>`+field('confirm','Scrivi ELIMINA per confermare','text','required autocomplete="off" pattern="[Ee][Ll][Ii][Mm][Ii][Nn][Aa]"'),'Elimina il mio account')
 ],'two'))+
 (isOrganizer()?`<h2 class="settings-group">Sede (solo referenti)</h2>`+await sedeCards():'');
}

/* ---- guida pubblica: app e notifiche, passo passo (link nell'email mensile) ---- */
function guidaNotifiche(){
 const steps=list=>`<ol class="reading-copy">${list.map(x=>`<li>${x}</li>`).join('')}</ol>`;
 const common=['Apri CCA SIEMMU dall’icona sulla schermata Home e accedi.','Vai su <strong>Profilo</strong> e tocca <strong>Attiva le notifiche</strong>, poi consenti.','Ti arriva una notifica di prova: toccala per confermare. Ricevi <strong>1 Tumazzu</strong> in regalo.'];
 return title('App e notifiche','Un minuto per non perdere più orari, aperture e attività.')+
 section('Perché conviene',card('<p class="reading-copy">Con le notifiche sai subito quando la sede è aperta, chi apre, quali attività ti aspettano, se ti sei dimenticato di uscire e quando puoi ritirare un premio.</p>'))+
 section('iPhone',card(steps(['Apri il sito in <strong>Safari</strong> (non da altre app).','Tocca <strong>Condividi</strong> → «Aggiungi alla schermata Home» → Aggiungi.',...common])+'<p class="muted">Servono iOS 16.4 o più recente. Le notifiche funzionano solo se apri l’app dall’icona, non da Safari.</p>'))+
 section('Android',card(steps(['Apri il sito in <strong>Chrome</strong>.','Tocca i tre puntini → <strong>Installa app</strong> (o «Aggiungi a schermata Home»).',...common])))+
 section('Non funziona?',card(steps(['Controlla nelle impostazioni del telefono che le notifiche di CCA SIEMMU siano consentite.','Togli «Non disturbare» e il risparmio energia spinto, che a volte le blocca.','Da Profilo → Notifiche tocca di nuovo «Invia prova».','Se usi un browser diverso da Safari (iPhone) o Chrome (Android), prova con quelli.'])))+
 section('Hai ancora problemi?',card('<p class="reading-copy">Scrivi a <strong>Piero</strong> o a <strong>Giancarlo</strong>: ti aiutano in due minuti, di persona in sede o da remoto. Puoi anche scrivere a <a href="mailto:spaziogiovanigenerazioni@gmail.com">spaziogiovanigenerazioni@gmail.com</a>.</p>'));
}
