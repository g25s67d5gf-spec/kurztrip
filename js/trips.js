// Mehrere Trips: Übersicht, Wechseln, Anlegen, Löschen, Import als eigener Trip.
import { currentDb, switchDb, listDbNames, newDbName, withDb, readFrom, replaceAllIn, deleteDb, get, put, tripKey, LEGACY_DB } from './db.js';
import { uid, emptyTrip, parseLocal } from './model.js';
import { parseImport } from './transfer.js';
import { icons } from './icons.js';

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Jeder Trip bekommt eine feste Kennung, damit ein späterer Import ihn wiedererkennt. */
export async function ensureTripUid() {
  const meta = await get('meta', 'trip');
  if (meta && !meta.uid) await put('meta', { ...meta, uid: uid() });
}

/** Alle Trips mit Titel, Daten und Titelbild. Leere Datenbanken werden übersprungen (außer der aktuellen). */
export async function listTrips() {
  const names = await listDbNames();
  const trips = [];
  for (const name of names) {
    const info = await withDb(name, async (db) => {
      const meta = await readFrom(db, 'meta', 'trip');
      const days = await readFrom(db, 'days');
      let cover = null;
      if (meta && meta.coverImageId) cover = await readFrom(db, 'images', meta.coverImageId);
      return { meta, dayCount: days.length, cover };
    });
    if (!info.meta && !info.dayCount && name !== currentDb()) continue;
    trips.push({ name, current: name === currentDb(), ...info });
  }
  trips.sort((a, b) => (a.meta?.startDate || '9999').localeCompare(b.meta?.startDate || '9999'));
  return trips;
}

/** Kleines Auswahlfenster im iOS-Stil. Gibt den Wert des gewählten Knopfs zurück (oder null). */
export function choose(title, text, buttons) {
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = 'sheet-backdrop';
    el.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">
      <div class="sheet-head"><strong>${esc(title)}</strong>${text ? `<p>${esc(text)}</p>` : ''}</div>
      ${buttons.map((b, i) => `<button class="sheet-btn ${b.style || ''}" data-i="${i}">${esc(b.label)}</button>`).join('')}
      <button class="sheet-btn cancel" data-i="-1">Abbrechen</button>
    </div>`;
    const close = (val) => { el.classList.add('hide'); setTimeout(() => el.remove(), 200); resolve(val); };
    el.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-i]');
      if (b) close(+b.dataset.i < 0 ? null : buttons[+b.dataset.i].value);
      else if (ev.target === el) close(null);
    });
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
  });
}

/** Legt einen leeren Trip an und wechselt dorthin. */
export async function createTrip(title = 'Neuer Trip') {
  const id = uid();
  await switchDb(newDbName(id));
  await put('meta', { ...emptyTrip(), title, uid: id });
  // Wer den Trip selbst anlegt, braucht keine Geschenk-Enthüllung.
  localStorage.setItem(tripKey('kurztrip-unwrapped'), '1');
}

/**
 * Importiert eine Kurztrip-Datei. Gibt es den Trip schon (gleiche Kennung oder gleicher Titel),
 * wird gefragt, ob er aktualisiert oder als neuer Trip angelegt werden soll. Andere Trips bleiben unberührt.
 * Gibt den Namen der Ziel-Datenbank zurück oder null bei Abbruch.
 */
export async function importTripFile(file) {
  const data = await parseImport(file);
  const meta = data.meta[0] || {};
  const trips = await listTrips();
  const sameUid = meta.uid && trips.find((t) => t.meta?.uid === meta.uid);
  const sameTitle = !sameUid && meta.title && trips.find((t) => t.meta?.title === meta.title);
  const match = sameUid || sameTitle;
  const when = data.exportedAt ? new Date(data.exportedAt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) : 'unbekannt';
  const summary = `„${meta.title || 'Ohne Titel'}“ vom ${when}: ${data.days.length} Tage, ${data.entries.length} Programmpunkte, ${data.images.length} Bilder.`;

  let target;
  if (match) {
    const choice = await choose('Trip importieren', `${summary} Diesen Trip gibt es schon auf diesem iPhone.`, [
      { label: `„${match.meta.title}“ aktualisieren`, value: 'replace' },
      { label: 'Als neuen Trip hinzufügen', value: 'new' },
    ]);
    if (!choice) return null;
    target = choice === 'replace' ? match.name : null;
  } else {
    const choice = await choose('Trip importieren', `${summary} Er wird als neuer Trip hinzugefügt, deine anderen Trips bleiben unverändert.`, [
      { label: 'Hinzufügen', value: 'new' },
    ]);
    if (!choice) return null;
  }

  if (!target) {
    // Neuer Trip: eigene Kennung, falls die gleiche schon vergeben ist
    const id = meta.uid && !trips.some((t) => t.meta?.uid === meta.uid) ? meta.uid : uid();
    data.meta = [{ ...emptyTrip(), ...meta, id: 'trip', uid: id }];
    target = newDbName(id);
  }
  await withDb(target, (db) => replaceAllIn(db, data));
  await switchDb(target);
  return target;
}

function dateRange(meta) {
  const a = parseLocal(meta?.startDate);
  const b = parseLocal(meta?.endDate);
  if (!a) return 'Kein Datum';
  const f = (d) => d.toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });
  return b && +b !== +a ? `${f(a)} – ${f(b)}` : f(a);
}

export async function renderTrips(app, rerender) {
  const trips = await listTrips();
  const urls = [];
  app.innerHTML = `
    <a href="#/einstellungen" class="back">${icons.back}<span>Einstellungen</span></a>
    <h1 class="large-title">Meine Trips</h1>
    <p class="secondary">Jeder Trip hat eigene Daten und wird einzeln bearbeitet, exportiert und importiert.</p>
    <ul class="trip-list">
      ${trips.map((t) => {
        let thumb = '';
        if (t.cover) { const u = URL.createObjectURL(t.cover.blob); urls.push(u); thumb = `<img src="${u}" alt="">`; }
        return `<li class="trip-card ${t.current ? 'current' : ''}" data-db="${esc(t.name)}">
          <button class="trip-open">
            <span class="trip-thumb">${thumb || icons.gift}</span>
            <span class="trip-text">
              <strong>${esc(t.meta?.title || 'Ohne Titel')}</strong>
              <span>${esc(dateRange(t.meta))} · ${t.dayCount} ${t.dayCount === 1 ? 'Tag' : 'Tage'}</span>
              ${t.current ? '<span class="trip-badge">Geöffnet</span>' : ''}
            </span>
          </button>
          <button class="trip-del" aria-label="Trip löschen">${icons.trash}</button>
        </li>`;
      }).join('')}
    </ul>
    <div class="group">
      <button class="row" id="btn-new-trip"><span class="row-icon blue">${icons.plus}</span><span class="row-label">Neuer Trip</span></button>
      <label class="row"><span class="row-icon orange">${icons.download}</span><span class="row-label">Trip-Datei importieren</span><input id="inp-trip-import" type="file" accept=".json,application/json" hidden></label>
    </div>
    <p class="group-foot" id="trips-status" role="status"></p>`;

  const status = document.getElementById('trips-status');
  app.querySelectorAll('.trip-card').forEach((li) => {
    const t = trips.find((x) => x.name === li.dataset.db);
    li.querySelector('.trip-open').onclick = async () => {
      if (!t.current) await switchDb(t.name);
      location.hash = '#/';
    };
    li.querySelector('.trip-del').onclick = async () => {
      const ok = await choose(`„${t.meta?.title || 'Ohne Titel'}“ löschen?`, 'Alle Tage, Bilder, Anhänge und die Packliste dieses Trips werden von diesem iPhone entfernt. Exportiere ihn vorher, wenn du ihn behalten willst.', [
        { label: 'Trip löschen', value: true, style: 'destructive' },
      ]);
      if (!ok) return;
      await deleteDb(t.name);
      if (t.current) {
        const rest = (await listTrips()).filter((x) => x.name !== t.name);
        await switchDb(rest[0] ? rest[0].name : LEGACY_DB);
      }
      rerender();
    };
  });
  document.getElementById('btn-new-trip').onclick = async () => {
    await createTrip();
    location.hash = '#/bearbeiten';
  };
  document.getElementById('inp-trip-import').onchange = async (ev) => {
    const file = ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    try {
      const target = await importTripFile(file);
      if (target) location.hash = '#/';
    } catch (err) {
      status.textContent = err.message;
    }
  };
  return () => urls.forEach((u) => URL.revokeObjectURL(u));
}
