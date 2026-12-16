/**
 * Opens a stored receipt or photo (a data URL) in a new tab. Browsers refuse to open `data:` addresses directly,
 * so it is turned into a temporary file address first.
 */
export function openDataUrl(dataUrl) {
  if (!dataUrl) return;
  const [head, body] = dataUrl.split(',');
  const type = (head.match(/data:([^;]+)/) || [])[1] || 'application/octet-stream';
  const bytes = atob(body || '');
  const buffer = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i += 1) buffer[i] = bytes.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([buffer], { type }));
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export default openDataUrl;
