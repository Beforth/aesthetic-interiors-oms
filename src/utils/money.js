/** ₹2,65,440 */
export function formatRupees(value) {
  const n = Number(value);
  return `₹${(Number.isFinite(n) ? n : 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

/** Short form for chart axes and tiles: ₹45K, ₹3.2L, ₹1.1Cr */
export function formatRupeesShort(value) {
  const n = Number(value) || 0;
  const size = Math.abs(n);
  if (size >= 1e7) return `₹${+(n / 1e7).toFixed(2)}Cr`;
  if (size >= 1e5) return `₹${+(n / 1e5).toFixed(2)}L`;
  if (size >= 1e3) return `₹${+(n / 1e3).toFixed(1)}K`;
  return `₹${Math.round(n)}`;
}
