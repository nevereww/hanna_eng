/* Хана — ядро урока: машина состояний, сценарии, мини-игра «Сматчим!», разбор ответа ИИ и склейка речи */
(function(global){
'use strict';

const WORD_SETS={
  animals:{title:'Зверята',words:[
    {id:'cat',en:'cat',ru:'кошка',pic:'🐱',hint:'начинается на «к» — мурлычет'},
    {id:'dog',en:'dog',ru:'собака',pic:'🐶',hint:'начинается на «с» — лает «гав»'},
    {id:'fox',en:'fox',ru:'лиса',pic:'🦊',hint:'начинается на «л» — рыжая и хитрая'},
    {id:'bear',en:'bear',ru:'медведь',pic:'🐻',hint:'начинается на «м» — большой и любит мёд'},
    {id:'frog',en:'frog',ru:'лягушка',pic:'🐸',hint:'начинается на «л» — зелёная и прыгает'},
    {id:'pig',en:'pig',ru:'свинка',pic:'🐷',hint:'начинается на «с» — розовый пятачок'},
  ]}
};

const GEN_PROFILES={
  lesson:{profile:'lesson',temperature:0.4,maxTokens:220},
  game:{profile:'game',temperature:0.35,maxTokens:200},
  side:{profile:'side',temperature:0.8,maxTokens:260},
  support:{profile:'support',temperature:0.3,maxTokens:220},
};

const SCENES={
  greetings:{
    title:'Приветствия и знакомство',
    goal:'Ребёнок умеет сказать Hello / Hi и назвать своё имя',
    phrases:['Hello!','Hi!','My name is…'],
    steps:[
      'Поздоровайся по-английски (**Hello!**), представься как Хана и спроси имя ребёнка.',
      'Похвали за имя и предложи сказать **Hello!** в ответ.',
      'Спроси, как дела (**How are you?**), и подскажи весёлый ответ **Good!** или **Great!**.'
    ]
  },
  colors:{
    title:'Цвета вокруг нас',
    goal:'Ребёнок узнаёт и называет 3–4 базовых цвета по-английски',
    phrases:['red','blue','green','yellow'],
    steps:[
      'Предложи игру «Найди цвет» и попроси назвать **red** (красный).',
      'Похвали и предложи **blue** (синий) — как небо или море.',
      'Добавь **green** (зелёный) и **yellow** (жёлтый) — спроси, какой цвет нравится больше.'
    ]
  },
  animals:{
    title:'Весёлые зверята',
    goal:'Ребёнок называет любимых зверят по-английски',
    phrases:['cat','dog','fox','bear'],
    steps:[
      'Предложи угадать зверька по звуку или загадке: **cat** (кошка) или **dog** (собака).',
      'Похвали и предложи ещё зверька: **fox** (лиса) или **bear** (медведь).',
      'Спроси, какой зверёк самый классный, пусть скажет по-английски.'
    ]
  },
  numbers:{
    title:'Счёт от 1 до 5',
    goal:'Ребёнок считает от 1 до 5 по-английски',
    phrases:['one','two','three','four','five'],
    steps:[
      'Посчитайте вместе до трёх: **one**, **two**, **three** — попроси повторить.',
      'Добавьте **four** и **five**, будто даёте «пять» ладошкой (**High five!**).',
      'Сыграйте в «Сколько раз хлопну?»: попроси назвать число по-английски.'
    ]
  },
  shopping:{
    title:'Магазин сладостей и фруктов',
    goal:'Ребёнок вежливо просит угощение по-английски',
    phrases:['apple','banana','cake','Please!','Thank you!'],
    steps:[
      'Откройте «магазинчик» и предложи выбрать **apple** или **banana**, сказав **Please!**.',
      'Похвали и «угости» ещё чем-нибудь: **cake** — попроси сказать **Thank you!**.',
      'Поменяйтесь ролями: пусть ребёнок будет продавцом и предложит угощение.'
    ]
  }
};
const SCENE_ORDER=['greetings','colors','animals','numbers','shopping'];

const HANA_RULES=`
## Правила ведения урока и мини-игр
- Всегда держи темп живой игры: 1–2 короткие фразы, одно конкретное действие за раз.
- Главное английское слово выделяй **жирным**.
- Если ребёнок ответил на русском или смешанно — мягко поддержи и дай простой английский образец для повторения.
- Если ребёнок устал, отвлёкся или просит другое — не спорь, подхвати его настроение и верни к игре через 1–2 реплики.
- Никогда не спрашивай личные данные (фамилию, адрес, школу, номер телефона, пароли).
- В конце ответа (на новой строке, отдельно от слов для ребёнка) можешь добавить одну служебную метку, если нужно переключить сцену или игру:
  - [SCENE:colors] / [SCENE:animals] / [SCENE:numbers] / [SCENE:shopping] / [SCENE:greetings] — переход к следующей теме урока.
  - [GAME:shopping] — запустить мини-игру «Магазинчик» (ребёнок выбирает предмет и говорит слово + Please/Thank you).
  - [GAME:animals] — запустить мини-игру «Зверята» (карточки и сопоставление слов со зверятами).
  - [STAR] — начислить звёздочку за старание или удачный ответ.
  Если метка не нужна — не пиши её.`;

function buildSystemPrompt(basePrompt,state){
  const sc=SCENES[state.scene]||SCENES.greetings;
  const stepIdx=Math.min(state.step||0,sc.steps.length-1);
  const lines=[
    basePrompt.trim(),
    HANA_RULES.trim(),
    `## Текущее состояние урока
- Текущая сцена: **${sc.title}** (${state.scene}) — цель: ${sc.goal}.
- Ключевые слова сцены: ${sc.phrases.join(', ')}.
- Текущий шаг сценария (${stepIdx+1} из ${sc.steps.length}): ${sc.steps[stepIdx]}
- Режим интерфейса: ${state.mode}.
- Звёздочек у ребёнка: ${state.stars}.`
  ];
  if(state.side){
    lines.push(`- Сейчас идёт побочная вставка («${state.side.kind}»). После 1–2 реплик плавно вернись к основной теме.`);
  }
  return lines.join('\n\n');
}

function parseHanaReply(raw){
  let text=String(raw||'').trim();
  const cue={kind:'none'};
  const sceneMatch=text.match(/\[SCENE:([a-z_]+)\]/i);
  if(sceneMatch){
    const s=sceneMatch[1].toLowerCase();
    if(SCENES[s])cue.scene=s;
    text=text.replace(sceneMatch[0],'').trim();
  }
  if(/\[GAME:shopping\]/i.test(text)){
    cue.kind='start_game';cue.game='shopping';
    text=text.replace(/\[GAME:shopping\]/ig,'').trim();
  }else if(/\[GAME:animals\]/i.test(text)){
    cue.kind='start_game';cue.game='animals';
    text=text.replace(/\[GAME:animals\]/ig,'').trim();
  }
  if(/\[STAR\]/i.test(text)){
    cue.star=true;
    text=text.replace(/\[STAR\]/ig,'').trim();
  }
  if(!cue.scene&&/молодец|супер|отлично|ура|вау|правильно/i.test(text)&&/давай дальше|следующ|попробуем/i.test(text)){
    cue.advanceStep=true;
  }
  return{text,cue};
}

function wordById(setId,id){
  const set=WORD_SETS[setId]||WORD_SETS.animals;
  return set.words.find(w=>w.id===id)||set.words[0];
}
function shuffledAnimals(animalState){
  const words=(animalState&&animalState.words)||[];
  const order=(animalState&&animalState.animalOrder)||[];
  const set=new Set(words);
  const valid=order.filter(id=>set.has(id));
  if(valid.length===words.length)return valid;
  return words.slice().reverse();
}
function makeAnimalGame(setId='animals'){
  const set=WORD_SETS[setId]||WORD_SETS.animals;
  const picked=set.words.slice(0,4);
  const ids=picked.map(w=>w.id);
  const rev=ids.slice().reverse();
  const animalOrder=rev.every((id,i)=>id===ids[i])&&ids.length>1?[ids[1],ids[0],...ids.slice(2)]:rev;
  return{
    setId,
    words:ids,
    animalOrder,
    introIndex:0,
    selected:null,
    matched:[],
    mistakes:0
  };
}

function initialState(partial){
  const base={
    scene:'greetings',
    step:0,
    mode:'lesson',
    stars:0,
    history:[],
    side:null,
    animal:null,
    lastAnimal:null,
    cue:{kind:'none'}
  };
  if(!partial||typeof partial!=='object')return base;
  return{
    ...base,
    ...partial,
    history:Array.isArray(partial.history)?partial.history.slice(-60):[],
    cue:partial.cue||{kind:'none'}
  };
}

class LessonController{
  constructor(opts){
    this.llm=opts.llm;
    this.basePrompt=opts.basePrompt||'';
    this.onPartial=opts.onPartial||(()=>{});
    this.onState=opts.onState||(()=>{});
    this.onHanaReply=opts.onHanaReply||(()=>{});
    this.onError=opts.onError||(()=>{});
    this.state=initialState(opts.initial);
    this.busy=false;
    this._ac=null;
  }
  _emitState(){this.onState(this.state)}
  _toMessages(systemText){
    const msgs=[{role:'user',content:systemText+'\n\nНачни или продолжи диалог с учеником.'}];
    for(const item of this.state.history.slice(-24)){
      const role=item.role==='hana'?'assistant':'user';
      if(msgs[msgs.length-1].role===role){
        msgs[msgs.length-1].content+='\n'+item.text;
      }else{
        msgs.push({role,content:item.text});
      }
    }
    if(msgs[msgs.length-1].role!=='user'){
      msgs.push({role:'user',content:'Продолжи урок.'});
    }
    return msgs;
  }
  async _callModel(profileKey,extraUserNote){
    if(this.busy)return;
    this.busy=true;
    this._ac=new AbortController();
    this._emitState();
    const sys=buildSystemPrompt(this.basePrompt,this.state);
    const messages=this._toMessages(sys);
    if(extraUserNote){
      const last=messages[messages.length-1];
      if(last&&last.role==='user')last.content+='\n\n['+extraUserNote+']';
    }
    const gen=GEN_PROFILES[profileKey]||GEN_PROFILES.lesson;
    try{
      const raw=await this.llm(messages,this.onPartial,this._ac.signal,gen);
      const parsed=parseHanaReply(raw);
      const replyText=parsed.text||'Давай попробуем ещё раз!';
      this.state.history.push({role:'hana',text:replyText});
      if(parsed.cue.star){
        this.state.stars=(this.state.stars||0)+1;
      }
      if(parsed.cue.scene&&SCENES[parsed.cue.scene]){
        this.state.scene=parsed.cue.scene;
        this.state.step=0;
      }else if(parsed.cue.advanceStep){
        const sc=SCENES[this.state.scene]||SCENES.greetings;
        this.state.step=Math.min((this.state.step||0)+1,sc.steps.length-1);
      }
      if(parsed.cue.kind==='start_game'&&parsed.cue.game==='animals'){
        this.state.animal=makeAnimalGame('animals');
        this.state.mode='animal_intro';
        const firstWord=wordById(this.state.animal.setId,this.state.animal.words[0]);
        this.state.lastAnimal={
          type:'intro',
          line:`Смотри, первый зверёк — **${firstWord.en}** (${firstWord.ru}). Послушай и нажми «Сматчим!»`
        };
      }else if(parsed.cue.kind==='start_game'&&parsed.cue.game==='shopping'){
        this.state.mode='shopping';
      }else if(!/^animal_/.test(this.state.mode)){
        this.state.mode='lesson';
      }
      this.state.cue=parsed.cue;
      this.busy=false;
      this._emitState();
      this.onHanaReply(replyText,this.state);
    }catch(err){
      this.busy=false;
      this._emitState();
      this.onError(err||{code:'server'});
    }finally{
      this._ac=null;
    }
  }
  start(){
    if(this.busy)return false;
    if(this.state.history.length>0){
      const last=this.state.history[this.state.history.length-1];
      this._emitState();
      if(last.role==='hana')this.onHanaReply(last.text,this.state);
      return true;
    }
    this._callModel('lesson','Ученик только что нажал «Начать урок». Поприветствуй его тепло и начни первый шаг.');
    return true;
  }
  submit(text,source='voice'){
    const cleanText=String(text||'').trim();
    if(!cleanText||this.busy)return false;
    if(this.state.mode==='side_quest'&&this.state.side){
      const resume=this.state.side.resumeMode||'lesson';
      this.state.side=null;
      this.state.mode=resume;
    }
    this.state.history.push({role:'kid',text:cleanText,source});
    this._emitState();
    const profile=this.state.mode==='shopping'?'game':'lesson';
    this._callModel(profile);
    return true;
  }
  hint(){
    if(this.busy)return false;
    const sc=SCENES[this.state.scene]||SCENES.greetings;
    const sample=sc.phrases[0]||'Hello!';
    this.state.history.push({role:'kid',text:'[Нажал кнопку «Подсказка»]',source:'hint'});
    this._emitState();
    this._callModel('support',`Ребёнок нажал «Подсказка». Дай короткую добрую подсказку по-русски к текущему заданию (например, первый звук или выбор из двух, без спойлера всего ответа; ориентир темы: ${sample}).`);
    return true;
  }
  animal(action,payload){
    if(!this.state.animal||action==='start'){
      this.state.animal=makeAnimalGame('animals');
      this.state.mode='animal_intro';
      this.state.lastAnimal=null;
      const w=wordById(this.state.animal.setId,this.state.animal.words[0]);
      const line=`Знакомимся со зверятами! Это **${w.en}** — ${w.ru}.`;
      this._emitState();
      return{type:'intro',line};
    }
    const a=this.state.animal;
    if(action==='next'){
      a.introIndex=Math.min((a.introIndex||0)+1,a.words.length-1);
      const w=wordById(a.setId,a.words[a.introIndex]);
      const line=`А это **${w.en}** — ${w.ru}!`;
      this._emitState();
      return{type:'intro',line};
    }
    if(action==='to_match'){
      this.state.mode='animal_match';
      a.selected=null;
      const line='Отлично! Нажми английское слово слева и найди его зверька справа.';
      this._emitState();
      return{type:'to_match',line};
    }
    if(action==='pick'&&payload){
      if(!a.selected){
        a.selected=payload;
        this._emitState();
        return{type:'select',pick:payload};
      }
      if(a.selected.kind===payload.kind){
        a.selected=payload;
        this._emitState();
        return{type:'select',pick:payload};
      }
      const wordPick=a.selected.kind==='word'?a.selected:payload;
      const animalPick=a.selected.kind==='animal'?a.selected:payload;
      a.selected=null;
      if(wordPick.id===animalPick.id){
        if(!a.matched.includes(wordPick.id))a.matched.push(wordPick.id);
        const w=wordById(a.setId,wordPick.id);
        if(a.matched.length>=a.words.length){
          this.state.stars=(this.state.stars||0)+2;
          this.state.mode='celebration';
          const line=`Ура! Все зверята найдены! **${w.en}** — супер! +2 звёздочки!`;
          this.state.lastAnimal={type:'done',line};
          this._emitState();
          return{type:'done',wordId:wordPick.id,line};
        }
        this.state.stars=(this.state.stars||0)+1;
        const line=`Точно! **${w.en}** — ${w.ru}! +1 звёздочка!`;
        this._emitState();
        return{type:'match',wordId:wordPick.id,line};
      }
      a.mistakes=(a.mistakes||0)+1;
      const line='Почти! Попробуй другую пару.';
      this._emitState();
      return{type:'miss',wordId:wordPick.id,animalId:animalPick.id,line};
    }
    if(action==='again'){
      this.state.animal=makeAnimalGame('animals');
      this.state.mode='animal_intro';
      this.state.lastAnimal=null;
      const w=wordById(this.state.animal.setId,this.state.animal.words[0]);
      const line=`Новые зверята! Первый — **${w.en}** (${w.ru}).`;
      this._emitState();
      return{type:'intro',line};
    }
    if(action==='exit'){
      const prevMode=this.state.mode;
      this.state.mode='side_quest';
      this.state.side={kind:'chat',resumeMode:prevMode};
      this._emitState();
      this._callModel('side','Ребёнок вышел из игры со зверятами, чтобы поболтать с Ханой. Ответь весело и дружелюбно.');
      return{type:'exit'};
    }
    return{type:'noop'};
  }
}

function createSttSession(onFinal){
  let chunks=[];
  let interim='';
  return{
    begin(){
      chunks=[];
      interim='';
    },
    push(text){
      const t=String(text||'').trim();
      if(t)chunks.push(t);
      interim='';
      return chunks.join(' ');
    },
    setInterim(text){
      interim=String(text||'').trim();
      return [chunks.join(' '),interim].filter(Boolean).join(' ');
    },
    finish(){
      const finalText=[chunks.join(' '),interim].filter(Boolean).join(' ').trim();
      chunks=[];
      interim='';
      if(finalText&&typeof onFinal==='function'){
        onFinal(finalText);
        return true;
      }
      return false;
    }
  };
}

global.HanaCore={
  WORD_SETS,
  SCENES,
  SCENE_ORDER,
  GEN_PROFILES,
  buildSystemPrompt,
  parseHanaReply,
  wordById,
  shuffledAnimals,
  LessonController,
  createSttSession
};
})(typeof window!=='undefined'?window:globalThis);
