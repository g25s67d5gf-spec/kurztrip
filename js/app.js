import { get, getAll, requestPersistence, replaceAll } from './db.js';
import { VISIBILITY, visibilityOf, parseLocal, emptyTrip, formatDay, daysUntil, sortDays, sortEntries } from './model.js';
import { buildExport, shareOrDownload, parseImport, applyImport } from './transfer.js';
import { loadDemo } from './demo.js';
import { renderMap, destroyMap } from './map.js';
import { renderEditor, isUnlocked } from './editor.js';

const app = document.getElementById('app');
const objectUrls = [];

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
  const [meta, days, entries, images] = await Promise.all([get('meta', 'trip'), getAll('days'), getAll('entries'), getAll('images')]);
  return { trip: meta || emptyTrip(), days: sortDays(days), entries, images: new Map(images.map((i) => [i.id, i])) };
}

// ---------- Ansichten ----------

function countdownText(trip) {
  const n = daysUntil(trip.startDate);
  if (n === null) return '';
  if (n > 1) return `Noch ${n} Tage`;
  if (n === 1) return 'Morgen geht es los!';
  if (n === 0) return 'Heute geht es los!';
  const end = daysUntil(trip.endDate);
  return end !== null && end >= 0 ? 'Gute Reise!' : 'Schön war es!';
}

/** Nächster Zeitpunkt, an dem etwas Neues sichtbar wird (oder null). */
function nextReveal(state, now = new Date()) {
  let next = null;
  for (const item of [...state.days, ...state.entries]) {
    for (const key of ['teaserAt', 'revealAt']) {
      const t = parseLocal(item[key]);
      if (t && t > now && (!next || t < next)) next = t;
    }
  }
  return next;
}

function formatMoment(d) {
  const day = d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
  const time = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  return `${day}, ${time} Uhr`;
}

function renderHome(state) {
  const { trip, days, entries } = state;
  document.getElementById('brand').textContent = trip.title || 'Kurztrip';
  if (!days.length) {
    app.innerHTML = `
      <section class="card empty">
        <h1>Willkommen!</h1>
        <p>Hier sind noch keine Reisedaten. Lade eine Kurztrip-Datei in den
        <a href="#/einstellungen">Einstellungen</a> oder probiere die Beispieldaten aus.</p>
      </section>`;
    return;
  }
  const now = new Date();
  const visibleDays = days.filter((d) => visibilityOf(d, now) !== VISIBILITY.HIDDEN);
  app.innerHTML = `
    <section class="hero">
      <h1>${esc(trip.title)}</h1>
      ${trip.subtitle ? `<p class="muted">${esc(trip.subtitle)}</p>` : ''}
      <p class="countdown">${esc(countdownText(trip))}</p>
      ${(() => { const n = nextReveal(state, now); return n ? `<p class="next-reveal">✨ Nächste Überraschung: ${esc(formatMoment(n))}</p>` : ''; })()}
    </section>
    <ol class="day-list">
      ${visibleDays.map((d, i) => {
        const count = entries.filter((e) => e.dayId === d.id && visibilityOf(e, now) !== VISIBILITY.HIDDEN).length;
        const mystery = visibilityOf(d, now) === VISIBILITY.MYSTERY;
        return `<li><a class="card day-card" href="#/tag/${encodeURIComponent(d.id)}">
          <span class="day-num">Tag ${days.indexOf(d) + 1}</span>
          <span class="day-title">${mystery ? '???' : esc(d.title || formatDay(d.date))}</span>
          <span class="muted">${esc(formatDay(d.date))} · ${count} ${count === 1 ? 'Programmpunkt' : 'Programmpunkte'}</span>
        </a></li>`;
      }).join('')}
    </ol>`;
}

function placeLink(place) {
  if (!isFinite(place.lat) || !isFinite(place.lng)) return esc(place.name);
  const url = `https://maps.apple.com/?q=${encodeURIComponent(place.name || 'Ziel')}&ll=${place.lat},${place.lng}`;
  return `<a href="${url}" target="_blank" rel="noopener">${esc(place.name)}</a>`;
}

function renderEntry(e, state, now) {
  const vis = visibilityOf(e, now);
  if (vis === VISIBILITY.HIDDEN) return '';
  const time = [e.start, e.end].filter(Boolean).join(' – ');
  if (vis === VISIBILITY.MYSTERY) {
    return `<li class="card entry mystery">
      <div class="entry-time">${esc(time)}</div>
      <h3>Überraschung</h3>
      ${e.teaser ? `<p>${esc(e.teaser)}</p>` : ''}
    </li>`;
  }
  const imgs = (e.imageIds || []).map((id) => state.images.get(id)).filter(Boolean);
  return `<li class="card entry">
    <div class="entry-time">${esc(time)}</div>
    <h3>${esc(e.title)}</h3>
    ${e.place && e.place.name ? `<p class="place">📍 ${placeLink(e.place)}</p>` : ''}
    ${e.description ? `<p>${esc(e.description)}</p>` : ''}
    ${imgs.length ? `<div class="gallery">${imgs.map((img) => `<img src="${imageUrl(img)}" alt="" loading="lazy" data-lightbox>`).join('')}</div>` : ''}
  </li>`;
}

function renderDay(state, dayId) {
  const day = state.days.find((d) => d.id === dayId);
  const now = new Date();
  if (!day || visibilityOf(day, now) === VISIBILITY.HIDDEN) {
    app.innerHTML = `<section class="card"><p>Diesen Tag gibt es (noch) nicht.</p><a href="#/">Zur Übersicht</a></section>`;
    return;
  }
  const entries = sortEntries(state.entries.filter((e) => e.dayId === day.id));
  const items = entries.map((e) => renderEntry(e, state, now)).join('');
  app.innerHTML = `
    <a href="#/" class="back">‹ Übersicht</a>
    <section class="hero small">
      <p class="muted">Tag ${state.days.indexOf(day) + 1} · ${esc(formatDay(day.date))}</p>
      <h1>${esc(day.title || formatDay(day.date))}</h1>
      ${day.description ? `<p>${esc(day.description)}</p>` : ''}
    </section>
    ${items ? `<ol class="entry-list">${items}</ol>` : '<p class="muted center">Hier wird noch nichts verraten.</p>'}`;
}

function renderSettings(state) {
  const total = state.days.length + state.entries.length;
  app.innerHTML = `
    <a href="#/" class="back">‹ Übersicht</a>
    <h1>Einstellungen</h1>

    <section class="card">
      <h2>Reise bearbeiten</h2>
      <p class="muted">Tage, Programmpunkte, Orte, Bilder und Freischaltzeiten ändern. Nur mit Code.</p>
      <div class="btn-row"><a href="#/bearbeiten" class="btn primary">${isUnlocked() ? 'Weiter bearbeiten' : 'Bearbeitungsmodus öffnen'}</a></div>
    </section>

    <section class="card">
      <h2>Daten übertragen</h2>
      <p class="muted">Alle Reisedaten inklusive Bilder liegen nur auf diesem iPhone.
      Exportiere sie als Datei und öffne sie auf dem anderen iPhone über „Importieren“.</p>
      <div class="btn-row">
        <button id="btn-export" class="btn primary" ${total ? '' : 'disabled'}>Exportieren</button>
        <label class="btn">Importieren<input id="inp-import" type="file" accept=".json,application/json" hidden></label>
      </div>
      <p id="transfer-status" class="status" role="status"></p>
    </section>

    <section class="card">
      <h2>Ausprobieren</h2>
      <p class="muted">Lädt eine kleine Beispielreise. Vorhandene Daten werden dabei ersetzt.</p>
      <div class="btn-row">
        <button id="btn-demo" class="btn">Beispieldaten laden</button>
        <button id="btn-reset" class="btn danger">Alles löschen</button>
      </div>
    </section>

    <p class="muted center small">Gespeichert: ${state.days.length} Tage, ${state.entries.length} Programmpunkte, ${state.images.size} Bilder</p>`;

  const status = document.getElementById('transfer-status');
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
      const data = await parseImport(file);
      const when = data.exportedAt ? new Date(data.exportedAt).toLocaleString('de-DE') : 'unbekannt';
      if (!confirm(`Daten vom ${when} importieren?\n\n${data.days.length} Tage, ${data.entries.length} Programmpunkte, ${data.images.length} Bilder.\nDie Daten auf diesem iPhone werden ersetzt.`)) return;
      await applyImport(data);
      status.textContent = 'Import erfolgreich.';
      route();
    } catch (err) {
      status.textContent = err.message;
    }
  };
  document.getElementById('btn-demo').onclick = async () => {
    if (total && !confirm('Vorhandene Daten durch Beispieldaten ersetzen?')) return;
    await loadDemo();
    location.hash = '#/';
  };
  document.getElementById('btn-reset').onclick = async () => {
    if (!confirm('Wirklich alle Reisedaten auf diesem iPhone löschen?')) return;
    await replaceAll({});
    location.hash = '#/';
    route();
  };
}

// ---------- Router ----------

function setTab(page) {
  document.querySelectorAll('.tabbar a').forEach((a) => a.classList.toggle('active', a.dataset.tab === page));
}

let lastSignature = '';

/** Kurzer Fingerabdruck, was gerade sichtbar ist. Ändert er sich, wird neu gezeichnet. */
function visibilitySignature(state, now = new Date()) {
  return [...state.days, ...state.entries].map((i) => visibilityOf(i, now)[0]).join('');
}

async function route() {
  releaseUrls();
  closeLightbox();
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
  else if (page === 'bearbeiten') { await renderEditor(app, [param, param2], route); setTab(''); }
  else { renderHome(state); setTab('programm'); }
  window.scrollTo(0, 0);
}

// Freischaltungen live übernehmen, ohne dass die App neu geöffnet werden muss.
async function checkForReveals() {
  if (document.hidden || location.hash.startsWith('#/einstellungen') || location.hash.startsWith('#/bearbeiten')) return;
  const state = await loadState();
  if (visibilitySignature(state) !== lastSignature) route();
}
setInterval(checkForReveals, 30000);
document.addEventListener('visibilitychange', checkForReveals);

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
  lightbox.innerHTML = `<button class="lightbox-close" aria-label="Schließen">✕</button>
    <div class="lightbox-track">${all.map((i) => `<img src="${i.src}" alt="">`).join('')}</div>`;
  lightbox.addEventListener('click', closeLightbox);
  document.body.appendChild(lightbox);
  document.body.classList.add('no-scroll');
  const track = lightbox.querySelector('.lightbox-track');
  track.scrollLeft = all.indexOf(img) * track.clientWidth;
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLightbox(); });

window.addEventListener('hashchange', route);
route();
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
