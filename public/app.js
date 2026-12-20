/* Хана — интерфейс урока: аватар, голос, микрофон, мини-игра, связь с ядром HanaCore */
{
/* ===== НАСТРОЙКИ ГОЛОСА — подкручивайте на слух ===== */
const VOICE={
  browser:{                                // запасной голос браузера (Web Speech)
    rate:0.9,                              // 1 = стандарт; меньше — спокойнее
    pitch:1.12,                            // 1 = стандарт; выше — светлее (выше 1.25 начинает пищать)
    volume:1,
    lang:'ru-RU',
    prefer:['Milena','Katya','Svetlana','Dariya','Alena','Natural','Neural','Online','Google русский'], // по порядку приоритета
    avoid:['Yuri','Pavel','Dmitry','Maxim','Male']
  },
  pauseMs:260,                             // пауза между фразами у голоса браузера
  word:{language:'en',rate:0.85,           // озвучка отдельного английского слова в игре (чистое произношение)
    prefer:['Samantha','Karen','Moira','Tessa','Aria','Jenny','Zira','Google US English']}
};
/* ==================================================== */

const $=id=>document.getElementById(id);
const FALLBACK_PROMPT='Ты — Хана, весёлая старшая сестра, которая учит детей 6–11 лет английскому. Короткие фразы, много похвалы, мягкое исправление ошибок, безопасность ребёнка превыше всего.';
let SP=FALLBACK_PROMPT;
const promptReady=fetch('hana-system-prompt.md',{cache:'no-cache'})
  .then(r=>{if(!r.ok)throw new Error('prompt');return r.text()})
  .then(x=>{SP=(x&&x.trim())||FALLBACK_PROMPT})
  .catch(()=>{SP=FALLBACK_PROMPT});
const ADD=`

## Режим голосового приложения
Ты разговариваешь в приложении: твой ответ показывается крупным текстом под аватаркой и сразу читается вслух. Пиши 1–2 короткие строки (максимум 3), одно задание за раз, главное английское слово выделяй **жирным**. Ремарки в *звёздочках* и [квадратных скобках] не озвучиваются, эмодзи тоже, поэтому не прячь в них смысл. Реплики ребёнка приходят из распознавания речи, которое часто ошибается: если похоже, что ребёнок старался сказать нужное слово, хвали. Если текст непонятный или пустой, весело попроси повторить. Если ребёнок нажал «Подсказка», дай короткую подсказку по-русски к текущему заданию (первый звук, слог или выбор из двух), не называя ответ целиком. Отвечай только репликой Ханы.`;
/* Все запросы к Claude идут через серверную функцию: ключ API есть только на сервере. */
const API_URL='/.netlify/functions/chat';
const API_TIMEOUT_MS=30000;
const store={get(k,d){try{const v=localStorage.getItem('hana.'+k);return v==null?d:JSON.parse(v)}catch(e){return d}},
  set(k,v){try{localStorage.setItem('hana.'+k,JSON.stringify(v))}catch(e){}},del(k){try{localStorage.removeItem('hana.'+k)}catch(e){}}};
const settings={sttLang:store.get('sttLang','en-US')};
let dict=null; // распознавание речи (null — браузер не умеет)
let ctrl=null,listening=false,started=false,lastHana='';

const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=s=>esc(s).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/\*([^*\n]+)\*/g,'<i>$1</i>').replace(/\[([^\]\n]+)\]/g,'<i>$1</i>');
const clean=s=>s.replace(/\*\*(.+?)\*\*/g,'$1').replace(/\*[^*\n]+\*/g,' ').replace(/\[[^\]\n]+\]/g,' ').replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu,'').replace(/\s*\n+\s*/g,'. ').replace(/([.!?…])\s*\./g,'$1').replace(/[ \t]+/g,' ').replace(/^[.\s]+/,'').trim();
const status=t=>{$('status').textContent=t};

/* ---- аватар: состояния idle / listening / speaking / happy ---- */
const avatar=(root=>{
  let mode='idle',speaking=false,flap=0,happyT=0,safety=0,open=false;
  const setOpen=v=>{open=v;root.classList.toggle('mouth-open',v)};
  const render=()=>{root.dataset.state=speaking?'speaking':mode};
  const stopFlap=()=>{clearTimeout(flap);flap=0;setOpen(false)};
  const tick=()=>{setOpen(!open);flap=setTimeout(tick,180+Math.random()*40)};
  function setSpeaking(v,est){
    clearTimeout(safety);safety=0;
    if(v){if(!speaking){speaking=true;stopFlap();tick()}if(est)safety=setTimeout(()=>setSpeaking(false),est)}
    else{speaking=false;stopFlap()}
    render();
  }
  function setListening(v){mode=v?'listening':'idle';if(v)setSpeaking(false);render()}
  function happy(ms=1600){clearTimeout(happyT);root.classList.remove('happy');void root.offsetWidth;root.classList.add('happy');happyT=setTimeout(()=>root.classList.remove('happy'),ms)}
  function destroy(){clearTimeout(flap);clearTimeout(happyT);clearTimeout(safety);flap=happyT=safety=0;speaking=false;setOpen(false);root.classList.remove('happy');mode='idle';render()}
  const imgs=[$('imgIdle'),$('imgTalk')];let ok=0;
  imgs.forEach(i=>{const done=()=>{if(++ok===2)root.classList.remove('noimg')};if(i.complete&&i.naturalWidth)done();else{i.addEventListener('load',done,{once:true});i.addEventListener('error',()=>root.classList.add('noimg'),{once:true})}});
  addEventListener('pagehide',destroy);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)setSpeaking(false)});
  return{setSpeaking,setListening,happy,destroy};
})($('ava'));
let lastEst=0;
const estimate=s=>Math.min(30000,s.length*95/VOICE.browser.rate+2500);
function setTalk(on,est){avatar.setSpeaking(on,on?(est||lastEst):0)}
const HAPPY=/дэбак|ура|вау|10 из 10|идеальн|правильн|молодец|получилось|супер|super|great|good job|well done|yes!/i;

/* ---- история: без дубля текущей реплики из облака ---- */
const busy=()=>!!ctrl&&ctrl.busy;
function renderLog(){
  const el=$('log');const h=ctrl?ctrl.state.history:[];
  let cut=-1;for(let i=h.length-1;i>=0;i--)if(h[i].role==='hana'){cut=i;break}
  const items=h.filter((m,i)=>i!==cut);
  el.innerHTML=items.length?items.map(m=>`<div class="m ${m.role==='hana'?'h':'k'}">${fmt(m.text)}</div>`).join(''):'<p class="empty">Пока пусто</p>';
  el.scrollTop=el.scrollHeight;
}
function renderStars(){const n=ctrl?ctrl.state.stars:0;$('stars').hidden=!n;$('starsN').textContent=n}
function setBubble(t){$('bubble').innerHTML=fmt(t)}
function setMic(){
  const m=$('mic');
  const md=ctrl?ctrl.state.mode:'';
  const cardGame=md==='animal_intro'||md==='animal_match';
  m.disabled=!started||busy()||!dict||cardGame;
  $('zooBtn').disabled=!started||busy()||listening||cardGame;
  const sd=ctrl&&ctrl.state.side;
  $('resumeBtn').hidden=!(md==='side_quest'&&sd&&sd.kind!=='support'&&/^(animal|game)_/.test(sd.resumeMode));
  m.classList.toggle('on',listening);
  m.setAttribute('aria-label',listening?'Закончить и отправить':'Говорить');
  $('againBtn').disabled=!lastHana||listening;
  $('hintBtn').disabled=!started||busy()||listening;
}
function idleStatus(){
  const md=ctrl?ctrl.state.mode:'';
  if(md==='animal_intro'){status('Послушай зверят и жми «Сматчим!»');return}
  if(md==='animal_match'){status('Нажми слово, а потом его зверя');return}
  if(!dict){status(window.isSecureContext?'В этом браузере нет распознавания речи. Ответ можно напечатать в «Истории». Лучше всего работают Chrome и Safari.':'Микрофон работает только на сайте с https://');return}
  status('Нажми на микрофон и скажи ответ');
}

/* ---- озвучка ---- */
let bVoice=null;
function pickVoice(){
  if(bVoice||!('speechSynthesis' in window))return;
  const all=speechSynthesis.getVoices();if(!all.length)return;
  const vs=all.filter(v=>/^ru/i.test(v.lang));
  const bad=v=>VOICE.browser.avoid.some(a=>v.name.includes(a));
  const score=v=>{const i=VOICE.browser.prefer.findIndex(p=>v.name.includes(p));return(i<0?99:i)+(bad(v)?200:0)+(v.localService?0:50)};
  bVoice=vs.sort((a,b)=>score(a)-score(b))[0]||all.find(v=>v.default)||all[0];
  showVoice();
}
const voicesReady=new Promise(res=>{
  if(!('speechSynthesis' in window)){res();return}
  pickVoice();if(bVoice){res();return}
  const done=()=>{pickVoice();res()};
  speechSynthesis.addEventListener?.('voiceschanged',done,{once:true});
  setTimeout(done,2000);
});
function showVoice(){
  const el=$('voiceInfo');if(!el)return;
  el.textContent=`Голос: ${bVoice?bVoice.name:'по умолчанию в браузере'}`;
}
async function browserSpeak(text){
  await voicesReady;
  return new Promise(res=>{
    if(!('speechSynthesis' in window)){res();return}
    speechSynthesis.cancel();
    const parts=text.split(/(?<=[.!?…])\s+/).filter(Boolean);
    let i=0,gap=0;const B=VOICE.browser;
    setTalk(true,estimate(text));
    const next=()=>{
      if(i>=parts.length){setTalk(false);res();return}
      const u=new SpeechSynthesisUtterance(parts[i++]);
      if(bVoice)u.voice=bVoice;u.lang=B.lang;u.rate=B.rate;u.pitch=B.pitch;u.volume=B.volume;
      u.onend=()=>{gap=setTimeout(next,VOICE.pauseMs)};
      u.onerror=()=>{clearTimeout(gap);setTalk(false);res()};
      speechSynthesis.speak(u);
    };
    next();
  });
}
let speakSeq=0;
async function speak(text){
  if(!('speechSynthesis' in window))return;
  const c=clean(text);if(!c)return;
  lastEst=estimate(c);
  ++speakSeq;
  await browserSpeak(c);
}
let enVoice=null;
function pickEnVoice(){
  if(enVoice||!('speechSynthesis' in window))return enVoice;
  const vs=speechSynthesis.getVoices().filter(v=>/^en/i.test(v.lang));
  const P=VOICE.word.prefer;const sc=v=>{const i=P.findIndex(p=>v.name.includes(p));return(i<0?99:i)+(v.localService?0:50)};
  enVoice=vs.sort((a,b)=>sc(a)-sc(b))[0]||null;return enVoice;
}
/** Отдельное английское слово в игре — английским голосом браузера, для чистого произношения */
async function speakWord(en){
  stopSpeaking();const my=++speakSeq;
  await voicesReady;
  if(!('speechSynthesis' in window))return;
  const u=new SpeechSynthesisUtterance(en);const v=pickEnVoice();
  if(v)u.voice=v;u.lang='en-US';u.rate=VOICE.word.rate;u.pitch=VOICE.browser.pitch;
  setTalk(true,1500);u.onend=u.onerror=()=>{if(my===speakSeq)setTalk(false)};
  speechSynthesis.speak(u);
}
function stopSpeaking(){try{speechSynthesis.cancel()}catch(e){}setTalk(false)}

/* ---- мини-игра «Сматчим!»: интерфейс ---- */
const zooTimers=new Set();
const later=(fn,ms)=>{const id=setTimeout(()=>{zooTimers.delete(id);fn()},ms);zooTimers.add(id);return id};
function clearZooTimers(){zooTimers.forEach(clearTimeout);zooTimers.clear();fx={pop:[],shake:[]}}
let fx={pop:[],shake:[]};
let zooWasOn=false;
const Z=()=>HanaCore;
function zooWord(id){const a=ctrl.state.animal;return Z().wordById(a.setId,id)}
function renderZoo(){
  const el=$('zoo');const s=ctrl?ctrl.state:null;
  const a=s&&s.animal;
  const doneView=s&&s.mode==='celebration'&&s.lastAnimal&&s.lastAnimal.type==='done';
  const on=!!a&&(s.mode==='animal_intro'||s.mode==='animal_match'||doneView);
  $('stage').classList.toggle('gaming',on);
  if(!on){el.hidden=true;el.innerHTML='';if(zooWasOn){clearZooTimers();zooWasOn=false}return}
  zooWasOn=true;el.hidden=false;
  if(s.mode==='animal_intro'){
    const w=zooWord(a.words[a.introIndex]);const last=a.introIndex>=a.words.length-1;
    el.innerHTML=`<div class="zcard"><div class="zpic" aria-hidden="true">${esc(w.pic)}</div><div class="zen">${esc(w.en)}</div><div class="zru">${esc(w.ru)}</div>
      <div class="zdots">${a.words.map((_,i)=>`<i class="${i<=a.introIndex?'on':''}"></i>`).join('')}</div></div>
      <div class="zrow"><button class="chip again" data-act="say" data-id="${esc(w.id)}" aria-label="Послушать слово ${esc(w.en)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/></svg>${esc(w.en)}</button>
      ${last?'':'<button class="chip" data-act="next">Следующий зверь ▶</button>'}
      <button class="zgo" data-act="to_match">Сматчим!</button></div>`;
    return;
  }
  if(s.mode==='animal_match'){
    const sel=a.selected,done=new Set(a.matched);
    const cls=(kind,id)=>[done.has(id)?'done':'',sel&&sel.kind===kind&&sel.id===id?'sel':'',fx.pop.includes(kind+':'+id)?'pop':'',fx.shake.includes(kind+':'+id)?'shake':''].join(' ');
    el.innerHTML=`<div class="zgrid">
      <div class="zcol"><h3>Слова</h3>${a.words.map(id=>{const w=zooWord(id);return `<button class="zw ${cls('word',id)}" data-act="pick" data-kind="word" data-id="${esc(id)}" ${done.has(id)?'disabled':''}>${esc(w.en)}</button>`}).join('')}</div>
      <div class="zcol"><h3>Зверята</h3>${Z().shuffledAnimals(a).map(id=>{const w=zooWord(id);return `<button class="za ${cls('animal',id)}" data-act="pick" data-kind="animal" data-id="${esc(id)}" aria-label="${esc(w.ru)}" ${done.has(id)?'disabled':''}>${esc(w.pic)}</button>`}).join('')}</div>
    </div>`;
    return;
  }
  el.innerHTML=`<div class="zdone">Все пары собраны!</div><div class="zpics" aria-hidden="true">${a.words.map(id=>esc(zooWord(id).pic)).join('')}</div>
    <div class="zrow"><button class="zgo" data-act="again">Новые зверята</button><button class="chip" data-act="chat">Поболтать с Ханой</button></div>`;
}
function hanaSays(line,happy){
  lastHana=line;setBubble(line);if(happy)avatar.happy(happy);
  speak(line).then(()=>{if(!busy()&&!listening)idleStatus()});
}
function onAnimal(ev){
  if(!ev)return;
  switch(ev.type){
    case 'intro':case 'to_match':hanaSays(ev.line);break;
    case 'select':if(ev.pick.kind==='word')speakWord(zooWord(ev.pick.id).en);break;
    case 'match':
      fx.pop=['word:'+ev.wordId,'animal:'+ev.wordId];later(()=>{fx.pop=[];renderZoo()},600);
      hanaSays(ev.line,1400);break;
    case 'miss':
      fx.shake=['word:'+ev.wordId,'animal:'+ev.animalId];later(()=>{fx.shake=[];renderZoo()},550);
      hanaSays(ev.line);break;
    case 'done':renderStars();hanaSays(ev.line,2600);break;
  }
  renderZoo();setMic();
}
$('zoo').addEventListener('click',e=>{
  const b=e.target.closest('button[data-act]');if(!b||!ctrl)return;
  const act=b.dataset.act;
  if(act==='say'){speakWord(zooWord(b.dataset.id).en);return}
  if(act==='chat'){stopSpeaking();clearZooTimers();ctrl.animal('exit',undefined,true);status('Хана думает…');renderZoo();setMic();return}
  if(act==='again'){clearZooTimers()}
  if(act==='pick'){onAnimal(ctrl.animal('pick',{kind:b.dataset.kind,id:b.dataset.id}));return}
  stopSpeaking();onAnimal(ctrl.animal(act));
});
$('zooBtn').addEventListener('click',()=>{if(!ctrl||busy()||listening)return;stopSpeaking();clearZooTimers();onAnimal(ctrl.animal('start'))});
$('resumeBtn').addEventListener('click',()=>{if(ctrl&&!busy()){stopSpeaking();submitKid('давай играть дальше','typed')}});
function zooHint(){
  const s=ctrl.state,a=s.animal;if(!a)return;
  if(s.mode==='animal_intro'){speakWord(zooWord(a.words[a.introIndex]).en);return}
  const id=a.selected?a.selected.id:a.words.find(x=>!a.matched.includes(x));
  if(id)hanaSays('Подсказка: '+zooWord(id).hint);
}

/* ---- урок: ядро HanaCore (state machine) ---- */
const llm=async(messages,onPartial,signal,gen)=>{
  const ac=new AbortController();
  const timer=setTimeout(()=>ac.abort(),API_TIMEOUT_MS);
  signal.addEventListener('abort',()=>ac.abort(),{once:true});
  try{
    let r;
    try{
      r=await fetch('/.netlify/functions/chat',{method:'POST',headers:{'content-type':'application/json'},signal:ac.signal,
        body:JSON.stringify({messages,profile:gen?gen.profile:'lesson',temperature:gen?gen.temperature:undefined,max_tokens:gen?gen.maxTokens:undefined})});
    }catch(e){throw{code:ac.signal.aborted&&!signal.aborted?'timeout':'network'}}
    let data=null;try{data=await r.json()}catch(e){}
    if(!r.ok)throw{code:(data&&data.error&&data.error.code)||'server',status:r.status};
    return (data&&data.text)||'';
  }finally{clearTimeout(timer)}
};
function makeCtrl(initial){
  return new HanaCore.LessonController({
    llm,basePrompt:SP+ADD,initial,
    onPartial:t=>{if(t)setBubble(t)},
    onState:s=>{renderLog();renderStars();renderZoo();setMic();saveLesson()},
    onHanaReply:(t,s)=>{
      lastHana=t;setBubble(t);
      const c=s.cue.kind;
      if(c==='shopping_correct'||c==='celebrate'||s.mode==='celebration'||(s.history.length>2&&HAPPY.test(t)))avatar.happy(s.mode==='celebration'?2400:1600);
      setMic();status('Хана говорит… можно сразу нажать на микрофон');
      const intro=s.mode==='animal_intro'&&s.cue.kind==='start_game'&&s.lastAnimal&&s.lastAnimal.type==='intro'?s.lastAnimal.line:'';
      speak(t).then(()=>{if(intro&&ctrl.state.mode==='animal_intro'){hanaSays(intro);return}if(!busy()&&!listening)idleStatus()});
      renderZoo();
    },
    onError:e=>{
      const c=e&&e.code;
      const MSG={
        rate_limited:'Ой, мне нужна минутка передохнуть! Попробуй чуть позже.',
        overloaded:'Ой, сейчас у меня очень много учеников! Попробуй через минутку.',
        timeout:'Хм, я задумалась слишком надолго. Нажми ещё раз!',
        network:'Кажется, пропал интернет. Проверь его и попробуй снова.',
        no_credits:'Взрослому: на балансе Claude API закончились средства. Пополните его в аккаунте Anthropic.',
        not_configured:'Взрослому: на сервере не задан ключ API (переменная ANTHROPIC_API_KEY в настройках сервера).',
        bad_key:'Взрослому: ключ API на сервере не подошёл. Проверьте ANTHROPIC_API_KEY в настройках сервера.',
      };
      $('bubble').textContent=MSG[c]||'Ой, что-то сломалось! Попробуй ещё раз.';
      if(ctrl&&!ctrl.state.history.length){ctrl=null;started=false;$('acts').hidden=true;restoreStartButton()}
      setMic();idleStatus();
    }
  });
}
function restoreStartButton(){
  if($('startBtn'))return;
  const b=document.createElement('button');b.id='startBtn';b.textContent='Начать урок ▶';
  b.addEventListener('click',()=>{if(!started)beginLesson()});
  $('zoo').after(b);
}
let beginning=false;
async function beginLesson(){
  if(beginning||started)return;
  beginning=true;started=true;
  $('startBtn')?.remove();$('acts').hidden=false;
  status('Хана думает…');setMic();
  try{
    await promptReady;
    if(!ctrl)ctrl=makeCtrl();
    ctrl.start();
  }finally{
    beginning=false;
  }
}
function submitKid(text,source){
  if(!ctrl||!text)return;
  if(ctrl.submit(text,source)){$('live').textContent='';status('Хана думает…');setMic()}
}
const stt=createStt();
function createStt(){return HanaCore.createSttSession(t=>submitKid(t,'voice'))}

$('startBtn').addEventListener('click',()=>{if(!started)beginLesson()});
$('copyBtn').addEventListener('click',()=>{
  const h=ctrl?ctrl.state.history:[];
  const txt=h.slice(-41).map(m=>(m.role==='hana'?'Хана: ':'Ребёнок: ')+clean(m.text).replace(/\. /g,'. ')).join('\n\n')||'Разговор пока пуст.';
  const box=$('copyBox');
  const show=()=>{box.hidden=false;box.value=txt;box.focus();box.select();$('copyBtn').textContent='Выделено — нажмите Cmd+C'};
  try{navigator.clipboard.writeText(txt).then(()=>{$('copyBtn').textContent='Скопировано!';box.hidden=false;box.value=txt},show)}catch(e){show()}
});
$('againBtn').addEventListener('click',()=>{if(lastHana&&!listening){stopSpeaking();speak(lastHana)}});
$('hintBtn').addEventListener('click',()=>{if(ctrl&&/^animal_/.test(ctrl.state.mode)){stopSpeaking();zooHint();return}if(ctrl&&!listening&&!busy()){stopSpeaking();if(ctrl.hint()){status('Хана думает…');setMic()}}});
$('mic').addEventListener('click',()=>{
  if(!dict||busy())return;
  if(listening){dict.stop().catch(()=>{});return}
  stopSpeaking();stt.begin();$('live').textContent='';
  dict.start().catch(e=>{
    listening=false;avatar.setListening(false);setMic();
    if(e&&e.code==='not_granted'){status(micHelp())}
    else status('Не получилось включить микрофон. Нажми ещё раз.');
  });
});
$('type').addEventListener('submit',e=>{
  e.preventDefault();
  const v=$('typed').value.trim();
  if(!started){beginLesson();return}
  if(!v||busy())return;
  $('typed').value='';stopSpeaking();submitKid(v,'typed');
});

addEventListener('pagehide',clearZooTimers);
function saveLesson(){if(ctrl&&ctrl.state.history.length)store.set('lesson',{core:ctrl.state,started,lastHana})}
function boot(d){
  if(d&&d.started&&d.core&&d.core.history&&d.core.history.length){
    started=true;$('startBtn')?.remove();$('acts').hidden=false;
    promptReady.then(()=>{
      ctrl=makeCtrl(d.core);
      lastHana=d.lastHana||'';
      renderLog();renderStars();renderZoo();
      if(lastHana)setBubble(lastHana);
      setMic();
      if(!busy())idleStatus();
    });
    return;
  }
  setMic();
}
boot(store.get('lesson',{}));

/* Микрофон: браузерный Web Speech API (Chrome, Edge, Safari на iPhone/iPad/Mac). Работает только по HTTPS. */
function nativeDictation(){
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR||!window.isSecureContext)return null;
  let rec=null,cbP=null,cbF=null,cbS=null,lastErr='';
  return{
    onPartial(f){cbP=f},onFinal(f){cbF=f},onState(f){cbS=f},
    start(){return new Promise((res,rej)=>{
      lastErr='';let recStarted=false;
      try{rec=new SR()}catch(e){rej({code:'start_failed'});return}
      rec.lang=settings.sttLang;rec.interimResults=true;rec.continuous=true;rec.maxAlternatives=1;
      rec.onstart=()=>{recStarted=true;cbS&&cbS({state:'listening'});res()};
      rec.onresult=e=>{let interim='';for(let i=e.resultIndex;i<e.results.length;i++){const r=e.results[i];if(r.isFinal){const x=r[0].transcript.trim();if(x)cbF&&cbF({text:x})}else interim+=r[0].transcript}if(interim)cbP&&cbP({text:interim})};
      rec.onerror=e=>{lastErr=e.error||'error';if(!recStarted){const denied=lastErr==='not-allowed'||lastErr==='service-not-allowed';rej({code:denied?'not_granted':lastErr})}};
      rec.onend=()=>{rec=null;if(recStarted)cbS&&cbS({state:'idle',reason:lastErr||'stopped'})};
      try{rec.start()}catch(e){rej({code:'start_failed'})}
    })},
    stop(){return new Promise(r=>{if(!rec){r();return}const prev=rec.onend;rec.onend=ev=>{prev&&prev(ev);r()};try{rec.stop()}catch(e){r()}})}
  };
}
function micHelp(){
  const apple=/iPhone|iPad|Macintosh/.test(navigator.userAgent)&&!/Chrome|CriOS|Edg/.test(navigator.userAgent);
  return apple
    ?'Микрофон запрещён. Взрослому: Настройки → Safari → Микрофон → «Разрешить», потом обновите страницу.'
    :'Микрофон запрещён. Взрослому: нажмите на значок замка слева от адреса → Микрофон → «Разрешить», потом обновите страницу.';
}
(()=>{
  dict=nativeDictation();showVoice();
  if(dict){
    dict.onPartial(({text})=>{$('live').textContent=text});
    dict.onFinal(({text})=>{$('live').textContent=stt.push(text)});
    dict.onState(({state})=>{
      if(state==='listening'){listening=true;avatar.setListening(true);setMic();status('Слушаю! Говори… потом нажми ещё раз')}
      else if(state==='idle'){
        const was=listening;listening=false;avatar.setListening(false);setMic();
        if(!stt.finish()&&was)status('Я не расслышала. Нажми и скажи ещё раз!');
      }
    });
  }
  if(started&&!busy())idleStatus();
  setMic();
})();

/* ---- настройки для взрослых ---- */
$('sttLang').value=settings.sttLang;
$('sttLang').addEventListener('change',()=>{settings.sttLang=$('sttLang').value;store.set('sttLang',settings.sttLang)});
$('resetLesson').addEventListener('click',()=>{store.del('lesson');location.reload()});
addEventListener('pagehide',saveLesson);
}
