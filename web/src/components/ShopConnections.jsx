// web/src/components/ShopConnections.jsx
// The stores' new APIs in Settings: whether each one works, how many calls are left this month, and what to do when it
// doesn't. The server does the checking: see utils/shop.js.

import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { shortDay } from '../helpers/dates';
import { Button } from '../prep/Button';

const ENDPOINT = '/api/price-search';
const FEW = 0.3; // of the month's calls: see SPARING in utils/shop.js
const STORES = {
  Coles: { key: 'OMKAR_COLES_API_KEY', page: 'https://rapidapi.com/OmkarCloud/api/best-coles-scraper-free-1000-calls/pricing' },
  Woolworths: { key: 'OMKAR_WOOLWORTHS_API_KEY', page: 'https://rapidapi.com/OmkarCloud/api/best-woolworths-scraper-free-1000-calls/pricing' },
};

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
  const { store, state, calls } = connection, [word, style] = STATES[state] || STATES.unknown;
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
      <About {...connection} />
      {failed && <p className="ps-field-hint" role="alert">That didn't work. Please try again.</p>}
      <div className="ps-product-acts">
        <Button className={state === 'ready' ? 'is-plain' : ''} busy={busy} busyLabel="Checking…" onClick={onCheck}><RefreshCw size={17} />{state === 'unknown' ? 'Check connection' : 'Check again'}</Button>
        {isOff && <a className="ps-btn is-plain" href={STORES[store].page} target="_blank" rel="noopener noreferrer">RapidAPI<ExternalLink size={16} /></a>}
      </div>
    </div>
  );
};

const ShopConnections = () => {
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
    const found = await ask(`connect=${store}`, 'POST').catch(() => null);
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
        {(stores || []).map((connection) => (
          <Store key={connection.store} connection={connection} busy={checking[connection.store] === 'busy'} failed={checking[connection.store] === 'failed'} onCheck={() => check(connection.store)} />
        ))}
      </div>
    </section>
  );
};

export default ShopConnections;
