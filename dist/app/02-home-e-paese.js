/* CCA SIEMMU · 02-home-e-paese.js — parte 2 di 7. I file si caricano in ordine (index.html) e condividono le variabili globali. */
/* ---- navigazione ---- */
const navDefs={
 scopri:['Scopri','home'],calendario:['Calendario','calendario'],spazio:['Spazio','comunita'],
 home:['Area Soci','profilo'],accedi:['Area Soci','profilo'],missioni:['Missioni','missioni'],comunita:['Comunità','comunita']
};
const primaryNav=document.querySelector('#nav');
const navBySession={
 guest:['scopri','calendario','spazio','accedi'],
 member:['scopri','calendario','home','missioni','comunita']
};
const communityNavPages=new Set(['banca','assemblea','proposte','putia']);
const memberNavPages=new Set(['profilo','presenze','trofei','referenti','impostazioni','notifiche','disponibilita','correggi-uscita']);
if(typeof ResizeObserver==='function'){
 new ResizeObserver(([entry])=>{
  document.documentElement.style.setProperty('--bottom-nav-height',`${entry.target.offsetHeight}px`);
 }).observe(primaryNav);
}
function renderChrome(active){
 const session=S.me?'member':'guest';
 if(primaryNav.dataset.session!==session){
  const ids=navBySession[session];
  primaryNav.dataset.session=session;
  primaryNav.style.setProperty('--cols',ids.length);
  primaryNav.innerHTML=ids.map(id=>{
   const [label,icon]=navDefs[id];
   return `<a href="#${id}"><span class="nav-icon-tile" aria-hidden="true">${pixelIcon(navIcons[icon],'nav-icon')}</span><span class="nav-label">${label}</span></a>`;
  }).join('');
 }
 for(const item of primaryNav.children){
  const id=item.hash.slice(1);
  if(active===id)item.setAttribute('aria-current','page');
  else if(id==='comunita'&&communityNavPages.has(active))item.setAttribute('aria-current','location');
  else if(id==='home'&&memberNavPages.has(active))item.setAttribute('aria-current','location');
  else item.removeAttribute('aria-current');
 }
 const showMemberControls=!!S.me&&!['scopri','home','disponibilita'].includes(active);
 const bell=document.querySelector('#notifications');
 bell.hidden=!showMemberControls;
 if(showMemberControls){bell.setAttribute('aria-label',S.unread?`Notifiche, ${S.unread} da leggere`:'Notifiche');bell.innerHTML=bellIcon()+(S.unread?`<span class="unread" aria-hidden="true">${S.unread}</span>`:'');}
 const gear=document.querySelector('#settings-link');
 if(gear){gear.hidden=!showMemberControls;if(!gear.innerHTML.includes('svg'))gear.innerHTML=gearIcon();if(active==='impostazioni')gear.setAttribute('aria-current','page');else gear.removeAttribute('aria-current');}
 const wallet=document.querySelector('#wallet-link');
 wallet.hidden=!showMemberControls||['profilo','comunita'].includes(active);
 if(!wallet.hidden){wallet.innerHTML=pixelIcon(cheese)+`<span>${S.totals.cheese}</span>`;wallet.setAttribute('aria-label',`${tumazzi(S.totals.cheese)} · apri la Putìa`);wallet.setAttribute('href','#putia');}
}

/* ---- orari, stato live, albero, festa ---- */
async function getStatus(){
 const [status,hours]=await Promise.all([api('/status').catch(()=>null),api('/orari').catch(()=>null)]);
 return status||hours?{...status,plan:hours?.days}:null;
}
const slotsText=d=>d.slots.length?d.slots.map(x=>`${x.from}–${x.to}`).join(' · '):'Chiuso';
function liveLine(st,{publicView=false}={}){
 if(typeof st?.open!=='boolean')return '';
 const n=publicView?undefined:st.count,label=st.open?(n===undefined?'Aperto ora':`Aperto ora · ${n} ${n===1?'persona dentro':'persone dentro'}`):'Chiuso al momento';
 return `<span class="live ${st.open?'live-on':'live-off'}"><span class="live-dot" aria-hidden="true"></span>${label}</span>`;
}
function todayHours(plan){
 const today=plan?.[0];
 if(!today)return 'Orari di oggi non disponibili';
 return today.slots.length?slotsText(today):'Nessuna apertura in programma';
}
const openingDetails=st=>`<p>Oggi <strong>${esc(todayHours(st?.plan))}</strong></p>`;
const shortOpeningDate=new Intl.DateTimeFormat('it-IT',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});
function nextHours(plan){
 const days=plan?.slice(1,8);
 if(!days?.length)return '<p>Gli orari dei prossimi giorni non sono disponibili.</p>';
 return `<ul class="opening-plan" role="list" aria-label="Orari dei prossimi 7 giorni">${days.map((day,index)=>{
  const date=shortOpeningDate.format(new Date(day.date+'T12:00:00Z'));
  return `<li class="${day.slots.length?'day-open':'day-closed'}"><strong>${index===0?'Domani · ':''}<time datetime="${esc(day.date)}">${esc(date)}</time></strong><span>${esc(slotsText(day))}</span></li>`;
 }).join('')}</ul>`;
}
function memberOpening(st,pres){
 const current=pres?.inside?`<strong>Sei in sede</strong> dalle ${fmt(pres.since,{hour:'2-digit',minute:'2-digit'})}.`:
  pres?'Registra l’ingresso quando arrivi in sede.':'Non riusciamo a verificare la tua presenza.';
 const actionId='id="member-presence-action"';
 const action=pres?btn(pres.inside?'Registra uscita':'Registra ingresso',pres.inside?'checkout':'checkin','',{extra:actionId}):
  btn('Riprova','reload','',{extra:actionId});
 return `<section class="card member-opening" aria-labelledby="member-opening-title">
  <h2 id="member-opening-title">Orari della sede</h2>
  <div id="live" role="status">${liveLine(st)||'Stato della sede non disponibile'}</div>
  <p>Oggi <strong data-opening-today>${esc(todayHours(st?.plan))}</strong></p>
  <details class="disclosure" id="member-schedule"><summary>Orari dei prossimi giorni</summary><div data-opening-plan>${nextHours(st?.plan)}</div></details>
  <a class="member-text-link" href="#disponibilita">Segna la tua disponibilità</a>
  ${S.autoOut?'<a class="member-text-link" href="#correggi-uscita">Controlla l’uscita registrata in automatico</a>':''}
  <div class="member-presence"><p>${current}</p>${action}</div>
 </section>`;
}
function updateDateIndicators(){
 main.querySelectorAll('[data-start].activity-countdown').forEach(el=>{
  const label=daysLabel(Number(el.dataset.start));
  el.textContent=label;
  el.hidden=!label;
 });
}
setInterval(async()=>{
 if(document.hidden)return;
 updateDateIndicators();
 const live=main.querySelector('#live');
 if(!live)return;
 const st=await getStatus();
 if(!st||!live.isConnected)return;
 const label=liveLine(st,{publicView:live.hasAttribute('data-public-status')})||'Stato della sede non disponibile';
 if(live.innerHTML!==label)live.innerHTML=label;
 const today=main.querySelector('[data-opening-today]'),plan=main.querySelector('[data-opening-plan]');
 if(plan&&st.plan){
  const hours=todayHours(st.plan),week=nextHours(st.plan);
  if(today.textContent!==hours)today.textContent=hours;
  if(plan.innerHTML!==week)plan.innerHTML=week;
 }
},30000);
function monthlyGoal(goal){
 if(!goal)return '';
 const month=new Intl.DateTimeFormat('it-IT',{month:'long',year:'numeric',timeZone:'Europe/Rome'}).format(new Date(goal.month+'-01T12:00:00Z'));
 const number=new Intl.NumberFormat('it-IT',{maximumFractionDigits:1});
 const hours=seconds=>number.format(Math.floor(seconds/360)/10);
 return `<section class="card global-goal" aria-labelledby="global-goal-title">
 <div class="goal-heading">${pixelIcon(shapes.crown)}<div><span class="eyebrow">OBIETTIVO COMUNE · ${esc(month)}</span><h2 id="global-goal-title">${hours(goal.target)} ore insieme in sede</h2></div></div>
 <p><strong>${hours(goal.seconds)} / ${hours(goal.target)} ore</strong>${goal.reached?' · ✓ Obiettivo raggiunto!':''}</p>
 <progress value="${Math.min(goal.seconds,goal.target)}" max="${goal.target}" aria-labelledby="global-goal-title"></progress>
 <p>${goal.benefit?`<strong>${goal.reached?'Beneficio sbloccato':'Beneficio per tutti'}</strong> · ${esc(goal.benefit)}`:'Il beneficio per tutti è da concordare con l’associazione.'}</p>
 <small class="muted">Si sommano le ore di ciascun socio dopo l’uscita registrata.</small>
 </section>`;
}

const PATHS=[['studio','Studio e conoscenza','book'],['creativita','Creatività e cultura','camera'],['socialita','Socialità e comunità','heart'],['cittadinanza','Cittadinanza e partecipazione','star'],['solidarieta','Solidarietà e cura','plant']];
const pathInfo=id=>PATHS.find(p=>p[0]===id)||PATHS[4];
const skillMilestones=[1,3,5];
function skillProgress(count){
 const achieved=skillMilestones.filter(target=>count>=target).length;
 const next=skillMilestones.find(target=>target>count);
 return {count,achieved,next};
}
function skillCrowns(name,progress){
 return `<div class="rpg-skill-crowns" role="group" aria-label="Corone di ${esc(name)}: ${progress.achieved} su ${skillMilestones.length}">
  ${skillMilestones.map(target=>{
   const earned=progress.count>=target, upcoming=target===progress.next;
   return `<span role="img" class="rpg-crown ${earned?'is-earned':upcoming?'is-next':'is-locked'}" aria-label="${target} ${target===1?'esperienza':'esperienze'}: ${earned?'corona ottenuta':upcoming?'prossima corona':'da ottenere'}">${pixelIcon(shapes.crown)}<span>${target}</span>${earned?'<span class="rpg-crown-check" aria-hidden="true">✓</span>':''}</span>`;
  }).join('')}
 </div>`;
}
const skillNext=progress=>progress.next?`${progress.next-progress.count} ${progress.next-progress.count===1?'esperienza':'esperienze'} alla prossima corona`:'Tutte le corone ottenute';
function skillPath(counts,types){
 return section('Percorso delle competenze',`<p class="section-intro">Ogni competenza ha tre corone, a ${skillMilestones.join(', ')} esperienze verificate.</p>
 <ol class="skill-path rpg-skill-path">${PATHS.map(([id,name,icon])=>{
  const progress=skillProgress(counts[id]||0);
  const linked=types.filter(t=>t.path===id);
  return `<li class="skill-unit" data-skill="${id}"><span class="rpg-skill-icon" aria-hidden="true">${pixelIcon(shapes[icon])}</span>${card(`<h3>${esc(name)}</h3><p><strong>${progress.count} ${progress.count===1?'esperienza verificata':'esperienze verificate'}</strong></p>${skillCrowns(name,progress)}<p class="rpg-skill-next">${skillNext(progress)}</p>
  ${id==='socialita'?'<p class="muted">Contano anche le presenze verificate alle attività.</p>':''}
  ${linked.length?`<details class="disclosure"><summary>Missioni dell’unità</summary><ul>${linked.map(t=>`<li>${esc(t.name)}</li>`).join('')}</ul>${link('Vai alle missioni','missioni')}</details>`:''}`,'skill-card')}</li>`;
 }).join('')}</ol>`,'','skill-path-title');
}

function checkLevelUp(){
 if(!S.me)return;
 const key='lvl-dairy-'+S.me.id,n=level(S.totals.xp).number,old=Number(pref.get(key,0));
 pref.set(key,n);
 if(old&&n>old)celebrate(n);
}
function celebrate(n){
 window.CCAJoy?.haptic(20);
 let box=document.querySelector('#celebration');
 if(!box){box=document.createElement('div');box.id='celebration';document.body.append(box);}
 const l=LEVELS[n-1];
 const colors=['#B30016','#B30016','#bdd9da','#FFD400','#FFD400'];
 const bits=Array.from({length:18},(_,i)=>`<i style="left:${(i*37)%100}%;background:${colors[i%5]};animation-delay:${(i%6)*90}ms"></i>`).join('');
 box.className='celebration';box.setAttribute('role','dialog');box.setAttribute('aria-label','Hai raggiunto un nuovo livello');
 box.innerHTML=`<div class="celebration-card"><div class="confetti" aria-hidden="true">${bits}</div><span class="eyebrow">NUOVO LIVELLO</span><h2>Livello ${n}: ${esc(l[0])}</h2>${cowMascot(n===LEVELS.length?'festoso':'felice',n===LEVELS.length?'Gran riserva! Un percorso da festeggiare insieme!':'Complimenti! Un altro passo per far crescere lo spazio.')}<button type="button" class="btn">Evviva!</button></div>`;
 box.hidden=false;
 const close=()=>{box.hidden=true;document.removeEventListener('keydown',esc_);};
 const esc_=e=>{if(e.key==='Escape')close();};
 document.addEventListener('keydown',esc_);
 const b=box.querySelector('button');b.onclick=close;b.focus();
}


/* ---- comunità: trofei, Putìa, banca del tempo, proposte ---- */
const ARTS=[['star','Stella'],['pin','Spilla'],['book','Libro'],['bag','Borsa'],['shirt','Maglietta'],['heart','Cuore'],['plant','Pianta'],['camera','Foto'],['cup','Bicchiere']];
const dayLong=sec=>fmt(sec,{day:'numeric',month:'long',year:'numeric'});
async function comunita(){
 if(!S.me)return needLogin();
 const [proposals,assembly,trophies]=await Promise.all([
  api('/proposals').catch(()=>null),api('/calendar/assembly').catch(()=>null),api('/trophies').catch(()=>null)
 ]);
 const open=proposals?.proposals.filter(p=>p.status==='open').length;
 const proposalCount=open===undefined?'':open===0?'Nessuna proposta aperta':open===1?'1 proposta aperta':`${open} proposte aperte`;
 const meeting=assembly?.meeting;
 const upcoming=meeting?.startsAt>Date.now()/1000;
 const earned=trophies?.trophies.filter(t=>t.earned).length;
 return `<div class="community-page">
  <header><h1>Comunità</h1></header>
  <section class="community-card" aria-labelledby="community-proposals">
   <h2 id="community-proposals">Idee e proposte</h2>
   ${proposalCount?`<p><strong>${proposalCount}</strong></p>`:''}
   <p>Proponi un’idea per lo spazio o vota quelle dei soci.</p>
   <a class="btn" href="#proposte">Apri le proposte</a>
  </section>
  <section class="community-card" aria-labelledby="community-assembly">
   <h2 id="community-assembly">Assemblea e decisioni</h2>
   ${upcoming?`<p>${activityDate(meeting.startsAt)}</p><p>${esc(meeting.location)}</p>`:
    `<p>${assembly?'Nessun incontro in programma.':'La data del prossimo incontro non è disponibile.'}</p>`}
   <a class="community-link" href="#assemblea">Vedi l’assemblea <span aria-hidden="true">→</span></a>
  </section>
  <section class="community-card community-exchanges" aria-labelledby="community-exchanges">
   <h2 id="community-exchanges">Scambi e ricompense</h2>
   <ul role="list">
    <li><a class="community-link" href="#banca"><img src="art/icone/clock.svg" alt="" width="40" height="40"><span>Banca del tempo</span><span aria-hidden="true">→</span></a></li>
    <li><a class="community-link" href="#putia"><img src="art/icone/bag.svg" alt="" width="40" height="40"><span>A Putìa · ${tumazzi(S.totals.cheese)}</span><span aria-hidden="true">→</span></a></li>
   </ul>
  </section>
  <details class="community-card community-more disclosure">
   <summary>Altro</summary>
   <h2>Il mio percorso</h2>
   <ul role="list">
    <li><a class="community-link" href="#trofei">Trofei${trophies?` · ${earned}/${trophies.trophies.length}`:''} <span aria-hidden="true">→</span></a></li>
    <li><a class="community-link" href="#presenze">Le mie statistiche <span aria-hidden="true">→</span></a></li>
   </ul>
  </details>
 </div>`;
}
const trophyHeadingId=id=>`trophy-${encodeURIComponent(id)}`;
const teamTrophyId=questId=>`squadra-${questId}`;
function trophyTile(t,heading='h3'){
 const earned=t.earned;
 const state=earned?'Ottenuto':'Bloccato';
 return `<article class="trophy-tile ${earned?'trophy-earned':'trophy-locked'}">
  <div class="trophy-portrait" aria-hidden="true">${trophyArt(t)}<span class="trophy-corner">${earned?'✓':'◇'}</span></div>
  <${heading} id="${trophyHeadingId(t.id)}" tabindex="-1">${esc(t.name)}</${heading}>
  <span class="trophy-state ${earned?'is-earned':'is-locked'}">${state}</span>
  ${earned?`<p class="trophy-date">${dayLong(t.awardedAt)}</p>`:`<div class="trophy-meter"><progress value="${t.count}" max="${t.target}" aria-label="Progresso: ${esc(t.name)}"></progress><span>${t.count} / ${t.target}</span></div>`}
  ${btn('Dettagli','trophy',t.id,{secondary:true,extra:`aria-label="${earned?'Apri il trofeo':'Come si sblocca'}: ${esc(t.name)}"`})}
 </article>`;
}
async function trofei(){
 if(!S.me)return needLogin();
 const {trophies}=await api('/trophies');
 S.trophies=trophies;
 const earned=trophies.filter(t=>t.earned).sort((a,b)=>b.awardedAt-a.awardedAt);
 const locked=trophies.filter(t=>!t.earned);
 const groups=[...new Set(locked.map(t=>t.group))];
 const next=locked.filter(t=>t.count>0&&t.count<t.target).sort((a,b)=>b.count/b.target-a.count/a.target)[0];
 return title('Trofei','')+
 `<div class="trophy-page">
  <section class="trophy-collection" aria-labelledby="trophy-collection-title">
   <div class="trophy-collection-heading"><img src="art/icone/crown.svg" width="64" height="64" alt=""><div><h2 id="trophy-collection-title">La tua collezione</h2><p><strong class="trophy-total">${earned.length}<span> / ${trophies.length}</span></strong> trofei personali</p></div></div>
   ${trophies.length?`<progress value="${earned.length}" max="${trophies.length}" aria-label="Trofei personali conquistati"></progress>`:''}
   ${next?`<a class="trophy-next" href="#trofei/${encodeURIComponent(next.id)}"><img src="art/icone/star.svg" width="30" height="30" alt=""><span>Vicino allo sblocco: <strong>${esc(next.name)}</strong> · ${next.count}/${next.target}</span><span aria-hidden="true">→</span></a>`:''}
  </section>
  <section class="trophy-group" aria-labelledby="trophy-earned-title">
   <h2 id="trophy-earned-title">Conquistati</h2>
   ${earned.length?`<div class="trophy-grid">${earned.map(t=>trophyTile(t)).join('')}</div>`:'<p class="trophy-empty">I trofei che conquisti compariranno qui.</p>'}
  </section>
  ${await teamTrophies()}
  <section class="trophy-group" aria-labelledby="trophy-locked-title">
   <h2 id="trophy-locked-title">Da conquistare</h2>
   ${groups.length?groups.map(g=>`<div class="trophy-category"><h3>${esc(g)}</h3><div class="trophy-grid">${locked.filter(t=>t.group===g).sort((a,b)=>b.count/b.target-a.count/a.target).map(t=>trophyTile(t,'h4')).join('')}</div></div>`).join(''):'<p class="trophy-empty">Hai conquistato tutti i trofei personali!</p>'}
  </section>
  <a class="trophy-stats-link" href="#presenze">Le mie statistiche <span aria-hidden="true">→</span></a>
 </div>`;
}
async function putia(){
 if(!S.me)return needLogin();
 const [rw,rd]=await Promise.all([api('/rewards'),api('/redemptions?scope=mine')]);
 const bal=rw.balance,list=rw.rewards.filter(r=>r.active);
 const pending=rd.redemptions.filter(x=>x.status==='pending').length;
 const bundle=window.CCAJoy?.bundlePanel()||'';
 return `<div class="shop-page">${title('A Putìa','Scambia i tuoi Tumazzi con premi da ritirare in sede.')}
  <section class="shop-wallet" aria-label="Il mio saldo"><div class="shop-wallet-main">${pixelIcon(cheese)}<div><span>Il mio saldo</span><strong>${bal} <small>${Number(bal)===1?'Tumazzu':'Tumazzi'}</small></strong></div></div><div class="shop-wallet-stats"><span><strong>${rw.earned}</strong> guadagnati</span><span><strong>${rw.spent}</strong> spesi</span></div></section>
  <section aria-labelledby="shop-catalog-title"><h2 id="shop-catalog-title">In vetrina</h2>${list.length?`<ul class="shop-grid" role="list">${list.map(r=>{
   const out=r.stock!==null&&r.stock<=0,poor=bal<r.cost;
   return `<li class="shop-item ${out?'is-soldout':poor?'is-locked':''}"><div class="shop-art">${art(r.art)}${out?'<span class="shop-tag">Esaurito</span>':poor?'<span class="shop-tag">Da sbloccare</span>':''}</div><div class="shop-item-info"><h3>${esc(r.name)}</h3><span class="shop-price">${pixelIcon(cheese)} ${tumazzi(r.cost)}</span>${r.stock!==null&&!out?`<p class="shop-stock">${r.stock===1?'1 disponibile':`${r.stock} disponibili`}</p>`:''}${r.description?`<details class="shop-description"><summary>Dettagli</summary><p>${esc(r.description)}</p></details>`:''}<div class="shop-item-action">${out?'<span>Non disponibile</span>':poor?`<span>Ti mancano ${tumazzi(r.cost-bal)}</span>`:btn('Riscatta','redeem',r.id,{extra:`aria-label="Riscatta ${esc(r.name)}"`})}</div></div></li>`;
  }).join('')}</ul>`:card('<p>Non ci sono ancora premi in vetrina.</p>')}</section>
  <details id="shop-redemptions" class="disclosure shop-extra" ${pending?'open':''}><summary id="shop-redemptions-summary">I miei riscatti${pending?` · ${pending} da ritirare`:''}</summary>${rd.redemptions.length?`<ul class="list">${rd.redemptions.map(x=>`<li><strong>${esc(x.rewardName)}</strong> · ${tumazzi(x.cost)} · ${dateShort(x.createdAt)} · ${badge(x.status==='pending'?'Da ritirare':x.status==='delivered'?'Consegnato':'Annullato')}${x.status==='pending'?` ${btn('Annulla','redeemCancel',x.id,{secondary:true})}`:''}</li>`).join('')}</ul>`:'<p>Non hai ancora riscattato nulla.</p>'}<p class="muted">Ritira i premi in sede. I riscatti sono salvati qui e nelle notifiche.</p><a href="#scopri">Consulta gli orari della sede →</a></details>
  ${bundle?`<details class="disclosure shop-extra"><summary>Altro · Fagotto del Mercante</summary>${bundle}</details>`:''}
 </div>`;
}
async function banca(){
 if(!S.me)return title('Banca del tempo','Un’ora del tuo tempo vale quanto un’ora di chiunque altro.')+
  card('<h2>Come funziona</h2><p>Offri un’ora di quello che sai fare, per esempio ripetizioni, fotografia o riparazioni. Puoi anche chiedere un’ora a chi ha pubblicato un’offerta.</p>'+link('Accedi per scambiare tempo','accedi/banca'));

 const d=await api('/time-offers');
 const mine=d.offers.filter(o=>o.mine),others=d.offers.filter(o=>!o.mine);
 const statusLabel={requested:'In attesa',accepted:'Accettata',done:'Conclusa'};
 return title('Banca del tempo',`Offri un’ora di qualcosa che sai fare e chiedi l’ora di qualcun altro. Ogni scambio concluso vale ${d.reward.xp} XP e ${tumazzi(d.reward.cheese)} a testa (massimo ${d.reward.weekly} premiati a settimana).`)+
 `<div class="row subpage-back"><a class="btn" href="#banca/offri">Offri un’ora ↓</a><a class="btn" href="#banca/scambi">I miei scambi ↓</a></div>`+
 section('Offerte dei soci',others.length?grid(others.map(o=>card(`<h3>${esc(o.title)}</h3><p>${esc(o.description)}</p><p class="muted">di ${esc(o.memberName)}</p>${o.myStatus?badge(statusLabel[o.myStatus]):form('request',field('note','Un messaggio (facoltativo)','text','maxlength="300"').replace(' required',''),'Chiedi quest’ora',{id:o.id,cls:'inline-form'})}`)),'two'):card('<p>Ancora nessuna offerta. Pubblica la prima!</p>'))+
 section('I miei scambi',d.exchanges.length?card(`<ul class="list">${d.exchanges.map(x=>{
  const owner=x.ownerId===S.me.id;
  const who=owner?`${esc(x.requesterName)} chiede la tua ora`:`La tua richiesta a ${esc(x.ownerName)}`;
  const acts=x.status==='requested'?(owner?btn('Accetta','xAccept',x.id)+' '+btn('Rifiuta','xDecline',x.id,{secondary:true}):btn('Annulla','xCancel',x.id,{secondary:true})):x.status==='accepted'?(owner?'<span class="muted">Dopo l’incontro, chi ha ricevuto l’ora la conferma.</span> '+btn('Annulla','xCancel',x.id,{secondary:true}):btn('Ho ricevuto l’ora','xDone',x.id)+' '+btn('Annulla','xCancel',x.id,{secondary:true})):'';
  return `<li><strong>${esc(x.offerTitle)}</strong> · ${who} · ${badge(statusLabel[x.status])}${x.note?`<br><span class="muted">${esc(x.note)}</span>`:''}${acts?`<div class="row">${acts}</div>`:''}</li>`;}).join('')}</ul>`):card('<p>Nessuno scambio in corso.</p>'),'','time-exchanges')+
 section('Le mie offerte',(mine.length?grid(mine.map(o=>card(`<h3>${esc(o.title)}</h3><p>${esc(o.description)}</p>${btn('Chiudi l’offerta','offerClose',o.id,{secondary:true})}`)),'two'):'')+form('offer','<h3>Offri un’ora</h3>'+field('title','Cosa offri (es. ripetizioni di inglese)','text','required maxlength="80"')+field('description','Dettagli (facoltativo)','text','maxlength="400"').replace(' required',''),'Pubblica l’offerta'),'','time-offer');
}
async function proposte(){
 if(!S.me)return needLogin();
 const d=await api('/proposals');
 const open=d.proposals.filter(p=>p.status==='open'),closed=d.proposals.filter(p=>p.status!=='open');
 const org=isOrganizer();
 const item=p=>card(`<h3>${esc(p.title)}</h3><p>${esc(p.description)}</p><p class="muted">di ${esc(p.memberName)} · ${dateShort(p.createdAt)}</p><p><strong>${p.votes}</strong> ${p.votes===1?'voto':'voti'}</p>${p.status==='open'?`${p.mine?badge('La tua proposta'):btn(p.voted?'Togli il voto':'Vota','vote',p.id,{secondary:p.voted,extra:`data-on="${p.voted?0:1}"`})}${org?form('schedule',field('startsAt','Quando','datetime-local',`required min="${new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16)}"`),'Crea bozza nel calendario',{id:p.id,cls:'inline-form'})+btn('Non accolta','pdecline',p.id,{secondary:true}):''}`:badge(p.status==='scheduled'?'In programmazione':'Non accolta')}`);
 return title('Proposte e consultazioni','I voti online raccolgono orientamenti. L’assemblea decide su regole e priorità. Il gruppo operativo organizza turni e calendario.')+
 card(link('Assemblea e decisioni','assemblea'))+
 section('Consultazioni aperte',open.length?grid(open.map(item),'two'):card('<p>Nessuna proposta aperta. Fatti avanti!</p>'))+
 section('Fai una proposta',form('proposal','<h3>Un’idea per lo spazio</h3>'+field('title','Titolo','text','required maxlength="100"')+field('description','Descrivila in due righe','text','maxlength="600"').replace(' required',''),'Pubblica la proposta'))+
 (closed.length?section('Già decise',grid(closed.map(item),'two')):'');
}

const decisionStates={planned:'Da avviare',in_progress:'In corso',done:'Completata'};
async function assemblea(){
 if(!S.me)return needLogin();
 const {meeting,decisions}=await api('/assembly');
 const upcoming=meeting?.startsAt>Date.now()/1000;
 return title('Assemblea e decisioni','L’assemblea dei giovani decide sulle regole e sulle priorità. Il gruppo operativo coordina turni e calendario.')+
 section('Prossima assemblea',card(upcoming
  ? `<h3>${dateLong(meeting.startsAt)}</h3><p>${esc(meeting.location)}</p><p><strong>Ordine del giorno</strong></p><p class="meeting-notes">${esc(meeting.agenda)}</p>`
  : '<p>La prossima data sarà pubblicata qui.</p>'))+
 section('Decisioni dell’assemblea',decisions.length?grid(decisions.map(d=>card(
  `<p>${dayLong(Date.parse(d.decidedOn+'T12:00:00Z')/1000)} · ${badge(decisionStates[d.status])}</p><h3>${esc(d.title)}</h3>
   <p class="meeting-notes"><strong>Decisione</strong><br>${esc(d.decision)}</p>
   <p class="meeting-notes"><strong>Perché</strong><br>${esc(d.reason)}</p><p><strong>Chi se ne occupa</strong><br>${esc(d.responsible)}</p>`
 )),'two'):card('<p>Le sintesi delle decisioni saranno raccolte qui.</p>'))+
 card('<p>Usa le consultazioni per proporre idee o indicare le tue preferenze.</p>'+link('Proposte e consultazioni','proposte'))+
 (isOrganizer()? `<p>${link('Gestisci l’assemblea','referenti/assemblea')}</p>`:'');
}
