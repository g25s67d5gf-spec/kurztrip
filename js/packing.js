// Packliste: frei bearbeitbar (ohne Code), wird mit exportiert.
import { getAll, put, remove } from './db.js';
import { uid } from './model.js';
import { icons } from './icons.js';

export const CATEGORIES = ['Dokumente', 'Kleidung', 'Hygiene', 'Technik', 'Unterwegs', 'Sonstiges'];

const SUGGESTIONS = {
  Dokumente: ['Personalausweis', 'Tickets / Buchungsbestätigungen', 'Bankkarte & etwas Bargeld', 'Krankenversicherungskarte'],
  Kleidung: ['Unterwäsche & Socken', 'T-Shirts', 'Pullover', 'Hose', 'Bequeme Schuhe', 'Schlafsachen', 'Regenjacke', 'Etwas Schickes für den Abend'],
  Hygiene: ['Zahnbürste & Zahnpasta', 'Duschgel & Shampoo', 'Deo', 'Medikamente', 'Kosmetik'],
  Technik: ['Handy-Ladekabel', 'Powerbank', 'Kopfhörer'],
  Unterwegs: ['Wasserflasche', 'Snacks', 'Sonnenbrille', 'Buch'],
};

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export async function renderPacking(app) {
  const items = (await getAll('packing')).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const done = items.filter((i) => i.done).length;
  const pct = items.length ? Math.round((done / items.length) * 100) : 0;
  const cats = [...CATEGORIES, ...new Set(items.map((i) => i.category).filter((c) => !CATEGORIES.includes(c)))];

  app.innerHTML = `
    <header class="page-head">
      <p class="eyebrow">Für unterwegs</p>
      <h1 class="large-title">Packliste</h1>
    </header>

    <section class="pack-progress ${items.length && done === items.length ? 'complete' : ''}">
      <div class="ring" style="--p:${pct}"><span>${pct}%</span></div>
      <div>
        <strong>${items.length ? (done === items.length ? 'Alles eingepackt!' : `${done} von ${items.length} eingepackt`) : 'Noch leer'}</strong>
        <p class="secondary small">${items.length ? 'Tippe auf einen Eintrag, um ihn abzuhaken.' : 'Füge Dinge hinzu oder starte mit Vorschlägen.'}</p>
      </div>
    </section>

    <form id="pack-add" class="pack-add">
      <input name="text" placeholder="Was muss mit?" autocomplete="off" enterkeyhint="done" required>
      <select name="category" aria-label="Kategorie">${CATEGORIES.map((c) => `<option>${esc(c)}</option>`).join('')}</select>
      <button class="add-btn" aria-label="Hinzufügen">${icons.plus}</button>
    </form>

    ${cats.map((cat) => {
      const list = items.filter((i) => (i.category || 'Sonstiges') === cat);
      if (!list.length) return '';
      const d = list.filter((i) => i.done).length;
      return `<h2 class="group-title pack-cat">${esc(cat)} <span>${d}/${list.length}</span></h2>
        <ul class="group pack-list">
          ${list.map((i) => `<li class="pack-item ${i.done ? 'done' : ''}" data-id="${esc(i.id)}">
            <button class="pack-check" aria-label="${i.done ? 'Nicht eingepackt' : 'Eingepackt'}"><span class="box">${icons.check}</span><span class="pack-text">${esc(i.text)}</span></button>
            <button class="pack-del" aria-label="Löschen">${icons.close}</button>
          </li>`).join('')}
        </ul>`;
    }).join('')}

    <div class="btn-row pack-actions">
      <button id="pack-suggest" class="btn">${icons.sparkle} Vorschläge hinzufügen</button>
      ${done ? `<button id="pack-reset" class="btn">Häkchen zurücksetzen</button>` : ''}
    </div>
    <p class="group-foot">Die Packliste ist für beide da und braucht keinen Code. Sie wird beim Exportieren mit übertragen.</p>`;

  const rerender = () => renderPacking(app);

  const form = document.getElementById('pack-add');
  const lastCat = sessionStorage.getItem('kurztrip-pack-cat');
  if (lastCat) form.elements.category.value = lastCat;
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const text = form.elements.text.value.trim();
    if (!text) return;
    const category = form.elements.category.value;
    sessionStorage.setItem('kurztrip-pack-cat', category);
    await put('packing', { id: uid(), text, category, done: false, order: items.length });
    await rerender();
    document.querySelector('#pack-add input[name=text]').focus();
  };

  app.querySelectorAll('.pack-item').forEach((li) => {
    const item = items.find((i) => i.id === li.dataset.id);
    li.querySelector('.pack-check').onclick = async () => {
      item.done = !item.done;
      li.classList.toggle('done', item.done);
      if (navigator.vibrate) navigator.vibrate(8);
      await put('packing', item);
      setTimeout(rerender, 250);
    };
    li.querySelector('.pack-del').onclick = async () => {
      li.classList.add('removing');
      await remove('packing', item.id);
      setTimeout(rerender, 200);
    };
  });

  document.getElementById('pack-suggest').onclick = async () => {
    const existing = new Set(items.map((i) => i.text.toLowerCase()));
    let order = items.length;
    let added = 0;
    for (const [category, list] of Object.entries(SUGGESTIONS)) {
      for (const text of list) {
        if (existing.has(text.toLowerCase())) continue;
        await put('packing', { id: uid(), text, category, done: false, order: order++ });
        added++;
      }
    }
    await rerender();
    if (!added) alert('Alle Vorschläge sind schon auf der Liste.');
  };
  const reset = document.getElementById('pack-reset');
  if (reset) reset.onclick = async () => {
    if (!confirm('Alle Häkchen entfernen?')) return;
    for (const i of items) if (i.done) { i.done = false; await put('packing', i); }
    rerender();
  };
}
