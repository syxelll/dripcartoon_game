// Different habits, identical controls. The controller never changes a fighter,
// combat clocks, damage, or either player's position.
export const rivals = [
  {
    name:'Шустрый', style:'Бокс',
    hint:'Встречай ногой на подходе. После серии он открывается.',
    outfit:{head:'beanie',face:'bare',top:'racing',legs:'track',shoes:'heat'}
  },
  {
    name:'Мираж', style:'Контратаки',
    hint:'Обходит сбоку и ловит на промахе. Тесни его к стене.',
    outfit:{head:'cap',face:'visor',top:'storm',legs:'denim',shoes:'volt'}
  },
  {
    name:'Таран', style:'Борьба',
    hint:'Любит бросать через блок. Шагни вбок, когда тянется к тебе.',
    outfit:{head:'hair',face:'mask',top:'college',legs:'camo',shoes:'classic'}
  }
];

const impact = {jab:.25,kick:.44,grab:.32};
const tell = {jab:'Готовит прямой',kick:'Готовит удар ногой',grab:'Тянется за захватом'};
const motion = {jab:'Бьёт рукой',kick:'Бьёт ногой',grab:'Идёт на бросок',dodge:'Уходит вбок'};
const wait = (intent,forward=0,side=0,block=false,action=undefined) =>
  ({forward,side,block,action,intent});

// Return one controller per fight. Supplying a seeded random function allows
// repeatable sparring tests. All time is in seconds of live simulation.
export function makeBrain(index, random=Math.random) {
  const boxer=index===0, counter=index===1, wrestler=index===2;
  const range=(a,b)=>a+(b-a)*random();
  let clock=0, orbit=random()<.5?-1:1, changeSide=1.5;
  let blockHabit=0, lastSwing, saw=false, reaction=0, punishUntil=0;
  let previousMove, repeats=0, forgetAt=0, observed=false;
  let replyUntil=0;
  let previousX, previousZ, circling=0;
  let plan=null, attacks=0, breathUntil=0, guardUntil=0;
  let nextThink=range(.2,.42), pressureAt=Infinity;
  let choice=wait('Присматривается');

  return function decide(me,other,dt) {
    clock+=dt;
    const x=other.x-me.x, z=other.z-me.z;
    const distance=Math.hypot(x,z);
    const dx=x/(distance||1), dz=z/(distance||1);
    // A quick jab can still catch a runner who keeps circling past kicks.
    const cross=previousX===undefined?0:(other.z-previousZ)*dx-(other.x-previousX)*dz;
    previousX=other.x;
    previousZ=other.z;
    circling=Math.min(1,Math.max(0,circling+dt*(Math.abs(cross)>1.65*dt?1:-1)));
    // Pick the open side of the ring. The signs match the movement basis.
    const room=(forward,side)=>
      Math.abs(me.x+forward*dx-side*dz)<3.12 && Math.abs(me.z+forward*dz+side*dx)<1.72;
    if (clock>changeSide || (!room(0,.6*orbit) && room(0,-.6*orbit))) {
      orbit=-orbit;
      changeSide=clock+range(1.1,2.4);
    }

    // Respond to an attack only after seeing it for a while. No input reads.
    const swing=other.attack;
    if (clock>forgetAt) repeats=0;
    if (swing && (!lastSwing || swing.type!==lastSwing.type || swing.time<lastSwing.time)) {
      observed=saw=false;
      reaction=repeats?range(.14,.215):range(.13,.28)+(counter?-.03:.025);
    }
    // Count only actions visible for a full reaction interval. A feint or
    // pause makes the next attack harder to anticipate again.
    if (swing && !observed && swing.time>=reaction) {
      observed=true;
      repeats=swing.type===previousMove?repeats+1:1;
      previousMove=swing.type;
      forgetAt=clock+1.7;
    }
    lastSwing=swing?{type:swing.type,time:swing.time}:null;
    blockHabit=Math.min(1,Math.max(0,blockHabit+dt*(other.block?1:-.44)));
    if (me.hp<=0 || me.down>0 || me.stun>0) {
      plan=null;
      guardUntil=punishUntil=replyUntil=0;
      nextThink=clock+.16;
      choice=wait('Возвращает стойку');
      return wait(me.hp<=0?'Нокаут':me.down>0?'Поднимается':'Оглушён');
    }
    if (me.attack) return wait(motion[me.attack.type]||'Атакует');
    if (other.hp<=0 || other.down>0) {
      plan=null;
      nextThink=clock+.1;
      choice=wait('Ждёт подъёма',distance<1.3?-.5:0);
      return choice;
    }

    // Against a predictable opponent, cancel the preparation (never an
    // actual swing), defend through impact and answer during recovery.
    const contact=swing && impact[swing.type];
    const repeated=swing && repeats>=2 && observed && !saw && distance<1.95;
    if (repeated && swing.type==='dodge' && swing.time>.28) {
      saw=true;
      plan=null;
      replyUntil=clock+.34;
    }
    if (repeated && contact && swing.time<contact) {
      saw=true;
      const avoidGrab=swing.type==='grab';
      if (random()<(avoidGrab? .88:counter? .74:.6)) {
        plan=null;
        const throughImpact=clock+contact-swing.time+.018;
        nextThink=breathUntil=clock;
        if (avoidGrab && !me.cooldown) {
          replyUntil=clock+1.2;
          return wait('Уходит от захвата',0,orbit,false,'dodge');
        }
        if (!avoidGrab) {
          guardUntil=throughImpact;
          replyUntil=throughImpact+.55;
        }
      }
    }
    if (clock<guardUntil) return wait('Ставит блок',0,0,true);
    if (clock<replyUntil) {
      const quick=previousMove==='jab' || previousMove==='dodge' || distance<1.03;
      if (distance>(quick?1.06:1.5)) return wait('Контратакует',1);
      if (!me.cooldown) {
        replyUntil=0;
        plan={type:quick?'jab':'kick',at:clock};
      } else return wait('Держит дистанцию',0,.4*orbit);
    }

    // Once the fighter swings, even a small step away can make it miss.
    if (plan) {
      if (clock<plan.at || me.cooldown>0) return wait(tell[plan.type]);
      const move=plan.type;
      plan=null;
      attacks++;
      pressureAt=clock+range(1.45,2.05);
      const disengage=attacks>=(boxer?2:1);
      if (disengage) attacks=0;
      const recovery=move==='jab'? .52:move==='kick'? .83:.70;
      breathUntil=clock+recovery+(disengage?range(.32,.66):.025);
      nextThink=clock;
      choice=wait('Открывается');
      return wait(motion[move],0,0,false,move);
    }

    if (contact && swing.time>=reaction && !saw && distance<1.87) {
      saw=true;
      const early=swing.time<contact;
      if (early && random()<(counter? .78:boxer? .35:.46)) {
        if ((counter || swing.type==='grab') && !me.cooldown && room(0,.68*orbit)) {
          nextThink=clock+.34;
          choice=wait('Обходит сбоку',0,orbit);
          return wait(motion.dodge,0,orbit,false,'dodge');
        }
        if (swing.type!=='grab') guardUntil=clock+range(.25,.42);
      }
    }
    if (counter && contact && saw && !swing.hit && swing.time>contact+.045) {
      punishUntil=clock+.53;
    }
    if (clock<guardUntil) return wait('Ставит блок',0,0,true);
    if (clock<nextThink && clock>=punishUntil) return choice;
    nextThink=clock+range(.12,.22);

    const punish=clock<punishUntil;
    const grabBlock=blockHabit>.5 && (wrestler || blockHabit>.86);
    // Timing pressure from first contact range keeps a long walk from
    // turning every opening into the same kick.
    if (distance<1.88 && pressureAt===Infinity) pressureAt=clock+range(.9,1.45);
    const press=clock>pressureAt;
    if (!punish && clock<breathUntil) {
      choice=counter?wait('Разрывает дистанцию',room(-.55,0)?-.61:0,orbit*.55)
        :wait('Переводит дух',room(-.35,0)?-.25:0,orbit*.2);
      return choice;
    }

    // Only a sustained block changes the plan. Lowering it just before
    // contact doesn't erase that memory or guarantee a successful grab.
    let move;
    if (circling>.55) {
      if (distance>1.06) {
        choice=wait('Догоняет',1);
        return choice;
      }
      move='jab';
    } else if (grabBlock || (wrestler && !press)) {
      if (distance<.79) move=random()<(wrestler? .85:.72)?'grab':'jab';
    } else if (counter) {
      if (distance<1.48 && (punish || press || distance<.96 || random()<.09)) {
        move=distance<.9 && !punish && random()<.65?'jab':'kick';
      }
    } else if (distance<1.02) {
      move=wrestler && distance<.8 && random()<.54?'grab':random()<.84?'jab':'kick';
    } else if (distance<1.44 && (press || random()<.1)) move='kick';

    if (move && !(me.cooldown>0)) {
      const delay=punish? .055:move==='grab'?range(.17,.31):range(.12,.24);
      plan={type:move,at:clock+delay};
      punishUntil=0;
      return wait(punish?'Ловит на промахе':tell[move]);
    }
    if (counter && !grabBlock && !punish && !press && distance<1.88) {
      const retreat=distance<1.32 && room(-.48,0);
      choice=wait('Обходит сбоку',retreat?-.5:distance>1.65? .34:0,orbit*.72);
    } else if (move) choice=wait('Выбирает момент',0,.25*orbit);
    else choice=wait(grabBlock?'Сближается для броска':boxer?'Давит вперёд':'Сокращает дистанцию',
      distance>2?1:wrestler? .8:.75,counter? .48*orbit:0);
    return choice;
  };
}
