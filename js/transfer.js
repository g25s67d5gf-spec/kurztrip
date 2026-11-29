// Export und Import aller Daten als eine einzige Datei (JSON, Bilder als Base64).
import { dumpAll, replaceAll } from './db.js';

const FORMAT = 'kurztrip-backup';
const FORMAT_VERSION = 1;

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

function base64ToBlob(b64, type) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

export async function buildExport() {
  const data = await dumpAll();
  const images = [];
  for (const img of data.images) {
    images.push({ id: img.id, type: img.type, data: await blobToBase64(img.blob) });
  }
  const files = [];
  for (const f of data.files) {
    files.push({ id: f.id, name: f.name, type: f.type, size: f.size, data: await blobToBase64(f.blob) });
  }
  const payload = {
    format: FORMAT,
    version: FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    meta: data.meta,
    days: data.days,
    entries: data.entries,
    images,
    files,
    packing: data.packing,
  };
  const stamp = new Date().toISOString().slice(0, 16).replace('T', '_').replace(':', '-');
  const title = (data.meta[0] && data.meta[0].title) || 'trip';
  const slug = title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'trip';
  const name = `kurztrip-${slug}-${stamp}.json`;
  return new File([JSON.stringify(payload)], name, { type: 'application/json' });
}

/** Teilt die Datei (iPhone: AirDrop, Nachrichten, Dateien) oder lädt sie herunter. */
export async function shareOrDownload(file) {
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Kurztrip-Daten' });
      return 'shared';
    } catch (err) {
      if (err && err.name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return 'downloaded';
}

export async function parseImport(file) {
  let payload;
  try {
    payload = JSON.parse(await file.text());
  } catch {
    throw new Error('Die Datei ist keine gültige Kurztrip-Datei.');
  }
  if (!payload || payload.format !== FORMAT) throw new Error('Die Datei ist keine Kurztrip-Datei.');
  if (payload.version > FORMAT_VERSION) throw new Error('Die Datei stammt aus einer neueren App-Version. Bitte die App aktualisieren.');
  return {
    exportedAt: payload.exportedAt,
    meta: payload.meta || [],
    days: payload.days || [],
    entries: payload.entries || [],
    images: (payload.images || []).map((i) => ({ id: i.id, type: i.type, blob: base64ToBlob(i.data, i.type) })),
    files: (payload.files || []).map((f) => ({ id: f.id, name: f.name, type: f.type, size: f.size, blob: base64ToBlob(f.data, f.type || 'application/octet-stream') })),
    packing: payload.packing || [],
  };
}

export async function applyImport(data) {
  await replaceAll(data);
}
