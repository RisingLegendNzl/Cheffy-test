/**
 * utils/nz-words.js
 * ==================
 * What New Zealand's shops call foods that Cheffy knows by the name they have in Australia. A search there goes by theirs, and what it finds is
 * checked by ours, so a "Red Kumara" is a sweet potato. The app always shows the name that's on the pack.
 */

'use strict';

// Cheffy's word, and what to search for there
const THERE = [
  [/\b(?:(?:gold|red|orange|purple) )?sweet potato(?:es)?\b/g, 'kumara'], [/\bzucchinis?\b/g, 'courgette'],
  [/\bskim milk\b/g, 'trim milk'], [/\blight milk\b/g, 'lite milk'], [/\bfull cream milk\b/g, 'standard milk'],
  [/\bthickened cream\b/g, 'fresh cream'], [/\bbicarb soda\b/g, 'baking soda'], [/\bfetta\b/g, 'feta'],
  [/\bwashed potatoes\b/g, 'potatoes'], [/\bwhite fish fillets\b/g, 'fish fillets'], [/\bbasa fillets\b/g, 'hoki fillets'],
];
/** A search in the words of a shop in New Zealand. */
const searchThere = (query) => THERE.reduce((text, [ours, theirs]) => text.replace(ours, theirs), query);

const FISH = 'tarakihi|gurnard|monkfish|trevally|blue cod|red cod|warehou|lemonfish|kahawai|hapuka|groper|orange roughy|john dory|moki|snapper|hoki';
// On a pack there, and what Cheffy would call it
const HERE = [
  [/\b(?:new zealand|nz)\b/gi, ' '], [/\bkumaras?\b/gi, 'sweet potato'], [/\bcourgettes?\b/gi, 'zucchini'], [/\bwheatmeal\b/gi, 'wholemeal'],
  [/\bbaking soda\b/gi, 'bicarb soda'], [/\b(?:standard|high) grade (?:plain )?flour\b/gi, 'plain flour'],
  [new RegExp(`^(?!.*\\bfish\\b)(.*\\b(?:${FISH})\\b)`, 'i'), '$1 fish'],
];
// Milk goes by the colour of its bottle: blue is full cream, light blue is light, and green or "trim" is skim
const MILK = [[/\b(?:light|lite) blue\b/gi, 'light'], [/\btrim\b/gi, 'skim'], [/\b(?:standard|blue)\b/gi, 'full cream']];
/** What a product from New Zealand would be called in Australia. */
function nameHere(name) {
  const text = HERE.reduce((said, [theirs, ours]) => said.replace(theirs, ours), name);
  return (/\bmilk\b/i.test(text) ? MILK.reduce((said, [theirs, ours]) => said.replace(theirs, ours), text) : text).replace(/\s+/g, ' ').trim();
}

module.exports = { searchThere, nameHere };
