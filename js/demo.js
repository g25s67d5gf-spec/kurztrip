// Beispieldaten zum Ausprobieren. Werden nur auf Knopfdruck geladen.
import { replaceAll } from './db.js';
import { uid } from './model.js';

function placeholderImage(label, color) {
  const c = document.createElement('canvas');
  c.width = 800; c.height = 500;
  const g = c.getContext('2d');
  g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = 'rgba(255,255,255,.9)';
  g.font = 'bold 56px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(label, c.width / 2, c.height / 2);
  return new Promise((resolve) => c.toBlob((b) => resolve(b), 'image/jpeg', 0.8));
}

export async function loadDemo() {
  const year = new Date().getFullYear();
  const pad = (n) => String(n).padStart(2, '0');
  const today = new Date();
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const addDays = (n) => { const d = new Date(today); d.setDate(d.getDate() + n); return d; };

  const img1 = { id: uid(), type: 'image/jpeg', blob: await placeholderImage('Altstadt', '#2f6690') };
  const img2 = { id: uid(), type: 'image/jpeg', blob: await placeholderImage('Hotel', '#3a7d44') };

  const d1 = { id: uid(), date: iso(addDays(0)), title: 'Anreise', description: 'Los geht es!', revealAt: '' };
  const d2 = { id: uid(), date: iso(addDays(1)), title: 'Überraschungstag', description: '', revealAt: '' };

  const entries = [
    { id: uid(), dayId: d1.id, order: 0, title: 'Zugfahrt', description: 'Ankunft am Hauptbahnhof.', start: '09:00', end: '12:30',
      place: { name: 'Wien Hauptbahnhof', lat: 48.1852, lng: 16.3763 }, imageIds: [], teaserAt: '', teaser: '', revealAt: '' },
    { id: uid(), dayId: d1.id, order: 1, title: 'Hotel am Fluss', description: 'Einchecken und kurz ausruhen.', start: '14:00', end: '',
      place: { name: 'Hotel am Fluss', lat: 48.2082, lng: 16.3738 }, imageIds: [img2.id], teaserAt: '', teaser: '', revealAt: '' },
    { id: uid(), dayId: d1.id, order: 2, title: 'Spaziergang durch die Altstadt', description: 'Ganz entspannt.', start: '16:00', end: '18:00',
      place: { name: 'Altstadt', lat: 48.2086, lng: 16.3725 }, imageIds: [img1.id], teaserAt: '', teaser: '', revealAt: '' },
    { id: uid(), dayId: d2.id, order: 0, title: 'Riesenrad im Prater', description: 'Das wird ein Spaß.', start: '15:00', end: '17:00',
      place: { name: 'Wiener Riesenrad', lat: 48.2166, lng: 16.3959 }, imageIds: [], teaserAt: `${iso(addDays(0))}T00:00`, teaser: 'Bequeme Schuhe anziehen!', revealAt: `${iso(addDays(1))}T14:00` },
    { id: uid(), dayId: d2.id, order: 1, title: 'Abendessen', description: 'Noch völlig geheim.', start: '19:30', end: '',
      place: null, imageIds: [], teaserAt: '', teaser: '', revealAt: `${iso(addDays(1))}T19:00` },
  ];

  await replaceAll({
    meta: [{ id: 'trip', title: 'Demo-Kurztrip', subtitle: `Beispieldaten ${year}`, startDate: d1.date, endDate: d2.date, editCodeHash: '' }],
    days: [d1, d2],
    entries,
    images: [img1, img2],
  });
}
