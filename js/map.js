// Kartenansicht mit Leaflet und OpenStreetMap.
import { VISIBILITY, visibilityOf, formatDay, sortEntries } from './model.js';

const DAY_COLORS = ['#1f3a5f', '#c0392b', '#2e8b57', '#8e44ad', '#d35400', '#16a085', '#7f8c8d'];
let map;

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Alle Stationen, die gerade sichtbar sind und einen Ort haben, je Tag in Reihenfolge. */
export function visibleStops(state, now = new Date()) {
  const result = [];
  state.days.forEach((day, dayIndex) => {
    if (visibilityOf(day, now) !== VISIBILITY.VISIBLE) return;
    const stops = sortEntries(state.entries.filter((e) => e.dayId === day.id))
      .filter((e) => visibilityOf(e, now) === VISIBILITY.VISIBLE && e.place && isFinite(e.place.lat) && isFinite(e.place.lng));
    if (stops.length) result.push({ day, dayIndex, color: DAY_COLORS[dayIndex % DAY_COLORS.length], stops });
  });
  return result;
}

export function renderMap(container, state, filterDayId) {
  if (map) { map.remove(); map = null; }
  const groups = visibleStops(state);
  const shown = filterDayId ? groups.filter((g) => g.day.id === filterDayId) : groups;

  container.innerHTML = `
    <div class="chips" role="tablist">
      <a class="chip ${filterDayId ? '' : 'active'}" href="#/karte">Alle</a>
      ${groups.map((g) => `<a class="chip ${g.day.id === filterDayId ? 'active' : ''}" style="--c:${g.color}"
          href="#/karte/${encodeURIComponent(g.day.id)}">Tag ${g.dayIndex + 1}</a>`).join('')}
    </div>
    <div id="map" class="map"></div>
    ${groups.length ? '' : '<p class="muted center">Noch sind keine Orte freigeschaltet.</p>'}`;

  if (!window.L) {
    container.querySelector('#map').innerHTML = '<p class="muted center">Karte konnte nicht geladen werden.</p>';
    return;
  }
  const L = window.L;
  map = L.map('map', { zoomControl: true, attributionControl: true });
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);

  const bounds = [];
  for (const g of shown) {
    const line = g.stops.map((e) => [e.place.lat, e.place.lng]);
    if (line.length > 1) L.polyline(line, { color: g.color, weight: 3, opacity: .7, dashArray: '6 6' }).addTo(map);
    g.stops.forEach((e, i) => {
      const icon = L.divIcon({
        className: 'pin',
        html: `<span style="background:${g.color}">${i + 1}</span>`,
        iconSize: [28, 28], iconAnchor: [14, 14], popupAnchor: [0, -14],
      });
      const time = [e.start, e.end].filter(Boolean).join(' – ');
      L.marker([e.place.lat, e.place.lng], { icon }).addTo(map).bindPopup(`
        <strong>${esc(e.title)}</strong><br>
        <span class="muted">Tag ${g.dayIndex + 1} · ${esc(formatDay(g.day.date))}${time ? ' · ' + esc(time) : ''}</span><br>
        ${e.place.name ? esc(e.place.name) + '<br>' : ''}
        <a href="#/tag/${encodeURIComponent(g.day.id)}">Zum Tag</a>`);
      bounds.push([e.place.lat, e.place.lng]);
    });
  }
  if (bounds.length) map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
  else map.setView([51.1, 10.4], 5);
}

export function destroyMap() {
  if (map) { map.remove(); map = null; }
}
