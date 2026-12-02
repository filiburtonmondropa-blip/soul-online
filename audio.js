const $=id=>document.getElementById(id);
const AU={ctx:null,master:null,mus:null,fx:null,rev:null,nb:null,musicOn:true,sfxOn:true,loop:0,step:0,next:0,timer:null};
try{const sv=JSON.parse(localStorage.getItem('soul-audio')||'{}');if(sv.m===false)AU.musicOn=false;if(sv.s===false)AU.sfxOn=false;}catch(e){}
const saveAudio=()=>{try{localStorage.setItem('soul-audio',JSON.stringify({m:AU.musicOn,s:AU.sfxOn}));}catch(e){}};
const midiF=m=>440*Math.pow(2,(m-69)/12);
const DORIAN=[0,2,3,5,7,9,10];
const degSemi=d=>{const o=Math.floor(d/7),i=((d%7)+7)%7;return o*12+DORIAN[i];};
const EIGHTH=0.25; // compás de 6/8, ~80 pulsos por minuto
const PH={A:[[4,2],[5,1],[6,2],[5,1],[4,2],[2,1],[3,2],[1,1]],B:[[2,2],[4,1],[5,2],[4,1],[3,2],[2,1],[1,2],[0,1]],
  C:[[4,1],[5,1],[6,1],[7,2],[6,1],[5,2],[4,1],[5,1],[4,2]],D:[[5,2],[4,1],[2,2],[3,1],[1,2],[0,4]]};
const FORM='ABACBACD'.split(''),ROOTS=[50,48,50,43,48,50,45,50];
const MEL=[];FORM.forEach((k,p)=>{let pos=p*12;PH[k].forEach(([deg,d])=>{MEL[pos]={deg,d};pos+=d;});});

function audioInit(){
  if(AU.ctx){if(AU.ctx.state==='suspended')AU.ctx.resume();return;}
  const C=window.AudioContext||window.webkitAudioContext;if(!C)return;
  let c;try{c=AU.ctx=new C({latencyHint:'playback'});}catch(e){c=AU.ctx=new C();}
  AU.master=c.createGain();AU.master.gain.value=.8;
  const lim=c.createDynamicsCompressor();lim.threshold.value=-14;lim.knee.value=10;lim.ratio.value=8;lim.attack.value=.003;lim.release.value=.25;
  AU.master.connect(lim);lim.connect(c.destination);
  const len=Math.floor(c.sampleRate*1.6),ir=c.createBuffer(2,len,c.sampleRate);
  for(let ch=0;ch<2;ch++){const d=ir.getChannelData(ch);for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/len,2.6);}
  AU.rev=c.createConvolver();AU.rev.buffer=ir;const rg=c.createGain();rg.gain.value=.5;AU.rev.connect(rg);rg.connect(AU.master);
  AU.mus=c.createGain();AU.mus.gain.value=AU.musicOn?.26:0;AU.mus.connect(AU.master);
  const ms=c.createGain();ms.gain.value=.7;AU.mus.connect(ms);ms.connect(AU.rev);
  AU.fx=c.createGain();AU.fx.gain.value=AU.sfxOn?.9:0;AU.fx.connect(AU.master);
  const fs=c.createGain();fs.gain.value=.35;AU.fx.connect(fs);fs.connect(AU.rev);
  const nl=c.sampleRate*2,nb=c.createBuffer(1,nl,c.sampleRate),nd=nb.getChannelData(0);
  for(let i=0;i<nl;i++)nd[i]=Math.random()*2-1;AU.nb=nb;
  // bordón de gaita: re grave + la + re
  const lp=c.createBiquadFilter();lp.type='lowpass';lp.frequency.value=420;
  const dg=c.createGain();dg.gain.value=.13;lp.connect(dg);dg.connect(AU.mus);
  [[73.42,.5],[110,.35],[146.83,.18]].forEach(([f,v])=>{const o=c.createOscillator();o.type='sawtooth';o.frequency.value=f;o.detune.value=(Math.random()-.5)*8;const g=c.createGain();g.gain.value=v;o.connect(g);g.connect(lp);o.start();});
  AU.next=c.currentTime+.3;AU.timer=setInterval(musicTick,80);
}
function setMusic(on){AU.musicOn=on;saveAudio();if(AU.ctx)AU.mus.gain.setTargetAtTime(on?.26:0,AU.ctx.currentTime,.15);$('musicBtn').classList.toggle('off',!on);$('musicBtn').setAttribute('aria-pressed',String(on));}
function setSfx(on){AU.sfxOn=on;saveAudio();if(AU.ctx)AU.fx.gain.setTargetAtTime(on?.9:0,AU.ctx.currentTime,.05);}

/* instrumentos */
function tone(o){
  const c=AU.ctx,t=o.t??c.currentTime,osc=c.createOscillator();
  osc.type=o.type||'sine';osc.frequency.setValueAtTime(o.f,t);
  if(o.to)osc.frequency.exponentialRampToValueAtTime(o.to,t+o.dur);
  const g=c.createGain(),a=o.a??.006;
  g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(o.v||.3,t+a);
  if(o.hold)g.gain.setValueAtTime(o.v||.3,t+o.dur*o.hold);
  g.gain.exponentialRampToValueAtTime(.0001,t+o.dur);
  let n=osc;
  if(o.lp){const f=c.createBiquadFilter();f.type='lowpass';f.frequency.value=o.lp;osc.connect(f);n=f;}
  n.connect(g);g.connect(o.out||AU.fx);osc.start(t);osc.stop(t+o.dur+.05);
}
function hit(o){
  const c=AU.ctx,t=o.t??c.currentTime,s=c.createBufferSource();s.buffer=AU.nb;
  const f=c.createBiquadFilter();f.type=o.ft||'bandpass';f.frequency.value=o.f||1500;f.Q.value=o.q||1;
  const g=c.createGain();g.gain.setValueAtTime(o.v||.3,t);g.gain.exponentialRampToValueAtTime(.0001,t+o.dur);
  s.connect(f);f.connect(g);g.connect(o.out||AU.fx);s.start(t,Math.random()*(2-o.dur-.05));s.stop(t+o.dur+.02);
}
function bell(f,t,v,out){
  [[1,1,1.6],[2.01,.5,1.1],[2.76,.32,.8],[5.4,.14,.4]].forEach(([r,a,d])=>tone({f:f*r,dur:d,v:v*a,t,out,a:.004}));
}
function pluck(f,t,dur,v,out){
  const c=AU.ctx;out=out||AU.mus;
  const g=c.createGain();g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(v,t+.005);g.gain.exponentialRampToValueAtTime(.0001,t+dur);
  const fl=c.createBiquadFilter();fl.type='lowpass';fl.frequency.setValueAtTime(3200,t);fl.frequency.exponentialRampToValueAtTime(700,t+dur*.7);
  const o1=c.createOscillator();o1.type='triangle';o1.frequency.value=f;
  const o2=c.createOscillator();o2.type='sawtooth';o2.frequency.value=f*2.003;const g2=c.createGain();g2.gain.value=.25;
  o1.connect(fl);o2.connect(g2);g2.connect(fl);fl.connect(g);g.connect(out);
  o1.start(t);o2.start(t);o1.stop(t+dur+.05);o2.stop(t+dur+.05);
}
function flute(f,t,dur,v,out){
  const c=AU.ctx;out=out||AU.mus;
  const g=c.createGain();g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(v,t+.07);
  g.gain.setValueAtTime(v*.85,t+Math.max(.08,dur-.08));g.gain.linearRampToValueAtTime(.0001,t+dur+.06);
  const o=c.createOscillator();o.type='sine';o.frequency.value=f;
  const o2=c.createOscillator();o2.type='triangle';o2.frequency.value=f*2;const g2=c.createGain();g2.gain.value=.12;
  const lfo=c.createOscillator();lfo.frequency.value=5.2;const lg=c.createGain();lg.gain.value=9;
  lfo.connect(lg);lg.connect(o.detune);lg.connect(o2.detune);
  o.connect(g);o2.connect(g2);g2.connect(g);g.connect(out);
  [o,o2,lfo].forEach(n=>{n.start(t);n.stop(t+dur+.12);});
  hit({f:f*2,q:5,dur:Math.min(dur,.25),v:.05*v/.5,t,out});
}
function drum(t,main){
  if(main)tone({f:140,to:62,dur:.22,v:.55,t,out:AU.mus});
  else hit({f:1100,q:1.2,dur:.07,v:.1,t,out:AU.mus});
}

/* música: estampie en modo dórico, laúd y flauta alternándose sobre un bordón */
function musicTick(){
  const c=AU.ctx;if(!c||c.state!=='running')return;
  if(!AU.musicOn){AU.next=c.currentTime+.2;return;}
  musicSync();
  while(AU.next<c.currentTime+1.2){
    musicStep(AU.step,AU.next);AU.next+=EIGHTH;AU.step++;
    if(AU.step>=96){AU.step=0;AU.loop++;}
  }
}
// Si la página se trabó (o estuvo en segundo plano) y el reloj se adelantó, salta las notas perdidas en vez de tocarlas todas juntas
function musicSync(){
  const c=AU.ctx;if(AU.next>=c.currentTime-.05)return;
  const miss=Math.ceil((c.currentTime+.15-AU.next)/EIGHTH);
  AU.next+=miss*EIGHTH;AU.step+=miss;
  while(AU.step>=96){AU.step-=96;AU.loop++;}
}
document.addEventListener('visibilitychange',()=>{
  const c=AU.ctx;if(!c)return;
  if(document.hidden){if(c.state==='running')c.suspend().catch(()=>{});}
  else{c.resume().then(()=>{AU.next=c.currentTime+.2;}).catch(()=>{});}
});
function musicStep(s,t){
  const e=s%6,root=ROOTS[Math.floor(s/12)],odd=AU.loop%2===1,m=MEL[s];
  if(m){const f=midiF(62+degSemi(m.deg)),d=m.d*EIGHTH;if(odd)flute(f,t,d*.95,.5);else pluck(f,t,Math.max(d*1.5,.5),.55);}
  if(e===0||e===3){pluck(midiF(root+(e===3?7:0)),t,EIGHTH*3,.4);drum(t,true);}
  if(e===2||e===5)drum(t,false);
  if(odd&&e%3===1)pluck(midiF(root+12+(e===1?0:7)),t,.5,.18);
}

/* efectos */
const sfxOK=()=>AU.ctx&&AU.sfxOn&&AU.ctx.state==='running';
const SFX={
  tick(){if(sfxOK())tone({f:880,dur:.04,v:.07});},
  card(){if(!sfxOK())return;hit({f:2200,q:.8,dur:.07,v:.5});tone({f:190,to:80,dur:.12,v:.35});},
  draw(n){if(!sfxOK())return;const t=AU.ctx.currentTime;for(let i=0;i<Math.min(n,8);i++)hit({f:3400,q:.7,dur:.055,v:.22,t:t+i*.1,ft:'highpass'});},
  deal(){this.draw(8);},
  deny(){if(sfxOK())tone({f:150,dur:.13,v:.12,type:'square',lp:600});},
  pick(){if(sfxOK())bell(880,AU.ctx.currentTime,.14);},
  buzz(){if(!sfxOK())return;const t=AU.ctx.currentTime;tone({f:110,dur:.28,v:.22,type:'square',lp:500,t});tone({f:104,dur:.28,v:.22,type:'square',lp:500,t:t+.3});},
  soul(){
    if(!sfxOK())return;const t=AU.ctx.currentTime;
    [[392,0,.16],[523,.14,.16],[659,.28,.55]].forEach(([f,d,l])=>tone({f,dur:l,v:.2,type:'sawtooth',lp:1700,t:t+d,a:.02,hold:.7}));
    bell(1318,t+.28,.16);
  },
  win(){if(!sfxOK())return;const t=AU.ctx.currentTime;[293.66,369.99,440,587.33,739.99].forEach((f,i)=>pluck(f,t+i*.11,.9,.45,AU.fx));bell(1174.7,t+.6,.18);},
  lose(){if(!sfxOK())return;const t=AU.ctx.currentTime;[330,294,247,196].forEach((f,i)=>pluck(f,t+i*.2,.8,.4,AU.fx));},
  mirror(){ // cristal que se quiebra y campanas que bajan
    if(!sfxOK())return;const t=AU.ctx.currentTime;
    tone({f:400,to:2000,dur:.3,v:.16,type:'sine',t});
    hit({f:5000,ft:'highpass',q:.6,dur:.35,v:.3,t:t+.28});
    [1568,1175,988,784,587].forEach((f,i)=>bell(f,t+.28+i*.09,.17));
    tone({f:110,to:55,dur:.5,v:.45,t:t+.28});
  },
  cat(){if(!sfxOK())return;const t=AU.ctx.currentTime;tone({f:520,to:900,dur:.22,v:.22,type:'triangle',t});tone({f:900,to:480,dur:.35,v:.22,type:'triangle',t:t+.2});bell(1047,t+.6,.14);},
  legend(){if(!sfxOK())return;const t=AU.ctx.currentTime;[523,659,784,1047,1319,1568].forEach((f,i)=>bell(f,t+i*.09,.15));tone({f:130,to:260,dur:.6,v:.25,type:'sawtooth',lp:600,t});},
  play(card){
    if(!sfxOK())return;
    this.card();
    const t=AU.ctx.currentTime+.06;
    switch(card.v){
      case 'skip': // prohibido: dos notas descendentes y un golpe seco
        tone({f:520,to:260,dur:.22,v:.18,type:'square',lp:1800,t});
        tone({f:390,to:195,dur:.26,v:.18,type:'square',lp:1800,t:t+.13});
        tone({f:90,to:50,dur:.3,v:.4,t:t+.13});break;
      case 'reverse': // barrido de ida y vuelta
        tone({f:300,to:900,dur:.26,v:.22,type:'triangle',t});
        tone({f:900,to:300,dur:.26,v:.22,type:'triangle',t:t+.26});
        bell(1175,t+.5,.12);break;
      case 'draw2': // dos campanadas y un tambor
        bell(659,t,.22);bell(880,t+.13,.22);tone({f:110,to:65,dur:.3,v:.5,t});break;
      case 'wheel': // ruleta que gira
        for(let i=0;i<14;i++)hit({f:2600-i*60,ft:'highpass',q:.8,dur:.03,v:.13,t:t+i*(.045+i*.012)});
        bell(880,t+.95,.14);break;
      case 'cat':this.cat();break;
      case 'wild': // arpegio mágico
        [587,740,880,1175,1480].forEach((f,i)=>bell(f,t+i*.07,.16));
        hit({f:6000,ft:'highpass',q:.5,dur:.5,v:.06,t:t+.1});break;
      case 'burst': // estallido arcoíris
        [392,523,659,784,988,1319].forEach((f,i)=>bell(f,t+i*.06,.15));
        hit({f:5000,ft:'highpass',q:.5,dur:.6,v:.14,t});
        tone({f:200,to:900,dur:.4,v:.2,type:'triangle',t});break;
      case 'poison': // burbujeo y siseo venenoso
        [180,230,200,270,240,320].forEach((f,i)=>tone({f,to:f*1.8,dur:.14,v:.2,t:t+i*.08}));
        hit({f:4200,ft:'highpass',q:.6,dur:.7,v:.14,t:t+.1});
        tone({f:98,to:62,dur:.7,v:.3,type:'sawtooth',lp:380,t});
        bell(415,t+.35,.14);break;
      case 'wild4': // golpe oscuro con tritono grave
        tone({f:73.4,dur:1.2,v:.38,type:'sawtooth',lp:420,t,hold:.6});
        tone({f:103.8,dur:1.2,v:.3,type:'sawtooth',lp:420,t,hold:.6});
        hit({f:260,ft:'lowpass',q:.7,dur:.9,v:.5,t});
        tone({f:90,to:40,dur:.45,v:.6,t});
        bell(311,t+.05,.22);bell(233,t+.22,.22);bell(156,t+.4,.2);break;
    }
  }
};
document.addEventListener('pointerdown',audioInit,true);
document.addEventListener('keydown',audioInit,true);
document.addEventListener('visibilitychange',()=>{const c=AU.ctx;if(!c)return;if(document.hidden)c.suspend();else c.resume();});
document.addEventListener('click',e=>{if(e.target.closest('.btn,.seg button,#menuBtn,#musicBtn'))SFX.tick();});
const SOUNDROW='<div class="seg"><button id="tMus" aria-pressed="true">♪ Música</button><button id="tFx" aria-pressed="true">Efectos</button></div>';
function bindSound(){
  const m=$('tMus'),f=$('tFx');if(!m||!f)return;
  m.setAttribute('aria-pressed',String(AU.musicOn));f.setAttribute('aria-pressed',String(AU.sfxOn));
  m.onclick=()=>{setMusic(!AU.musicOn);m.setAttribute('aria-pressed',String(AU.musicOn));};
  f.onclick=()=>{setSfx(!AU.sfxOn);f.setAttribute('aria-pressed',String(AU.sfxOn));};
}
$('musicBtn').addEventListener('click',()=>setMusic(!AU.musicOn));

