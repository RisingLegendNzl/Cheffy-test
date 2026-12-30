// web/src/helpers/countries.js
// The countries Cheffy shops in, and the stores in each. The server has the same ones: see utils/countries.js.

// newSpecials: a moment when the stores there had new ones, which is every week. Wednesday morning in Australia, and Monday morning in New Zealand.
// hasLabels: whether Cheffy can read the nutrition labels there.
export const COUNTRIES = [
  { id: 'AU', name: 'Australia', hasLabels: true, newSpecials: Date.UTC(2026, 11, 22, 21), stores: [{ value: 'Woolworths', label: 'Woolworths' }, { value: 'Coles', label: 'Coles' }] },
  {
    id: 'NZ', name: 'New Zealand', hasLabels: false, newSpecials: Date.UTC(2026, 11, 20, 18),
    // usual: whose prices you get without a postcode. note: what to know before choosing it. On 31 December 2026 Woolworths' online shop there
    // hadn't answered since the 8th, and its weekly mailer was all there was.
    stores: [
      { value: 'PAK\'nSAVE', label: 'PAK\'nSAVE', usual: 'PAK\'nSAVE Albany' }, { value: 'New World', label: 'New World', usual: 'New World Remuera' },
      { value: 'Woolworths NZ', label: 'Woolworths NZ', note: 'For now, Cheffy only gets the weekly mailer from Woolworths NZ, so most of its prices would be estimates. PAK\'nSAVE and New World have their whole range.' },
    ],
  },
];
const [HOME] = COUNTRIES;

export const countryById = (id) => COUNTRIES.find((country) => country.id === id) || HOME;
/** The country a store is in. */
export const countryOf = (store) => COUNTRIES.find(({ stores }) => stores.some(({ value }) => value === store)) || HOME;
export const storesIn = (id) => countryById(id).stores;
export const aboutStore = (store) => countryOf(store).stores.find(({ value }) => value === store) || {};
/** Whether Cheffy can read labels at a store. */
export const hasLabels = (store) => countryOf(store).hasLabels;

/** The setup form in another country. The store stays when it's there, and is the first one there otherwise. */
export function withCountry(form, id) {
  const country = countryById(id), isThere = country.stores.some(({ value }) => value === form.store);
  return { ...form, country: country.id, store: isThere ? form.store : country.stores[0].value };
}

/** Stores with other prices in every place take a postcode. */
export const takesPostcode = (store) => Boolean(aboutStore(store).usual);
export const isPostcode = (text) => /^\d{4}$/.test(text || '');

const SITES = [[/\bpaknsave\.co\.nz\b/, 'PAK\'nSAVE'], [/\bnewworld\.co\.nz\b/, 'New World'], [/\b(?:woolworths|countdown)\.co\.nz\b/, 'Woolworths NZ'], [/woolworths/, 'Woolworths'], [/coles/, 'Coles'], [/aldi/, 'ALDI']];
/** The store a link goes to, or null. */
export const storeAt = (url) => SITES.find(([pattern]) => pattern.test(url || ''))?.[1] || null;
