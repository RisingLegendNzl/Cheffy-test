/**
 * utils/countries.js
 * ===================
 * The countries Cheffy shops in, and the stores in each. A plan has a store, and that says which country it's in. The app has the same ones:
 * see web/src/helpers/countries.js.
 */

'use strict';

// newSpecials: a moment when the stores there had new ones. That's every week: on Wednesday morning in Australia, at 7 or 8 in Sydney, and on
// Monday morning in New Zealand, at 6 or 7.
// costs: what food costs in the money of that country, next to Australia. For New Zealand from what pasta, mince, onions, milk and pasta sauce
// cost at PAK'nSAVE Albany on 9 December 2026.
const COUNTRIES = {
  AU: { id: 'AU', name: 'Australia', stores: ['Woolworths', 'Coles'], newSpecials: Date.UTC(2026, 11, 22, 21), costs: 1 },
  NZ: { id: 'NZ', name: 'New Zealand', stores: ['PAK\'nSAVE', 'New World', 'Woolworths NZ'], newSpecials: Date.UTC(2026, 11, 20, 18), costs: 1.3 },
};

/** The country a store is in. Australia for one that isn't known: that's where Cheffy started. */
const countryOf = (store) => Object.values(COUNTRIES).find(({ stores }) => stores.includes(store)) || COUNTRIES.AU;

module.exports = { COUNTRIES, countryOf };
