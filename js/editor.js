// Bearbeitungsmodus: geschützt durch einen Code, alles wird sofort lokal gespeichert.
import { get, getAll, put, remove, tripKey } from './db.js';
import { uid, hashCode, emptyTrip, formatDay, sortDays, sortEntries, visibilityOf, VISIBILITY } from './model.js';
import { icons } from './icons.js';

const UNLOCK_KEY = 'kurztrip-edit-unlocked';

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function isUnlocked() {
  return sessionStorage.getItem(tripKey(UNLOCK_KEY)) === '1';
}

export function lockEditor() {
  sessionStorage.removeItem(tripKey(UNLOCK_KEY));
}

let flashTimer;
function flash(text = 'Gespeichert') {
  let el = document.getElementById('save-flash');
  if (!el) {
    el = document.createElement('div');
    el.id = 'save-flash';
    el.className = 'save-flash';
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => el.classList.remove('show'), 1200);
}

// ---------- Sperrbildschirm ----------

export async function renderLock(app, onUnlocked) {
  const trip = (await get('meta', 'trip')) || emptyTrip();
  const hasCode = !!trip.editCodeHash;
  app.innerHTML = `
    <section class="card lock">
      <div class="lock-icon">${icons.gift}</div>
      <h1>Stopp!</h1>
      <p>Hier geht es zum <strong>Bearbeitungsmodus</strong>. Dort ist die ganze Reise zu sehen,
      inklusive aller Überraschungen.</p>
      <p><strong>Wenn du beschenkt wurdest: Bitte nicht weitergehen</strong>, sonst ist die Überraschung dahin.</p>
      <form id="lock-form" class="form">
        ${hasCode
          ? `<label>Code<input id="code" type="password" inputmode="numeric" autocomplete="off" required></label>`
          : `<p class="muted">Lege einen Code fest, mit dem der Bearbeitungsmodus geöffnet wird. Er wird beim Export mitgenommen.</p>
             <label>Neuer Code<input id="code" type="password" inputmode="numeric" autocomplete="new-password" minlength="4" required></label>
             <label>Code wiederholen<input id="code2" type="password" inputmode="numeric" autocomplete="new-password" required></label>`}
        <p id="lock-error" class="error" role="alert"></p>
        <div class="btn-row">
          <a href="#/" class="btn">Zurück</a>
          <button class="btn primary" type="submit">${hasCode ? 'Entsperren' : 'Code festlegen'}</button>
        </div>
      </form>
    </section>`;
  document.getElementById('lock-form').onsubmit = async (ev) => {
    ev.preventDefault();
    const code = document.getElementById('code').value.trim();
    const err = document.getElementById('lock-error');
    if (!hasCode) {
      if (code.length < 4) { err.textContent = 'Bitte mindestens 4 Zeichen.'; return; }
      if (code !== document.getElementById('code2').value.trim()) { err.textContent = 'Die Codes stimmen nicht überein.'; return; }
      await put('meta', { ...trip, editCodeHash: await hashCode(code) });
    } else if ((await hashCode(code)) !== trip.editCodeHash) {
      err.textContent = 'Falscher Code.';
      return;
    }
    sessionStorage.setItem(tripKey(UNLOCK_KEY), '1');
    onUnlocked();
  };
}

// ---------- Sichtbarkeit (für Tage und Programmpunkte) ----------

function modeOf(item) {
  return item.revealAt ? 'mystery' : 'open';
}

function visibilityFields(item) {
  const mode = modeOf(item);
  return `
    <fieldset class="vis" data-mode="${mode}">
      <legend>Sichtbarkeit</legend>
      <div class="segmented" role="radiogroup">
        <label><input type="radio" name="mode" value="open" ${mode === 'open' ? 'checked' : ''}><span>Sofort sichtbar</span></label>
        <label><input type="radio" name="mode" value="mystery" ${mode === 'mystery' ? 'checked' : ''}><span>✨ Geheimnisvoll</span></label>
      </div>
      <p class="hint only-mystery">Bis zur Enthüllung sind nur Titel (oder ein anderer Titel, falls gewählt), Uhrzeit und die Andeutung zu sehen. Ort, Beschreibung und Bilder bleiben verborgen, das erste Bild erscheint stark verschwommen.</p>
      <label class="only-mystery check-row"><input type="checkbox" name="useAltTitle" ${item.mysteryTitle ? 'checked' : ''}><span>Anderen Titel zeigen, solange es geheim ist</span></label>
      <label class="only-mystery alt-title" ${item.mysteryTitle ? '' : 'hidden'}>Titel bis zur Enthüllung
        <input type="text" name="mysteryTitle" value="${esc(item.mysteryTitle)}" placeholder="z. B. Eine kleine Überraschung"></label>
      <label class="only-mystery">Andeutung (optional, z. B. „Bequeme Schuhe anziehen!“)
        <input type="text" name="teaser" value="${esc(item.teaser)}"></label>
      <label class="only-mystery">Enthüllen am
        <input type="datetime-local" name="revealAt" value="${esc(item.revealAt)}">
      </label>
    </fieldset>`;
}

function readVisibility(form, item, defaultReveal = '') {
  const mode = form.elements.mode.value;
  form.querySelector('.vis').dataset.mode = mode;
  if (mode === 'open') return { ...item, revealAt: '', teaserAt: '' };
  const useAlt = form.elements.useAltTitle.checked;
  form.querySelector('.alt-title').hidden = !useAlt;
  const mysteryTitle = useAlt ? form.elements.mysteryTitle.value.trim() : '';
  let revealAt = form.elements.revealAt.value;
  if (!revealAt) {
    // Ohne Datum: standardmäßig zum Beginn des Programmpunkts enthüllen.
    revealAt = defaultReveal;
    if (revealAt) form.elements.revealAt.value = revealAt;
  }
  return { ...item, revealAt, teaserAt: '', teaser: form.elements.teaser.value.trim(), mysteryTitle };
}

function badge(item) {
  if (modeOf(item) === 'open') return '';
  const v = visibilityOf(item);
  return v === VISIBILITY.VISIBLE
    ? '<span class="badge badge-visible">enthüllt</span>'
    : '<span class="badge badge-mystery">✨ geheimnisvoll</span>';
}

// ---------- Übersicht ----------

async function renderOverview(app) {
  const trip = (await get('meta', 'trip')) || emptyTrip();
  const days = sortDays(await getAll('days'));
  const entries = await getAll('entries');
  const coverImg = trip.coverImageId ? await get('images', trip.coverImageId) : null;
  const coverUrl = coverImg ? URL.createObjectURL(coverImg.blob) : '';
  app.innerHTML = `
    <div class="edit-bar"><span>${icons.pencil} Bearbeitungsmodus</span><button id="btn-lock" class="btn small">Beenden</button></div>
    <h1 class="large-title">Reise bearbeiten</h1>
    <form id="trip-form" class="card form">
      <label>Titel<input name="title" value="${esc(trip.title)}"></label>
      <label>Untertitel<input name="subtitle" value="${esc(trip.subtitle)}" placeholder="z. B. Ein Wochenende nur für uns"></label>
      <div class="row">
        <label>Erster Tag<input type="date" name="startDate" value="${esc(trip.startDate)}"></label>
        <label>Letzter Tag<input type="date" name="endDate" value="${esc(trip.endDate)}"></label>
      </div>
    </form>
    <section class="card">
      <h2>Titelbild der Übersicht</h2>
      <p class="muted small">Hintergrund der großen Tafel auf der Startseite, z. B. ein Bild, das auf das Reiseziel einstimmt. Ohne eigenes Bild wird das erste sichtbare Bild eines Programmpunkts genommen.</p>
      <div class="cover-preview ${coverUrl ? '' : 'empty'}">
        ${coverUrl ? `<img src="${coverUrl}" alt="">` : ''}
        <span class="cover-title">${esc(trip.title || 'Unser Kurztrip')}</span>
      </div>
      <div class="btn-row">
        <label class="btn primary">${coverUrl ? 'Bild ändern' : 'Bild wählen'}<input id="inp-cover" type="file" accept="image/*" hidden></label>
        ${coverUrl ? '<button id="btn-cover-del" class="btn danger" type="button">Entfernen</button>' : ''}
      </div>
      <p id="cover-status" class="status"></p>
    </section>
    <h2 class="section-title">Tage</h2>
    <p class="muted small">Zum Umsortieren am Griff ⠿ links ziehen. Die Daten bleiben an ihrer Stelle, die Inhalte wandern mit.</p>
    <ol id="day-list" class="edit-list">
      ${days.map((d, i) => `<li data-id="${esc(d.id)}" class="card edit-item">
        <span class="handle" aria-label="Verschieben">${icons.grip}</span>
        <a class="grow" href="#/bearbeiten/tag/${encodeURIComponent(d.id)}">
          <strong>Tag ${i + 1}: ${esc(d.title || 'Ohne Titel')}</strong><br>
          <span class="muted small">${esc(formatDay(d.date) || 'kein Datum')} · ${entries.filter((e) => e.dayId === d.id).length} Programmpunkte</span>
        </a><span class="chev">${icons.chevron}</span></li>`).join('')}
    </ol>
    <button id="btn-add-day" class="btn primary wide">+ Tag hinzufügen</button>
    <form id="code-form" class="card form">
      <h2>Code ändern</h2>
      <label>Neuer Code<input name="code" type="password" inputmode="numeric" autocomplete="new-password" minlength="4"></label>
      <button class="btn" type="submit">Code speichern</button>
    </form>`;

  document.getElementById('btn-lock').onclick = () => { lockEditor(); location.hash = '#/'; };
  document.getElementById('inp-cover').onchange = async (ev) => {
    const file = ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    const status = document.getElementById('cover-status');
    status.textContent = 'Bild wird vorbereitet …';
    try {
      const blob = await compressImage(file, 2000, 0.85);
      const img = { id: uid(), type: 'image/jpeg', blob };
      await put('images', img);
      const current = (await get('meta', 'trip')) || emptyTrip();
      if (current.coverImageId) await remove('images', current.coverImageId);
      await put('meta', { ...current, coverImageId: img.id });
      flash('Titelbild gespeichert');
      renderOverview(app);
    } catch (err) {
      status.textContent = err.message;
    }
  };
  const coverDel = document.getElementById('btn-cover-del');
  if (coverDel) coverDel.onclick = async () => {
    const current = (await get('meta', 'trip')) || emptyTrip();
    if (current.coverImageId) await remove('images', current.coverImageId);
    await put('meta', { ...current, coverImageId: '' });
    flash('Titelbild entfernt');
    renderOverview(app);
  };
  const tripForm = document.getElementById('trip-form');
  tripForm.addEventListener('change', async () => {
    const f = tripForm.elements;
    const current = (await get('meta', 'trip')) || emptyTrip();
    await put('meta', { ...current, title: f.title.value.trim(), subtitle: f.subtitle.value.trim(), startDate: f.startDate.value, endDate: f.endDate.value });
    document.getElementById('brand').textContent = f.title.value.trim() || 'Kurztrip';
    flash();
  });
  if (window.Sortable) {
    window.Sortable.create(document.getElementById('day-list'), {
      handle: '.handle', animation: 150, forceFallback: true, fallbackTolerance: 3,
      onEnd: async (ev) => {
        if (ev.oldIndex === ev.newIndex) return;
        // Die Daten bleiben in ihrer Reihenfolge, die Tage (mit Programmpunkten) wandern.
        const slots = days.map((d) => d.date);
        const ids = [...document.querySelectorAll('#day-list li')].map((li) => li.dataset.id);
        for (let i = 0; i < ids.length; i++) {
          const day = days.find((d) => d.id === ids[i]);
          if (day.date !== slots[i]) await moveDayToDate(day, slots[i], entries);
        }
        flash('Reihenfolge gespeichert');
        renderOverview(app);
      },
    });
  }

  document.getElementById('btn-add-day').onclick = async () => {
    const last = days[days.length - 1];
    let date = trip.startDate || '';
    if (last && last.date) {
      const d = new Date(last.date + 'T12:00');
      d.setDate(d.getDate() + 1);
      date = d.toISOString().slice(0, 10);
    }
    const day = { id: uid(), date, title: '', description: '', revealAt: '', teaserAt: '' };
    await put('days', day);
    location.hash = `#/bearbeiten/tag/${encodeURIComponent(day.id)}`;
  };
  document.getElementById('code-form').onsubmit = async (ev) => {
    ev.preventDefault();
    const code = ev.target.elements.code.value.trim();
    if (code.length < 4) { flash('Mindestens 4 Zeichen'); return; }
    const current = (await get('meta', 'trip')) || emptyTrip();
    await put('meta', { ...current, editCodeHash: await hashCode(code) });
    ev.target.reset();
    flash('Code geändert');
  };
}

/**
 * Setzt einen Tag auf ein neues Datum und verschiebt die Enthüllungszeiten seiner
 * Programmpunkte um dieselbe Anzahl Tage, damit sie zum neuen Datum passen.
 */
async function moveDayToDate(day, newDate, allEntries) {
  const oldD = day.date ? new Date(day.date + 'T12:00') : null;
  const newD = newDate ? new Date(newDate + 'T12:00') : null;
  const deltaDays = oldD && newD ? Math.round((newD - oldD) / 86400000) : 0;
  day.date = newDate;
  await put('days', day);
  if (!deltaDays) return;
  for (const e of allEntries.filter((x) => x.dayId === day.id && x.revealAt)) {
    const r = new Date(e.revealAt);
    if (isNaN(r)) continue;
    r.setDate(r.getDate() + deltaDays);
    const pad = (n) => String(n).padStart(2, '0');
    e.revealAt = `${r.getFullYear()}-${pad(r.getMonth() + 1)}-${pad(r.getDate())}T${pad(r.getHours())}:${pad(r.getMinutes())}`;
    await put('entries', e);
  }
}

// ---------- Tag ----------

async function renderDayEditor(app, dayId) {
  const day = await get('days', dayId);
  if (!day) { location.hash = '#/bearbeiten'; return; }
  const entries = sortEntries((await getAll('entries')).filter((e) => e.dayId === dayId));
  const coverImg = day.coverImageId ? await get('images', day.coverImageId) : null;
  const coverUrl = coverImg ? URL.createObjectURL(coverImg.blob) : '';
  app.innerHTML = `
    <a href="#/bearbeiten" class="back">${icons.back}<span>Alle Tage</span></a>
    <form id="day-form" class="card form">
      <label>Datum<input type="date" name="date" value="${esc(day.date)}"></label>
      <label>Titel<input name="title" value="${esc(day.title)}" placeholder="z. B. Anreise"></label>
      <label>Beschreibung<textarea name="description" rows="2">${esc(day.description)}</textarea></label>
    </form>
    <section class="card">
      <h2>Bild des Tages</h2>
      <p class="muted small">Erscheint in der Übersicht neben dem Tag und ist dort immer sofort sichtbar, auch wenn Programmpunkte noch geheim sind. Ohne eigenes Bild wird das erste sichtbare Bild eines Programmpunkts genommen.</p>
      <div class="day-cover-row">
        ${coverUrl ? `<span class="day-thumb"><img src="${coverUrl}" alt="Bild des Tages"></span>` : ''}
        <div class="btn-row">
          <label class="btn primary">${coverUrl ? 'Bild ändern' : 'Bild wählen'}<input id="inp-day-cover" type="file" accept="image/*" hidden></label>
          ${coverUrl ? '<button id="btn-day-cover-del" class="btn danger" type="button">Entfernen</button>' : ''}
        </div>
      </div>
      <p id="day-cover-status" class="status" role="status"></p>
    </section>
    <h2 class="section-title">Programmpunkte</h2>
    <p class="muted small">Zum Umsortieren am Griff ⠿ links ziehen.</p>
    <ol id="entry-list" class="edit-list">
      ${entries.map((e) => `<li data-id="${esc(e.id)}" class="card edit-item">
        <span class="handle" aria-label="Verschieben">${icons.grip}</span>
        <a class="grow" href="#/bearbeiten/eintrag/${encodeURIComponent(e.id)}">
          <strong>${esc(e.start || '--:--')} ${esc(e.title || 'Ohne Titel')}</strong> ${badge(e)}<br>
          <span class="muted small">${esc(e.place?.name || 'kein Ort')} · ${(e.imageIds || []).length} Bilder${(e.fileIds || []).length ? ` · ${(e.fileIds || []).length} Anhänge` : ''}</span>
        </a><span class="chev">›</span></li>`).join('')}
    </ol>
    <button id="btn-add-entry" class="btn primary wide">+ Programmpunkt hinzufügen</button>
    <button id="btn-del-day" class="btn danger wide">Tag löschen</button>`;

  const form = document.getElementById('day-form');
  const saveForm = async () => {
    const f = form.elements;
    if (f.date.value !== day.date) await moveDayToDate(day, f.date.value, await getAll('entries'));
    const updated = { ...day, date: f.date.value, title: f.title.value.trim(), description: f.description.value.trim(), revealAt: '', teaserAt: '' };
    Object.assign(day, updated);
    await put('days', day);
  };
  form.addEventListener('change', async () => { await saveForm(); flash(); });

  const setDayCover = async (imageId) => {
    const old = day.coverImageId;
    day.coverImageId = imageId;
    // Gerade getippten Text mitspeichern, weil die Seite danach neu gezeichnet wird.
    if (form.isConnected) await saveForm();
    else await put('days', day);
    if (old) await remove('images', old);
    if (coverUrl) URL.revokeObjectURL(coverUrl);
    flash(imageId ? 'Bild gespeichert' : 'Bild entfernt');
    // Nur neu zeichnen, wenn dieser Tag inzwischen nicht verlassen wurde.
    if (form.isConnected) await renderDayEditor(app, dayId);
  };
  document.getElementById('inp-day-cover').onchange = async (ev) => {
    const file = ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    const status = document.getElementById('day-cover-status');
    status.textContent = 'Bild wird vorbereitet …';
    try {
      const img = { id: uid(), type: 'image/jpeg', blob: await compressImage(file) };
      await put('images', img);
      await setDayCover(img.id);
    } catch (err) {
      status.textContent = err.message;
    }
  };
  const coverDel = document.getElementById('btn-day-cover-del');
  if (coverDel) coverDel.onclick = () => setDayCover('');

  if (window.Sortable) {
    window.Sortable.create(document.getElementById('entry-list'), {
      handle: '.handle', animation: 150, forceFallback: true, fallbackTolerance: 3,
      onEnd: async () => {
        const ids = [...document.querySelectorAll('#entry-list li')].map((li) => li.dataset.id);
        for (const e of entries) {
          const order = ids.indexOf(e.id);
          if (e.order !== order) { e.order = order; await put('entries', e); }
        }
        flash('Reihenfolge gespeichert');
      },
    });
  }

  document.getElementById('btn-add-entry').onclick = async () => {
    const entry = { id: uid(), dayId, order: entries.length, title: '', description: '', start: '', end: '',
      place: null, imageIds: [], teaserAt: '', teaser: '', revealAt: '' };
    await put('entries', entry);
    location.hash = `#/bearbeiten/eintrag/${encodeURIComponent(entry.id)}`;
  };
  document.getElementById('btn-del-day').onclick = async () => {
    if (!confirm(`Diesen Tag mit ${entries.length} Programmpunkten löschen?`)) return;
    for (const e of entries) await deleteEntry(e);
    if (day.coverImageId) await remove('images', day.coverImageId);
    await remove('days', dayId);
    location.hash = '#/bearbeiten';
  };
}

async function deleteEntry(entry) {
  for (const id of entry.imageIds || []) await remove('images', id);
  for (const id of entry.fileIds || []) await remove('files', id);
  await remove('entries', entry.id);
}

export function fileSize(bytes) {
  if (!bytes && bytes !== 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// ---------- Bilder ----------

async function compressImage(file, maxSize = 1600, quality = 0.82) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Bild konnte nicht gelesen werden.'));
      i.src = url;
    });
    const scale = Math.min(1, maxSize / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', quality));
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ---------- Ort wählen ----------

let pickerMap;

function setupPlacePicker(entry, save) {
  const L = window.L;
  const el = document.getElementById('place-map');
  if (!L || !el) return;
  if (pickerMap) { pickerMap.remove(); pickerMap = null; }
  pickerMap = L.map(el);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(pickerMap);
  let marker;
  const setMarker = (lat, lng) => {
    if (marker) marker.setLatLng([lat, lng]);
    else marker = L.marker([lat, lng], { draggable: true }).addTo(pickerMap).on('dragend', () => {
      const p = marker.getLatLng();
      save({ lat: +p.lat.toFixed(6), lng: +p.lng.toFixed(6) });
    });
  };
  if (entry.place && isFinite(entry.place.lat)) {
    setMarker(entry.place.lat, entry.place.lng);
    pickerMap.setView([entry.place.lat, entry.place.lng], 15);
  } else {
    pickerMap.setView([51.1, 10.4], 5);
  }
  pickerMap.on('click', (ev) => {
    setMarker(ev.latlng.lat, ev.latlng.lng);
    save({ lat: +ev.latlng.lat.toFixed(6), lng: +ev.latlng.lng.toFixed(6) });
  });

  const results = document.getElementById('place-results');
  document.getElementById('btn-place-search').onclick = async () => {
    const q = document.getElementById('place-query').value.trim();
    if (!q) return;
    results.innerHTML = '<li class="muted">Suche …</li>';
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&accept-language=de&q=${encodeURIComponent(q)}`);
      const list = await res.json();
      if (!list.length) { results.innerHTML = '<li class="muted">Nichts gefunden.</li>'; return; }
      results.innerHTML = list.map((r, i) => `<li><button type="button" class="link" data-i="${i}">${esc(r.display_name)}</button></li>`).join('');
      results.querySelectorAll('button').forEach((b) => {
        b.onclick = () => {
          const r = list[+b.dataset.i];
          const lat = +(+r.lat).toFixed(6);
          const lng = +(+r.lon).toFixed(6);
          setMarker(lat, lng);
          pickerMap.setView([lat, lng], 16);
          const nameInput = document.querySelector('#entry-form [name=placeName]');
          if (!nameInput.value.trim()) nameInput.value = r.name || r.display_name.split(',')[0];
          save({ lat, lng, name: nameInput.value.trim() });
          results.innerHTML = '';
        };
      });
    } catch {
      results.innerHTML = '<li class="muted">Suche nicht möglich (keine Verbindung?). Tippe stattdessen auf die Karte.</li>';
    }
  };
}

// ---------- Programmpunkt ----------

async function renderEntryEditor(app, entryId) {
  const entry = await get('entries', entryId);
  if (!entry) { location.hash = '#/bearbeiten'; return; }
  const days = sortDays(await getAll('days'));
  const images = (await Promise.all((entry.imageIds || []).map((id) => get('images', id)))).filter(Boolean);
  const files = (await Promise.all((entry.fileIds || []).map((id) => get('files', id)))).filter(Boolean);
  const urls = images.map((img) => URL.createObjectURL(img.blob));

  app.innerHTML = `
    <a href="#/bearbeiten/tag/${encodeURIComponent(entry.dayId)}" class="back">${icons.back}<span>Zurück zum Tag</span></a>
    <form id="entry-form" class="card form">
      <label>Titel<input name="title" value="${esc(entry.title)}" placeholder="z. B. Abendessen im …"></label>
      <div class="row">
        <label>Beginn<input type="time" name="start" value="${esc(entry.start)}"></label>
        <label>Ende<input type="time" name="end" value="${esc(entry.end)}"></label>
      </div>
      <label>Tag
        <select name="dayId">${days.map((d, i) => `<option value="${esc(d.id)}" ${d.id === entry.dayId ? 'selected' : ''}>Tag ${i + 1}: ${esc(d.title || formatDay(d.date))}</option>`).join('')}</select>
      </label>
      <label>Beschreibung<textarea name="description" rows="4">${esc(entry.description)}</textarea></label>
      ${visibilityFields(entry)}
      <fieldset>
        <legend>Ort</legend>
        <label>Name des Ortes<input name="placeName" value="${esc(entry.place?.name)}"></label>
        <div class="search-row">
          <input id="place-query" type="search" placeholder="Adresse oder Ort suchen" enterkeyhint="search">
          <button id="btn-place-search" type="button" class="btn">Suchen</button>
        </div>
        <ul id="place-results" class="results"></ul>
        <div id="place-map" class="place-map"></div>
        <p class="muted small">Auf die Karte tippen oder den Pin ziehen, um den Ort festzulegen.</p>
        <button id="btn-place-clear" type="button" class="btn small">Ort entfernen</button>
      </fieldset>
    </form>
    <section class="card">
      <h2>Bilder</h2>
      <p class="muted small">Zum Umsortieren den Griff ⠿ unten links am Bild ziehen. Das erste Bild ist das Titelbild.</p>
      <ul id="image-list" class="image-grid">
        ${images.map((img, i) => `<li data-id="${esc(img.id)}"><img src="${urls[i]}" alt="" draggable="false">
          ${i === 0 ? '<span class="img-cover">Titelbild</span>' : ''}
          <span class="img-handle" aria-label="Verschieben">${icons.grip}</span>
          <button type="button" class="img-del" aria-label="Bild löschen">${icons.close}</button></li>`).join('')}
      </ul>
      <label class="btn primary">+ Bilder hinzufügen<input id="inp-images" type="file" accept="image/*" multiple hidden></label>
      <p id="img-status" class="status"></p>
    </section>
    <section class="card">
      <h2>Anhänge</h2>
      <p class="muted small">Tickets, Reservierungen oder andere Dateien (z. B. PDF). Bei „geheimnisvoll“ erst nach der Enthüllung sichtbar.</p>
      <ul class="attach-list">
        ${files.map((f) => `<li data-id="${esc(f.id)}">
          <span class="attach-ico">${icons.doc}</span>
          <span class="attach-name"><input class="attach-rename" value="${esc(f.name)}" aria-label="Dateiname"><small>${esc(fileSize(f.size))}</small></span>
          <button type="button" class="attach-del" aria-label="Anhang löschen">${icons.trash}</button></li>`).join('')}
      </ul>
      <label class="btn primary">${icons.clip} Datei anhängen<input id="inp-files" type="file" multiple hidden></label>
      <p id="file-status" class="status"></p>
    </section>
    <button id="btn-del-entry" class="btn danger wide">Programmpunkt löschen</button>`;

  const form = document.getElementById('entry-form');
  const save = async (placePatch) => {
    const f = form.elements;
    let place = entry.place;
    if (placePatch) place = { ...(place || {}), ...placePatch };
    if (place) place = { ...place, name: f.placeName.value.trim() || place.name || '' };
    else if (f.placeName.value.trim()) place = { name: f.placeName.value.trim(), lat: null, lng: null };
    const updated = readVisibility(form, {
      ...entry, title: f.title.value.trim(), start: f.start.value, end: f.end.value,
      description: f.description.value.trim(), dayId: f.dayId.value, place,
    }, (() => { const d = days.find((x) => x.id === f.dayId.value); return d && d.date ? `${d.date}T${f.start.value || '09:00'}` : ''; })());
    if (updated.dayId !== entry.dayId) {
      updated.order = (await getAll('entries')).filter((e) => e.dayId === updated.dayId).length;
      document.querySelector('a.back').href = `#/bearbeiten/tag/${encodeURIComponent(updated.dayId)}`;
    }
    Object.assign(entry, updated);
    await put('entries', entry);
    flash();
  };
  form.addEventListener('change', (ev) => { if (ev.target.id !== 'place-query') save(); });
  document.getElementById('place-query').addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); document.getElementById('btn-place-search').click(); }
  });
  document.getElementById('btn-place-clear').onclick = async () => {
    entry.place = null;
    form.elements.placeName.value = '';
    await put('entries', entry);
    renderEntryEditor(app, entryId);
  };
  setupPlacePicker(entry, save);

  const list = document.getElementById('image-list');
  if (window.Sortable) {
    window.Sortable.create(list, {
      handle: '.img-handle', animation: 150, forceFallback: true, fallbackTolerance: 3,
      onEnd: async () => {
        entry.imageIds = [...list.querySelectorAll('li')].map((li) => li.dataset.id);
        list.querySelectorAll('.img-cover').forEach((c) => c.remove());
        list.querySelector('li')?.insertAdjacentHTML('beforeend', '<span class="img-cover">Titelbild</span>');
        await put('entries', entry);
        flash('Reihenfolge gespeichert');
      },
    });
  }
  list.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('.img-del');
    if (!btn) return;
    const id = btn.closest('li').dataset.id;
    if (!confirm('Dieses Bild löschen?')) return;
    entry.imageIds = entry.imageIds.filter((x) => x !== id);
    await remove('images', id);
    await put('entries', entry);
    btn.closest('li').remove();
    flash('Bild gelöscht');
  });
  document.getElementById('inp-images').onchange = async (ev) => {
    const files = [...ev.target.files];
    ev.target.value = '';
    const status = document.getElementById('img-status');
    for (let i = 0; i < files.length; i++) {
      status.textContent = `Bild ${i + 1} von ${files.length} wird verkleinert …`;
      try {
        const blob = await compressImage(files[i]);
        const img = { id: uid(), type: 'image/jpeg', blob };
        await put('images', img);
        entry.imageIds = [...(entry.imageIds || []), img.id];
        await put('entries', entry);
      } catch (err) {
        status.textContent = err.message;
      }
    }
    status.textContent = '';
    renderEntryEditor(app, entryId);
  };

  // Anhänge
  document.getElementById('inp-files').onchange = async (ev) => {
    const picked = [...ev.target.files];
    ev.target.value = '';
    const status = document.getElementById('file-status');
    for (const f of picked) {
      if (f.size > 15 * 1024 * 1024 && !confirm(`„${f.name}“ ist ${fileSize(f.size)} groß und macht den Export langsam. Trotzdem anhängen?`)) continue;
      status.textContent = `${f.name} wird gespeichert …`;
      const rec = { id: uid(), name: f.name, type: f.type || 'application/octet-stream', size: f.size, blob: f };
      await put('files', rec);
      entry.fileIds = [...(entry.fileIds || []), rec.id];
      await put('entries', entry);
    }
    status.textContent = '';
    renderEntryEditor(app, entryId);
  };
  document.querySelector('.attach-list').addEventListener('click', async (ev) => {
    const btn = ev.target.closest('.attach-del');
    if (!btn) return;
    const id = btn.closest('li').dataset.id;
    if (!confirm('Diesen Anhang löschen?')) return;
    entry.fileIds = (entry.fileIds || []).filter((x) => x !== id);
    await remove('files', id);
    await put('entries', entry);
    btn.closest('li').remove();
    flash('Anhang gelöscht');
  });
  document.querySelector('.attach-list').addEventListener('change', async (ev) => {
    if (!ev.target.classList.contains('attach-rename')) return;
    const id = ev.target.closest('li').dataset.id;
    const rec = await get('files', id);
    if (!rec) return;
    rec.name = ev.target.value.trim() || rec.name;
    await put('files', rec);
    flash();
  });

  document.getElementById('btn-del-entry').onclick = async () => {
    if (!confirm('Diesen Programmpunkt löschen?')) return;
    await deleteEntry(entry);
    location.hash = `#/bearbeiten/tag/${encodeURIComponent(entry.dayId)}`;
  };

  return () => urls.forEach((u) => URL.revokeObjectURL(u));
}

// ---------- Einstieg ----------

let cleanup;

export async function renderEditor(app, parts, rerender) {
  if (cleanup) { cleanup(); cleanup = null; }
  if (pickerMap) { pickerMap.remove(); pickerMap = null; }
  if (!isUnlocked()) { await renderLock(app, rerender); return; }
  const [kind, id] = parts;
  if (kind === 'tag' && id) await renderDayEditor(app, decodeURIComponent(id));
  else if (kind === 'eintrag' && id) cleanup = await renderEntryEditor(app, decodeURIComponent(id));
  else await renderOverview(app);
}
