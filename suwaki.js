'use strict';
/* Suwaki dokładniej i bezpieczniej (dla wszystkich suwaków w aplikacji, także tych dorysowywanych później):
   1. Przyciski − i + obok wartości: jedno stuknięcie = jeden krok, przytrzymanie powtarza.
      Gdy suwak nie ma podpisanej wartości, przyciski stają po bokach suwaka.
      Suwak z atrybutem data-bez-krokow ma już własne przyciski i ich nie dostaje.
   2. Palcem suwak rusza się tylko po dotknięciu kropki (z zapasem na palec).
      Dotknięcie poza kropką przewija stronę, a wartość zostaje bez zmian. Myszka działa jak dawniej. */
(() => {
  const KROPKA = 16, ZAPAS = 26;   // szerokość kropki w px i ile obok niej palec jeszcze "trafia"

  /* ---------- 1. przyciski − i + */
  function zmien(r, kierunek) {
    const przed = r.value;
    if (kierunek < 0) r.stepDown(); else r.stepUp();
    if (r.value !== przed) r.dispatchEvent(new Event('input', { bubbles:true }));
  }
  function zakoncz(r) { r.dispatchEvent(new Event('change', { bubbles:true })); }

  function przycisk(r, kierunek, nazwa) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'krok'; b.textContent = kierunek < 0 ? '−' : '+';
    b.setAttribute('aria-label', `${kierunek < 0 ? 'Mniej' : 'Więcej'}: ${nazwa}`);
    let czasomierz = 0, trzymany = false;
    const stop = () => {
      clearTimeout(czasomierz); czasomierz = 0;
      if (trzymany) { trzymany = false; zakoncz(r); }
      removeEventListener('pointerup', stop); removeEventListener('pointercancel', stop);
    };
    b.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      trzymany = true; zmien(r, kierunek);
      const powtorz = opoznienie => { czasomierz = setTimeout(() => { if (!r.isConnected) return stop(); zmien(r, kierunek); powtorz(70); }, opoznienie); };
      powtorz(400);
      addEventListener('pointerup', stop); addEventListener('pointercancel', stop);
    });
    b.addEventListener('click', e => { if (e.detail === 0) { zmien(r, kierunek); zakoncz(r); } });   // klawiatura
    b.addEventListener('contextmenu', e => e.preventDefault());
    return b;
  }

  function nazwaSuwaka(r) {
    const l = r.closest('label'), et = l && l.querySelector('.etykieta');
    const t = et ? [...et.childNodes].filter(n => n.nodeType === 3 || (n.nodeType === 1 && n.tagName !== 'OUTPUT' && !n.classList.contains('krok-grupa'))).map(n => n.textContent).join(' ') : '';
    return (t.trim() || r.getAttribute('aria-label') || 'wartość').replace(/\s+/g, ' ');
  }

  function uzbroj(r) {
    if (r.dataset.kroki || r.hasAttribute('data-bez-krokow')) return;
    r.dataset.kroki = '1';
    const nazwa = nazwaSuwaka(r);
    const pojemnik = r.closest('label') || r.previousElementSibling;
    const o = pojemnik && pojemnik.querySelector('output');
    const grupa = document.createElement('span');
    if (o) {
      grupa.className = 'krok-grupa';
      o.replaceWith(grupa);
      grupa.append(przycisk(r, -1, nazwa), o, przycisk(r, 1, nazwa));
    } else {
      grupa.className = 'krok-rzad';
      r.replaceWith(grupa);
      grupa.append(przycisk(r, -1, nazwa), r, przycisk(r, 1, nazwa));
    }
  }

  const uzbrojWszystkie = (gdzie = document) => gdzie.querySelectorAll('input[type=range]').forEach(uzbroj);
  uzbrojWszystkie();
  new MutationObserver(zmiany => {
    for (const z of zmiany) for (const n of z.addedNodes) {
      if (n.nodeType !== 1) continue;
      if (n.matches('input[type=range]')) uzbroj(n); else uzbrojWszystkie(n);
    }
  }).observe(document.body, { childList:true, subtree:true });

  /* ---------- 2. palcem tylko za kropkę */
  let blokada = null;   // { r, wartosc } gdy palec zaczął poza kropką

  function srodekKropki(r) {
    const p = r.getBoundingClientRect(), min = +r.min || 0, max = r.max === '' ? 100 : +r.max;
    const czesc = max > min ? (+r.value - min) / (max - min) : 0;
    return p.left + KROPKA / 2 + czesc * (p.width - KROPKA);
  }

  addEventListener('pointerdown', e => {
    const r = e.target;
    if (!(r instanceof HTMLInputElement) || r.type !== 'range' || e.pointerType === 'mouse') return;
    blokada = Math.abs(e.clientX - srodekKropki(r)) > KROPKA / 2 + ZAPAS ? { r, wartosc:r.value } : null;
  }, true);

  const pusc = () => { const b = blokada; setTimeout(() => { if (blokada === b) blokada = null; }, 150); };
  addEventListener('pointerup', pusc, true);
  addEventListener('pointercancel', pusc, true);

  for (const typ of ['input', 'change']) addEventListener(typ, e => {
    if (!blokada || e.target !== blokada.r) return;
    blokada.r.value = blokada.wartosc;   // dotknięcie poza kropką: cofnij i nie przekazuj dalej
    e.stopImmediatePropagation();
  }, true);
})();
