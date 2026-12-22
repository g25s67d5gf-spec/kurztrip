// Geschenk-Enthüllung beim ersten Öffnen:
// 1. Geschenk dreimal antippen, bis es aufspringt
// 2. Reiseticket freirubbeln
// 3. Konfetti

import { tripKey, currentDb } from './db.js';

const KEY_BASE = 'kurztrip-unwrapped';
const KEY = () => tripKey(KEY_BASE);

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function resetUnwrap() {
  localStorage.removeItem(KEY());
}

export function maybeShowUnwrap(trip) {
  if (localStorage.getItem(KEY()) || document.querySelector('.unwrap')) return;
  showUnwrap(trip, { instant: true });
}

function haptic(ms = 10) {
  if (navigator.vibrate) navigator.vibrate(ms);
}

function fmtDate(str, withYear) {
  if (!str) return '';
  const d = new Date(str + 'T12:00');
  return d.toLocaleDateString('de-DE', withYear ? { day: 'numeric', month: 'long', year: 'numeric' } : { weekday: 'short', day: 'numeric', month: 'short' });
}

/** instant: sofort deckend zeigen, damit Titel und Titelbild der Startseite nicht kurz durchscheinen. */
export function showUnwrap(trip, { instant = false } = {}) {
  const el = document.createElement('div');
  el.className = 'unwrap';
  el.dataset.db = currentDb();
  el.innerHTML = `
    <div class="unwrap-stars"></div>
    <div class="unwrap-stage stage-gift">
      <p class="unwrap-kicker">Für dich</p>
      <button class="gift" aria-label="Geschenk öffnen">
        <span class="gift-lid"><span class="gift-bow"><i></i><i></i></span></span>
        <span class="gift-box"></span>
      </button>
      <p class="unwrap-hint">Tippe auf das Geschenk</p>
      <div class="tap-dots"><i></i><i></i><i></i></div>
    </div>
    <div class="unwrap-stage stage-ticket" hidden>
      <p class="unwrap-kicker">Deine Überraschung</p>
      <div class="ticket">
        <div class="ticket-inner">
          <p class="ticket-label">Kurztrip</p>
          <h2 class="ticket-title">${esc(trip.title || 'Unser Kurztrip')}</h2>
          ${trip.subtitle ? `<p class="ticket-sub">${esc(trip.subtitle)}</p>` : ''}
          <div class="ticket-dates">
            <div><span>Hinreise</span><strong>${esc(fmtDate(trip.startDate))}</strong></div>
            <div class="ticket-plane">✈︎</div>
            <div><span>Rückreise</span><strong>${esc(fmtDate(trip.endDate))}</strong></div>
          </div>
          <p class="ticket-foot">${esc(trip.startDate ? fmtDate(trip.startDate, true) : '')}</p>
        </div>
        <canvas class="scratch"></canvas>
      </div>
      <p class="unwrap-hint scratch-hint">Mit dem Finger freirubbeln</p>
      <button class="btn primary unwrap-go" hidden>Reise ansehen</button>
    </div>`;
  document.body.appendChild(el);
  document.body.classList.add('no-scroll');
  if (instant) el.classList.add('instant', 'show');
  else requestAnimationFrame(() => el.classList.add('show'));

  // --- 1. Geschenk ---
  const gift = el.querySelector('.gift');
  const dots = el.querySelectorAll('.tap-dots i');
  let taps = 0;
  gift.addEventListener('click', () => {
    if (taps >= 3) return;
    taps++;
    haptic(15 * taps);
    dots[taps - 1].classList.add('on');
    gift.classList.remove('shake-1', 'shake-2', 'shake-3');
    void gift.offsetWidth;
    gift.classList.add(`shake-${taps}`);
    if (taps === 3) {
      setTimeout(() => {
        gift.classList.add('open');
        burst(el, 40);
        haptic(40);
      }, 450);
      setTimeout(() => {
        el.querySelector('.stage-gift').classList.add('leave');
      }, 1300);
      setTimeout(() => {
        el.querySelector('.stage-gift').hidden = true;
        const t = el.querySelector('.stage-ticket');
        t.hidden = false;
        requestAnimationFrame(() => t.classList.add('enter'));
        setupScratch(el, finish);
      }, 1800);
    }
  });

  // --- 3. Fertig ---
  function finish() {
    localStorage.setItem(KEY(), '1');
    confetti(3500, 160);
    haptic(60);
    el.querySelector('.scratch-hint').hidden = true;
    const go = el.querySelector('.unwrap-go');
    go.hidden = false;
    go.onclick = () => {
      el.classList.remove('show');
      el.classList.add('hide');
      document.body.classList.remove('no-scroll');
      setTimeout(() => el.remove(), 500);
    };
  }
}

// --- 2. Freirubbeln ---
function setupScratch(root, onDone) {
  const canvas = root.querySelector('.scratch');
  const rect = { width: canvas.offsetWidth, height: canvas.offsetHeight };
  const dpr = window.devicePixelRatio || 1;
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  // Goldene Rubbelschicht
  const g = ctx.createLinearGradient(0, 0, rect.width, rect.height);
  g.addColorStop(0, '#b8892d');
  g.addColorStop(0.3, '#f5d77a');
  g.addColorStop(0.5, '#fff1bf');
  g.addColorStop(0.7, '#e6be5a');
  g.addColorStop(1, '#a87a22');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, rect.width, rect.height);
  // feines Muster
  ctx.globalAlpha = 0.12;
  ctx.fillStyle = '#fff';
  for (let i = 0; i < 260; i++) {
    ctx.beginPath();
    ctx.arc(Math.random() * rect.width, Math.random() * rect.height, Math.random() * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(90,60,10,.55)';
  ctx.font = '600 17px -apple-system, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('✦  Hier freirubbeln  ✦', rect.width / 2, rect.height / 2);

  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = '#000';
  ctx.strokeStyle = '#000';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 46;

  let drawing = false;
  let last = null;
  let done = false;
  let moves = 0;

  const pos = (ev) => {
    const r = canvas.getBoundingClientRect();
    return { x: (ev.clientX - r.left) * (rect.width / r.width), y: (ev.clientY - r.top) * (rect.height / r.height) };
  };
  const scratchTo = (p) => {
    ctx.beginPath();
    if (last) { ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke(); }
    ctx.arc(p.x, p.y, 23, 0, Math.PI * 2);
    ctx.fill();
    last = p;
    if (++moves % 8 === 0) check();
  };
  const check = () => {
    if (done) return;
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let clear = 0;
    let total = 0;
    for (let i = 3; i < data.length; i += 4 * 24) { total++; if (data[i] < 64) clear++; }
    if (clear / total > 0.5) {
      done = true;
      canvas.classList.add('cleared');
      setTimeout(() => canvas.remove(), 700);
      onDone();
    }
  };

  canvas.addEventListener('pointerdown', (ev) => {
    drawing = true; last = null;
    canvas.setPointerCapture(ev.pointerId);
    scratchTo(pos(ev));
  });
  canvas.addEventListener('pointermove', (ev) => { if (drawing) scratchTo(pos(ev)); });
  const stop = () => { drawing = false; last = null; check(); };
  canvas.addEventListener('pointerup', stop);
  canvas.addEventListener('pointercancel', stop);
}

// --- Effekte ---

function burst(root, n) {
  const box = root.querySelector('.gift').getBoundingClientRect();
  for (let i = 0; i < n; i++) {
    const s = document.createElement('span');
    s.className = 'spark';
    const a = Math.random() * Math.PI * 2;
    const d = 80 + Math.random() * 140;
    s.style.left = `${box.left + box.width / 2}px`;
    s.style.top = `${box.top + box.height / 3}px`;
    s.style.setProperty('--dx', `${Math.cos(a) * d}px`);
    s.style.setProperty('--dy', `${Math.sin(a) * d - 40}px`);
    s.style.animationDelay = `${Math.random() * 120}ms`;
    root.appendChild(s);
    setTimeout(() => s.remove(), 1400);
  }
}

/** Konfetti über den ganzen Bildschirm. */
export function confetti(duration = 3000, count = 150) {
  const c = document.createElement('canvas');
  c.className = 'confetti';
  document.body.appendChild(c);
  const dpr = window.devicePixelRatio || 1;
  const W = window.innerWidth;
  const H = window.innerHeight;
  c.width = W * dpr; c.height = H * dpr;
  const ctx = c.getContext('2d');
  ctx.scale(dpr, dpr);
  const colors = ['#ff375f', '#ff9f0a', '#ffd60a', '#30d158', '#64d2ff', '#0a84ff', '#bf5af2', '#ffffff'];
  const parts = Array.from({ length: count }, () => ({
    x: W / 2 + (Math.random() - 0.5) * W * 0.3,
    y: H * 0.35,
    vx: (Math.random() - 0.5) * 14,
    vy: -6 - Math.random() * 10,
    r: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.3,
    w: 6 + Math.random() * 6,
    h: 8 + Math.random() * 8,
    color: colors[(Math.random() * colors.length) | 0],
  }));
  const start = performance.now();
  const tick = (t) => {
    const el = t - start;
    ctx.clearRect(0, 0, W, H);
    ctx.globalAlpha = Math.max(0, 1 - Math.max(0, el - duration + 800) / 800);
    for (const p of parts) {
      p.vy += 0.28; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.r);
      ctx.scale(1, Math.cos(p.r * 3));
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    if (el < duration) requestAnimationFrame(tick);
    else c.remove();
  };
  requestAnimationFrame(tick);
}
