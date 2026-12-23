import { get, getAll, requestPersistence, tripKey, currentDb } from './db.js';
import { VISIBILITY, visibilityOf, parseLocal, relativeUntil, emptyTrip, formatDay, daysUntil, sortDays, sortEntries } from './model.js';
import { buildExport, shareOrDownload } from './transfer.js';
import { renderTrips, listTrips, importTripFile, createTrip, ensureTripUid, choose } from './trips.js';
import { deleteDb, switchDb, LEGACY_DB } from './db.js';
import { loadDemo } from './demo.js';
import { renderMap, destroyMap } from './map.js';
import { renderEditor, isUnlocked } from './editor.js';
import { maybeShowUnwrap, showUnwrap, resetUnwrap } from './unwrap.js';
import { icons } from './icons.js';
import { renderPacking } from './packing.js';
import { fileSize } from './editor.js';

const app = document.getElementById('app');
const objectUrls = [];
const SEEN_BASE = 'kurztrip-seen-revealed';
const SEEN_KEY = () => tripKey(SEEN_BASE);

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function imageUrl(img) {
  const url = URL.createObjectURL(img.blob);
  objectUrls.push(url);
  return url;
}

function releaseUrls() {
  while (objectUrls.length) URL.revokeObjectURL(objectUrls.pop());
}

async function loadState() {
  const [meta, days, entries, images, files] = await Promise.all([get('meta', 'trip'), getAll('days'), getAll('entries'), getAll('images'), getAll('files')]);
  return { trip: meta || emptyTrip(), days: sortDays(days), entries, images: new Map(images.map((i) => [i.id, i])), files: new Map(files.map((f) => [f.id, f])) };
}

// Merkt sich, welche geheimnisvollen Einträge schon enthüllt gesehen wurden,
// damit die Enthüllungs-Animation genau einmal läuft.
function loadSeen() {
  try { return new Set(JSON.parse(localStorage.getItem(SEEN_KEY()) || '[]')); } catch { return new Set(); }
}
function saveSeen(set) {
  localStorage.setItem(SEEN_KEY(), JSON.stringify([...set]));
}

// ---------- Hilfen ----------

function countdown(trip) {
  const n = daysUntil(trip.startDate);
  if (n === null) return null;
  if (n > 1) return { big: String(n), small: 'Tage bis zur Abreise' };
  if (n === 1) return { big: '1', small: 'Tag bis zur Abreise' };
  if (n === 0) return { big: 'Heute', small: 'geht es los' };
  const end = daysUntil(trip.endDate);
  if (end !== null && end >= 0) return { big: 'Gute', small: 'Reise!' };
  return { big: '♡', small: 'Schön war es' };
}

function dateRange(trip) {
  const a = parseLocal(trip.startDate);
  const b = parseLocal(trip.endDate);
  if (!a) return '';
  const fmt = (d, opts) => d.toLocaleDateString('de-DE', opts);
  if (!b || +a === +b) return fmt(a, { day: 'numeric', month: 'long', year: 'numeric' });
  if (a.getMonth() === b.getMonth()) return `${a.getDate()}.–${fmt(b, { day: 'numeric', month: 'long', year: 'numeric' })}`;
  return `${fmt(a, { day: 'numeric', month: 'long' })} – ${fmt(b, { day: 'numeric', month: 'long', year: 'numeric' })}`;
}

/** Nächster Zeitpunkt, an dem etwas enthüllt wird (oder null). */
function nextReveal(state, now = new Date()) {
  let next = null;
  for (const e of state.entries) {
    const t = parseLocal(e.revealAt);
    if (t && t > now && (!next || t < next)) next = t;
  }
  return next;
}

function formatMoment(d) {
  const day = d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
  const time = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  return `${day}, ${time} Uhr`;
}

/** Erstes Bild eines voll sichtbaren Eintrags (für Titelbilder). */
function coverFor(state, entries, now) {
  for (const e of entries) {
    if (visibilityOf(e, now) !== VISIBILITY.VISIBLE) continue;
    const img = (e.imageIds || []).map((id) => state.images.get(id)).find(Boolean);
    if (img) return img;
  }
  return null;
}

// ---------- Startseite ----------

function renderHome(state) {
  const { trip, days, entries } = state;
  const switcher = state.tripCount > 1 ? `<a class="trip-switch" href="#/trips">${icons.gift}<span>${state.tripCount} Trips</span>${icons.chevron}</a>` : '';
  if (!days.length) {
    const fresh = !state.hasMeta;
    app.innerHTML = `
      ${switcher}
      <section class="empty">
        <div class="empty-icon">${icons.gift}</div>
        <h1 class="large-title">${fresh ? 'Willkommen' : esc(trip.title || 'Neuer Trip')}</h1>
        <p class="secondary">${fresh ? 'Hier sind noch keine Reisedaten. Importiere eine Trip-Datei oder lege einen eigenen Trip an.' : 'Dieser Trip hat noch keine Tage.'}</p>
        <div class="btn-row center-row">
          ${fresh ? '<a class="btn primary" href="#/trips">Trip importieren oder anlegen</a>' : '<a class="btn primary" href="#/bearbeiten">Trip bearbeiten</a><a class="btn" href="#/trips">Meine Trips</a>'}
        </div>
      </section>`;
    return;
  }
  const now = new Date();
  const cd = countdown(trip);
  const cover = (trip.coverImageId && state.images.get(trip.coverImageId)) || coverFor(state, sortEntries(entries), now);
  const next = nextReveal(state, now);
  app.innerHTML = `
    ${switcher}
    <section class="hero ${cover ? 'has-image' : ''}">
      ${cover ? `<img class="hero-img" src="${imageUrl(cover)}" alt="">` : ''}
      <div class="hero-shade"></div>
      <div class="hero-content">
        <p class="eyebrow">${esc(dateRange(trip))}</p>
        <h1 class="hero-title">${esc(trip.title || 'Unser Kurztrip')}</h1>
        ${trip.subtitle ? `<p class="hero-sub">${esc(trip.subtitle)}</p>` : ''}
      </div>
      ${cd ? `<div class="hero-count"><span class="big">${esc(cd.big)}</span><span class="small">${esc(cd.small)}</span></div>` : ''}
    </section>

    ${next ? `<div class="next-reveal">
      <span class="next-icon">${icons.sparkle}</span>
      <span><span class="label">Nächste Enthüllung</span><br><strong>${esc(formatMoment(next))}</strong></span>
    </div>` : ''}

    <h2 class="section-title">Reiseverlauf</h2>
    <ol class="day-list">
      ${days.map((d, i) => {
        const dayEntries = sortEntries(entries.filter((e) => e.dayId === d.id));
        const mysteries = dayEntries.filter((e) => visibilityOf(e, now) === VISIBILITY.MYSTERY).length;
        const img = (d.coverImageId && state.images.get(d.coverImageId)) || coverFor(state, dayEntries, now);
        return `<li><a class="day-card" href="#/tag/${encodeURIComponent(d.id)}">
          <span class="day-thumb ${img ? '' : 'placeholder'}">${img ? `<img src="${imageUrl(img)}" alt="">` : `<span>${i + 1}</span>`}</span>
          <span class="day-text">
            <span class="day-num">Tag ${i + 1} · ${esc(formatDay(d.date))}</span>
            <span class="day-title">${esc(d.title || formatDay(d.date))}</span>
            <span class="day-meta">${dayEntries.length} ${dayEntries.length === 1 ? 'Programmpunkt' : 'Programmpunkte'}${mysteries ? ` · <span class="mystery-count">${icons.sparkle}${mysteries} ${mysteries === 1 ? 'Geheimnis' : 'Geheimnisse'}</span>` : ''}</span>
          </span>
          <span class="chev">${icons.chevron}</span>
        </a></li>`;
      }).join('')}
    </ol>`;
}

// ---------- Tagesansicht ----------

function placeLink(place) {
  if (!isFinite(place.lat) || !isFinite(place.lng) || place.lat === null) return esc(place.name);
  const url = `https://maps.apple.com/?q=${encodeURIComponent(place.name || 'Ziel')}&ll=${place.lat},${place.lng}`;
  return `<a href="${url}" target="_blank" rel="noopener">${esc(place.name)}</a>`;
}

function renderEntry(e, state, now, seen, freshlyRevealed) {
  const vis = visibilityOf(e, now);
  const time = [e.start, e.end].filter(Boolean).join(' – ');
  const imgs = (e.imageIds || []).map((id) => state.images.get(id)).filter(Boolean);

  if (vis === VISIBILITY.MYSTERY) {
    const reveal = parseLocal(e.revealAt);
    const bg = imgs[0];
    return `<li class="tl-item">
      <div class="tl-time">${esc(e.start || '')}</div>
      <article class="entry mystery">
        ${bg ? `<img class="mystery-bg" src="${imageUrl(bg)}" alt="" aria-hidden="true">` : '<div class="mystery-bg gradient"></div>'}
        <div class="mystery-shimmer"></div>
        <div class="mystery-content">
          <span class="mystery-badge">${icons.lock} Geheimnis</span>
          <h3>${esc(e.mysteryTitle || e.title || 'Überraschung')}</h3>
          ${time ? `<p class="mystery-time">${esc(time)}</p>` : ''}
          ${e.teaser ? `<p class="mystery-teaser">„${esc(e.teaser)}“</p>` : ''}
          ${reveal ? `<p class="mystery-when">${icons.sparkle} Wird enthüllt ${esc(relativeUntil(reveal, now))}</p>` : ''}
        </div>
      </article>
    </li>`;
  }

  const fresh = e.revealAt && !seen.has(e.id);
  if (fresh) { seen.add(e.id); freshlyRevealed.push(e.id); }
  return `<li class="tl-item">
    <div class="tl-time">${esc(e.start || '')}</div>
    <article class="entry ${fresh ? 'reveal-in' : ''}">
      ${imgs.length ? `<div class="gallery">${imgs.map((img) => `<img src="${imageUrl(img)}" alt="" loading="lazy" data-lightbox>`).join('')}</div>` : ''}
      <div class="entry-body">
        ${e.revealAt ? `<span class="revealed-badge">${icons.sparkle} Enthüllt</span>` : ''}
        <h3>${esc(e.title)}</h3>
        ${time ? `<p class="meta-row">${icons.clock}<span>${esc(time)}</span></p>` : ''}
        ${e.place && e.place.name ? `<p class="meta-row">${icons.pin}<span>${placeLink(e.place)}</span></p>` : ''}
        ${e.description ? `<p class="desc">${esc(e.description).replace(/\n/g, '<br>')}</p>` : ''}
        ${attachments(e, state)}
      </div>
    </article>
  </li>`;
}

function attachments(e, state) {
  const files = (e.fileIds || []).map((id) => state.files.get(id)).filter(Boolean);
  if (!files.length) return '';
  return `<ul class="attachments">${files.map((f) => `<li><button class="attachment" data-file="${esc(f.id)}">
    <span class="attach-ico">${/pdf/.test(f.type) ? icons.ticket : icons.doc}</span>
    <span class="attach-name">${esc(f.name)}<small>${esc(fileSize(f.size))}</small></span>
    <span class="chev">${icons.chevron}</span></button></li>`).join('')}</ul>`;
}

function renderDay(state, dayId) {
  const day = state.days.find((d) => d.id === dayId);
  const now = new Date();
  if (!day) {
    app.innerHTML = `<section class="empty"><p>Diesen Tag gibt es nicht.</p><a class="btn" href="#/">Zur Übersicht</a></section>`;
    return;
  }
  const idx = state.days.indexOf(day);
  const seen = loadSeen();
  const fresh = [];
  const entries = sortEntries(state.entries.filter((e) => e.dayId === day.id));
  const items = entries.map((e) => renderEntry(e, state, now, seen, fresh)).join('');
  saveSeen(seen);
  app.innerHTML = `
    <a href="#/" class="back">${icons.back}<span>Übersicht</span></a>
    <header class="page-head">
      <p class="eyebrow">Tag ${idx + 1} · ${esc(formatDay(day.date))}</p>
      <h1 class="large-title">${esc(day.title || formatDay(day.date))}</h1>
      ${day.description ? `<p class="secondary">${esc(day.description)}</p>` : ''}
    </header>
    ${items ? `<ol class="timeline">${items}</ol>` : '<p class="secondary center">Für diesen Tag ist noch nichts geplant.</p>'}
    <nav class="day-nav">
      ${idx > 0 ? `<a class="pill" href="#/tag/${encodeURIComponent(state.days[idx - 1].id)}">${icons.back} Tag ${idx}</a>` : '<span></span>'}
      ${idx < state.days.length - 1 ? `<a class="pill" href="#/tag/${encodeURIComponent(state.days[idx + 1].id)}">Tag ${idx + 2} ${icons.chevron}</a>` : '<span></span>'}
    </nav>`;
  if (fresh.length) celebrate();
}

/** Kleiner Funkenregen, wenn gerade etwas enthüllt wurde. */
function celebrate() {
  import('./unwrap.js').then((m) => m.confetti && m.confetti(1200, 70));
}

// ---------- Einstellungen ----------

function renderSettings(state) {
  const total = state.days.length + state.entries.length;
  app.innerHTML = `
    <a href="#/" class="back">${icons.back}<span>Übersicht</span></a>
    <h1 class="large-title">Einstellungen</h1>

    <h2 class="group-title">Trips</h2>
    <div class="group">
      <a class="row" href="#/trips"><span class="row-icon purple">${icons.gift}</span><span class="row-label">Meine Trips</span><span class="row-value">${esc(state.trip.title || 'Ohne Titel')}</span><span class="chev">${icons.chevron}</span></a>
    </div>

    <h2 class="group-title">Dieser Trip</h2>
    <div class="group">
      <a class="row" href="#/bearbeiten"><span class="row-icon blue">${icons.pencil}</span><span class="row-label">${isUnlocked() ? 'Weiter bearbeiten' : 'Reise bearbeiten'}</span><span class="row-detail">${icons.lock}</span><span class="chev">${icons.chevron}</span></a>
      <button class="row" id="btn-replay"><span class="row-icon pink">${icons.gift}</span><span class="row-label">Geschenk-Enthüllung abspielen</span><span class="chev">${icons.play}</span></button>
    </div>

    <h2 class="group-title">Daten übertragen</h2>
    <div class="group">
      <button class="row" id="btn-export" ${total ? '' : 'disabled'}><span class="row-icon green">${icons.share}</span><span class="row-label">Diesen Trip exportieren</span></button>
      <label class="row"><span class="row-icon orange">${icons.download}</span><span class="row-label">Trip-Datei importieren</span><input id="inp-import" type="file" accept=".json,application/json" hidden></label>
    </div>
    <p class="group-foot" id="transfer-status" role="status">Alle Reisedaten inklusive Bilder liegen nur auf diesem iPhone. Exportiere einen Trip als Datei und importiere sie auf dem anderen iPhone. Ein Import ändert nur diesen einen Trip.</p>

    <h2 class="group-title">Ausprobieren</h2>
    <div class="group">
      <button class="row" id="btn-demo"><span class="row-icon gray">${icons.sparkle}</span><span class="row-label">Beispiel-Trip anlegen</span></button>
      <button class="row destructive" id="btn-reset"><span class="row-icon red">${icons.trash}</span><span class="row-label">Diesen Trip löschen</span></button>
    </div>
    <p class="group-foot">Gespeichert: ${state.days.length} Tage, ${state.entries.length} Programmpunkte, ${state.images.size} Bilder, ${state.files.size} Anhänge</p>`;

  const status = document.getElementById('transfer-status');
  document.getElementById('btn-replay').onclick = () => { resetUnwrap(); showUnwrap(state.trip); };
  document.getElementById('btn-export').onclick = async () => {
    status.textContent = 'Export wird erstellt …';
    try {
      const file = await buildExport();
      const result = await shareOrDownload(file);
      status.textContent = result === 'cancelled' ? 'Export abgebrochen.' : `Exportiert: ${file.name} (${(file.size / 1024 / 1024).toFixed(1)} MB)`;
    } catch (err) {
      status.textContent = 'Export fehlgeschlagen: ' + err.message;
    }
  };
  document.getElementById('inp-import').onchange = async (ev) => {
    const file = ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    try {
      const target = await importTripFile(file);
      if (target) { status.textContent = 'Import erfolgreich.'; location.hash = '#/'; safeRoute(); }
    } catch (err) {
      status.textContent = err.message;
    }
  };
  document.getElementById('btn-demo').onclick = async () => {
    await createTrip('Beispiel');
    await loadDemo();
    localStorage.removeItem(SEEN_KEY());
    resetUnwrap(); // Beim Beispiel-Trip die Geschenk-Enthüllung zeigen
    location.hash = '#/';
    safeRoute();
  };
  document.getElementById('btn-reset').onclick = async () => {
    const ok = await choose(`„${state.trip.title || 'Ohne Titel'}“ löschen?`, 'Alle Tage, Bilder, Anhänge und die Packliste dieses Trips werden von diesem iPhone entfernt. Andere Trips bleiben erhalten.', [
      { label: 'Trip löschen', value: true, style: 'destructive' },
    ]);
    if (!ok) return;
    const gone = currentDb();
    localStorage.removeItem(SEEN_KEY());
    resetUnwrap();
    await deleteDb(gone);
    const rest = (await listTrips()).filter((t) => t.name !== gone);
    await switchDb(rest[0] ? rest[0].name : LEGACY_DB);
    location.hash = '#/';
    safeRoute();
  };
}

// ---------- Router ----------

function setTab(page) {
  document.querySelectorAll('.tabbar a').forEach((a) => a.classList.toggle('active', a.dataset.tab === page));
}

let lastSignature = '';

/** Kurzer Fingerabdruck, was gerade sichtbar ist. Ändert er sich, wird neu gezeichnet. */
function visibilitySignature(state, now = new Date()) {
  return state.entries.map((i) => visibilityOf(i, now)[0]).join('');
}

async function route() {
  releaseUrls();
  closeLightbox();
  await ensureTripUid();
  // Enthüllung eines anderen Trips schließen, wenn inzwischen gewechselt wurde
  const openUnwrap = document.querySelector('.unwrap');
  if (openUnwrap && openUnwrap.dataset.db !== currentDb()) { openUnwrap.remove(); document.body.classList.remove('no-scroll'); }
  const state = await loadState();
  lastSignature = visibilitySignature(state);
  const hash = location.hash.replace(/^#/, '') || '/';
  const [, page, param, param2] = hash.split('/');
  document.body.classList.toggle('map-page', page === 'karte');
  document.body.classList.toggle('edit-page', page === 'bearbeiten');
  document.getElementById('brand').textContent = state.trip.title || 'Kurztrip';
  if (page !== 'karte') destroyMap();
  if (page === 'tag' && param) { renderDay(state, decodeURIComponent(param)); setTab('programm'); }
  else if (page === 'karte') { renderMap(app, state, param ? decodeURIComponent(param) : null); setTab('karte'); }
  else if (page === 'einstellungen') { renderSettings(state); setTab(''); }
  else if (page === 'packliste') { await renderPacking(app); setTab('packliste'); }
  else if (page === 'trips') { await renderTrips(app, safeRoute); setTab(''); }
  else if (page === 'bearbeiten') { await renderEditor(app, [param, param2], route); setTab(''); }
  else {
    state.hasMeta = !!(await get('meta', 'trip'));
    state.tripCount = (await listTrips()).length;
    renderHome(state);
    setTab('programm');
  }
  window.scrollTo(0, 0);
  if (!['bearbeiten', 'einstellungen', 'packliste', 'trips'].includes(page) && state.days.length) maybeShowUnwrap(state.trip);
}

// Freischaltungen live übernehmen, ohne dass die App neu geöffnet werden muss.
async function checkForReveals() {
  if (document.hidden || /^#\/(einstellungen|bearbeiten|packliste|trips)/.test(location.hash)) return;
  const state = await loadState();
  if (visibilitySignature(state) !== lastSignature) route();
}
setInterval(checkForReveals, 30000);
document.addEventListener('visibilitychange', checkForReveals);

// Titelleiste wird beim Scrollen leicht milchig.
window.addEventListener('scroll', () => {
  document.body.classList.toggle('scrolled', window.scrollY > 8);
}, { passive: true });

// ---------- Bildbetrachter ----------

let lightbox;
function closeLightbox() {
  if (lightbox) { lightbox.remove(); lightbox = null; document.body.classList.remove('no-scroll'); }
}
app.addEventListener('click', (ev) => {
  const img = ev.target.closest('img[data-lightbox]');
  if (!img) return;
  const all = [...img.closest('.gallery').querySelectorAll('img')];
  lightbox = document.createElement('div');
  lightbox.className = 'lightbox';
  lightbox.innerHTML = `<button class="lightbox-close" aria-label="Schließen">${icons.close}</button>
    <div class="lightbox-track">${all.map((i) => `<img src="${i.src}" alt="">`).join('')}</div>`;
  lightbox.addEventListener('click', closeLightbox);
  document.body.appendChild(lightbox);
  document.body.classList.add('no-scroll');
  const track = lightbox.querySelector('.lightbox-track');
  track.scrollLeft = all.indexOf(img) * track.clientWidth;
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLightbox(); });

// ---------- Anhänge öffnen ----------

app.addEventListener('click', async (ev) => {
  const btn = ev.target.closest('[data-file]');
  if (!btn) return;
  const rec = await get('files', btn.dataset.file);
  if (!rec) return;
  const file = new File([rec.blob], rec.name, { type: rec.type });
  const url = URL.createObjectURL(file);
  const isImage = /^image\//.test(rec.type);
  const isPdf = /pdf/.test(rec.type);
  lightbox = document.createElement('div');
  lightbox.className = 'lightbox doc-viewer';
  lightbox.innerHTML = `
    <div class="doc-bar">
      <button class="doc-btn" data-act="close">Fertig</button>
      <span class="doc-title">${esc(rec.name)}</span>
      <button class="doc-btn" data-act="share" aria-label="Teilen">${icons.share}</button>
    </div>
    <div class="doc-body">
      ${isImage ? `<img src="${url}" alt="">`
        : isPdf ? `<iframe src="${url}" title="${esc(rec.name)}"></iframe>`
        : `<div class="doc-fallback">${icons.doc}<p>${esc(rec.name)}</p><p class="small">Diese Datei kann hier nicht angezeigt werden. Über „Teilen“ kannst du sie in einer passenden App öffnen.</p></div>`}
    </div>`;
  document.body.appendChild(lightbox);
  document.body.classList.add('no-scroll');
  lightbox.addEventListener('click', async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'close') { closeLightbox(); URL.revokeObjectURL(url); }
    if (act === 'share') {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], title: rec.name }); } catch { /* abgebrochen */ }
      } else {
        const a = document.createElement('a');
        a.href = url; a.download = rec.name; document.body.appendChild(a); a.click(); a.remove();
      }
    }
  });
});

// Icons in der festen Navigation
document.querySelector('[data-icon=gear]').innerHTML = icons.gear;
document.querySelector('[data-tab=programm] .tab-ico').innerHTML = icons.calendar;
document.querySelector('[data-tab=karte] .tab-ico').innerHTML = icons.map;
document.querySelector('[data-tab=packliste] .tab-ico').innerHTML = icons.bag;

async function safeRoute() {
  try {
    await route();
  } catch (err) {
    console.error(err);
    app.innerHTML = `<section class="empty"><h1 class="large-title">Hoppla</h1>
      <p class="secondary">Beim Anzeigen ist ein Fehler aufgetreten. Deine Daten sind sicher.</p>
      <p class="secondary small">${esc(err && err.message)}</p>
      <button class="btn primary" onclick="location.reload()">Neu laden</button></section>`;
  }
}

window.addEventListener('hashchange', safeRoute);
safeRoute();
requestPersistence();

if ('serviceWorker' in navigator) {
  // Neue App-Version: einmal neu laden, damit sie sofort aktiv ist.
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloaded) { reloaded = true; location.reload(); }
  });
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
