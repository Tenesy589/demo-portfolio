/* Бокал: наливається на першому екрані й збирається за модулями програми */
import { createBar } from './scene.js';
const $ = i => document.getElementById(i), still = matchMedia('(prefers-reduced-motion:reduce)').matches, lost = () => document.documentElement.classList.add('no3d');
const FULL = { level: 1, ice: 1, mix: 1, haze: 0, bub: .25, peel: 1, rot: 0, zoom: 0, text: 0, lit: .8 };
const EMPTY = { ...FULL, level: 0, ice: 0, mix: 0, bub: 0, peel: 0 };
const STEPS = [
  ['Модуль 1: бокал пуст, начинаем с истории', { ...EMPTY, rot: .1 }],
  ['Модуль 2: лёд и крепкая база', { ...FULL, level: .42, mix: 0, bub: 0, peel: 0, rot: .5 }],
  ['Модуль 3: сиропы, кислоты и ферменты', { ...FULL, level: .98, haze: .75, bub: 0, peel: 0, rot: .9 }],
  ['Модуль 4: осветление и газация', { ...FULL, level: .98, bub: 1, peel: 0, rot: 1.4, zoom: .4 }],
  ['Модуль 5: цедра и подача', { ...FULL, rot: .1 }],
  ['Модуль 6: коктейль готов, подаём гостю', { ...FULL, rot: -.2, zoom: .55 }]];
const show = i => { $('mix-text').textContent = STEPS[i][0]; [...$('mix').children].forEach((s, j) => s.classList.toggle('on', j <= i)); };
show(0);
try {
  const a = createBar($('glass'), { still, lost }), b = createBar($('glass2'), { still, lost });
  a.tone('amber'); b.tone('amber');
  const place = () => {
    const wide = innerWidth >= 1024, w = innerWidth;
    a.set(wide ? { x: w >= 1280 ? .47 : .56, y: .13, s: w >= 1280 ? .92 : .8 } : { x: -.04, y: .04, s: .84 });
    const r = $('glass2').clientWidth / $('glass2').clientHeight; b.set({ x: -.05, y: .06, s: r < .9 ? Math.max(.62, r * 1.05) : .84 });
  };
  place(); addEventListener('resize', place);
  Object.assign(a.cur, a.goal, still ? FULL : EMPTY); Object.assign(b.cur, b.goal, STEPS[0][1]); a.set(still ? FULL : EMPTY); b.set(STEPS[0][1]);
  let t = [];
  const pour = () => { t.forEach(clearTimeout); a.set(EMPTY); t = [setTimeout(() => a.set({ ice: 1, mix: 1 }), 400), setTimeout(() => { a.push(.8, .4); a.set({ level: 1, bub: .25 }); }, 1300), setTimeout(function peel() { if (a.cur.level > .93) { a.set({ peel: 1 }); t.push(setTimeout(() => a.push(.6, -.3), 950)); } else t.push(setTimeout(peel, 150)); }, 2000)]; };
  $('glass').style.opacity = 1; if (!still) { pour(); $('glass').onclick = pour; }
  addEventListener('module', e => { show(e.detail); b.set(STEPS[e.detail][1]); if (!still) b.push(.5, .2); });
  addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; const x = e.clientX / innerWidth * 2 - 1, y = 1 - e.clientY / innerHeight * 2; a.pointer(x, y); b.pointer(x, y); });
  const io = new IntersectionObserver(es => es.forEach(e => (e.target.id === 'glass' ? a : b).play(e.isIntersecting))); io.observe($('glass')); io.observe($('glass2'));
} catch { lost(); }
addEventListener('module', e => show(e.detail));
