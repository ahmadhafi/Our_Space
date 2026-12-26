/**
 * Build a WhatsApp wa.me deep link normalizing Indonesian phone numbers (08... -> 628...).
 * Returns null if no valid phone digits exist in the input string.
 */
export function buildWaUrl(rawContact, text = '') {
  if (!rawContact) return null;
  // Extract a plausible phone number sequence (handles "WA: 0812-3456-7890", "+62 812...", etc.)
  const match = String(rawContact).match(/(\+?[\d][\d\s\-().]{7,}\d)/);
  if (!match) return null;
  let digits = match[1].replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return null;
  if (digits.startsWith('0')) {
    digits = `62${digits.slice(1)}`;
  } else if (digits.startsWith('8')) {
    digits = `62${digits}`;
  }
  const encoded = text ? `?text=${encodeURIComponent(text)}` : '';
  return `https://wa.me/${digits}${encoded}`;
}
