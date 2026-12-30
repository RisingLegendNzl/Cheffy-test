// web/src/components/ShopConnections.jsx
// The stores' new APIs in Settings: whether each one works, how many calls are left this month, and what to do when it
// doesn't. The server does the checking: see utils/shop.js.

import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { countryById, storesIn } from '../helpers/countries';
import { shortDay } from '../helpers/dates';
import { Button } from '../prep/Button';

const ENDPOINT = '/api/price-search';
const FEW = 0.3; // of the month's calls: see SPARING in utils/shop.js
const STORES = {
  Coles: { key: 'OMKAR_COLES_API_KEY', page: 'https://rapidapi.com/OmkarCloud/api/best-coles-scraper-free-1000-calls/pricing' },
  Woolworths: { key: 'OMKAR_WOOLWORTHS_API_KEY', page: 'https://rapidapi.com/OmkarCloud/api/best-woolworths-scraper-free-1000-calls/pricing' },
  // One for all three stores. It has no categories, no labels and no older search next to it.
  'New Zealand': { key: 'NZ_STORES_API_KEY', page: 'https://rapidapi.com/highbrowfame/api/new-zealand-supermarket-prices-api-woolworths-countdown/pricing', isSearchOnly: true },
};
const A_PLAN = 30; // calls: about what a plan takes in New Zealand when nothing was looked up yet that week

const ask = async (query, method = 'GET') => {
  const response = await fetch(`${ENDPOINT}?${query}`, { method });
  if (!response.ok) throw new Error(`Store connections: status ${response.status}`);
  return response.json();
};

const STATES = {
  ready: ['Connected', { background: 'var(--ps-basil)', color: '#fff' }],
  refused: ['Not connected'],
  none: ['Not connected'],
  'used-up': ['No calls left'],
  down: ['No answer'],
  unknown: ['Not checked yet'],
};

const listed = (names) => `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
/** The same for New Zealand, where a price that can't be asked for is what the food usually costs. */
const AboutThere = ({ store, state, calls, problem }) => {
  const names = listed(storesIn('NZ').map(({ label }) => label)), without = `prices in New Zealand are what foods usually cost.`;
  if (state === 'ready') return <p className="ps-field-hint">One connection for {names}. Nutrition comes from Cheffy's own food table there, since these stores have no labels to read.{calls?.limit && calls.left < A_PLAN ? ` A new plan can take about ${A_PLAN} calls, so some prices may be estimates.` : ''}</p>;
  if (state === 'used-up') return <p className="ps-field-hint">There are new calls {calls?.resetAt ? `on ${shortDay(calls.resetAt)}` : 'next month'}. Until then, {without}</p>;
  if (state === 'down' && problem?.isOffline) return <p className="ps-field-hint">The connection works, but {problem.store}'s own online shop is offline. Until it's back, {without} Cheffy tries again by itself.</p>;
  if (state === 'down') return <p className="ps-field-hint">{problem?.store || 'The API'} didn't answer. While it doesn't, {without}</p>;
  if (state === 'unknown') return <p className="ps-field-hint">One connection for {names}. Checking takes one call.</p>;
  return (
    <>
      <p className="ps-field-hint">
        One connection for {names}. Subscribe on RapidAPI, then check again. A plan takes about {A_PLAN} calls, and the free plan there has 50 a month. If that's another
        RapidAPI account than Cheffy uses now, also add its key in Vercel as <code className="ps-code">{STORES[store].key}</code> and redeploy. Until then, {without}
      </p>
      {problem?.message && <p className="ps-field-hint">RapidAPI said: {problem.message}</p>}
    </>
  );
};

/** What it means for a plan, in a sentence or two. */
const About = ({ store, state, calls, problem }) => {
  const without = `Cheffy searches ${store} the way it did before, without categories or labels.`;
  if (state === 'ready' && calls?.limit && calls.left < FEW * calls.limit) return <p className="ps-field-hint">There are few calls left, so Cheffy keeps them for nutrition labels. Prices come from its older search{calls.resetAt ? ` until ${shortDay(calls.resetAt)}` : ''}.</p>;
  if (state === 'ready') return <p className="ps-field-hint">Cheffy looks for foods in their own part of the store and reads their nutrition labels.</p>;
  if (state === 'used-up') return <p className="ps-field-hint">There are new calls {calls?.resetAt ? `on ${shortDay(calls.resetAt)}` : 'next month'}. Until then, {without}</p>;
  if (state === 'down') return <p className="ps-field-hint">The API got nothing from {store}, so its website may be down. For now, {without}</p>;
  if (state === 'unknown') return <p className="ps-field-hint">Checking takes one call. It looks up the store's categories, which the next plan needs anyway.</p>;
  return (
    <>
      <p className="ps-field-hint">
        Subscribe to the free plan on RapidAPI, then check again. If that's another RapidAPI account than Cheffy uses now, also add its key in Vercel
        as <code className="ps-code">{STORES[store].key}</code> and redeploy. Until then, {without}
      </p>
      {problem?.message && <p className="ps-field-hint">RapidAPI said: {problem.message}</p>}
    </>
  );
};

const Store = ({ connection, busy, failed, onCheck }) => {
  const { store, state, calls } = connection, [word, style] = connection.problem?.isOffline && STORES[store]?.isSearchOnly ? ['Store offline'] : STATES[state] || STATES.unknown;
  const isOff = state === 'refused' || state === 'none';
  return (
    <div className="ps-card ps-shop">
      <div className="ps-row">
        <p className="ps-label-text">{store}</p>
        <span className={`ps-tag ${style ? '' : 'is-quiet'}`} style={style} role="status">{busy ? 'Checking...' : word}</span>
      </div>
      {calls?.limit && !isOff && (
        <p className="ps-shop-calls">{calls.left.toLocaleString()} of {calls.limit.toLocaleString()} calls left{calls.resetAt ? ` until ${shortDay(calls.resetAt)}` : ' this month'}</p>
      )}
      {STORES[store]?.isSearchOnly ? <AboutThere {...connection} /> : <About {...connection} />}
      {failed && <p className="ps-field-hint" role="alert">That didn't work. Please try again.</p>}
      <div className="ps-product-acts">
        <Button className={state === 'ready' ? 'is-plain' : ''} busy={busy} busyLabel="Checking…" onClick={onCheck}><RefreshCw size={17} />{state === 'unknown' ? 'Check connection' : 'Check again'}</Button>
        {isOff && <a className="ps-btn is-plain" href={STORES[store].page} target="_blank" rel="noopener noreferrer">RapidAPI<ExternalLink size={16} /></a>}
      </div>
    </div>
  );
};

/** @param {string} country - The one in the profile. Only its stores are here. */
const ShopConnections = ({ country }) => {
  const [stores, setStores] = useState(null);
  const [lost, setLost] = useState(false);
  const [checking, setChecking] = useState({}); // store → 'busy' or 'failed'
  const isOpen = useRef(false);

  useEffect(() => {
    isOpen.current = true;
    ask('connections=1').then(({ stores: found }) => { if (isOpen.current) setStores(found); }, () => { if (isOpen.current) setLost(true); });
    return () => { isOpen.current = false; };
  }, []);

  const check = async (store) => {
    setChecking((prev) => ({ ...prev, [store]: 'busy' }));
    const found = await ask(`connect=${encodeURIComponent(store)}`, 'POST').catch(() => null);
    if (!isOpen.current) return;
    if (found) setStores((prev) => prev.map((one) => (one.store === store ? found : one)));
    setChecking((prev) => ({ ...prev, [store]: found ? undefined : 'failed' }));
  };

  return (
    <section>
      <h3 className="ps-legend">Store connections</h3>
      <div className="ps-form" style={{ gap: 12 }}>
        {!stores && !lost && <p className="ps-field-hint" style={{ margin: 0 }}>Checking...</p>}
        {lost && <p className="ps-note is-bad" role="alert">The store connections can't be checked right now.</p>}
        {(stores || []).filter(({ store }) => (countryById(country).id === 'NZ') === Boolean(STORES[store]?.isSearchOnly)).map((connection) => (
          <Store key={connection.store} connection={connection} busy={checking[connection.store] === 'busy'} failed={checking[connection.store] === 'failed'} onCheck={() => check(connection.store)} />
        ))}
      </div>
    </section>
  );
};

export default ShopConnections;
