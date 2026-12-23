/* Il racconto della settimana, disponibile a richiesta per soci e visitatori. */
function weeklyRecapCard(){
 return `<button type="button" class="recap-launch secondary" data-action="weekly-recap"><span class="recap-launch-art">${pixelIcon(shapes.star)}</span><span><strong>La settimana in Cca Siemmu</strong><small>Guarda il riepilogo della comunità</small></span><span aria-hidden="true">→</span></button>`;
}

async function openWeeklyRecap(previous){
 let data;
 try{data=await api('/recap/weekly');}catch(e){say(e.message||'Riepilogo non disponibile. Riprova.',true);return;}
 const dateOptions={day:'numeric',month:'long',year:'numeric'};
 const period=`${fmt(data.start,dateOptions)} – ${fmt(data.end-1,dateOptions)}`;
 const mins=data.openingMinutes;
 const hours=new Intl.NumberFormat('it-IT',{maximumFractionDigits:1}).format(mins/60);
 const slides=[
  {color:'green',icon:'home',value:hours,title:'Ore di apertura',description:'Tempo trascorso insieme in sede, registrato con gli ingressi e le uscite.'},
  {color:'blue',icon:'calendario',value:data.activities,title:'Attività vissute',description:'Appuntamenti della settimana con almeno una presenza verificata.'},
  {color:'gold',icon:'missioni',value:data.missions,title:'Missioni verificate',description:'Piccoli e grandi impegni per prendersi cura del nostro spazio.'},
  {color:'pink',icon:'crown',value:data.trophies,title:'Trofei conquistati',description:'Nuovi traguardi raggiunti dai nostri soci.'}
 ];
 const dialog=document.createElement('dialog');
 dialog.className='recap-dialog';dialog.setAttribute('aria-labelledby','recap-title');
 dialog.innerHTML=`<div class="recap-top"><div class="recap-track" aria-hidden="true">${slides.map(()=>'<span></span>').join('')}</div><button type="button" class="recap-close secondary" aria-label="Chiudi riepilogo">×</button></div><p class="recap-period">${esc(period)}</p><p class="recap-position" aria-live="polite"></p><div class="recap-slide" aria-live="polite" aria-atomic="true"></div><div class="recap-controls"><button type="button" class="secondary recap-prev">Indietro</button><button type="button" class="recap-next">Avanti</button></div>`;
 const slide=dialog.querySelector('.recap-slide'),position=dialog.querySelector('.recap-position'),next=dialog.querySelector('.recap-next'),prev=dialog.querySelector('.recap-prev');
 let index=0;
 function show(){
  const item=slides[index];
  dialog.dataset.color=item.color;
  position.textContent=`${index+1} di ${slides.length}`;
  slide.innerHTML=`<div class="recap-illustration">${pixelIcon(shapes[item.icon])}</div><h2 id="recap-title">${item.title}</h2><strong class="recap-number">${item.value}</strong><p>${item.description}</p>`;
  dialog.querySelectorAll('.recap-track span').forEach((el,i)=>el.classList.toggle('filled',i<=index));
  prev.disabled=index===0;
  next.textContent=index===slides.length-1?'Chiudi':'Avanti';
 }
 function advance(){if(index===slides.length-1){dialog.close();return;}index++;show();}
 function back(){if(index>0){index--;show();}}
 next.addEventListener('click',advance);prev.addEventListener('click',back);
 dialog.querySelector('.recap-close').addEventListener('click',()=>dialog.close());
 dialog.addEventListener('keydown',e=>{if(e.key==='ArrowRight'){e.preventDefault();advance();}if(e.key==='ArrowLeft'){e.preventDefault();back();}});
 dialog.addEventListener('close',()=>{dialog.remove();if(previous?.isConnected)previous.focus();},{once:true});
 show();document.body.append(dialog);dialog.showModal();
}
