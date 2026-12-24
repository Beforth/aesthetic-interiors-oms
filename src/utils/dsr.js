/** Helpers for the Daily Status Report: time parsing and formatting, CSV export, file handling. */

/**
 * Turns what a person typed into minutes. Accepts "1h 30m", "1h30m", "90m", "2h", "1.5h", "1:30" and a bare
 * number (minutes). Returns null when it cannot be read or is not positive.
 * @param {string|number} input
 * @returns {number|null}
 */
export function parseDuration(input) {
  const text = String(input ?? '').trim().toLowerCase();
  if (!text) return null;

  let minutes = null;
  let match;
  if ((match = text.match(/^(\d+):([0-5]?\d)$/))) {
    minutes = Number(match[1]) * 60 + Number(match[2]);
  } else if ((match = text.match(/^(\d+(?:\.\d+)?)\s*h(?:ours?|rs?)?(?:\s*(\d+)\s*m(?:ins?|inutes?)?)?$/))) {
    minutes = Math.round(Number(match[1]) * 60 + Number(match[2] || 0));
  } else if ((match = text.match(/^(\d+)\s*m(?:ins?|inutes?)?$/))) {
    minutes = Number(match[1]);
  } else if (/^\d+$/.test(text)) {
    minutes = Number(text);
  }
  return minutes && minutes > 0 ? minutes : null;
}

/** 90 -> "1h 30m", 45 -> "45m", 120 -> "2h", 0 -> "0m". */
export function formatDuration(minutes) {
  const total = Math.max(0, Math.round(Number(minutes) || 0));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h && m) return `${h}h ${m}m`;
  if (h) return `${h}h`;
  return `${m}m`;
}

const csvCell = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;

/** Builds a CSV (one row per entry) from DSR entries, newest columns as the table shows them. */
/** "Wed, 17 Dec" for a YYYY-MM-DD date (the day headings of the daily reports). */
export function formatShortDate(dateStr) {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

export function entriesToCsv(entries) {
  const header = ['Date', 'Person', 'Role', 'Task', 'Project', 'Category', 'Minutes', 'Time', 'Status', 'Note', 'Attachments', 'Source'];
  const rows = entries.map((e) => [
    e.date,
    e.authorName,
    e.authorRole,
    e.task,
    e.project,
    e.category,
    e.minutes,
    formatDuration(e.minutes),
    e.status,
    e.note,
    Array.isArray(e.attachments) && e.attachments.length > 0 ? `${e.attachments.length} file(s)` : 'None',
    e.auto ? 'Auto' : 'Manual',
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
}

/** Saves text as a file in the browser. The BOM makes Excel read the UTF-8 correctly. */
export function downloadCsv(filename, text) {
  const blob = new Blob(['\ufeff', text], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/** Formats byte sizes into human readable strings (e.g. 1.2 MB, 450 KB). */
export function formatFileSize(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

/** Reads a File object as base64 data URL string. */
export function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/** Longest side of a stored photo: sharp on a full screen and when zoomed, yet a fraction of a camera's file. */
const PHOTO_SIDE = 1600;
/** Drawings keep more pixels, so their small text and measurements stay readable. */
export const DRAWING_SIDE = 2400;
const PHOTO_QUALITY = 0.8;

const toBlob = (canvas, type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality));

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('not a readable picture'));
    };
    img.src = url;
  });
}

/**
 * Makes a photo much smaller without a visible loss: at most `maxSide` pixels on the longest side, saved as WebP (or
 * JPEG where the browser cannot write WebP, such as Safari). The original file comes back untouched when it is not a
 * photo, is a GIF (it may be animated), cannot be read by this browser (HEIC on Chrome), or is already smaller.
 * @returns {Promise<File>}
 */
export async function compressFile(file, maxSide = PHOTO_SIDE, quality = PHOTO_QUALITY) {
  if (!file?.type?.startsWith('image/') || ['image/gif', 'image/svg+xml'].includes(file.type)) return file;
  try {
    const img = await loadImage(file);
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    let blob = await toBlob(canvas, 'image/webp', quality);
    if (blob?.type !== 'image/webp') {
      // JPEG has no transparency: put white behind the picture instead of black
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      blob = await toBlob(canvas, 'image/jpeg', quality);
    }
    if (!blob || blob.size >= file.size) return file;
    // the server checks that the name's ending matches the content
    const name = `${(file.name || 'photo').replace(/\.[^.]+$/, '')}${blob.type === 'image/webp' ? '.webp' : '.jpg'}`;
    return new File([blob], name, { type: blob.type, lastModified: file.lastModified });
  } catch {
    return file;
  }
}

/** `compressFile` as `{ name, type, size, url }`, where `url` is a base64 data URL. Other files are read as they are. */
export async function compressImage(file, maxSide, quality) {
  const small = await compressFile(file, maxSide, quality);
  return {
    name: small.name,
    type: small.type || 'application/octet-stream',
    size: small.size,
    url: await readFileAsDataUrl(small),
  };
}
