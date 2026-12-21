const names = {
  hold:'Захват', hook:'Удар в корпус', sweep:'Подсечка', lift:'Подъём и бросок',
  reverse:'Через плечо', throw:'Бросок вперёд', break:'Выход из захвата'
};

export function createGrappleHUD() {
  const panel = document.querySelector('#grappleHUD');
  const title = panel.querySelector('strong');
  const moves = panel.querySelector('.grapple-moves');
  const keys = moves.querySelectorAll('kbd');
  const escape = panel.querySelector('.grapple-escape');
  const timer = panel.querySelector('i');
  const pad = document.querySelector('.touch');
  const buttons = ['a','d','w','e','j','k'].map(key => {
    const button = pad.querySelector('[data-key="' + key + '"]');
    const arrow = button.getAttribute('aria-label');
    return {button,key,arrow,original:arrow || button.textContent};
  });

  // Keep the original controls and their pointer captures throughout the hold.
  function relabel(labels) {
    pad.classList.toggle('grabbing', !!labels);
    for (const {button,key,arrow,original} of buttons) {
      const label = labels?.[key];
      if (label) button.dataset.grapple = label;
      else delete button.dataset.grapple;
      if (arrow) button.setAttribute('aria-label',label || original);
      else button.textContent = label || original;
    }
  }

  let last;
  return function renderGrapple(info) {
    if (!info || document.body.dataset.state !== 'fight') {
      if (last) {
        panel.hidden = true;
        relabel(null);
        last = null;
      }
      return;
    }
    const {i,cpu,kind,remaining,canBreak,facing,hits} = info;
    const choose = (kind === 'hold' || kind === 'hook') && !(i && cpu);
    if (choose) timer.style.transform = 'scaleX(' + remaining + ')';
    if (last && last.i === i && last.cpu === cpu && last.kind === kind &&
        last.canBreak === canBreak && last.facing === facing && last.hits === hits) return;
    last = {i,cpu,kind,canBreak,facing,hits};
    const away = facing > 0 ? 'a' : 'd';
    const commands = i ? ['1','2','↑',facing > 0 ? '←' : '→','4'] : ['J','K','W',away.toUpperCase(),'E'];
    const defend = canBreak && (i === 1 || !cpu);
    title.textContent = names[kind];
    title.dataset.player = i ? cpu ? 'CPU' : 'P2' : 'P1';
    panel.dataset.player = i;
    moves.hidden = timer.hidden = !choose;
    keys.forEach((key,n) => key.textContent = commands[n]);
    keys[0].parentNode.classList.toggle('spent',hits >= 2);
    escape.hidden = !defend;
    escape.querySelector('kbd').textContent = i ? 'E' : '4';
    if (i === 0 && choose) {
      relabel({j:hits < 2 ? 'В корпус' : null,k:'Подсечка',e:'Бросок',w:'Подъём',[away]:'Назад'});
    } else relabel(i === 1 && defend ? {e:'Вырваться'} : null);
    panel.hidden = false;
  };
}
