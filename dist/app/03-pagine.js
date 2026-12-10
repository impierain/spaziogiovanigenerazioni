/* CCA SIEMMU · 03-pagine.js — parte 3 di 7. I file si caricano in ordine (index.html) e condividono le variabili globali. */
/* ---- viste pubbliche ---- */
const venueAddress='Corso Francesco Crispi 34, San Giovanni Gemini';
const activityDescription=a=>`<details class="activity-description"><summary>Descrizione</summary><p>${esc(a.description||'La descrizione non è ancora disponibile.')}</p></details>`;
const activityBadges=a=>badge(a.access_mode==='open'?'Accesso libero':'Su prenotazione')+(a.public_event?' '+badge('Evento pubblico'):'');
const nextActivity=activities=>activities.find(a=>a.starts_at>Date.now()/1000);
const visitInfo=async()=>{try{return (await api('/space/visit')).visit;}catch{return null;}};
function firstVisit(st,details,upcoming){
 return section('Vieni per la prima volta',card(`
  <div class="grid two">
   <div><h3>Dove e quando</h3><p>${esc(details?.address||venueAddress)}</p><p class="muted">alla partenza del Carro</p>${openingDetails(st)}</div>
   <div><h3>Prossima attività</h3>${upcoming?`<p><strong>${esc(upcoming.name)}</strong><br>${activityDate(upcoming.starts_at)}</p><p>${activityBadges(upcoming)}</p>${activityDescription(upcoming)}`:'<p>Consulta il calendario per i prossimi appuntamenti.</p>'}</div>
   <div><h3>Come si entra</h3><p class="meeting-notes">${esc(details?.access||'Lo spazio è gratuito. Il calendario indica se puoi presentarti direttamente o se serve prenotare.')}</p></div>
   <div><h3>Accessibilità</h3><p class="meeting-notes">${details?.accessibility?esc(details.accessibility)+' ':''}Per informazioni sull’accesso alla sede, <a href="mailto:spaziogiovanigenerazioni@gmail.com">scrivici</a> prima di venire.</p></div>
  </div>
  <div class="row">${link('Apri il calendario','calendario')}</div>`,'visit-card'));
}

const venueDirections=address=>`https://www.google.com/maps/dir/?${new URLSearchParams({api:'1',destination:address})}`;
const activityHeadingId=id=>`attivita-${id}`;
function discoveryPresence(pres){
 const id='id="discover-presence-action"';
 if(!S.me)return '<a class="btn" id="discover-presence-action" href="#accedi/scopri">Accedi per registrare ingresso o uscita</a>';
 if(typeof pres?.inside!=='boolean')return '<p>La tua presenza non è disponibile al momento.</p>'+btn('Riprova','reload','',{extra:id});
 return pres.inside?btn('Registra uscita','checkout','',{extra:id}):btn('Registra ingresso','checkin','',{extra:id});
}
function discoveryVenue(status,address,pres){
 const hours=todayHours(status?.plan);
 const directions=esc(venueDirections(address));
 return `<section class="discover-venue" aria-labelledby="discover-today">
  <div class="discover-venue-heading"><h2 id="discover-today">Oggi in sede</h2>
   <div id="live" class="discover-live" data-public-status role="status">${liveLine(status,{publicView:true})||'Stato della sede non disponibile'}</div></div>
  <dl class="discover-facts">
   <div><dt>Orari di oggi</dt><dd data-opening-today>${esc(hours)}</dd></div>
   <div><dt>Dove siamo</dt><dd>${esc(address)}</dd></div>
  </dl>
  <section class="discover-week" aria-labelledby="discover-week-title">
   <h3 id="discover-week-title">Orari dei prossimi 7 giorni</h3>
   <div data-opening-plan>${nextHours(status?.plan)}</div>
  </section>
  <p>Registra l’ingresso quando arrivi in sede e l’uscita quando vai via. Puoi usare anche il QR o il tag NFC all’ingresso.</p>
  <div class="discover-actions"><a href="${directions}">Indicazioni per la sede</a>${discoveryPresence(pres)}</div>
 </section>`;
}

function discoveryActivity(activity,address){
 const open=activity.access_mode==='open';
 const hasSpace=activity.available>0;
 const calendarUrl=`#calendario/${encodeURIComponent(activity.id)}`;
 const directions=esc(venueDirections(address));
 const contact=`mailto:spaziogiovanigenerazioni@gmail.com?subject=${encodeURIComponent(activity.name)}`;
 const participation=open?'Puoi venire senza prenotare.':hasSpace?
  `${activity.available} ${activity.available===1?'posto libero':'posti liberi'}. Il referente conferma la richiesta.`:'Al momento i posti sono esauriti.';
 const action=open?`<a class="btn" href="${calendarUrl}">Vedi l’appuntamento</a>`:!hasSpace?
  `<a class="btn" href="${calendarUrl}">Controlla la disponibilità</a>`:S.me?
  `<a class="btn" href="${calendarUrl}">Vai alla prenotazione</a>`:
  `<a class="btn" href="${contact}">Chiedi come partecipare</a>`;
 return `<li><article class="discover-event">
  <p class="discover-event-date"><time datetime="${new Date(activity.starts_at*1000).toISOString()}">${dateLong(activity.starts_at)}</time></p>
  <h3>${esc(activity.name)}</h3>
  <p><strong>Sede di riferimento</strong><br>${esc(address)} · <a href="${directions}">Indicazioni</a></p>
  ${activity.description?`<p class="discover-event-description">${esc(activity.description)}</p>`:''}
  <p><strong>${open?'Accesso libero':'Su prenotazione'}</strong><br>${participation}</p>
  <div class="discover-actions">${action}</div>
 </article></li>`;
}

function discoveryFeed(activities,address){
 const now=Date.now()/1000;
 const upcoming=activities?.filter(a=>a.public_event&&Number.isFinite(a.starts_at)&&a.starts_at>now)
  .sort((a,b)=>a.starts_at-b.starts_at).slice(0,3);
 const content=!upcoming
  ? `<div class="discover-empty"><p>Non siamo riusciti a caricare gli eventi pubblici.</p>${btn('Riprova','reload')}</div>`
  : upcoming.length?`<ul class="discover-events" role="list">${upcoming.map(a=>discoveryActivity(a,address)).join('')}</ul>`
  : '<div class="discover-empty"><p>Non ci sono ancora eventi pubblici in programma. Puoi comunque passare in sede negli orari di apertura.</p></div>';
 return `<section class="discover-feed" aria-labelledby="discover-events">
  <h2 id="discover-events">Prossimi eventi pubblici</h2>${content}
  <p class="discover-calendar"><a href="#calendario">Apri il calendario completo</a></p>
 </section>`;
}

function homeIntro(){
 return `<header class="discover-intro">
  <div><h1>CCA SIEMMU</h1><p>Uno spazio gratuito per studiare, incontrarsi e proporre attività, tra Cammarata e San Giovanni Gemini.</p></div>
  <div class="discover-landscape" aria-hidden="true">
   <img class="discover-day" src="art/paesaggi/borgo-v2-giorno.webp" alt="" width="1536" height="1024" decoding="async">
   <img class="discover-night" src="art/paesaggi/borgo-v2-notte.webp" alt="" width="1536" height="1024" decoding="async">
  </div>
 </header>`;
}
const teamStates={forming:'Squadra in formazione',ready:'Impresa attiva',completed:'Impresa completata',cancelled:'Impresa annullata'};
async function teamPanel(staff=false){
 try{
  const {quests,roster}=await api('/team-quests');
  const cards=quests.map(q=>{
   const people=roster.filter(r=>r.quest_id===q.id);
   let action='';
   if(staff){
    if(q.status==='ready'&&!people.some(r=>r.member_id===S.me.id))action=form('team-complete',`<p>Iscritti: ${people.map(r=>esc(r.pseudonym)).join(', ')}.</p><label><input type="checkbox" name="verified" required> Ho verificato dal vivo la partecipazione di tutta la squadra e il completamento del lavoro.</label>`,'Convalida impresa e assegna bonus',{id:q.id,cls:'plain'});
    if(q.status==='ready'&&people.some(r=>r.member_id===S.me.id))action+='<p class="muted">Fai parte della squadra: la convalida spetta a un altro referente.</p>';
    if(['forming','ready'].includes(q.status))action+=btn('Annulla impresa','team-cancel',q.id,{secondary:true});
   }else{
    if(q.status==='forming'&&!q.mine)action=btn('Unisciti alla squadra','team-join',q.id);
    if(q.mine&&['forming','ready'].includes(q.status))action+=btn('Ritira iscrizione','team-leave',q.id,{secondary:true});
   }
   return card(`<span class="eyebrow">IMPRESA DI SQUADRA</span><h3>${esc(q.title)}</h3><p>${badge(teamStates[q.status])} · ${q.joined}/${q.needed} persone</p><progress value="${q.joined}" max="${q.needed}" aria-label="Iscrizioni per ${esc(q.title)}"></progress><details class="disclosure"><summary>Obiettivo e ricompensa</summary><p>${esc(q.description)}</p><p>Bonus per persona: ${q.xp} XP e trofeo «${esc(q.badge)}», dopo convalida di un referente esterno alla squadra.</p></details>${q.status==='ready'?'<p>La squadra è completa: concordate lo svolgimento con il referente. L’iscrizione non assegna punti.</p>':''}${q.mine?'<p class="muted">Sei nella squadra.</p>':''}${action}`);
  });
  const create=staff?`<details class="disclosure"><summary>Crea un’impresa di squadra</summary>${form('team-create',field('title','Titolo','text','required maxlength="100" placeholder="Pulizia straordinaria del cortile"')+textArea('description','Lavoro, luogo e indicazioni pratiche',600,'',true)+field('needed','Persone necessarie','number','required min="2" max="20" value="4"')+field('xp','Bonus XP per persona','number','required min="0" max="100" value="40"')+field('badge','Nome del trofeo squadra','text','required maxlength="60" placeholder="Mastri d’Ascia"'),'Pubblica impresa',{cls:'plain'})}</details>`:'';
  return section(staff?'Gestisci imprese di squadra':'Imprese di squadra',`<p>Si attivano quando tutti i posti sono occupati da iscrizioni attive. Prima della convalida, un ritiro riapre la squadra. Premi solo dopo il lavoro reale. Alla convalida c’è il 20% di probabilità di una Festa di Paese: 5 Tumazzi extra a ogni componente, con un solo sorteggio per tutta la squadra.</p>${create}${cards.length?grid(cards,'two'):(staff?'':card('<p>Non ci sono imprese aperte.</p>'))}`);
 }catch{return card('<p>Le imprese non sono disponibili al momento. Riprova tra poco.</p>');}
}
async function teamTrophies(){
 const {badges}=await api('/team-quests');
 return section('Trofei di squadra',badges.length?grid(badges.map(b=>card(`${art('star')}<h3>${esc(b.name)}</h3><p>Conquistato con la tua squadra, dopo la verifica del referente.</p><p class="muted">${dayLong(b.awarded_at)}</p>`)),'two'):card('<p>I trofei delle imprese completate compariranno qui.</p>'));
}
let loggedAppDay='';
async function recordAppDay(){
 if(!S.me||document.visibilityState==='hidden')return;
 const standalone=!!(navigator.standalone||matchMedia('(display-mode: standalone)').matches);
 if(standalone){pref.set('app-installed','1');S.appInstalled=true;}
 const key=standalone+S.me.id+'-'+new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Rome'}).format(new Date());
 if(loggedAppDay===key)return;
 try{await api('/my/app-visit',{method:'POST',body:{standalone}});loggedAppDay=key;}catch{}
}
function getStreaks(){return api('/my/streaks').catch(()=>null);}
function streakPanel(d){
 if(window.CCAJoy)return window.CCAJoy.weeklyPanel();
 return `<section class="card streak-compact" aria-labelledby="streak-title"><h2 id="streak-title">Giorni consecutivi</h2>${d?`<div class="streak-strip">
  <div>${pixelIcon(navIcons.calendario)}<strong>${d.app.current}</strong><span>App<small>Record ${d.app.best}</small></span></div>
  <div>${pixelIcon(navIcons.home)}<strong>${d.sede.current}</strong><span>In sede<small>Record ${d.sede.best}</small></span></div></div>
  <details><summary>Come contano i giorni</summary><p>Conta una visita all’app al giorno. Per la sede contano gli ingressi da lunedì a venerdì. Se salti un giorno, XP e record restano tuoi.</p></details>`:'<p class="muted">Contatori temporaneamente non disponibili.</p>'}</section>`;
}
function presenceCta(pres,mission=false){
 if(!pres)return card('<p>Presenza non disponibile. Riprova.</p>'+btn('Riprova','reload'));
 if(pres.inside)return `<section class="presence-focus is-inside"><div><strong>✓ Sei in sede</strong><span class="muted"> dalle ${fmt(pres.since,{hour:'2-digit',minute:'2-digit'})}</span></div>${mission?'':`<a class="btn presence-main" href="#missioni">Scegli una missione →</a>`}${btn('Registra uscita','checkout','',{secondary:true})}</section>`;
 return `<section class="presence-focus"><h2>Sei in sede?</h2>${btn('Registra il tuo ingresso','checkin')}<p class="muted">Solo quando sei fisicamente in sede.</p></section>`;
}
async function home(){
 const [status,community,details,acts,pres]=await Promise.all([
  getStatus(),api('/community').catch(()=>null),visitInfo(),api('/activities').catch(()=>null),S.me?api('/checkin').catch(()=>null):null
 ]);
 const address=details?.address?.trim()||venueAddress;
 const about=section('Come funziona',grid([
   card('<h3>Vieni in sede</h3><p>Ingresso e uscita vengono registrati dai referenti: così sappiamo quante ore lo spazio resta vivo.</p>'),
   card('<h3>Partecipa</h3><p>Prenota le attività del calendario e dai una mano con le missioni: ogni impegno verificato vale XP e Tumazzi.</p>'),
   card('<h3>Cresci</h3><p>Sali di livello, guarda le tue presenze e contribuisci a far crescere lo spazio.</p>')
  ]));
 return `<div class="discover-page">${homeIntro()}${discoveryVenue(status,address,pres)}${discoveryFeed(acts?.activities,address)}
  <details class="disclosure discover-more"><summary>Altro su Cca Siemmu</summary>
   <p>Aula studio, laboratori tra pari e idee da portare in assemblea, per chi ha dai 14 ai 30 anni.</p>
   <p><a href="#spazio">Prima visita, accessibilità e contatti</a></p>
   ${about}${monthlyGoal(community?.monthlyGoal)}
  </details>
 </div>`;
}
function homeShortcuts(){
 const personal=[
  ['Prenota un’attività','calendario'],['Missioni','missioni'],['A Putìa','putia'],
  ['Banca del tempo','banca'],['Proposte e voti','proposte'],['Assemblea e decisioni','assemblea'],
  ['Trofei','trofei'],['Diario Youthpass','profilo/diario'],['Profilo e avatar','profilo'],
  ['Statistiche personali','presenze'],['Orari e sede','spazio']
 ];
 const staff=[
  ['Area referenti','referenti'],['Prenotazioni e presenze agli eventi','referenti/attivita'],
  ['Convalida missioni','referenti/missioni'],['Soci e inviti','referenti/soci'],
  ['Ingressi e uscite','referenti/presenze'],['Consegna ricompense','referenti/putia'],
  ['Convocazioni e decisioni','referenti/assemblea'],['Informazioni della sede','referenti/sede'],
  ['Statistiche della sede','referenti/statistiche']
 ];
 const links=items=>items.map(([name,route])=>`<a href="#${route}">${name}<span aria-hidden="true"> →</span></a>`).join('');
 return `<nav class="home-shortcuts" aria-label="Accessi rapidi">
  <h2>Cosa vuoi fare?</h2><div class="shortcut-links shortcut-primary">${links(personal.slice(0,3))}</div>
  <details class="shortcut-more"><summary>Comunità, percorso e informazioni</summary><div class="shortcut-links">${links(personal.slice(3))}</div></details>
  ${isOrganizer()?`<h3>Per i referenti</h3><div class="shortcut-links">${links(staff)}</div>`:''}
 </nav>`;
}

async function homeMember(){
 const [acts,mine,st,pres,details,progress,streak,community]=await Promise.all([api('/activities'),api('/my/bookings'),getStatus(),api('/checkin').catch(()=>null),visitInfo(),api('/my/progress').catch(()=>({firstVisitCompleted:false})),getStreaks(),api('/community').catch(()=>null)]);
 const booked=new Map(mine.bookings.map(b=>[b.activityId,b.status]));
 const upcoming=acts.activities.filter(a=>a.starts_at>Date.now()/1000-3600).slice(0,3);
 let extra='';
 if(isOrganizer()){
  const [inside,pending]=await Promise.all([api('/inside'),api('/chores?status=pending')]);
  const waiting=pending.chores.filter(c=>c.memberId!==S.me.id).length;
  extra=`<section class="admin-compact"><h2>Da gestire (per i referenti)</h2><div class="admin-chips"><a href="#referenti/presenze">${pixelIcon(navIcons.comunita)}<strong>${inside.presenti.length}</strong><span>In sede →</span></a><a href="#referenti/missioni">${pixelIcon(navIcons.missioni)}<strong>${waiting}</strong><span>Da verificare →</span></a></div></section>`;
 }
 return title('Area Soci','')+memberOpening(st)+(S.autoOut?card('<h3>Uscita registrata in automatico</h3>'+autoOutForm(S.autoOut)):'')+(S.pushSilent?card('<h3>Le notifiche non ti arrivano?</h3><p>Abbiamo provato a mandartene alcune, ma il telefono non risulta averle mostrate. Controlla che non siano silenziate o in «Non disturbare», oppure riattivale.</p>'+link('Apri le impostazioni','#impostazioni')):'')+presenceCta(pres)+await pushNudge()+await aulaCard(false)+(window.CCAJoy?.homePanel()||'')+
 `<div class="grid stats home-stats" aria-label="Personaggio, Tumazzi e partecipazione settimanale">${card(profileChip()+`<a class="profile-wallet" href="#putia" aria-label="${tumazzi(S.totals.cheese)} · apri A Putìa">${pixelIcon(cheese)}<span>Tumazzi</span><strong>${S.totals.cheese}</strong></a>`,'profile-stat')}
 ${streakPanel(streak)}</div>`+
 monthlyGoal(community?.monthlyGoal)+homeShortcuts()+extra+
 (progress.firstVisitCompleted?'':firstVisit(st,details,nextActivity(acts.activities)))+
 section('Scambia tempo e competenze',timeBankCard())+
 section('Prossime attività',upcoming.length?grid(upcoming.map(a=>card(`<h3>${esc(a.name)}</h3><p>${activityDate(a.starts_at)}</p><p>${a.access_mode==='open'?'Accesso libero':a.available>0?`${a.available} posti liberi`:'Posti esauriti'}</p>${booked.has(a.id)?badge(statusText[booked.get(a.id)]):''}${activityDescription(a)}`)),'three')+link('Tutto il calendario','calendario'):card('<p>Non ci sono attività in calendario.</p>'));
}

const calendarRoute=id=>`#calendario/${encodeURIComponent(id)}`;
const activeBooking=b=>['pending','confirmed'].includes(b?.status);
function calendarStatus(activity,booking){
 if(booking?.attended)return 'Presenza registrata';
 if(booking?.status==='confirmed')return 'Posto confermato';
 if(booking?.status==='pending')return 'Richiesta in attesa di conferma';
 if(activity.access_mode==='open')return 'Accesso libero';
 return activity.available>0?'Su prenotazione':'Posti esauriti';
}
function calendarCards(activities,booked,address){
 return `<ul class="calendar-list" role="list">${activities.map(a=>`<li><article class="calendar-card">
  <h3>${esc(a.name)}</h3><div class="calendar-when"><p>${activityDate(a.starts_at)}</p><p>${esc(address)} · sede di riferimento</p></div>
  <p class="calendar-state">${calendarStatus(a,booked.get(a.id))}</p>
  <a class="calendar-next" href="${esc(calendarRoute(a.id))}" aria-label="Vedi ${esc(a.name)}">Vedi appuntamento <span aria-hidden="true">→</span></a>
 </article></li>`).join('')}</ul>`;
}

const calendarStamp=milliseconds=>new Date(milliseconds).toISOString().replace(/[-:]|\.\d{3}/g,'');
const calendarText=value=>String(value).replace(/[\\;,\r\n]/g,c=>c==='\r'?'':c==='\n'?'\\n':'\\'+c);
function foldCalendarLine(line){
 const encoder=new TextEncoder();
 let result='', bytes=0;
 for(const char of line){
  const size=encoder.encode(char).length;
  if(bytes+size>75){result+='\r\n ';bytes=1;}
  result+=char;bytes+=size;
 }
 return result;
}
function addToCalendar({id,name,starts_at},pending=false){
 const eventName=pending?`[In attesa di conferma] ${name}`:name;
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//CCA SIEMMU//Calendario//IT','BEGIN:VEVENT',
  `UID:${encodeURIComponent(id)}@${location.hostname}`,`DTSTAMP:${calendarStamp(Date.now())}`,
  `DTSTART:${calendarStamp(starts_at*1000)}`,`SUMMARY:${calendarText(eventName)}`,
  `URL:${location.origin}/${calendarRoute(id)}`,...(pending?['STATUS:TENTATIVE']:[]),'END:VEVENT','END:VCALENDAR'];
 return `<a class="btn" download="cca-siemmu.ics" href="data:text/calendar;charset=utf-8,${esc(encodeURIComponent(lines.map(foldCalendarLine).join('\r\n')+'\r\n'))}">Aggiungi al calendario</a>`;
}

async function calendarActivity(a,booking,address){
 const open=a.access_mode==='open',active=activeBooking(booking),started=a.starts_at<=Date.now()/1000;
 const today=romeDate.format(a.starts_at*1000)===romeDate.format(new Date());
 const confirmed=booking?.status==='confirmed';
 let action='',next='';
 if(started&&today&&S.me&&(open||confirmed)){
  const presence=await api('/checkin').catch(()=>null);
  if(presence?.inside)next='Il tuo ingresso in sede è già registrato.';
  else{next='Registra l’ingresso quando sei fisicamente in sede.';action=btn('Registra il tuo ingresso','checkin');}
 }else if(started)next='L’appuntamento è già iniziato.';
 else if(open||active){
  next=open?'Puoi venire senza prenotare.':confirmed?'Il tuo posto è riservato.':'Puoi salvare un promemoria mentre aspetti la conferma.';
  action=addToCalendar(a,booking?.status==='pending');
 }else if(a.available>0){
  next='Un referente ti confermerà il posto.';
  action=S.me?btn('Prenota un posto','reserve',a.id):link('Accedi per prenotare',`accedi/calendario/${encodeURIComponent(a.id)}`);
 }else next='Al momento tutti i posti sono occupati.';
 const other=[a.verification_rule&&S.me?`<p><strong>Come viene registrata la partecipazione</strong><br>${esc(a.verification_rule)}</p>`:'',
  !open?`<p>${Math.max(0,a.available)} posti liberi su ${a.capacity}.</p>`:'',
  a.public_event?'<p>Evento aperto al pubblico.</p>':'',
  S.me?.interests?.includes(a.path)?'<p>Consigliato per i tuoi interessi.</p>':'',
  booking?.status==='declined'?'<p>La richiesta precedente non è stata accettata.</p>':'',
  active?btn('Annulla prenotazione','cancel',a.id,{secondary:true}):'',
  !S.me&&a.public_event&&!open?`<p><a href="mailto:spaziogiovanigenerazioni@gmail.com?subject=${encodeURIComponent(a.name)}">Chiedi come partecipare</a></p>`:'',
  S.me?'<p><a href="#spazio/accesso">Come registrare l’ingresso in sede</a></p>':''].filter(Boolean).join('');
 return `<div class="calendar-page"><a class="calendar-back" href="#calendario">← Tutti gli appuntamenti</a>
  <article class="calendar-card calendar-detail" data-calendar-start="${a.starts_at}">
   <h1 id="${esc(activityHeadingId(a.id))}" tabindex="-1">${esc(a.name)}</h1>
   <img class="calendar-cover" src="art/paesaggi/borgo-v2-giorno.webp" alt="" width="1536" height="1024" decoding="async">
   <div class="calendar-when"><p>${activityDate(a.starts_at)}</p><p><strong>Sede di riferimento</strong> · ${esc(address)}</p><p><a href="${esc(venueDirections(address))}">Indicazioni stradali</a></p></div>
   <p class="calendar-state">${calendarStatus(a,booking)}</p>
   ${a.description?activityDescription(a):''}
   ${other?`<details class="disclosure"><summary>Altro</summary>${other}</details>`:''}
   <div class="calendar-action"><p>${esc(next)}</p>${action}</div>
  </article></div>`;
}

async function calendario(detail,filter){
 const isDetail=detail&&detail!=='filtro';
 const [acts,mine,details,assemblyInfo]=await Promise.all([
  api('/activities'),S.me?api('/my/bookings'):{bookings:[]},visitInfo(),isDetail?null:api('/calendar/assembly').catch(()=>null)
 ]);
 const booked=new Map(mine.bookings.map(b=>[b.activityId,b]));
 const address=details?.address?.trim()||venueAddress;
 if(isDetail){
  let id;
  try{id=decodeURIComponent(detail);}catch{}
  const activity=acts.activities.find(a=>a.id===id);
  return activity?calendarActivity(activity,booked.get(id),address):title('Appuntamento non disponibile','')+card(link('Torna al calendario','calendario'));
 }
 const filters=[['tutti','Tutti'],['liberi','Accesso libero'],...(S.me?[['miei','Le mie prenotazioni']]:[])];
 const active=filters.some(([key])=>key===filter)?filter:'tutti';
 const matches=a=>active==='liberi'?a.access_mode==='open':active==='miei'?activeBooking(booked.get(a.id))||booked.get(a.id)?.attended:true;
 const now=Date.now()/1000,today=romeDate.format(now*1000);
 const current=a=>romeDate.format(a.starts_at*1000)>=today;
 const upcoming=acts.activities.filter(a=>current(a)&&matches(a));
 const earlier=acts.activities.filter(a=>!current(a)&&matches(a)).reverse();
 const meeting=assemblyInfo?.meeting;
 const assembly=meeting?.startsAt>now?`<p>${activityDate(meeting.startsAt)} · ${esc(meeting.location)}</p><p class="meeting-notes">${esc(meeting.agenda)}</p>`:'<p>La prossima convocazione sarà pubblicata qui.</p>';
 return `<div class="calendar-page">${title('Calendario','')}
  <nav class="calendar-filters" aria-label="Filtra gli appuntamenti">${filters.map(([key,label])=>`<a id="calendar-filter-${key}" ${active===key?'aria-current="true"':''} href="#calendario/filtro/${key}">${label}</a>`).join('')}</nav>
  <section aria-labelledby="calendar-upcoming"><h2 id="calendar-upcoming">Prossime attività</h2>${upcoming.length?calendarCards(upcoming,booked,address):'<p>Nessun prossimo appuntamento con questa scelta.</p>'}</section>
  <details class="disclosure calendar-more"><summary>Altro</summary>
   ${earlier.length?`<h2>Appuntamenti passati</h2>${calendarCards(earlier,booked,address)}`:''}
   <h2>Assemblea dei giovani</h2>${assembly}${S.me?'<a href="#assemblea">Assemblea e decisioni</a>':''}
   <h2>Come partecipare</h2><p>Se l’accesso è libero, puoi venire direttamente. Quando serve prenotare, un referente conferma il posto.</p>
   <a href="#spazio/accesso">Come registrare l’ingresso in sede</a>
  </details></div>`;
}

async function spazio(){
 const [st,details,acts]=await Promise.all([getStatus(),visitInfo(),api('/activities').catch(()=>({activities:[]}))]);
 return title('Lo spazio','Un luogo gratuito pensato e gestito dai giovani di Cammarata e San Giovanni Gemini.')+
 firstVisit(st,details,nextActivity(acts.activities))+
 section('Chi può partecipare',grid([
  card('<h3>A chi si rivolge</h3><p>Il progetto si rivolge principalmente a chi ha tra 14 e 30 anni e vive nei due paesi. Puoi venire per studiare, incontrare altre persone o proporre un’attività.</p>'+link(S.me?'Apri il calendario':'Prima volta?',S.me?'calendario':'accedi')),
   card(`<h3 id="checkin-istruzioni" tabindex="-1">Come entri</h3><p>All’ingresso e all’uscita puoi usare il QR. Puoi anche avvicinare il telefono al tag NFC. Un referente può aiutarti se hai dimenticato di registrarti.</p>${link(S.me?'Le mie presenze':'Accedi',S.me?'presenze':'accedi')}`,'green')
 ],'space-visit'))+
 section('Come si partecipa',card('<h3>Dall’idea all’assemblea</h3><p>Puoi proporre un laboratorio, dare una mano con le missioni o portare una questione all’assemblea in sede. Ascolta chi usa lo spazio, rispetta le differenze e lascia in ordine i materiali comuni.</p>'))+
 section('Il progetto',card('<p>Cca Siemmu è promosso da Spazio Giovani Generazioni ed è finanziato dal Corpo europeo di solidarietà. Contatti: <a href="mailto:spaziogiovanigenerazioni@gmail.com">spaziogiovanigenerazioni@gmail.com</a>.</p>'));
}

/* ---- valutazione e suggerimenti ---- */
const feedbackLink='<a href="#suggerimenti">Suggerisci una modifica</a>';
const stars=name=>`<fieldset class="stars"><legend>Quanto ti piace Cca Siemmu?</legend>${[1,2,3,4,5].map(n=>`<label><input type="radio" name="${name}" value="${n}" required> ${n}<span class="sr-only"> su 5</span></label>`).join('')}</fieldset>`;
async function suggerimenti(){
 if(!S.me)return needLogin();
 return title('Suggerisci una modifica','Hai notato qualcosa che non va o ti viene un’idea? Scrivilo qui: arriva nella bacheca dei referenti.')+
 section('Il tuo suggerimento',form('feedbacksuggest',
  `<label>Di che cosa si tratta?<select name="category" required><option value="">Scegli…</option><option value="modifica">Una modifica</option><option value="problema">Un problema</option><option value="idea">Un’idea</option><option value="critica">Una critica</option></select></label>`+
  textArea('message','Scrivi qui (da 10 a 400 caratteri)',400,'',true)+
  `<label class="check"><input type="checkbox" name="anonymous"> Invia in modo anonimo (i referenti non vedono il tuo pseudonimo)</label>`,'Invia ai referenti'))+
 section('Valuta la webapp',form('feedbackrate',stars('rating')+textArea('message','Vuoi aggiungere qualcosa? (facoltativo)',400),'Invia la valutazione')+card('<p class="muted">La valutazione è anonima per i referenti: vedono voto e commento, non chi li ha scritti.</p>'));
}
let feedbackChecked='';
async function feedbackPrompt(){
 if(!S.me||feedbackChecked===S.me.id||location.hash.startsWith('#suggerimenti'))return;
 feedbackChecked=S.me.id;
 let due=false;
 try{due=(await api('/feedback/prompt')).due;}catch{return;}
 if(!due||document.querySelector('#feedback-box')||!claimPopup('feedback'))return;
 const box=document.createElement('div');
 box.id='feedback-box';box.className='feedback-prompt';box.setAttribute('role','dialog');box.setAttribute('aria-label','Valutazione di Cca Siemmu');
 box.innerHTML=`<form><h2>Come ti trovi con Cca Siemmu?</h2><p class="muted">Ci vuole un minuto e ci aiuta a migliorare. La risposta è anonima per i referenti.</p>${stars('rating')}${textArea('message','Un commento, un suggerimento, una critica (facoltativo)',400)}<div class="feedback-actions"><button>Invia</button><button type="button" class="secondary" data-later>Più tardi</button></div></form>`;
 document.body.append(box);
 box.querySelector('[data-later]').addEventListener('click',async()=>{box.remove();try{await api('/feedback/snooze',{method:'POST',body:{}});}catch{}});
 box.querySelector('form').addEventListener('submit',async event=>{
  event.preventDefault();
  const f=event.target;
  const ok=await run(()=>api('/feedback/rating',{method:'POST',body:{rating:Number(f.elements.rating.value),message:f.elements.message.value.trim()}}),'Grazie! La tua valutazione è arrivata.',{rerender:false});
  if(ok)box.remove();
 });
}

const privacyLink='<a href="#privacy">Privacy e cookie</a>';
function privacy(){
 const mail='spaziogiovanigenerazioni@gmail.com',contact=`<a href="mailto:${mail}">${mail}</a>`;
 return title('Privacy e cookie','Come Cca Siemmu usa i dati di chi visita il sito o partecipa alle attività.')+
 section('Chi gestisce il sito',card(`<p class="reading-copy">Il titolare del trattamento è APS/ASD Spazio Giovani Generazioni. Per domande o richieste sui tuoi dati scrivi a ${contact}.</p>`))+
 section('Quali dati usiamo e perché',grid([
  card('<h3>Accesso e partecipazione</h3><p class="reading-copy">Puoi consultare le pagine pubbliche e il calendario senza account. Per attivare il profilo e gestire prenotazioni, presenze, missioni e ricompense, trattiamo i dati necessari al servizio che richiedi. Usiamo nome, email, pseudonimo, ruolo e stato dell’account, oltre ai registri delle attività che svolgi. Telefono, interessi e tessera sono facoltativi. Le password sono conservate come impronte crittografiche.</p>'),
  card('<h3>Comunità e Youthpass</h3><p class="reading-copy">Se usi la Banca del tempo o pubblichi una proposta, gli altri soci vedono lo pseudonimo e ciò che pubblichi. Le note di uno scambio sono visibili alle persone coinvolte. Il diario Youthpass è accessibile dal tuo account e resta fuori dal pannello referenti. Puoi svuotarlo e salvare per cancellare il testo.</p>'),
  card('<h3>Sicurezza</h3><p class="reading-copy">Per proteggere gli account e limitare tentativi di accesso abusivi trattiamo le informazioni tecniche necessarie, compresi l’email e l’indirizzo IP usati nei tentativi di accesso falliti e nei tentativi di cambio password. I tentativi contano per 15 minuti; quelli più vecchi non vengono più considerati e si eliminano alla successiva operazione di accesso. Cloudflare, che ospita il sito, tratta l’indirizzo IP anche per erogare e proteggere il servizio.</p>'),
  card('<h3>Valutazioni e suggerimenti</h3><p class="reading-copy">Dopo alcuni giorni d’uso ti chiediamo, in modo facoltativo, una valutazione da 1 a 5 con un commento. I referenti vedono voto e commento senza il tuo nome. Nella pagina «Suggerisci una modifica» puoi scrivere un suggerimento, una critica o un’idea: arriva nella bacheca dei referenti con il tuo pseudonimo, a meno che tu scelga l’invio anonimo. Anche i suggerimenti anonimi restano collegati al tuo account nel database, solo per limitarne l’abuso; i referenti non lo vedono. Non scrivere dati personali tuoi o di altri nel testo. Conserviamo valutazioni e suggerimenti per un anno, poi vengono cancellati; le copie in bacheca si eliminano dopo 90 giorni.</p>'),
  card('<h3>Notifiche sul telefono</h3><p class="reading-copy">Se le attivi dal profilo, salviamo l’identificativo tecnico del tuo dispositivo fornito dal browser (indirizzo del servizio push e chiavi di cifratura) per inviarti i promemoria, per esempio «Sei ancora in sede?». Ti mandiamo una notifica di prova e registriamo se l’hai confermata. I referenti vedono il tuo pseudonimo, se hai attivato le notifiche e se la prova è riuscita, ma non l’identificativo del dispositivo. Passano dal servizio push del tuo browser (Google, Apple o Mozilla). Puoi disattivarle in qualsiasi momento dal profilo e il dato viene cancellato. Chi non le attiva riceve gli stessi promemoria via email.</p>'),
  card('<h3>Condivisione facoltativa</h3><p class="reading-copy">La card dei progressi o dei trofei si crea sul tuo dispositivo. Contiene il traguardo scelto o il tuo livello e gli XP, con l’avatar selezionato. Salviamo personaggio e colore nel tuo profilo. È priva di nome, email, diario e storico delle presenze. Sei tu a scegliere dove inviarla. Quando usi un’app esterna si applica l’informativa di quell’app.</p>')
 ],'two'))+
 section('Su quale base usiamo i dati',card('<p class="reading-copy">Per gestire l’account e le funzioni di partecipazione usiamo i dati necessari a fornire il servizio richiesto. Per proteggere il sito e gli account, il trattamento si basa sul legittimo interesse alla sicurezza del servizio. Quando la legge impone di conservare o comunicare dati, il trattamento si basa su quell’obbligo.</p>'))+
 section('Chi può accedere ai dati',card('<p class="reading-copy">I referenti autorizzati usano i dati di iscrizione e partecipazione per organizzare le attività. Il sito è ospitato su Cloudflare. Quando è configurato l’invio di email di servizio, i dati necessari alla consegna vengono trasmessi al fornitore di invio, Brevo o Resend. Le statistiche pubbliche sono aggregate.</p><p class="reading-copy">Per informazioni sui fornitori, sui luoghi in cui trattano i dati e sulle garanzie applicate, contatta l’associazione.</p>'))+
 section('Per quanto tempo',card(`<p class="reading-copy">La sessione dura fino a 30 giorni. Le notifiche in-app oltre 90 giorni vengono eliminate quando apri l’elenco. I dati di account e di attività sono conservati secondo il tempo necessario a gestire la partecipazione e gli eventuali obblighi di rendicontazione. Per conoscere i tempi applicati a un dato specifico o chiedere la cancellazione, scrivi a ${contact}.</p>`))+
 section('Missioni, imprese e ricompense',card('<p class="reading-copy">Per le missioni personali conserviamo presa in carico, eventuale abbandono, dichiarazione di completamento e decisione del referente. L’invio del completamento richiede un check-in attivo. Conserviamo le iscrizioni alle imprese, la convalida del referente, i bonus XP e i trofei assegnati. Solo i referenti vedono l’elenco degli iscritti; gli altri soci vedono il numero di posti occupati. Conserviamo anche i bonus già assegnati e le loro eventuali scadenze.</p>'))+
 section('Serie personali',card('<p class="reading-copy">Con account attivo salviamo una sola apertura della webapp per giorno, per mostrarti la tua serie personale senza attribuire premi. Le serie in sede derivano dagli ingressi registrati.</p>'))+
 section('Cookie e dati nel browser',card('<p class="reading-copy">Dopo l’accesso, il cookie tecnico <code>__Host-cca_session</code> mantiene la sessione. Scade entro 30 giorni e viene rimosso all’uscita dall’account. Il browser conserva anche le tue preferenze locali, come tema e suono, e può ricordare temporaneamente la pagina a cui tornare dopo l’accesso. Puoi eliminare questi dati dalle impostazioni del browser. Il sito non usa strumenti di analisi o profilazione pubblicitaria.</p>'))+
 section('I tuoi diritti',card(`<p class="reading-copy">Da <a href="#impostazioni">Impostazioni → Privacy</a> puoi scaricare in autonomia tutti i tuoi dati in un file ed eliminare il tuo account: nome, email, telefono, password, notifiche, diario, proposte e suggerimenti vengono cancellati; presenze, missioni e premi restano solo come numeri, senza il tuo nome. Gli errori tecnici del sito (messaggio, pagina e tipo di browser) finiscono nei log di Cloudflare per poterli correggere.</p><p class="reading-copy">Puoi anche scrivere a ${contact} per chiedere accesso, rettifica, cancellazione o limitazione del trattamento e, quando applicabili, portabilità e opposizione. Se sei minorenne, puoi farti aiutare da un adulto di fiducia. Puoi presentare reclamo al <a href="https://www.garanteprivacy.it/">Garante per la protezione dei dati personali</a>.</p>`));
}
