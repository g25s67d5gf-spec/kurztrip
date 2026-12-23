// Datenmodell der Reise und die Freischalt-Logik.
//
// meta    { id: 'trip', title, subtitle, startDate: 'YYYY-MM-DD', endDate, editCodeHash }
// days    { id, date: 'YYYY-MM-DD', title, description, revealAt, coverImageId }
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
 * - vor revealAt: geheimnisvoll (Titel, Uhrzeit und Andeutung sichtbar, Ort/Beschreibung/Bilder nicht)
 * - ab revealAt (oder ohne revealAt): alles
 * Tage sind immer sichtbar. (Ältere Daten mit teaserAt werden wie „geheimnisvoll“ behandelt.)
 */
export function visibilityOf(item, now = new Date()) {
  if (item && 'date' in item && !('dayId' in item)) return VISIBILITY.VISIBLE; // Tag
  const reveal = parseLocal(item.revealAt);
  if (!reveal || now >= reveal) return VISIBILITY.VISIBLE;
  return VISIBILITY.MYSTERY;
}

/** „in 2 Tagen“, „in 3 Std.“, „in 12 Min.“ */
export function relativeUntil(target, now = new Date()) {
  const ms = target - now;
  if (ms <= 0) return 'jetzt';
  const min = Math.ceil(ms / 60000);
  if (min < 60) return `in ${min} Min.`;
  const h = Math.floor(min / 60);
  if (h < 24) return `in ${h} Std.${min % 60 ? ` ${min % 60} Min.` : ''}`;
  const d = Math.floor(h / 24);
  return d === 1 ? `in 1 Tag${h % 24 ? ` ${h % 24} Std.` : ''}` : `in ${d} Tagen`;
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
