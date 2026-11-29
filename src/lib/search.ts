const clean = (value: string) => value.toLowerCase().normalize("NFC").replace(/\s+/g, "");

/** True when all letters of the query come in the same order in the text: "vml" is in "vimal". */
function inOrder(query: string, text: string) {
  let at = 0;
  for (const letter of text) if (letter === query[at]) at += 1;
  return at === query.length;
}

/**
 * How well an item matches a search: 2 = a name contains the text, 1 = the letters come in order, 0 = no match.
 * Workers type short forms ("vml", "gf chhota") and Hindi names, so the search must forgive.
 */
export function matchScore(query: string, names: string[]) {
  const needle = clean(query);
  if (!needle) return 2;
  const texts = names.map(clean);
  if (texts.some((text) => text.includes(needle))) return 2;
  if (needle.length >= 2 && texts.some((text) => inOrder(needle, text))) return 1;
  return 0;
}
