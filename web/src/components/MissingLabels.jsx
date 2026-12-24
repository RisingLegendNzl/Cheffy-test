// web/src/components/MissingLabels.jsx
// Says which foods are counted without their product's label because the store's API didn't answer, and which aren't counted
// at all. The labels can be read from here, and the meals change with them.

import React, { useState } from 'react';
import { formatIngredientName } from '../helpers/humanize';
import { missingLabels, withoutNumbers } from '../helpers/nutrition';
import { Button } from '../prep/Button';

const MOST_NAMES = 6;
/** "Udon noodles, sesame oil and 3 more" */
const namesOf = (foods) => {
  const names = foods.map(({ name }) => formatIngredientName(name).toLowerCase()), more = names.length - MOST_NAMES;
  if (more > 1) return `${names.slice(0, MOST_NAMES).join(', ')} and ${more} more`;
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
};

/** @param {(key: string, product: object) => Promise} onReadLabel - Its answer is undefined when the label still can't be read */
export const MissingLabels = ({ results, onReadLabel }) => {
  const [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  const missing = missingLabels(results), unknown = withoutNumbers(results).filter(({ key }) => !missing.some((food) => food.key === key));
  if (missing.length === 0 && unknown.length === 0) return null;

  const readAll = async () => {
    setBusy(true); setFailed(false);
    for (const { key, product } of missing) {
      if (await onReadLabel(key, product) === undefined) { setFailed(true); break; } // no point in asking for the rest now
    }
    setBusy(false);
  };

  return (
    <div className="ps-note ps-noprint" role="status">
      {missing.length > 0 && (
        <>
          <b>{missing.length === 1 ? "1 label couldn't be read." : `${missing.length} labels couldn't be read.`}</b> The numbers for {namesOf(missing)} are
          Cheffy's own, so your totals can be off.
          {onReadLabel && (
            <div>
              <Button className="is-plain" onClick={readAll} busy={busy} busyLabel={`Reading ${missing.length} more…`}>{failed ? 'Try again' : 'Read them now'}</Button>
            </div>
          )}
          {failed && !busy && <p>The store isn't answering yet. Try again in a few minutes.</p>}
        </>
      )}
      {unknown.length > 0 && <p>There are no nutrition numbers for {namesOf(unknown)}, so your totals leave {unknown.length === 1 ? 'it' : 'them'} out.</p>}
    </div>
  );
};
