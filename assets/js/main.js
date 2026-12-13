/* Lume Café & Padaria · interações */
{
  'use strict';

  /* ---------- utilidades ---------- */
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const root = document.documentElement;
  root.classList.add('js');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const G = typeof window.gsap !== 'undefined' && typeof window.ScrollTrigger !== 'undefined';
  if (G) root.classList.add('gs');
  if (G) { gsap.registerPlugin(ScrollTrigger); ScrollTrigger.config({ ignoreMobileResize: true }); }
  const safe = (name, fn) => { try { fn(); } catch (err) { console.warn('[lume] ' + name, err); } };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = n => 'R$ ' + n.toLocaleString('pt-BR');
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (err) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (err) { /* sem armazenamento local */ } }
  };
  const toastEl = $('#toast');
  let toastT = 0;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(() => toastEl.classList.remove('on'), 2600);
  }
  async function copyText(t) {
    try { await navigator.clipboard.writeText(t); toast('Texto copiado'); }
    catch (err) { toast('Não deu para copiar aqui. Selecione o texto e copie.'); }
  }

  /* ---------- horário de São Paulo ---------- */
  const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const fmtSP = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', weekday: 'short', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });
  function spNow() {
    const o = {};
    for (const p of fmtSP.formatToParts(new Date())) o[p.type] = p.value;
    const h = (+o.hour) % 24, m = +o.minute;
    return { wd: WD.indexOf(o.weekday), h, m, min: h * 60 + m, d: +o.day, mo: +o.month, y: +o.year };
  }
  const HOURS = [[480, 840], [420, 1200], [420, 1200], [420, 1200], [420, 1200], [420, 1200], [420, 1140]];
  const hhmm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const hLabel = m => Math.floor(m / 60) + 'h' + (m % 60 ? String(m % 60).padStart(2, '0') : '');
  function openStatus() {
    const n = spNow(), o = HOURS[n.wd][0], c = HOURS[n.wd][1];
    if (n.min >= o && n.min < c) return { open: true, text: `Aberto agora · fecha às ${hLabel(c)}` };
    if (n.min < o) return { open: false, text: `Fechado agora · abre hoje às ${hLabel(o)}` };
    return { open: false, text: `Fechado agora · abre amanhã às ${hLabel(HOURS[(n.wd + 1) % 7][0])}` };
  }

  /* ---------- rolagem suave ---------- */
  let lenis = null;
  if (!reduce && typeof window.Lenis !== 'undefined') {
    safe('lenis', () => {
      lenis = new Lenis({ lerp: 0.1, smoothWheel: true, wheelMultiplier: 1 });
      if (G) {
        lenis.on('scroll', ScrollTrigger.update);
        gsap.ticker.add(t => lenis.raf(t * 1000));
        gsap.ticker.lagSmoothing(0);
      } else {
        const raf = t => { lenis.raf(t); requestAnimationFrame(raf); };
        requestAnimationFrame(raf);
      }
      lenis.stop();
    });
  }
  let locks = 0;
  function lock(on) {
    locks = Math.max(0, locks + (on ? 1 : -1));
    const l = locks > 0;
    document.body.classList.toggle('lock', l);
    if (lenis) { if (l) lenis.stop(); else lenis.start(); }
    else root.style.overflow = l ? 'hidden' : '';
  }

  /* ---------- three.js sob demanda (abertura e grãos) ---------- */
  let threeP = null;
  function loadThree() {
    if (window.THREE) return Promise.resolve(window.THREE);
    if (!threeP) threeP = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/three@0.149.0/build/three.min.js';
      s.onload = () => (window.THREE ? res(window.THREE) : rej(new Error('three')));
      s.onerror = () => rej(new Error('three'));
      document.head.appendChild(s);
    });
    return threeP;
  }
  function webglOK() {
    try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); }
    catch (err) { return false; }
  }
  const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.decoding = 'async'; i.onload = () => res(i); i.onerror = rej; i.src = src; });

  /* ---------- abertura: filme gerado por IA, controlado pela rolagem ---------- */
  // quadros do vídeo em assets/media/hero/film; focus = ponto do quadro que fica visível ao recortar (x, y de 0 a 1)
  // celular e tablet em pé: o vídeo ocupa a parte de cima; no computador ele fica menor, sobre uma cópia desfocada
  const PHONE_MQ = matchMedia('(max-width:760px),(orientation:portrait) and (max-width:1100px)');
  const loader = $('#loader'), ldPct = $('#ldPct');
  const heroSec = $('#inicio'), cv = $('#heroCanvas');
  let heroP = 0, curP = 0, heroVis = true, raf = 0, ptx = 0, pty = 0, sx = 0, sy = 0, film = null;
  let ldGoal = 0, ldNow = 0;
  const ldSet = v => { ldGoal = Math.max(ldGoal, v); };
  (function ldTick() {
    if (!loader.isConnected) return;
    ldNow += (ldGoal - ldNow) * 0.09;
    if (ldGoal - ldNow < 0.002) ldNow = ldGoal;
    loader.style.setProperty('--p', ldNow.toFixed(3));
    ldPct.textContent = Math.round(ldNow * 100);
    requestAnimationFrame(ldTick);
  })();

  const chaps = $$('.chap');
  const CH = [[-1, 0, 0.1, 0.18], [0.2, 0.28, 0.42, 0.5], [0.5, 0.58, 0.7, 0.78], [0.78, 0.86, 2, 3]];
  const chapState = chaps.map(() => -1);
  function chapters(p) {
    chaps.forEach((el, k) => {
      const [a, b, c, d] = CH[k];
      let v = p <= a || p >= d ? 0 : p < b ? (p - a) / (b - a) : p <= c ? 1 : 1 - (p - c) / (d - c);
      v = Math.round(v * 1000) / 1000;
      if (v === chapState[k]) return;
      chapState[k] = v;
      el.style.opacity = v;
      el.style.transform = v >= 1 ? 'none' : `translate3d(0,${((1 - v) * 26).toFixed(1)}px,0)`;
      el.style.visibility = v <= 0.001 ? 'hidden' : 'visible';
      if (v < 0.5) el.setAttribute('aria-hidden', 'true'); else el.removeAttribute('aria-hidden');
    });
  }
  const cfill = $('.cfill'), cueTxt = $('#cueTxt');
  let cueLast = -1;
  function cue(p) {
    const q = Math.round(p * 100);
    if (q === cueLast) return;
    cueLast = q;
    cfill.style.transform = `scaleY(${(0.04 + p * 0.96).toFixed(3)})`;
    cueTxt.textContent = q >= 99 ? 'Continue rolando' : 'Role para descobrir';
  }
  function dropFilm(err) {
    if (err) console.warn('[lume] vídeo', err);
    if (film) { try { film.v.pause(); } catch (e) { /* nada */ } }
    film = null;
    root.classList.remove('scrub');
  }
  // vídeo da abertura: toca em loop; no computador um canvas minúsculo espelha o quadro e vira o fundo desfocado
  function heroVideo() {
    const v = $('#heroVid');
    if (!v) return null;
    const g = cv.getContext('2d');
    cv.width = 64; cv.height = 36;
    let lastBlur = 0;
    return {
      v,
      play() { const p = v.play(); if (p && p.catch) p.catch(() => {}); return p; },
      blur(now) {
        if (PHONE_MQ.matches || !g || v.readyState < 2 || now - lastBlur < 90) return;
        lastBlur = now;
        try { g.drawImage(v, 0, 0, cv.width, cv.height); } catch (e) { /* quadro ainda não disponível */ }
      },
      move(px, py) { v.style.translate = PHONE_MQ.matches ? '' : `${(-px * 16).toFixed(1)}px ${(-py * 10).toFixed(1)}px`; }
    };
  }
  function tick(now) {
    raf = 0;
    now = now || performance.now();
    curP = reduce ? heroP : curP + (heroP - curP) * 0.14;
    if (Math.abs(heroP - curP) < 0.0004) curP = heroP;
    sx += (ptx - sx) * 0.07; sy += (pty - sy) * 0.07;
    if (Math.abs(ptx - sx) < 0.0015) sx = ptx;
    if (Math.abs(pty - sy) < 0.0015) sy = pty;
    chapters(heroP);
    cue(heroP);
    if (film) { film.blur(now); if (fine) film.move(sx, sy); }
    if (heroVis && (film || curP !== heroP || sx !== ptx || sy !== pty)) raf = requestAnimationFrame(tick);
  }
  function kick() { if (!raf && heroVis) raf = requestAnimationFrame(tick); }

  function splitH1() {
    const h1 = $('#h1');
    h1.innerHTML = h1.textContent.trim().split(/\s+/).map(w => `<span class="w"><span>${esc(w)}</span></span>`).join(' ');
  }
  let introDone = false;
  function intro() {
    if (introDone) return;
    introDone = true;
    root.classList.add('ready');
    if (lenis && locks === 0) lenis.start();
    if (G) ScrollTrigger.refresh();
    if (!G || reduce) { loader.remove(); return; }
    gsap.timeline({ onComplete: () => loader.remove() })
      .to(loader, { yPercent: -100, duration: 1.05, ease: 'expo.inOut' })
      .fromTo('#hmedia', { scale: 1.06 }, { scale: 1, duration: 2.2, ease: 'expo.out', clearProps: 'transform' }, 0.35)
      .from('#h1 .w > span', { yPercent: 112, duration: 1.2, ease: 'expo.out', stagger: 0.05, clearProps: 'transform' }, 0.55)
      .from('.c1 .kicker, .c1 .lede, .c1 .hcta', { y: 26, duration: 1, ease: 'power3.out', stagger: 0.08, clearProps: 'transform' }, 0.75)
      .from('.nav', { yPercent: -100, duration: 0.9, ease: 'power3.out', clearProps: 'transform' }, 0.7);
  }
  async function bootHero() {
    ldSet(0.12);
    let cap = 0.55;
    const creep = setInterval(() => ldSet(Math.min(cap, ldGoal + 0.01)), 110);
    const v = $('#heroVid');
    if (v && !reduce) {
      film = heroVideo();
      cap = 0.9;
      const ok = await new Promise(res => {
        if (v.readyState >= 3) return res(true);
        v.addEventListener('canplay', () => res(true), { once: true });
        v.addEventListener('error', () => res(false), { once: true });
        setTimeout(() => res(v.readyState >= 2), 8000);
      });
      if (ok && film) {
        try { await v.play(); root.classList.add('scrub'); }
        catch (err) { dropFilm(err); }
      } else dropFilm('o vídeo não carregou');
    }
    clearInterval(creep);
    ldSet(1);
    await new Promise(r => setTimeout(r, 450));
    intro();
    kick();
  }
  function initHero() {
    splitH1();
    const heroIO = new IntersectionObserver(es => { heroVis = es.some(e => e.isIntersecting); if (film) { if (heroVis) film.play(); else film.v.pause(); } if (heroVis) kick(); }, { threshold: 0 });
    heroIO.observe(heroSec);
    if (G) ScrollTrigger.create({ trigger: heroSec, start: 'top top', end: 'bottom bottom', onUpdate: s => { heroP = s.progress; kick(); } });
    else addEventListener('scroll', () => { const r = heroSec.getBoundingClientRect(); heroP = clamp(-r.top / Math.max(1, r.height - innerHeight), 0, 1); kick(); }, { passive: true });
    if (fine && !reduce) heroSec.addEventListener('pointermove', e => { ptx = e.clientX / innerWidth - 0.5; pty = e.clientY / innerHeight - 0.5; kick(); }, { passive: true });
    document.addEventListener('visibilitychange', () => { if (film) { if (document.hidden) film.v.pause(); else if (heroVis) film.play(); } });
    bootHero();
    setTimeout(intro, 9000);
  }

  /* ---------- navegação ---------- */
  const nav = $('#nav'), prog = $('#prog'), mnav = $('#mnav'), menuTg = $('#menuTg');
  let lastY = scrollY, navTick = false;
  function navUpdate() {
    navTick = false;
    const y = scrollY;
    nav.classList.toggle('sc', y > 30);
    if (y > 220 && y > lastY + 4 && locks === 0) nav.classList.add('hide');
    else if (y < lastY - 4 || y <= 220) nav.classList.remove('hide');
    lastY = y;
    const max = root.scrollHeight - innerHeight;
    prog.style.transform = `scaleX(${max > 0 ? (y / max).toFixed(4) : 0})`;
  }
  function openMnav() { mnav.hidden = false; menuTg.setAttribute('aria-expanded', 'true'); lock(true); $('#mnavX').focus(); }
  function closeMnav() { if (mnav.hidden) return; mnav.hidden = true; menuTg.setAttribute('aria-expanded', 'false'); lock(false); }
  function initNav() {
    addEventListener('scroll', () => { if (!navTick) { navTick = true; requestAnimationFrame(navUpdate); } }, { passive: true });
    const themeIO = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) nav.dataset.on = e.target.dataset.nav; }, { rootMargin: '-4% 0px -95% 0px' });
    $$('[data-nav]').forEach(s => themeIO.observe(s));
    const linkIO = new IntersectionObserver(es => {
      for (const e of es) if (e.isIntersecting) $$('.links a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + e.target.id));
    }, { rootMargin: '-45% 0px -50% 0px' });
    ['inicio', 'graos', 'cardapio', 'dia', 'visite'].forEach(id => { const el = document.getElementById(id); if (el) linkIO.observe(el); });
    menuTg.addEventListener('click', openMnav);
    $('#mnavX').addEventListener('click', () => { closeMnav(); menuTg.focus(); });
    document.addEventListener('click', e => {
      const a = e.target.closest('a[href^="#"]');
      if (!a) return;
      const id = a.getAttribute('href').slice(1);
      const t = id && document.getElementById(id);
      if (!t) return;
      e.preventDefault();
      closeMnav();
      if (lenis) lenis.scrollTo(t, { offset: id === 'inicio' ? 0 : -70, duration: 1.4 });
      else t.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    });
  }

  /* ---------- cursor e botões magnéticos ---------- */
  function initCursor() {
    if (!fine || reduce) return;
    root.classList.add('has-cursor');
    const curEl = $('.cursor'), dot = $('.c-dot'), ring = $('.c-ring'), lab = $('.c-label');
    let mx = innerWidth / 2, my = innerHeight / 2, rx = mx, ry = my;
    addEventListener('pointermove', e => { mx = e.clientX; my = e.clientY; curEl.classList.add('on'); }, { passive: true });
    document.addEventListener('pointerleave', () => curEl.classList.remove('on'));
    document.addEventListener('pointerover', e => {
      const t = e.target.closest('[data-cursor],a,button,[role="tab"],label,select');
      const l = (t && t.dataset.cursor) || '';
      ring.classList.toggle('big', !!t && !l);
      ring.classList.toggle('lab', !!l);
      lab.textContent = l;
      curEl.classList.toggle('dk', !!e.target.closest('.dark'));
    });
    const loop = () => {
      rx += (mx - rx) * 0.2; ry += (my - ry) * 0.2;
      dot.style.transform = `translate3d(${mx}px,${my}px,0)`;
      ring.style.transform = `translate3d(${rx.toFixed(1)}px,${ry.toFixed(1)}px,0)`;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    if (G) $$('[data-magnetic]').forEach(el => {
      const xTo = gsap.quickTo(el, 'x', { duration: 0.5, ease: 'power3.out' });
      const yTo = gsap.quickTo(el, 'y', { duration: 0.5, ease: 'power3.out' });
      el.addEventListener('pointermove', e => { const r = el.getBoundingClientRect(); xTo((e.clientX - r.left - r.width / 2) * 0.25); yTo((e.clientY - r.top - r.height / 2) * 0.35); });
      el.addEventListener('pointerleave', () => { xTo(0); yTo(0); });
    });
  }

  /* ---------- números da casa e entradas ---------- */
  function initFacts() {
    if (!G || reduce) return;
    $$('[data-count]').forEach(el => {
      const end = +el.dataset.count;
      ScrollTrigger.create({ trigger: el, start: 'top 90%', once: true, onEnter: () => {
        const o = { v: 0 };
        gsap.to(o, { v: end, duration: 1.6, ease: 'power3.out', onUpdate: () => { el.textContent = Math.round(o.v); } });
      } });
    });
    $$('[data-reveal]').forEach(el => gsap.from(el, { y: 50, duration: 1.2, ease: 'expo.out', clearProps: 'transform', scrollTrigger: { trigger: el, start: 'top 92%', once: true } }));
  }
  function initMarquee() {
    const mq = $('#mqTrack');
    mq.innerHTML += mq.innerHTML;
    if (reduce) return;
    let x = 0, dir = 1, half = 0, vis = false, v = 0, lastS = scrollY;
    const measure = () => { half = mq.scrollWidth / 2; };
    measure();
    addEventListener('resize', measure);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);
    const mqIO = new IntersectionObserver(es => { vis = es.some(e => e.isIntersecting); }, { rootMargin: '100px 0px' });
    mqIO.observe(mq);
    const step = () => {
      const s = scrollY, dv = s - lastS;
      lastS = s;
      if (dv) dir = dv > 0 ? 1 : -1;
      v = lerp(v, Math.min(Math.abs(dv), 80), 0.1);
      if (vis && half) {
        x -= (0.7 + v * 0.22) * dir;
        if (x <= -half) x += half;
        if (x > 0) x -= half;
        mq.style.transform = `translate3d(${x.toFixed(2)}px,0,0)`;
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /* ---------- grãos: perfis, torra e cena 3D ---------- */
  const TORRAS = [
    { notas: 'Acidez viva, notas florais e cítricas, corpo leve. Brilha no coado.', d: [-0.4, 1.2, -1.2] },
    { notas: 'Doçura de caramelo, corpo redondo e acidez macia. É a torra da casa.', d: [0, 0, 0] },
    { notas: 'Chocolate amargo, corpo intenso e final longo. Pede leite vaporizado.', d: [-0.8, -1.8, 1.2] }
  ];
  let roast = 1, beans = null;
  const graos = $('#graos'), roastEl = $('#roast');
  function setRoast(t, user) {
    roast = t;
    $$('[data-roast]', roastEl).forEach(b => { const on = +b.dataset.roast === t; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; });
    roastEl.style.setProperty('--i', t);
    $('#roastNotes').textContent = TORRAS[t].notas;
    if (beans) beans.roast(t, user);
  }
  function initGraos() {
    roastEl.addEventListener('click', e => { const b = e.target.closest('[data-roast]'); if (b) setRoast(+b.dataset.roast, true); });
    roastEl.addEventListener('keydown', e => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const t = clamp(roast + (e.key === 'ArrowRight' ? 1 : -1), 0, 2);
      setRoast(t, true);
      roastEl.querySelector(`[data-roast="${t}"]`).focus();
    });
    setRoast(1, false);
    const beansIO = new IntersectionObserver(es => {
      if (!es.some(e => e.isIntersecting)) return;
      beansIO.disconnect();
      if (!webglOK()) { graos.classList.add('no3d'); return; }
      loadThree().then(() => safe('3d', initBeans)).catch(() => graos.classList.add('no3d'));
    }, { rootMargin: '900px 0px' });
    beansIO.observe(graos);
  }
  function beanGeo(T) {
    const g = new T.SphereGeometry(1, 96, 64), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), z = p.getZ(i);
      const y = p.getY(i);
      x *= 0.74;
      if (z > 0) {
        z *= 0.3;
        const sx = x - 0.06 * Math.sin(y * 3.4);
        z -= Math.exp(-(sx * sx) / 0.0035) * 0.17 * (1 - y * y);
      } else z *= 0.5;
      p.setXYZ(i, x, y, z);
    }
    g.computeVertexNormals();
    return g;
  }
  function initBeans() {
    const T = window.THREE;
    if (!T) { graos.classList.add('no3d'); return; }
    if (T.ColorManagement && 'legacyMode' in T.ColorManagement) T.ColorManagement.legacyMode = false;
    const canvas = $('#beansCanvas'), box = $('#g3d');
    let renderer;
    try { renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }); }
    catch (err) { graos.classList.add('no3d'); return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setClearColor(0x000000, 0);
    const scene = new T.Scene();
    const cam = new T.PerspectiveCamera(30, 1, 0.1, 80);
    cam.position.set(0, 0.3, 14);
    const pm = new T.PMREMGenerator(renderer);
    const env = new T.Scene();
    env.add(new T.Mesh(new T.SphereGeometry(20, 24, 12), new T.MeshBasicMaterial({ color: 0x1a120c, side: T.BackSide })));
    const soft = (w, h, col, k, x, y, z) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(col).multiplyScalar(k), side: T.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m);
    };
    soft(12, 6, 0xffe2c6, 5, -8, 9, 7);
    soft(9, 9, 0xffa24a, 2.4, 10, 1, -8);
    soft(16, 3, 0xffffff, 0.9, 0, -10, 5);
    scene.environment = pm.fromScene(env, 0.04).texture;
    pm.dispose();
    const key = new T.DirectionalLight(0xffe6cc, 2.2); key.position.set(-6, 8, 7); scene.add(key);
    const rim = new T.DirectionalLight(0xffb45e, 2.6); rim.position.set(7, 3, -6); scene.add(rim);
    scene.add(new T.AmbientLight(0x2a1a10, 1));
    const ROAST = [{ c: 0x8c5a32, r: 0.62, cc: 0.04 }, { c: 0x4e2c19, r: 0.46, cc: 0.32 }, { c: 0x1f1009, r: 0.3, cc: 0.9 }];
    const R0 = ROAST[roast];
    const mat = new T.MeshPhysicalMaterial({ color: R0.c, roughness: R0.r, metalness: 0, clearcoat: R0.cc, clearcoatRoughness: 0.32, sheen: 0.25, sheenColor: new T.Color(0x9a6a44), sheenRoughness: 0.6 });
    const N = innerWidth < 760 ? 46 : 100;
    const mesh = new T.InstancedMesh(beanGeo(T), mat, N);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    const grp = new T.Group();
    grp.add(mesh);
    grp.rotation.z = -0.12;
    scene.add(grp);
    const rnd = (a, b) => a + Math.random() * (b - a);
    const B = Array.from({ length: N }, () => ({
      r: rnd(0.9, 4.8), a: rnd(0, 6.283), y: rnd(-3.3, 3.3), w: rnd(0.06, 0.16), s: rnd(0.3, 0.52), ph: rnd(0, 6.283),
      q: new T.Quaternion().setFromEuler(new T.Euler(rnd(0, 6.3), rnd(0, 6.3), rnd(0, 6.3))),
      ax: new T.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(), sp: rnd(0.25, 0.9)
    }));
    const o3 = new T.Object3D(), dq = new T.Quaternion();
    let cx = 2.6, xs = 1.95, boost = 0.8, last = performance.now(), running = false, mx = 0, my = 0, cxm = 0, cym = 0, spin = 0, spinT = 0;
    function size() {
      const w = box.clientWidth, h = box.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      cam.aspect = w / h;
      cam.fov = w < 760 ? 42 : 30;
      cam.updateProjectionMatrix();
      cx = w < 760 ? 0 : 0.6;
      xs = w < 760 ? 1 : 1.95;
    }
    size();
    function step(now) {
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      boost *= Math.pow(0.25, dt);
      const k = 1 + boost * 7;
      spin += (spinT - spin) * 0.06;
      for (let i = 0; i < N; i++) {
        const b = B[i];
        b.a += b.w * dt * k;
        const an = b.a + spin;
        o3.position.set(Math.cos(an) * b.r * xs, b.y + Math.sin(now * 0.0005 + b.ph) * 0.3, Math.sin(an) * b.r * 0.62);
        dq.setFromAxisAngle(b.ax, b.sp * dt * k);
        b.q.premultiply(dq);
        o3.quaternion.copy(b.q);
        o3.scale.setScalar(b.s * (1 + boost * 0.12));
        o3.updateMatrix();
        mesh.setMatrixAt(i, o3.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      cxm += (mx - cxm) * 0.05; cym += (my - cym) * 0.05;
      grp.position.set(cx, 0, -1.5);
      grp.rotation.x = 0.22 + cym * 0.12;
      grp.rotation.y = cxm * 0.12;
      cam.position.x = cxm * 1.1;
      cam.position.y = 0.3 - cym * 0.8;
      cam.lookAt(cx * 0.55, 0, 0);
      renderer.render(scene, cam);
    }
    const loop = now => { if (!running) return; step(now); requestAnimationFrame(loop); };
    const visIO = new IntersectionObserver(es => {
      const v = es.some(e => e.isIntersecting);
      if (v && !running && !reduce) { running = true; last = performance.now(); requestAnimationFrame(loop); }
      else if (!v) running = false;
    }, { threshold: 0 });
    visIO.observe(box);
    step(performance.now());
    addEventListener('resize', () => { size(); if (!running) step(performance.now()); });
    graos.addEventListener('pointermove', e => { mx = (e.clientX / innerWidth - 0.5) * 2; my = (e.clientY / innerHeight - 0.5) * 2; }, { passive: true });
    if (G && !reduce) ScrollTrigger.create({ trigger: graos, start: 'top bottom', end: 'bottom top', onUpdate: s => { spinT = s.progress * 2.4; } });
    beans = {
      roast(t, user) {
        const R = ROAST[t], c0 = mat.color.clone(), c1 = new T.Color(R.c), r0 = mat.roughness, k0 = mat.clearcoat;
        const apply = q => { mat.color.copy(c0).lerp(c1, q); mat.roughness = lerp(r0, R.r, q); mat.clearcoat = lerp(k0, R.cc, q); if (!running) step(performance.now()); };
        if (G && !reduce) { const o = { q: 0 }; gsap.to(o, { q: 1, duration: 0.9, ease: 'power2.out', onUpdate: () => apply(o.q) }); }
        else apply(1);
        if (user) boost = 1;
      },
      burst() { boost = 1; }
    };
  }

  /* ---------- cardápio ---------- */
  const LAYER = { espresso: ['#3A2215', 'espresso'], leite: ['#E9DAC2', 'leite vaporizado'], espuma: ['#FFFBF3', 'espuma'], calda: ['#D6A05E', 'calda de baunilha'], coado: ['#6A4127', 'café coado'], tonica: ['#DCE6EE', 'água tônica'], cold: ['#2A170C', 'cold brew'] };
  const MENU = [
    { id: 'croissant', cat: 'padaria', nome: 'Croissant de manteiga', desc: 'Manteiga francesa, laminado à mão em três dobras. Casca que estala e miolo em favo de mel.', preco: 16, img: 1, tag: 'Mais pedido', par: 'cortado' },
    { id: 'cappuccino', cat: 'cafes', nome: 'Cappuccino', desc: 'Espresso da casa, leite vaporizado e espuma sedosa em partes iguais.', preco: 15, img: 1, par: 'croissant de manteiga' },
    { id: 'nata', cat: 'confeitaria', nome: 'Pastel de nata', desc: 'Massa folhada fina e creme de gemas, tostado no forno bem quente. Receita de família portuguesa.', preco: 12, img: 1, tag: 'Mais pedido', par: 'espresso' },
    { id: 'paodequeijo', cat: 'padaria', nome: 'Pão de queijo da Canastra', desc: 'Polvilho azedo e queijo canastra meia-cura. Porção com quatro.', preco: 14, img: 1, tag: 'Sem glúten', par: 'espresso' },
    { id: 'sonho', cat: 'confeitaria', nome: 'Sonho de creme', desc: 'Brioche frito na hora, açúcar por fora e recheio generoso de creme de baunilha.', preco: 13, img: 1, tag: 'Clássico', par: 'cappuccino' },
    { id: 'flatwhite', cat: 'cafes', nome: 'Flat white', desc: 'Espresso duplo e leite com microespuma fina e brilhante.', preco: 16, img: 1, par: 'pain au chocolat' },
    { id: 'pistache', cat: 'padaria', nome: 'Croissant de pistache', desc: 'Recheio cremoso de pistache e pistache torrado por cima.', preco: 24, img: 1, tag: 'Da estação', par: 'coado no V60' },
    { id: 'cenoura', cat: 'confeitaria', nome: 'Bolo de cenoura', desc: 'Fatia alta e fofinha com cobertura de brigadeiro de chocolate 70%.', preco: 16, img: 1, par: 'espresso' },
    { id: 'tonica', cat: 'cafes', nome: 'Cold brew tônica', desc: 'Café extraído a frio por 18 horas sobre água tônica e casca de laranja.', preco: 19, img: 1, par: 'focaccia' },
    { id: 'painchoc', cat: 'padaria', nome: 'Pain au chocolat', desc: 'A massa do croissant com duas barras de chocolate 70% cacau.', preco: 18, img: 1, par: 'flat white' },
    { id: 'levain', cat: 'padaria', nome: 'Pão de fermentação natural', desc: '48 horas de fermentação, farinha de moinho de pedra e casca caramelizada. Inteiro, 800 g.', preco: 38, img: 1, tag: 'Vegano', par: 'manteiga da casa' },
    { id: 'brioche', cat: 'padaria', nome: 'Brioche', desc: 'Brioche à tête com manteiga e ovos caipiras, macio e dourado.', preco: 14, img: 1, par: 'latte de baunilha' },
    { id: 'focaccia', cat: 'padaria', nome: 'Focaccia de alecrim', desc: 'Fermentação de 24 horas, azeite extravirgem, alecrim e tomate-cereja assado.', preco: 18, img: 1, tag: 'Vegano', par: 'cold brew tônica' },
    { id: 'croque', cat: 'padaria', nome: 'Croque-monsieur', desc: 'No pão de fermentação natural, com presunto, gruyère e bechamel gratinado.', preco: 34, img: 1, par: 'coado no V60' },
    { id: 'tartelete', cat: 'confeitaria', nome: 'Tartelete de frutas vermelhas', desc: 'Massa sablée, creme de baunilha e frutas frescas do dia.', preco: 26, img: 1, par: 'latte de baunilha' },
    { id: 'canela', cat: 'confeitaria', nome: 'Caracol de canela', desc: 'Massa brioche enrolada com canela e açúcar mascavo, cobertura de cream cheese.', preco: 19, img: 1, par: 'cappuccino' },
    { id: 'kouign', cat: 'confeitaria', nome: 'Kouign-amann', desc: 'Massa folhada da Bretanha com manteiga e açúcar caramelizado. Crocante por fora, macia por dentro.', preco: 22, img: 1, par: 'flat white' },
    { id: 'eclair', cat: 'confeitaria', nome: 'Éclair de café', desc: 'Massa choux, creme de café torrado aqui e glaçagem de espresso.', preco: 21, img: 1, tag: 'Novo', par: 'cortado' },
    { id: 'limao', cat: 'confeitaria', nome: 'Torta de limão', desc: 'Massa sablée, creme de limão-siciliano e merengue italiano maçaricado.', preco: 24, img: 1, par: 'coado no V60' },
    { id: 'cookie', cat: 'confeitaria', nome: 'Cookie de chocolate', desc: 'Manteiga tostada, pedaços de chocolate 70% e flor de sal.', preco: 15, img: 1, par: 'latte gelado' },
    { id: 'espresso', cat: 'cafes', nome: 'Espresso', desc: 'A origem da semana: 18 g de café para 36 ml na xícara.', preco: 9, img: 1, par: 'bolo de cenoura' },
    { id: 'cortado', cat: 'cafes', nome: 'Cortado', desc: 'Espresso duplo com a mesma medida de leite vaporizado.', preco: 11, img: 1, par: 'croissant de manteiga' },
    { id: 'latte', cat: 'cafes', nome: 'Latte de baunilha', desc: 'Calda de baunilha feita aqui, espresso e bastante leite vaporizado.', preco: 18, img: 1, par: 'brioche' },
    { id: 'v60', cat: 'cafes', nome: 'Coado no V60', desc: 'Filtrado na hora, com a origem que você escolher no balcão.', preco: 17, img: 1, par: 'croissant de pistache' },
    { id: 'chocolate', cat: 'cafes', nome: 'Chocolate quente', desc: 'Chocolate 70% derretido no leite vaporizado, com chantilly e cacau.', preco: 19, img: 1, par: 'sonho de creme' },
    { id: 'affogato', cat: 'cafes', nome: 'Affogato', desc: 'Sorvete de baunilha da casa afogado num espresso duplo.', preco: 22, img: 1, tag: 'Novo', par: 'cookie de chocolate' },
    { id: 'lattegelado', cat: 'cafes', nome: 'Latte gelado', desc: 'Espresso duplo, leite gelado e gelo. Refrescante sem perder o café.', preco: 17, img: 1, par: 'cookie de chocolate' }
  ];
  const byId = Object.fromEntries(MENU.map(m => [m.id, m]));
  const GLASS = 'M22 16 L30 134 Q31 142 39 142 L81 142 Q89 142 90 134 L98 16';
  const GLASS_IN = 'M24 18 L31.6 132.4 Q32.6 139.4 39.4 139.4 L80.6 139.4 Q87.4 139.4 88.4 132.4 L96 18 Z';
  function diagram(it) {
    const top = 20, bot = 139.4, span = bot - top;
    let y = bot;
    const parts = it.layers.map(([k, f]) => { const h = span * it.fill * f; y -= h; return { k, y, h }; });
    const rects = parts.map(p => `<rect x="20" y="${p.y.toFixed(1)}" width="80" height="${(p.h + 0.8).toFixed(1)}" fill="${LAYER[p.k][0]}"/>`).join('');
    const lab = parts.map(p => ({ t: LAYER[p.k][1], c: p.y + p.h / 2 })).sort((a, b) => a.c - b.c);
    for (let i = 1; i < lab.length; i++) if (lab[i].c - lab[i - 1].c < 17) lab[i].c = lab[i - 1].c + 17;
    const labels = lab.map(l => `<line x1="93" x2="111" y1="${l.c.toFixed(1)}" y2="${l.c.toFixed(1)}"/><text x="116" y="${(l.c + 4.5).toFixed(1)}">${l.t}</text>`).join('');
    return `<svg class="dg" viewBox="0 0 220 156" role="img" aria-label="Na xícara: ${lab.map(l => l.t).join(', ')}"><clipPath id="cl-${it.id}"><path d="${GLASS_IN}"/></clipPath><g clip-path="url(#cl-${it.id})">${rects}</g><path class="glass" d="${GLASS}"/>${labels}</svg>`;
  }
  const cardHtml = it => `<article class="card${it.layers ? ' card-dg' : ''}" data-cat="${it.cat}" data-id="${it.id}"><div class="cm"${it.img ? ' data-cursor="+"' : ''}>${it.img ? `<img src="assets/media/menu/${it.id}.webp" alt="${esc(it.nome)}" loading="lazy" decoding="async" width="640" height="640">` : diagram(it)}<span class="gl" aria-hidden="true"></span>${it.tag ? `<span class="tg">${esc(it.tag)}</span>` : ''}</div><div class="cb"><div class="ct"><h3>${esc(it.nome)}</h3><span class="pr">${money(it.preco)}</span></div><p>${esc(it.desc)}</p>${it.par ? `<p class="par">Harmoniza com ${esc(it.par)}</p>` : ''}<button class="add" type="button" data-add="${it.id}" aria-label="Adicionar ${esc(it.nome)} à sacola"><svg aria-hidden="true"><use href="#i-plus"/></svg><span>Adicionar</span></button></div></article>`;
  const mgrid = $('#mgrid'), tabs = $('#tabs'), tink = $('#tink');
  function moveInk() {
    const b = tabs.querySelector('[aria-selected="true"]');
    if (!b) return;
    tink.style.width = b.offsetWidth + 'px';
    tink.style.transform = `translateX(${b.offsetLeft}px)`;
  }
  const LIMIT = 9;
  let showAll = false;
  function filterMenu(cat, animate) {
    const cards = $$('.card', mgrid);
    const first = new Map(cards.map(c => [c, c.hidden ? null : c.getBoundingClientRect()]));
    const cap = cat === 'todos' && !showAll;
    let k = 0;
    cards.forEach(c => {
      const inCat = cat === 'todos' || c.dataset.cat === cat;
      c.hidden = !inCat || (cap && k >= LIMIT);
      if (inCat) k++;
    });
    const box = $('#mmoreBox');
    if (box) box.hidden = !(cap && k > LIMIT);
    if (animate && !reduce) {
      let n = 0;
      cards.forEach(c => {
        if (c.hidden) return;
        const f = first.get(c), l = c.getBoundingClientRect();
        if (!f) c.animate([{ transform: 'translateY(28px) scale(.96)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 560, delay: 40 * n++, easing: 'cubic-bezier(.2,.7,.1,1)', fill: 'backwards' });
        else {
          const dx = f.left - l.left, dy = f.top - l.top;
          if (dx || dy) c.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], { duration: 620, easing: 'cubic-bezier(.2,.7,.1,1)' });
        }
      });
    }
    if (G) ScrollTrigger.refresh();
  }
  function selectTab(b, animate) {
    $$('[role="tab"]', tabs).forEach(t => { const on = t === b; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
    moveInk();
    filterMenu(b.dataset.cat, animate);
  }
  const nav0 = () => nav;
  function fly(card) {
    if (reduce || !card) { bump(); return; }
    const src = card.querySelector('.cm img');
    const r = (src || card.querySelector('.cm')).getBoundingClientRect();
    const navEl = nav0();
    const hiddenBy = (() => { try { return new DOMMatrixReadOnly(getComputedStyle(navEl).transform).m42; } catch (err) { return 0; } })();
    navEl.classList.remove('hide');
    const tgt = $('#bagBtn').getBoundingClientRect();
    const n = src ? src.cloneNode() : document.createElement('div');
    n.className = 'fly';
    n.removeAttribute('loading');
    n.setAttribute('aria-hidden', 'true');
    const s0 = Math.min(r.width, 120);
    n.style.width = s0 + 'px';
    n.style.height = s0 + 'px';
    document.body.appendChild(n);
    const x0 = r.left + r.width / 2 - s0 / 2, y0 = r.top + r.height / 2 - s0 / 2;
    const x1 = tgt.left + tgt.width / 2 - s0 / 2, y1 = tgt.top - hiddenBy + tgt.height / 2 - s0 / 2;
    const a = n.animate([
      { transform: `translate(${x0}px,${y0}px) scale(1)`, opacity: 1 },
      { transform: `translate(${(x0 + x1) / 2}px,${Math.min(y0, y1) - 120}px) scale(.55)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${x1}px,${y1}px) scale(.12)`, opacity: 0.3 }
    ], { duration: 820, easing: 'cubic-bezier(.5,0,.2,1)' });
    a.onfinish = () => { n.remove(); bump(); };
  }
  function bump() {
    const b = $('#bagCount');
    b.classList.remove('bump');
    void b.offsetWidth;
    b.classList.add('bump');
    setTimeout(() => b.classList.remove('bump'), 450);
  }
  function initMenu() {
    mgrid.innerHTML = MENU.map(cardHtml).join('');
    const saved = store.get('lume-tab', 'todos');
    const start = tabs.querySelector(`[data-cat="${saved}"]`) || tabs.querySelector('[data-cat="todos"]');
    selectTab(start, false);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(moveInk);
    addEventListener('resize', moveInk);
    const moreBtn = $('#mMore');
    if (moreBtn) moreBtn.addEventListener('click', () => {
      showAll = true;
      moreBtn.setAttribute('aria-expanded', 'true');
      filterMenu('todos', true);
      const nxt = $$('.card', mgrid)[LIMIT];
      if (nxt) { const btn = nxt.querySelector('[data-add]'); if (btn) btn.focus({ preventScroll: true }); }
    });
    tabs.addEventListener('click', e => {
      const b = e.target.closest('[role="tab"]');
      if (!b || b.getAttribute('aria-selected') === 'true') return;
      selectTab(b, true);
      store.set('lume-tab', b.dataset.cat);
    });
    tabs.addEventListener('keydown', e => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const all = $$('[role="tab"]', tabs), i = all.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault();
      const b = all[(i + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length];
      b.focus(); selectTab(b, true); store.set('lume-tab', b.dataset.cat);
    });
    mgrid.addEventListener('click', e => {
      let btn = e.target.closest('[data-add]');
      if (!btn) { const m = e.target.closest('.cm[data-cursor]'); if (m) btn = m.closest('.card').querySelector('[data-add]'); }
      if (!btn) return;
      addToBag(btn.dataset.add, btn.closest('.card'));
      const span = btn.querySelector('span'), use = btn.querySelector('use');
      btn.classList.add('done'); span.textContent = 'Na sacola'; use.setAttribute('href', '#i-check');
      clearTimeout(btn._t);
      btn._t = setTimeout(() => { btn.classList.remove('done'); span.textContent = 'Adicionar'; use.setAttribute('href', '#i-plus'); }, 1600);
    });
    if (fine && !reduce) {
      mgrid.addEventListener('pointermove', e => {
        const m = e.target.closest('.cm');
        if (!m) return;
        const r = m.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        m.parentElement.classList.add('tilting');
        m.style.setProperty('--ry', ((x - 0.5) * 12).toFixed(2) + 'deg');
        m.style.setProperty('--rx', ((0.5 - y) * 10).toFixed(2) + 'deg');
        m.style.setProperty('--gx', (x * 100).toFixed(1) + '%');
        m.style.setProperty('--gy', (y * 100).toFixed(1) + '%');
      });
      mgrid.addEventListener('pointerout', e => {
        const m = e.target.closest('.cm');
        if (!m || m.contains(e.relatedTarget)) return;
        m.parentElement.classList.remove('tilting');
        m.style.setProperty('--rx', '0deg');
        m.style.setProperty('--ry', '0deg');
      });
    }
  }

  /* ---------- sacola ---------- */
  let bag = store.get('lume-bag', {});
  if (!bag || typeof bag !== 'object') bag = {};
  for (const k of Object.keys(bag)) if (!byId[k] || !(bag[k] > 0)) delete bag[k];
  const bagEl = $('#bag'), blist = $('#blist'), bempty = $('#bempty'), btot = $('#btot'), bsend = $('#bsend'), pickup = $('#pickup');
  let bagReturn = null;
  const bagLines = () => Object.keys(bag).map(id => ({ it: byId[id], q: bag[id] }));
  const bagTotal = lines => lines.reduce((s, l) => s + l.q * l.it.preco, 0);
  function orderText(lines) {
    if (!lines.length) return '';
    const when = pickup.selectedIndex >= 0 ? pickup.options[pickup.selectedIndex].text.toLowerCase() : '';
    return `Olá, Lume! Quero fazer um pedido para retirar no balcão${when ? ' (' + when + ')' : ''}:\n` + lines.map(l => `• ${l.q}× ${l.it.nome} (${money(l.q * l.it.preco)})`).join('\n') + `\nTotal: ${money(bagTotal(lines))}`;
  }
  function renderBag() {
    const lines = bagLines();
    const count = lines.reduce((s, l) => s + l.q, 0);
    $('#bagCount').textContent = count;
    $('#bagBtn').setAttribute('aria-label', `Abrir sacola, ${count} ${count === 1 ? 'item' : 'itens'}`);
    blist.hidden = !lines.length;
    bempty.hidden = !!lines.length;
    blist.innerHTML = lines.map(({ it, q }) => `<li><span class="bth">${it.img ? `<img src="assets/media/menu/${it.id}.webp" alt="" width="56" height="56">` : '<svg aria-hidden="true"><use href="#i-mark"/></svg>'}</span><div class="bn"><b>${esc(it.nome)}</b><span>${money(it.preco * q)}</span></div><div class="qty"><button type="button" data-q="${it.id}" data-d="-1" aria-label="Tirar um ${esc(it.nome)}"><svg aria-hidden="true"><use href="#i-minus"/></svg></button><output>${q}</output><button type="button" data-q="${it.id}" data-d="1" aria-label="Mais um ${esc(it.nome)}"><svg aria-hidden="true"><use href="#i-plus"/></svg></button></div></li>`).join('');
    btot.textContent = money(bagTotal(lines));
    const msg = orderText(lines);
    bsend.href = msg ? 'https://wa.me/?text=' + encodeURIComponent(msg) : '#';
    bsend.setAttribute('aria-disabled', String(!lines.length));
    $('#bcopy').disabled = !lines.length;
  }
  function saveBag() { store.set('lume-bag', bag); renderBag(); }
  function addToBag(id, card) {
    bag[id] = Math.min(20, (bag[id] || 0) + 1);
    saveBag();
    fly(card);
    toast(`${byId[id].nome} na sacola`);
  }
  function pickupSlots() {
    const n = spNow(), out = [];
    const o = HOURS[n.wd][0], c = HOURS[n.wd][1];
    for (let m = Math.max(o + 15, Math.ceil((n.min + 20) / 15) * 15); m <= c - 15 && out.length < 24; m += 15) out.push(['h' + m, 'Hoje, ' + hhmm(m)]);
    if (!out.length) {
      const nx = HOURS[(n.wd + 1) % 7];
      for (let m = nx[0] + 15; m <= nx[1] - 15 && out.length < 24; m += 15) out.push(['a' + m, 'Amanhã, ' + hhmm(m)]);
    }
    return out;
  }
  function renderPickup() {
    const keep = pickup.value, s = pickupSlots();
    pickup.innerHTML = s.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
    if (s.some(x => x[0] === keep)) pickup.value = keep;
  }
  function openBag() {
    renderPickup();
    renderBag();
    bagReturn = document.activeElement;
    bagEl.classList.add('open');
    bagEl.setAttribute('aria-hidden', 'false');
    lock(true);
    setTimeout(() => bagEl.querySelector('.bhead .x').focus(), 60);
  }
  function closeBag() {
    if (!bagEl.classList.contains('open')) return;
    bagEl.classList.remove('open');
    bagEl.setAttribute('aria-hidden', 'true');
    lock(false);
    if (bagReturn && bagReturn.focus) bagReturn.focus();
  }
  function trap(e, box) {
    const f = $$('a[href],button:not([disabled]),select,input,textarea', box).filter(x => x.offsetParent !== null && x.getAttribute('aria-disabled') !== 'true');
    if (!f.length) return;
    const a = f[0], z = f[f.length - 1];
    if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
    else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
  }
  function initBag() {
    renderPickup();
    renderBag();
    $('#bagBtn').addEventListener('click', openBag);
    bagEl.addEventListener('click', e => {
      if (e.target.closest('[data-close-bag]')) { closeBag(); return; }
      const q = e.target.closest('[data-q]');
      if (!q) return;
      const id = q.dataset.q, d = q.dataset.d;
      const nq = (bag[id] || 0) + +d;
      if (nq <= 0) delete bag[id]; else bag[id] = Math.min(20, nq);
      saveBag();
      const again = blist.querySelector(`[data-q="${id}"][data-d="${d}"]`);
      (again || bagEl.querySelector('.bhead .x')).focus();
    });
    pickup.addEventListener('change', renderBag);
    $('#bcopy').addEventListener('click', () => { const lines = bagLines(); if (lines.length) copyText(orderText(lines)); });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') { closeBag(); closeMnav(); }
      if (e.key === 'Tab' && bagEl.classList.contains('open')) trap(e, bagEl.querySelector('.bpanel'));
    });
  }

  /* ---------- um dia na lume: cards com fotos ---------- */
  function initDia() {
    const row = $('#drow');
    if (!row) return;
    const cards = $$('.dcard', row);
    // no celular a fileira rola de lado: o card atual é o que está no começo dela
    const edge = () => row.getBoundingClientRect().left + (parseFloat(getComputedStyle(row).paddingLeft) || 0);
    const cur = () => {
      const x0 = edge();
      let best = 0, bd = Infinity;
      cards.forEach((c, k) => { const d = Math.abs(c.getBoundingClientRect().left - x0); if (d < bd) { bd = d; best = k; } });
      return best;
    };
    const go = dir => {
      const nxt = cards[clamp(cur() + dir, 0, cards.length - 1)];
      row.scrollTo({ left: row.scrollLeft + nxt.getBoundingClientRect().left - edge(), behavior: reduce ? 'auto' : 'smooth' });
    };
    const prev = $('#dPrev'), next = $('#dNext');
    if (prev) prev.addEventListener('click', () => go(-1));
    if (next) next.addEventListener('click', () => go(1));
    // setas apagadas quando não há mais para onde ir
    const sync = () => {
      if (!prev || !next) return;
      const max = row.scrollWidth - row.clientWidth;
      prev.disabled = row.scrollLeft <= 2;
      next.disabled = row.scrollLeft >= max - 2;
    };
    row.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    sync();
    if (!G || reduce) return;
    gsap.from(cards, { y: 60, opacity: 0, duration: 1.1, ease: 'expo.out', stagger: 0.1, clearProps: 'transform,opacity', scrollTrigger: { trigger: row, start: 'top 85%', once: true } });
  }

  /* ---------- visite: fachada, horários, status ---------- */
  function renderHours() {
    const n = spNow();
    const groups = [{ d: [1, 2, 3, 4, 5], t: 'Segunda a sexta', h: HOURS[1] }, { d: [6], t: 'Sábado', h: HOURS[6] }, { d: [0], t: 'Domingo', h: HOURS[0] }];
    $('#hours').innerHTML = groups.map(g => { const today = g.d.includes(n.wd); return `<div${today ? ' class="today"' : ''}><span>${g.t}${today ? ' (hoje)' : ''}</span><span>${hLabel(g.h[0])} às ${hLabel(g.h[1])}</span></div>`; }).join('');
    const s = openStatus(), el = $('#openStatus');
    el.classList.toggle('closed', !s.open);
    el.querySelector('span').textContent = s.text;
  }
  function initVisite() {
    renderHours();
    if (!G || reduce) return;
    const fac = $('#facade'), fimg = fac.querySelector('img');
    const st = { p: 0 };
    const apply = () => {
      const p = 1 - (1 - st.p) ** 2;
      const w = fac.clientWidth, side = lerp(20, 0, p), top = lerp(7, 0, p);
      const r = lerp((w * (1 - side / 50)) / 2, 28, p);
      fac.style.clipPath = `inset(${top.toFixed(2)}% ${side.toFixed(2)}% 0% ${side.toFixed(2)}% round ${r.toFixed(1)}px ${r.toFixed(1)}px 28px 28px)`;
      fimg.style.transform = `scale(${lerp(1.18, 1, p).toFixed(4)})`;
    };
    gsap.to(st, { p: 1, ease: 'none', onUpdate: apply, scrollTrigger: { trigger: fac, start: 'top 92%', end: 'center 50%', scrub: true } });
    apply();
    addEventListener('resize', apply);
  }

  /* ---------- reserva ---------- */
  const res = $('#res'), resDays = $('#resDays'), resTimes = $('#resTimes');
  const DOW = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  const DOWL = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
  let rDay = 0, rTime = null, rPpl = 2, rDays = [], resText = '', resReturn = null;
  function buildDays() {
    const n = spNow(), base = Date.UTC(n.y, n.mo - 1, n.d);
    rDays = Array.from({ length: 8 }, (_, i) => {
      const dt = new Date(base + i * 864e5), wd = dt.getUTCDay();
      return { i, wd, label: i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : DOW[wd], sub: String(dt.getUTCDate()).padStart(2, '0') + '/' + String(dt.getUTCMonth() + 1).padStart(2, '0') };
    });
  }
  function slotsFor(i) {
    const d = rDays[i], o = HOURS[d.wd][0], c = HOURS[d.wd][1], now = spNow().min, out = [];
    for (let m = o + 30; m <= c - 60; m += 30) if (i > 0 || m >= now + 30) out.push(m);
    return out;
  }
  function renderRes() {
    resDays.innerHTML = rDays.map(d => `<button type="button" class="chip" role="radio" aria-checked="${d.i === rDay}" tabindex="${d.i === rDay ? 0 : -1}" data-day="${d.i}">${d.label}<small>${d.sub}</small></button>`).join('');
    const sl = slotsFor(rDay);
    if (rTime === null || !sl.includes(rTime)) rTime = sl.length ? sl[Math.min(sl.length - 1, sl.indexOf(570) >= 0 ? sl.indexOf(570) : 0)] : null;
    resTimes.innerHTML = sl.length
      ? sl.map(m => `<button type="button" class="chip" role="radio" aria-checked="${m === rTime}" tabindex="${m === rTime ? 0 : -1}" data-time="${m}">${hhmm(m)}</button>`).join('')
      : '<p class="none">Sem horários livres neste dia. Escolha outro.</p>';
    $('#resPpl').textContent = rPpl;
  }
  function openRes() {
    closeMnav();
    buildDays();
    if (rDay === 0 && !slotsFor(0).length) rDay = 1;
    renderRes();
    $('#resStep1').hidden = false;
    $('#resStep2').hidden = true;
    $('#resErr').textContent = '';
    resReturn = document.activeElement;
    if (typeof res.showModal === 'function') res.showModal(); else res.setAttribute('open', '');
    lock(true);
    setTimeout(() => { const c = resDays.querySelector('[aria-checked="true"]'); if (c) c.focus(); }, 60);
  }
  function closeRes() {
    if (!res.open) return;
    if (typeof res.close === 'function') res.close();
    else { res.removeAttribute('open'); onResClose(); }
  }
  function onResClose() { lock(false); if (resReturn && resReturn.focus) resReturn.focus(); }
  function initRes() {
    document.addEventListener('click', e => { if (e.target.closest('[data-open-res]')) { e.preventDefault(); openRes(); } });
    res.addEventListener('close', onResClose);
    res.addEventListener('click', e => {
      if (e.target === res || e.target.closest('[data-close-res]')) { closeRes(); return; }
      const d = e.target.closest('[data-day]');
      if (d) { rDay = +d.dataset.day; renderRes(); resDays.querySelector(`[data-day="${rDay}"]`).focus(); return; }
      const t = e.target.closest('[data-time]');
      if (t) { rTime = +t.dataset.time; renderRes(); resTimes.querySelector(`[data-time="${rTime}"]`).focus(); return; }
      const p = e.target.closest('[data-ppl]');
      if (p) { rPpl = clamp(rPpl + +p.dataset.ppl, 1, 12); $('#resPpl').textContent = rPpl; }
    });
    [resDays, resTimes].forEach(g => g.addEventListener('keydown', e => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const all = $$('.chip', g), i = all.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault();
      const nx = all[clamp(i + (e.key === 'ArrowRight' ? 1 : -1), 0, all.length - 1)];
      nx.click();
    }));
    $('#resForm').addEventListener('submit', e => {
      e.preventDefault();
      const name = $('#resName').value.trim(), err = $('#resErr');
      if (rTime === null) { err.textContent = 'Escolha um dia com horário livre.'; return; }
      if (!name) { err.textContent = 'Diga seu nome para a reserva.'; $('#resName').focus(); return; }
      err.textContent = '';
      const d = rDays[rDay], obs = $('#resObs').value.trim();
      const pp = `${rPpl} ${rPpl === 1 ? 'pessoa' : 'pessoas'}`;
      const dayTxt = (rDay < 2 ? d.label.toLowerCase() + ', ' : '') + DOWL[d.wd] + ' ' + d.sub;
      resText = `Olá, Lume! Gostaria de reservar uma mesa para ${pp}, ${dayTxt}, às ${hLabel(rTime)}, em nome de ${name}.` + (obs ? `\nObservações: ${obs}` : '');
      $('#resSum').textContent = `${pp} · ${d.label}, ${d.sub} · ${hLabel(rTime)}\nEm nome de ${name}`;
      $('#resWa').href = 'https://wa.me/?text=' + encodeURIComponent(resText);
      $('#resStep1').hidden = true;
      $('#resStep2').hidden = false;
      $('#resWa').focus();
    });
    $('#resCopy').addEventListener('click', () => copyText(resText));
    $('#resBack').addEventListener('click', () => { $('#resStep2').hidden = true; $('#resStep1').hidden = false; });
  }

  /* ---------- início ---------- */
  safe('nav', initNav);
  safe('hero', initHero);
  safe('cursor', initCursor);
  safe('facts', initFacts);
  safe('marquee', initMarquee);
  safe('graos', initGraos);
  safe('menu', initMenu);
  safe('bag', initBag);
  safe('dia', initDia);
  safe('visite', () => { initVisite(); setInterval(renderHours, 60000); });
  safe('reserva', initRes);
  if (G) {
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => ScrollTrigger.refresh());
    addEventListener('load', () => ScrollTrigger.refresh());
  }
}
