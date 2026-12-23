// web/src/components/ProductListSettings.jsx
// The saved product list in Settings: how much is on it, how old its prices are, and a button to fill it in or check
// the prices again. The server does the work and carries on when Settings is closed: see utils/product-list.js.

import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { dayRange, shortDay } from '../helpers/dates';

const STORE = 'Woolworths';
const ENDPOINT = `/api/price-search?list=${STORE}`;
const LOOK_EVERY_MS = 3000;
const ROUNDS = 6; // the server works for up to 4 minutes at a time

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

const ask = async (method = 'GET') => {
  const response = await fetch(ENDPOINT, { method });
  if (!response.ok) throw new Error(`Product list: status ${response.status}`);
  return response.json();
};

/** What the server says about the list (see listStatus in utils/product-list.js), kept up to date while it works on it. */
function useProductList() {
  const [list, setList] = useState(null);
  const [working, setWorking] = useState(false);
  const [lost, setLost] = useState(false);
  const isOpen = useRef(false);

  const look = async () => {
    const now = await ask().catch(() => null);
    if (isOpen.current) { setLost(!now); if (now) setList(now); }
    return now;
  };

  const untilDone = async (now) => {
    while (isOpen.current && now?.running) { await wait(LOOK_EVERY_MS); now = await look(); }
    return now;
  };

  const update = async () => {
    setWorking(true);
    let before = list;
    for (let round = 0; round < ROUNDS && isOpen.current; round += 1) {
      let answered = false;
      ask('POST').catch(() => {}).finally(() => { answered = true; });
      while (isOpen.current && !answered) { await wait(LOOK_EVERY_MS); if (!answered) await look(); }
      // The connection can drop while the server is still at it
      const now = await untilDone(await look());
      const gotFurther = now && (now.pages?.done > (before?.pages?.done || 0) || now.toDo < before?.toDo);
      if (!now || now.problem || !now.toDo || !gotFurther) break;
      before = now;
    }
    if (isOpen.current) setWorking(false);
  };

  useEffect(() => {
    isOpen.current = true;
    look().then(untilDone);
    return () => { isOpen.current = false; };
  }, []);

  return { list, lost, busy: working || Boolean(list?.running), update };
}

const Fact = ({ label, children }) => <div className="ps-fact"><dt>{label}</dt><dd>{children}</dd></div>;

const Progress = ({ list }) => {
  const { done = 0, total = 0 } = list.pages || {};
  const filling = done < total || total === 0;
  return (
    <div role="status" className="ps-card" style={{ padding: '13px 16px 15px' }}>
      <p className="ps-label-text" style={{ margin: '0 0 9px' }}>
        {total === 0 ? 'Looking up the shelves...' : filling ? `Reading the shelves: ${done} of ${total} pages` : `Checking prices: ${list.toDo} pages to go`}
      </p>
      {filling && <div className="ps-fill"><span style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></div>}
      <p className="ps-field-hint">This takes a few minutes. It carries on if you close Settings.</p>
    </div>
  );
};

const Problem = ({ problem, resetAt }) => (
  <div className={`ps-note ${problem.kind === 'used-up' ? '' : 'is-bad'}`} role="alert">
    {problem.kind === 'used-up' ? `This month's calls are used up. The list carries on when there are new ones${resetAt ? `, on ${shortDay(resetAt)}` : ''}.` : problem.message}
    {problem.kind !== 'used-up' && problem.detail && (
      <details className="ps-note-why"><summary>What it said</summary><p>{problem.detail}</p></details>
    )}
  </div>
);

const ProductListSettings = () => {
  const { list, lost, busy, update } = useProductList();
  const state = list?.state;
  const again = state === 'ready' ? 'Check prices again' : state === 'building' ? 'Carry on' : 'Build the list';

  return (
    <section>
      <h3 className="ps-legend">{STORE} product list</h3>
      <div className="ps-form" style={{ gap: 12 }}>
        {!list && !lost && <p className="ps-field-hint" style={{ margin: 0 }}>Checking...</p>}
        {lost && <p className="ps-note is-bad" role="alert">The product list can't be reached right now.</p>}

        {state === 'off' && (
          <p className="ps-note">Not set up yet, so Cheffy searches {STORE} for each food. To set it up, add WOOLWORTHS_CATALOG_API_KEY in Vercel and redeploy.</p>
        )}
        {state === 'empty' && !busy && (
          <p className="ps-field-hint" style={{ margin: 0 }}>With its own list of what {STORE} sells, Cheffy doesn't have to search the shop for each food.</p>
        )}

        {(state === 'building' || state === 'ready') && (
          <dl className="ps-card ps-facts">
            <Fact label="Products">{list.products.toLocaleString()}</Fact>
            {list.checked && <Fact label="Prices from">{dayRange(list.checked.from, list.checked.to)}</Fact>}
            {list.calls?.limit && <Fact label="API calls left this month">{list.calls.left.toLocaleString()} of {list.calls.limit.toLocaleString()}</Fact>}
          </dl>
        )}

        {busy && list && <Progress list={list} />}
        {!busy && list?.problem && <Problem problem={list.problem} resetAt={list.calls?.resetAt} />}
        {!busy && state === 'ready' && !list.toDo && !list.problem && (
          <p className="ps-field-hint" style={{ margin: 0 }}>Up to date. {STORE} changes its prices on Wednesdays, and Cheffy checks them again that morning.</p>
        )}
        {!busy && list && state !== 'off' && list.problem?.kind !== 'used-up' && (state !== 'ready' || list.toDo > 0) && (
          <button type="button" className="ps-btn is-wide" onClick={update}><RefreshCw size={18} />{list.problem ? 'Try again' : again}</button>
        )}
      </div>
    </section>
  );
};

export default ProductListSettings;
