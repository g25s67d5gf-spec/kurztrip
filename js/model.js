// Datenmodell der Reise und die Freischalt-Logik.
//
// meta    { id: 'trip', title, subtitle, startDate: 'YYYY-MM-DD', endDate, editCodeHash }
// days    { id, date: 'YYYY-MM-DD', title, description, revealAt }
// entries { id, dayId, order, title, description, start: 'HH:MM', end: 'HH:MM',
//           place: { name, lat, lng } | null, imageIds: [],
//           teaserAt, teaser, revealAt }
// images  { id, type, blob }
//
// Zeitpunkte (teaserAt, revealAt) sind lokale Zeiten im Format 'YYYY-MM-DDTHH:MM'
// oder leer. Leer bei revealAt heißt: sofort sichtbar.

export const VISIBILITY = { HIDDEN: 'hidden', MYSTERY: 'mystery', VISIBLE: 'visible' };

export function uid() {
  return (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
}

export function parseLocal(value) {
  if (!value) return null;
  const d = new Date(value.length === 10 ? value + 'T00:00' : value);
  return isNaN(d) ? null : d;
}

/**
 * Wie viel darf die beschenkte Person gerade sehen?
 * - vor teaserAt: verborgen
 * - zwischen teaserAt und revealAt: geheimnisvoll (nur Uhrzeit + Teaser-Text)
 * - ab revealAt: alles
 * Ohne teaserAt bleibt ein Eintrag bis revealAt komplett verborgen.
 */
export function visibilityOf(item, now = new Date()) {
  const reveal = parseLocal(item.revealAt);
  if (!reveal || now >= reveal) return VISIBILITY.VISIBLE;
  const teaser = parseLocal(item.teaserAt);
  if (teaser && now >= teaser) return VISIBILITY.MYSTERY;
  return VISIBILITY.HIDDEN;
}

export function emptyTrip() {
  return { id: 'trip', title: 'Unser Kurztrip', subtitle: '', startDate: '', endDate: '', editCodeHash: '' };
}

export async function hashCode(code) {
  const bytes = new TextEncoder().encode('kurztrip:' + code);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function formatDay(dateStr) {
  const d = parseLocal(dateStr);
  if (!d) return '';
  return d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
}

export function daysUntil(dateStr, now = new Date()) {
  const d = parseLocal(dateStr);
  if (!d) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((d - today) / 86400000);
}

export function sortDays(days) {
  return [...days].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
}

export function sortEntries(entries) {
  return [...entries].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.start || '').localeCompare(b.start || ''));
}
