import {ITEMS, GOALS, UNLOCKS} from './progression.js?v=store1';
import {itemArt} from './item-art.js?v=store1';
import {CHARACTER_ROSTER as roster} from './character.js?v=motion1';
import {SUPERS} from './combo.js?v=store1';

const $=id=>document.getElementById(id);
const slots={all:'Всё',top:'Верх',head:'Шапки',face:'Лицо',legs:'Брюки',shoes:'Обувь'};
const paths={
  play:'M6 3 21 12 6 21Z',
  shop:'M4 9h16l1 12H3ZM8 10V7a4 4 0 0 1 8 0v3',
  closet:'M8 3 2 6l2 6 3-1v10h10V11l3 1 2-6-6-3Q12 10 8 3Z',
  people:'M14 20v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M8 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM15 4a3.5 3.5 0 0 1 0 6m2 3q5 0 5 6v1',
  goals:'M8 5H4v16h16V5h-4M8 3h8v4H8Zm0 11 3 3 5-6',
  arrow:'m8 5 7 7-7 7',check:'m4 12 5 5 11-11',plus:'M12 5v14M5 12h14',
  lock:'M5 10h14v11H5ZM8 10V7a4 4 0 1 1 8 0v3m-4 5v2',
  trophy:'M7 3h10v6c0 5-2 7-5 7s-5-2-5-7ZM7 5H2q0 7 5 7m10-7h5q0 7-5 7m-5 4v5m-4 0h8',
  bolt:'M14 2 3 14h8l-1 8 11-13h-8Z'
};
const icon=key=>'<svg aria-hidden="true" class="i-'+key+'" viewBox="0 0 24 24"><path d="'+paths[key]+'"/></svg>';
const money={
  coins:'<circle cx="12" cy="12" r="11" fill="#ff9b0a"/><circle cx="12" cy="11" r="9.4" fill="#fbba16" stroke="#ffea74" stroke-width="2"/><path fill="#bb5d00" d="m14 4-8 9h5l-1 5 8-9h-5Z"/>',
  drip:'<path fill="#4eedff" d="M1 9 6 3h12l5 6-11 13Z"/><path fill="#0585ff" d="m1 9 11 13L8 9h8l-4 13L23 9Z"/><path fill="#a8fcff" d="M1 9 6 3l2 6 4-6 4 6 2-6 5 6Z"/><path fill="#fff" d="m8 9 4-6 4 6Z"/>'
};
const amount=(currency,n)=>'<span class="amount '+currency+'"><svg role="img" aria-label="'+
  (currency==='drip'?'DRIP':'Монеты')+'" viewBox="0 0 24 24">'+money[currency]+'</svg>'+n.toLocaleString('ru-RU')+'</span>';
const action=(key,label,cls='')=>'<button class="'+cls+'" data-act="'+key+'">'+label+'</button>';
const available=(goal,data)=>data[goal.stat]>=goal.target && !data.claimed.includes(goal.id);
const itemsById=new Map(ITEMS.map(item=>[item.id,item]));

export function createLobby({profile,portraits,showroom,play,dress}) {
  const {data}=profile;
  const home=$('homeActions'), shelf=$('listing'), filters=$('filters'), details=$('previewDetails');
  const modal=$('checkout');
  let page='home',category='all',focusItem,hero='rookie',candidate,timeout;
  const shop=()=>page==='shop';
  const owns=item=>data.owned.includes(item.id);
  const worn=item=>item.id===data.equipped[item.slot];

  function wallet() {
    $('unsaved').hidden=profile.persistent;
    $('wallet').innerHTML=amount('coins',data.coins)+
      '<button aria-label="Пополнить тестовые DRIP">'+amount('drip',data.drip)+icon('plus')+'</button>';
  }
  function notify(message) {
    clearTimeout(timeout);
    $('notice').textContent=message;
    timeout=setTimeout(()=>$('notice').textContent='',2800);
  }
  function preview(id,outfit=data.equipped) {
    showroom.show(id,outfit).catch(error=>{
      console.error(error);
      notify('Не удалось загрузить бойца');
    });
  }
  function turnControls(name) {
    return '<div class="turn-controls">'+
      '<button data-act="left" class="left" aria-label="Повернуть влево">'+icon('arrow')+'</button>'+
      '<strong class="'+(name.length>10?'long-name':'')+'">'+name+'</strong>'+
      '<button data-act="right" aria-label="Повернуть вправо">'+icon('arrow')+'</button></div>';
  }
  function drawHome() {
    const ready=GOALS.filter(g=>available(g,data)).length;
    home.innerHTML=[['play','Играть'],['people','Бойцы'],['closet','Гардероб'],['shop','Магазин'],['goals','Задания']]
      .map(([key,name])=>action(key,icon(key)+'<span>'+name+'</span>'+
        (key==='goals' && ready ? '<b>'+ready+'</b>' : '')+icon('arrow'),key==='play'?'gold':'')).join('');
    details.innerHTML=turnControls(roster[hero].name)+
      '<div class="record">'+icon('trophy')+'Побед в матчах <b>'+data.wins+'</b></div>';
    preview(hero);
  }
  function fighterCard(id) {
    const open=profile.canPlay(id);
    const info=open ? (hero===id ? 'Выбран' : 'Доступен') : icon('lock')+UNLOCKS[id]+' побед';
    return '<button class="legend" data-hero="'+id+'" aria-pressed="'+(candidate===id)+'">'+
      '<img alt="" src="'+portraits.get(id)+'"><span>'+roster[id].name+'<small>'+SUPERS[id].name+'</small></span>'+
      '<em class="'+(open?'owned':'')+'">'+info+'</em></button>';
  }
  function drawPeople() {
    $('shelfTitle').textContent='Бойцы';
    filters.textContent='В игре вдвоём доступны все бойцы';
    shelf.innerHTML=Object.keys(UNLOCKS).map(fighterCard).join('');
    const open=profile.canPlay(candidate);
    details.innerHTML=turnControls(roster[candidate].name)+
      (open ? '<p>'+icon('bolt')+SUPERS[candidate].name+'</p>'+action('pick',hero===candidate?'К бою':'Выбрать','gold')
       : '<p>'+icon('lock')+data.wins+' / '+UNLOCKS[candidate]+' побед</p>'+action('local','Играть вдвоём','gold'));
    preview(candidate);
  }
  function drawGoals() {
    $('shelfTitle').textContent='Задания';
    filters.textContent='Против компьютера · 100 монет за победу, 30 за поражение';
    shelf.innerHTML=GOALS.map(g=>{
      const done=data.claimed.includes(g.id);
      const progress=Math.min(data[g.stat],g.target);
      return '<div class="quest"><div><b>'+g.name+'</b><div><progress max="'+g.target+'" value="'+progress+'"></progress>'+
        '<span>'+progress+' / '+g.target+'</span></div></div>'+amount(g.currency,g.reward)+
        (done ? '<small>'+icon('check')+'Получено</small>' : available(g,data)
          ? action('claim-'+g.id,'Забрать','gold') : '<small>В процессе</small>')+'</div>';
    }).join('');
    details.innerHTML=turnControls(roster[hero].name)+'<p>'+icon('trophy')+'Побед '+data.wins+' · Матчей '+data.matches+'</p>'+
      action('solo','Играть','gold');
    preview(hero);
  }
  function drawCatalog() {
    $('shelfTitle').innerHTML=action('shop','DRIP <em>STORE</em>',shop()?'current':'')+
      action('closet','Гардероб',!shop()?'current':'');
    filters.innerHTML=Object.entries(slots).map(([key,label])=>
      '<button data-slot="'+key+'" aria-pressed="'+(category===key)+'">'+label+'</button>').join('');
    const collection=ITEMS.filter(i=>(shop()?i.price:owns(i)) && (category==='all'||category===i.slot));
    if (!collection.includes(focusItem)) focusItem=shop()?collection[0]:collection.find(worn);
    shelf.innerHTML=collection.map(item=>{
      const status=worn(item)?icon('check')+'Надето':owns(item)?'В гардеробе':amount(item.currency,item.price);
      return '<button data-item="'+item.id+'" class="piece '+item.currency+'" aria-pressed="'+(item===focusItem)+'">'+
        itemArt(item.id)+'<span>'+item.name+'</span><small>'+status+'</small></button>';
    }).join('');
    if (!shop()) shelf.innerHTML+=action('shop',icon('plus')+'В магазин','more');
    const {id,slot,name,price,currency}=focusItem;
    let control;
    if (worn(focusItem)) control=action('solo','К бою','gold');
    else if (owns(focusItem)) control=action('equip','Надеть','gold');
    else if (data[currency]<price) {
      control=action(currency==='drip'?'refill':'goals',currency==='drip'?'Пополнить DRIP':'К заданиям','gold');
    } else control=action('purchase','Купить '+amount(currency,price),'gold');
    const message=owns(focusItem) ? (worn(focusItem)?'Надето':'В гардеробе') : data[currency]<price
      ? 'Не хватает '+amount(currency,price-data[currency]) : 'Примерка';
    details.innerHTML=turnControls(name)+'<p>'+message+' · Новичок</p>'+control;
    preview('rookie',{...data.equipped,[slot]:id});
  }
  function draw() {
    wallet();
    if(page==='home') drawHome();
    else if(page==='goals') drawGoals();
    else if(page==='people') drawPeople();
    else drawCatalog();
  }
  function open(next) {
    page=next;
    candidate=hero;
    category='all';
    focusItem=null;
    document.body.dataset.page=next;
    $('notice').textContent='';
    draw();
    shelf.scrollTop=0;
    filters.scrollLeft=0;
  }
  function confirm(purchase) {
    const item=focusItem;
    $('checkoutTitle').textContent=purchase?'Купить вещь?':'Тестовые DRIP';
    $('checkoutText').innerHTML=purchase
      ? itemArt(item.id)+'<b>'+item.name+' '+amount(item.currency,item.price)+'</b>'+
        '<p>Вещь появится в гардеробе Новичка. Останется '+amount(item.currency,data[item.currency]-item.price)+'.</p>'
      : '<b>'+amount('drip',500)+'</b><p>Это тестовый магазин. Пополнение бесплатное, реальные деньги не списываются.</p>';
    const button=$('confirmBuy');
    button.textContent=purchase?'Купить и надеть':'Получить 500 DRIP';
    button.onclick=()=>{
      button.disabled=true;
      const ok=purchase ? profile.purchase(item.id) && profile.equip(item.id) : profile.topUp();
      modal.close();
      if (purchase && ok) dress(data.equipped);
      draw();
      notify(!ok?'Проверь баланс и гардероб':purchase?'Надето · '+item.name:'+500 DRIP');
    };
    button.disabled=false;
    modal.showModal();
  }
  function enter(mode,id) {
    dress(data.equipped);
    play(id,mode);
  }
  $('wallet').onclick=e=>{if(e.target.closest('button'))confirm(false);};
  $('lobby').onclick=e=>{
    const target=e.target.closest('button');
    if (!target) return;
    const {act,slot,item}=target.dataset;
    if (slot) {
      category=slot;
      drawCatalog();
      filters.querySelector('[aria-pressed=true]').focus({preventScroll:true});
      shelf.scrollTop=0;
    } else if (item) {
      focusItem=itemsById.get(item);
      drawCatalog();
      shelf.querySelector('[aria-pressed=true]').focus({preventScroll:true});
    } else if (target.dataset.hero) {
      candidate=target.dataset.hero;
      drawPeople();
      shelf.querySelector('[aria-pressed=true]').focus({preventScroll:true});
    } else if (act==='right' || act==='left') {
      showroom.rotate(act==='right'?Math.PI/4:-Math.PI/4);
    } else if (act==='play') enter(null,hero);
    else if (act==='local') enter('local',candidate);
    else if (act==='solo') {
      if (shop() || page==='closet') hero='rookie';
      enter('cpu',hero);
    } else if (act==='pick') {
      if(hero===candidate) enter(null,hero);
      else {hero=candidate;open('home');}
    } else if (act==='purchase'||act==='refill') confirm(act==='purchase');
    else if (act==='equip') {
      if(profile.equip(focusItem.id)) {
        dress(data.equipped);
        draw();
        notify('Надето · '+focusItem.name);
      }
    } else if(act.startsWith('claim-')) {
      if (profile.claim(act.slice(6))) {draw(); notify('Награда получена');}
    } else open(act);
  };
  return {
    home(id) {
      if(profile.canPlay(id)) hero=id;
      open('home');
    },
    back(){if (page!=='home')open('home');},
    get hero(){return hero;}
  };
}
