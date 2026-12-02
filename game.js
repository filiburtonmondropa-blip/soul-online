/* Cliente de Soul online: solo dibuja el estado que manda el servidor */
const SUITS=['red','yellow','green','blue'],COLOR_ES={red:'Rojo',blue:'Azul',green:'Verde',yellow:'Amarillo'};
const VAL={skip:'Salto',reverse:'Reversa',draw2:'+2',wild:'Comodín',wild4:'Comodín +4',mirror:'Caballero del Espejo',poison:'Veneno de Bruja',burst:'Ráfaga de Color',cat:'Rey Gato',wheel:'Ruleta del Loco'};
const key=c=>(c.c==='wild'||c.c==='mirror')?c.v:`${c.c}_${c.v}`;
const label=c=>(c.c==='wild'||c.c==='mirror')?VAL[c.v]:`${VAL[c.v]||c.v} ${COLOR_ES[c.c].toLowerCase()}`;
const rot=c=>((c.id*37)%14)-7;
const sfx=(n,a)=>{try{SFX[n](a);}catch(e){}};
const sock=io();let ST=null,ME=null,PK=null,seen=new Set(),lastToast=0,lastTop=null,lastRound=0,lastCast=0,lastFlip=0,lastBurst=0,BURSTING=false,RT=0,NC=false;
try{ME=JSON.parse(sessionStorage.getItem('soul-me'));}catch(e){}
const err=r=>{if(r&&r.error)$('msg').textContent=r.error;};
function showPanel(h,k){$('panel').innerHTML=h;$('overlay').hidden=false;PK=k;}
function hidePanel(){$('overlay').hidden=true;PK=null;}
function toast(t){if(/Soul/i.test(t))sfx('soul');else if(/Atrapad/i.test(t))sfx('buzz');const e=$('toast');e.textContent=t;e.classList.remove('show');void e.offsetWidth;e.classList.add('show');}

function home(e){
  showPanel(`<h1 class="logo">Soul</h1><p class="tag">Online</p>
  <div class="label">Tu nombre</div><input class="inp" id="nm" maxlength="14" value="${localStorage.getItem('soul-name')||''}">
  <div class="row"><button class="btn" id="cr">Crear sala</button></div>
  <div class="label">o entra con un código</div><input class="inp" id="cd" maxlength="4" placeholder="ABCD">
  <div class="row"><button class="btn alt" id="jn">Unirme</button></div><p style="margin-top:12px;color:#ff9a86">${e||''}</p>`,'home');
  const go=(ev,extra)=>{const name=$('nm').value.trim();if(!name)return home('Escribe tu nombre.');
    localStorage.setItem('soul-name',name);
    sock.emit(ev,{name,...extra},r=>{if(r.error)return home(r.error);ME={code:r.code,token:r.token};sessionStorage.setItem('soul-me',JSON.stringify(ME));});};
  $('cr').onclick=()=>go('create');
  $('jn').onclick=()=>go('join',{code:$('cd').value});
}
function lobby(s){
  const seg=s.host?`<div class="label">Partida a</div><div class="seg">${[[1,'Ronda única'],[200,'200 pts'],[500,'500 pts']].map(o=>`<button data-t="${o[0]}" aria-pressed="${o[0]===s.target}">${o[1]}</button>`).join('')}</div>`:`<p>Partida a ${s.target===1?'una ronda':s.target+' puntos'}</p>`;
  showPanel(`<h2>Sala ${s.code}</h2><p>Comparte este código con tus amigos.</p>
  <table class="score">${s.players.map((p,i)=>`<tr><td>${p.name}${i===0?' (tú)':''}</td></tr>`).join('')}</table>${seg}
  <div class="row">${s.host?`<button class="btn" id="go" ${s.players.length<2?'disabled style="opacity:.5"':''}>Empezar</button>`:'<p>Esperando al anfitrión…</p>'}<button class="btn alt" id="lv">Salir</button></div>`,'lobby');
  document.querySelectorAll('[data-t]').forEach(b=>b.onclick=()=>sock.emit('opts',{target:+b.dataset.t}));
  if(s.host)$('go').onclick=()=>sock.emit('start',{},err);
  $('lv').onclick=leave;
}
function leave(){sock.emit('leave');sessionStorage.removeItem('soul-me');location.reload();}
function result(s){
  const R=s.result,mine=R.mine;
  const title=R.over?(mine?'¡Ganaste la partida!':`${R.winner} gana la partida`):(mine?'¡Ganaste la ronda!':`${R.winner} gana la ronda`);
  showPanel(`<h2>${title}</h2><p>${mine?'Sumas':R.winner+' suma'} ${R.pts} puntos.</p>
  <table class="score"><tr><th>Jugador</th><th>Cartas</th><th>Puntos</th></tr>${R.rows.map(p=>`<tr class="${p.name===R.winner?'win':''}"><td>${p.name}</td><td>${p.count}</td><td>${p.score}</td></tr>`).join('')}</table>
  <div class="row">${s.host?`<button class="btn" id="nx">${R.over?'Nueva partida':'Siguiente ronda'}</button>`:'<p>Esperando al anfitrión…</p>'}</div>`,'result');
  if(s.host)$('nx').onclick=()=>sock.emit('next',{},err);
  if(lastRound!==s.round){lastRound=s.round;sfx(mine?'win':'lose');}
}
function pickColor(cb){
  showPanel(`<h2>Elige un color</h2><div class="picks">${SUITS.map(c=>`<button class="pick" data-c="${c}" style="--pc:var(--c-${c})">${COLOR_ES[c]}</button>`).join('')}</div>`,'color');
  document.querySelectorAll('.pick').forEach(b=>b.onclick=()=>{sfx('pick');hidePanel();cb(b.dataset.c);});
}

function pickNum(cb){
  showPanel(`<h2>Elige un número</h2><p>Ruleta del Loco: apuesta a un número del 0 al 9.</p><div class="row" style="justify-content:center">${[0,1,2,3,4,5,6,7,8,9].map(n=>`<button class="btn" data-n="${n}" style="min-width:52px">${n}</button>`).join('')}</div>`,'color');
  document.querySelectorAll('[data-n]').forEach(b=>b.onclick=()=>{sfx('pick');hidePanel();cb(+b.dataset.n);});
}
let castT=0;
function showCast(c,ms){
  const el=$('cast');el.innerHTML=`<p>${c.by} lanza</p><div class="card k-${key(c.card)}"></div><h3>${label(c.card)}</h3><p>${c.text||''}</p>`;
  el.hidden=false;sfx('legend');clearTimeout(castT);castT=setTimeout(()=>{el.hidden=true;},ms||2800);
}
function drawHand(list,s,myTurn){
  const H=$('hand');H.className=myTurn?'live':'';
  H.innerHTML=list.map((c,i)=>`<button class="card k-${key(c)} ${seen.has(c.id)?'':'new'} ${myTurn?(s.playable.includes(c.id)?'ok':'no'):''}" data-id="${c.id}" style="--i:${i}" aria-label="${label(c)}"></button>`).join('');
  list.forEach(c=>seen.add(c.id));
  const f=H.firstElementChild,cw=f?f.offsetWidth:60,n=list.length,W=$('handWrap').clientWidth-32;
  let step=n>1?(W-cw)/(n-1):cw;step=Math.max(Math.min(step,cw*1.06),cw*.32);H.style.setProperty('--ov',(step-cw)+'px');
}
const idle=()=>$('cast').hidden&&$('flip').hidden&&!BURSTING;
function whenIdle(fn){clearTimeout(RT);let n=0;(function w(){if(idle())fn();else if(n++>24){forceClear();fn();}else RT=setTimeout(w,250);})();}
const cssv=v=>getComputedStyle(document.documentElement).getPropertyValue(v).trim()||'#f3d58e';
function forceClear(){['cast','flip','peek'].forEach(i=>{$(i).hidden=true;});document.querySelectorAll('.card.ghost,.fx').forEach(e=>e.remove());BURSTING=false;}
async function runBurst(b){
  const wt=ms=>new Promise(r=>setTimeout(r,ms)),s0=ST,col=cssv('--c-'+b.color);
  const D=$('discard'),dr=D.getBoundingClientRect(),tx=dr.left+dr.width/2,ty=dr.top+dr.height/2;
  const tw=(D.firstElementChild?D.firstElementChild.getBoundingClientRect().width:0)||dr.width;
  const n=b.cards.length,gap=Math.min(260,1800/Math.max(n,1)),shown=s0.discard.slice(0,Math.max(0,s0.discard.length-n));
  let fr=null;
  if(!b.mine){const i=s0.players.findIndex((p,k)=>k>0&&p.name===b.by),el=i>0&&$('opps').children[i-1];if(el)fr=el.getBoundingClientRect();}
  const ring=(sz,ms)=>{const g=document.createElement('div');g.className='fx';
    g.style.cssText=`position:fixed;left:${tx-sz/2}px;top:${ty-sz/2}px;width:${sz}px;height:${sz}px;border-radius:50%;border:3px solid ${col};box-shadow:0 0 26px ${col},inset 0 0 18px ${col};pointer-events:none;z-index:84`;
    document.body.appendChild(g);g.animate([{transform:'scale(.3)',opacity:.95},{transform:'scale(1.9)',opacity:0}],{duration:ms,easing:'ease-out'}).onfinish=()=>g.remove();};
  try{
    await Promise.all(b.cards.map((c,k)=>new Promise(res=>setTimeout(()=>{
      const hc=b.mine&&document.querySelector(`#hand [data-id="${c.id}"]`);let r;
      if(hc){r=hc.getBoundingClientRect();hc.style.visibility='hidden';}
      else{const q=fr||{left:tx-40,top:-90,width:60,height:0};r={left:q.left+q.width/2-22,top:q.top+q.height/2-30,width:44};}
      const w=r.width,h=w*400/272,f=document.createElement('div');
      f.className='card fx k-'+key(c);
      f.style.cssText=`position:fixed;left:${r.left}px;top:${r.top}px;width:${w}px;margin:0;z-index:85;pointer-events:none;box-shadow:0 0 0 2px ${col},0 0 20px 6px ${col}`;
      document.body.appendChild(f);
      const dx=tx-(r.left+w/2),dy=ty-(r.top+h/2),sw=(k%2?1:-1)*(28+k*5);
      f.animate([{transform:'translate(0,0) rotate(0deg) scale(1)'},
        {transform:`translate(${dx*.35+sw}px,${dy*.35-70}px) rotate(${sw*1.4}deg) scale(1.18)`,offset:.45},
        {transform:`translate(${dx}px,${dy}px) rotate(${rot(c)}deg) scale(${(tw/w).toFixed(2)})`}],{duration:560,easing:'cubic-bezier(.2,.8,.25,1)',fill:'forwards'})
        .onfinish=()=>{
          shown.push(c);const pile=shown.slice(-4);
          D.innerHTML=pile.map(x=>`<div class="card k-${key(x)}" style="transform:rotate(${rot(x)}deg)"></div>`).join('');
          f.remove();ring(120,520);D.animate([{transform:'scale(1)'},{transform:'scale(1.08)'},{transform:'scale(1)'}],{duration:200});res();};
      sfx('card');
    },k*gap))));
    ring(190,700);await wt(450);
  }finally{document.querySelectorAll('.fx').forEach(e=>e.remove());BURSTING=false;if(ST)render();}
}
function render(){
  const s=ST;if(!s)return;
  if(s.phase==='lobby')return lobby(s);
  if(s.burst&&s.burst.id!==lastBurst){lastBurst=s.burst.id;BURSTING=true;const b=s.burst;setTimeout(()=>runBurst(b),s.cast?1900:100);setTimeout(()=>{if(BURSTING){BURSTING=false;if(ST)render();}},9000);}
  if(s.phase==='between')whenIdle(()=>{if(ST&&ST.phase==='between')result(ST);});else if(PK==='lobby'||PK==='result'||PK==='home')hidePanel();
  $('opps').innerHTML=s.players.slice(1).map((p,k)=>{const i=k+1;
    return `<div class="opp ${s.cur===i&&s.phase==='play'?'active':''} ${p.venom?'venom':''}" style="${p.online?'':'opacity:.45'}"><span class="oname">${p.name}</span>
    <div class="ofan">${'<i class="mini k-back"></i>'.repeat(Math.max(0,Math.min(p.count,6)-(p.leg?1:0)))}${p.leg?'<i class="mini k-legend leg"></i>':''}</div><span class="ocount">${p.count}</span>${p.venom?'<span class="venomtag vb">☠ Veneno</span>':''}</div>`;}).join('');
  const myTurn=s.cur===0&&s.phase==='play';
  const d=$('deck');d.className='pile'+(myTurn&&!s.pending&&!s.drawnId&&!s.playable.length?' pulse':'');
  d.innerHTML=`<div class="card k-back"></div><div class="card k-back"></div><div class="card k-back"></div><span class="dcount">${s.deck}</span>`;
  const L=$('legend');L.className='pile'+(s.legend?'':' empty')+(s.canTake?' pulse':'');
  L.innerHTML=`<div class="card k-legend"></div><div class="card k-legend"></div><span class="dcount">${s.legend}</span>`;
  $('myVenom').hidden=!s.players[0].venom;
  const top=s.discard[s.discard.length-1],isNew=top&&top.id!==lastTop;
  if(!BURSTING)$('discard').innerHTML=s.discard.map((c,i)=>`<div class="card k-${key(c)} ${i===s.discard.length-1&&isNew?'drop':''}" style="transform:rotate(${rot(c)}deg)"></div>`).join('');
  if(top&&isNew){if(lastTop)sfx('play',top);lastTop=top.id;}
  const gv={red:'var(--c-red)',blue:'var(--c-blue)',green:'var(--c-green)',yellow:'var(--c-yellow)'}[s.color]||'#555';
  $('status').innerHTML=`<span class="gem" style="--g:${gv}"></span><span class="gemname">${s.color?COLOR_ES[s.color]:''}</span><span class="dir ${s.dir<0?'ccw':''}">${s.dir>0?'↻':'↺'}</span>`;
  if(!BURSTING)drawHand(s.hand,s,myTurn);
  const pb=$('passBtn');pb.hidden=!(myTurn&&(s.pending||s.drawnId));pb.textContent=s.pending?`Robar ${s.pending}`:'Pasar';
  let mb=$('mirBtn');if(!mb){mb=document.createElement('button');mb.id='mirBtn';mb.className='btn';mb.textContent='Espejo';mb.onclick=()=>pickColor(col=>sock.emit('mirror',{color:col},err));$('bar').insertBefore(mb,$('soulBtn'));}
  mb.hidden=!s.canMirror;
  const sb=$('soulBtn');sb.className='btn';
  if(s.soul>0){sb.classList.add('catch');sb.textContent='¡Atrapar!';}else{sb.textContent='¡Soul!';if(s.soul===0)sb.classList.add('urge');}
  const me=s.players[0],cur=s.players[s.cur];
  $('msg').textContent=s.msg+(myTurn&&!s.msg.includes('Tu turno')?' — Tu turno.':!myTurn&&s.phase==='play'?` — Turno de ${cur.name}.`:'');
  if(s.cast&&s.cast.id!==lastCast){lastCast=s.cast.id;showCast(s.cast,s.flip?1800:2800);}
  if(s.flip&&s.flip.id!==lastFlip){lastFlip=s.flip.id;const f=s.flip;setTimeout(()=>runFlip(f),s.cast?1900:0);}
  if(s.toast&&s.toast.id!==lastToast){lastToast=s.toast.id;toast(s.toast.text);}
}

function tryPlay(c,b){
  const id=c.id;
  if(c.c==='mirror'){$('msg').textContent='El Caballero del Espejo solo responde cuando te lanzan un +2, un +4 o el Veneno.';return;}
  if(!ST.playable.includes(id)){b.classList.remove('shake');void b.offsetWidth;b.classList.add('shake');sfx('deny');return;}
  if(c.v==='wheel')pickColor(col=>pickNum(num=>sock.emit('play',{id,color:col,num},err)));
  else if(c.c==='wild')pickColor(col=>sock.emit('play',{id,color:col},err));else sock.emit('play',{id},err);
}
$('hand').addEventListener('click',e=>{
  if(NC||!ST)return;const b=e.target.closest('.card');if(!b)return;
  const c=ST.hand.find(x=>x.id===+b.dataset.id);if(c)tryPlay(c,b);
});
$('legend').addEventListener('click',()=>{if(ST&&ST.canTake)sock.emit('legend',{},err);else $('msg').textContent=ST&&ST.legend?'Pila legendaria: canta ¡Soul! con una sola carta y toca aquí para tomar una.':'Ya no quedan cartas legendarias.';});
$('deck').addEventListener('click',()=>sock.emit('draw',{},err));
$('passBtn').addEventListener('click',()=>sock.emit(ST.pending?'take':'pass',{},err));
$('soulBtn').addEventListener('click',()=>sock.emit('soul',{},err));
$('menuBtn').addEventListener('click',()=>{
  if(!ST||ST.phase==='lobby'||!$('overlay').hidden)return;
  showPanel(`<h2>Sala ${ST.code}</h2><table class="score"><tr><th>Jugador</th><th>Cartas</th><th>Puntos</th></tr>${ST.players.map(p=>`<tr><td>${p.name}${p.online?'':' (sin conexión)'}</td><td>${p.count}</td><td>${p.score}</td></tr>`).join('')}</table>
  <div class="label">Legendarias</div><ol class="rules"><li><b>Espejo.</b> Devuelve un +2, +4 o veneno a quien lo lanzó.</li><li><b>Veneno.</b> El siguiente roba 2 cada turno mientras el color no cambie.</li><li><b>Ráfaga.</b> Tiras todas tus cartas del color elegido y pierdes un turno.</li><li><b>Rey Gato.</b> Si otro gana, le da 1 carta extra y sigue la partida.</li><li><b>Ruleta.</b> Apuestas color y número a una carta del mazo.</li></ol><div class="label">Sonido</div>${SOUNDROW}<div class="row"><button class="btn" id="rs">Continuar</button><button class="btn alt" id="lv">Salir</button></div>`,'menu');
  bindSound();$('rs').onclick=hidePanel;$('lv').onclick=leave;
});
sock.on('state',s=>{ST=s;render();});
sock.on('connect',()=>{if(ME)sock.emit('rejoin',ME,r=>{if(r.error){ME=null;sessionStorage.removeItem('soul-me');home(r.error);}});else home();});
$('musicBtn').classList.toggle('off',!AU.musicOn);
window.addEventListener('resize',()=>{if(ST&&ST.phase==='play')render();});

/* ===== Efectos: volteo de la Ruleta, arrastrar y soltar, ver efecto con pulsación larga ===== */
async function runFlip(f){
  const el=$('flip'),wt=ms=>new Promise(r=>setTimeout(r,ms));el.hidden=false;
  try{for(let k=0;k<f.list.length;k++){
    const x=f.list[k],last=k===f.list.length-1;
    el.innerHTML=`<p class="fbet">${f.by} apuesta al <b>${COLOR_ES[f.color].toLowerCase()}</b> y al <b>${f.num}</b></p><div class="fw"><div class="fc"><div class="card k-back"></div><div class="card k-${key(x)}"></div></div></div><p class="fres">&nbsp;</p>`;
    await wt(k?500:950);el.querySelector('.fc').classList.add('go');sfx('card');await wt(1000);
    const r=el.querySelector('.fres');
    if(!last){r.className='fres bad';r.textContent='Comodín: se devuelve';await wt(1100);continue;}
    r.className='fres '+(f.res==='miss'?'bad':'ok');
    r.textContent=f.res==='both'?'¡Color y número!':f.res==='color'?'¡Color!':f.res==='num'?'¡Número!':`¡Fallo! +${f.nf}`;await wt(1500);
  }}finally{el.hidden=true;}
}
let DR=null;
const dropOK=y=>y<$('handWrap').getBoundingClientRect().top-12;
function endDrag(d){if(d.g)d.g.remove();d.b.classList.remove('lifted');document.body.classList.remove('dragging');$('discard').classList.remove('over');}
$('hand').addEventListener('pointerdown',e=>{
  if(e.button>0||!ST)return;const b=e.target.closest('.card');if(!b||!ST.playable.includes(+b.dataset.id))return;
  DR={b,card:ST.hand.find(c=>c.id===+b.dataset.id),id:e.pointerId,sx:e.clientX,sy:e.clientY,on:false,g:null,w:b.getBoundingClientRect().width};
});
window.addEventListener('pointermove',e=>{
  if(!DR||e.pointerId!==DR.id)return;
  const dx=e.clientX-DR.sx,dy=e.clientY-DR.sy;
  if(!DR.on){
    if(Math.hypot(dx,dy)<12)return;
    const g=document.createElement('div');g.className='card ghost k-'+key(DR.card);g.style.width=DR.w+'px';
    document.body.appendChild(g);DR.g=g;DR.on=true;DR.b.classList.add('lifted');document.body.classList.add('dragging');
  }
  DR.g.style.left=(e.clientX-DR.w/2)+'px';DR.g.style.top=(e.clientY-DR.w/.68*.62)+'px';
  DR.g.style.setProperty('--rot',Math.max(-14,Math.min(14,dx/14))+'deg');
  $('discard').classList.toggle('over',dropOK(e.clientY));
});
window.addEventListener('pointerup',e=>{
  if(!DR||e.pointerId!==DR.id)return;const d=DR;DR=null;
  if(!d.on)return;
  endDrag(d);NC=true;setTimeout(()=>{NC=false;},80);
  if(dropOK(e.clientY))tryPlay(d.card,d.b);else sfx('deny');
});
window.addEventListener('pointercancel',e=>{if(DR&&e.pointerId===DR.id){const d=DR;DR=null;if(d.on)endDrag(d);}});

const EFX={
  skip:'El siguiente jugador pierde el turno.',reverse:'Cambia el sentido. Con dos jugadores funciona como Salto.',draw2:'El siguiente roba 2 y pierde el turno.',
  wild:'Se juega en cualquier momento y eliges el color.',wild4:'Eliges color y el siguiente roba 4. Quien tenga otro +4 o un +2 puede sumarlo y pasar el combo.',
  wheel:'Comodín. Eliges color y número y se revela una carta. Solo color o solo número: te quedas únicamente con esa carta. Color y número: descartas todo y el siguiente roba tantas como tenga. Si fallas, robas el número de la carta (especiales: 2).',
  cat:'Comodín. Si otro jugador gana mientras la tienes, le da una carta extra y el juego continúa.',burst:'Eliges color y tiras todas tus cartas de ese color, pero pierdes tu siguiente turno.',
  poison:'Eliges color. El siguiente jugador roba 2 al empezar cada turno hasta que el color cambie.',mirror:'Úsalo cuando te lancen un +2, un +4 o el Veneno: el efecto vuelve contra quien lo lanzó.'};
let LP=null,PKT=0;
function peekHide(){const was=!$('peek').hidden||(LP&&LP.on);if(LP)clearTimeout(LP.t);LP=null;clearTimeout(PKT);$('peek').hidden=true;if(was){NC=true;setTimeout(()=>{NC=false;},120);}}
$('hand').addEventListener('contextmenu',e=>e.preventDefault());
$('hand').addEventListener('pointerdown',e=>{
  if(e.button>0||!ST)return;const b=e.target.closest('.card');if(!b)return;
  const card=ST.hand.find(c=>c.id===+b.dataset.id);if(!card||!EFX[card.v])return;
  peekHide();const lp=LP={id:e.pointerId,x:e.clientX,y:e.clientY,on:false,t:0};
  lp.t=setTimeout(()=>{if(LP!==lp||(DR&&DR.on))return;lp.on=true;DR=null;
    $('peek').innerHTML=`<div class="card k-${key(card)}"></div><h3>${label(card)}</h3><p>${EFX[card.v]}</p>`;$('peek').hidden=false;clearTimeout(PKT);PKT=setTimeout(peekHide,10000);},420);
});
window.addEventListener('pointermove',e=>{if(LP&&e.pointerId===LP.id&&!LP.on&&Math.hypot(e.clientX-LP.x,e.clientY-LP.y)>10){clearTimeout(LP.t);LP=null;}});
['pointerup','pointercancel','touchend','touchcancel','mouseup','dragend','blur','scroll'].forEach(ev=>window.addEventListener(ev,()=>{if(LP||!$('peek').hidden)peekHide();},true));
