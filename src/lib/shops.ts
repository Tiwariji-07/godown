/**
 * Short code of a shop for the pick list: the saved code, or one made from the name.
 * "Shop 1" → "S1", "Kirana" → "K", "Gupta Paan" → "GP".
 */
export function shopCode(name: string, code = "") {
  if (code.trim()) return code.trim().toUpperCase();
  const words = name.trim().split(/\s+/).filter(Boolean);
  return words.map((word) => (/^\d+$/.test(word) ? word : word[0])).join("").toUpperCase().slice(0, 4) || "?";
}
