// web/src/components/setup/ShopStation.jsx
// Where they shop, for how much, and what's in the cupboard already. In New Zealand every store of a chain has its own prices, so there's a postcode too.
import React from 'react';
import { Field, Segment } from '../../prep/form';
import { Tape, Ticket } from '../../prep/pieces';
import { CHOICES, budgetFor, budgetHint } from '../../helpers/budget';
import { COUNTRIES, aboutStore, storesIn, takesPostcode } from '../../helpers/countries';

const Budget = ({ value, days, onChange }) => (
  <div>
    <p className="ps-legend">Budget for {days === 1 ? '1 day' : `${days} days`}</p>
    <div className="ps-prices" role="radiogroup" aria-label="Budget">
      {CHOICES.map((choice) => {
        const { tier, from, to } = budgetFor(choice, days), isOn = choice === budgetFor(value, days).choice;
        return (
          <button key={choice} type="button" role="radio" aria-checked={isOn} aria-label={`${tier}: $${from} to $${to}`} onClick={() => onChange({ target: { name: 'costPriority', value: choice } })}>
            <Ticket size={22}>${to}</Ticket>
            {isOn ? <Tape size={16} turn={-2}>{tier}</Tape> : <b>{tier}</b>}
            <span>from ${from}</span>
          </button>
        );
      })}
    </div>
    <p className="ps-field-hint">{budgetHint(value, days)}</p>
  </div>
);

const ShopStation = ({ formData, onChange, errors }) => {
  const { country, store, postcode = '' } = formData, { note, usual } = aboutStore(store);
  const set = (name) => (value) => onChange({ target: { name, value } });
  return (
    <div className="ps-form">
      <div>
        <p className="ps-legend">Country</p>
        <Segment label="Country" options={COUNTRIES.map(({ id, name }) => ({ value: id, label: name }))} value={country} onChange={set('country')} />
      </div>

      <div>
        <p className="ps-legend">Grocery store</p>
        <Segment tight label="Grocery store" options={storesIn(country)} value={store} onChange={set('store')} />
        {note && <p className="ps-field-hint">{note}</p>}
      </div>

      {takesPostcode(store) && (
        <Field label="Your postcode" optional error={postcode && errors.postcode} hint={`Every ${store} has its own prices. Cheffy uses the one closest to this postcode, or ${usual} without one.`}>
          {(box) => <input {...box} type="text" inputMode="numeric" name="postcode" value={postcode} onChange={({ target }) => set('postcode')(target.value.replace(/\D/g, '').slice(0, 4))} placeholder="1010" autoComplete="postal-code" />}
        </Field>
      )}

      <Budget value={formData.costPriority} days={Number(formData.days) || 7} onChange={onChange} />

      <Field label="Already at home" optional hint="Cheffy cooks with these and leaves them off the shopping list. Every plan has olive oil, salt and pepper in it, so name those too if you have them.">
        {(box) => <input {...box} type="text" name="pantry" value={formData.pantry || ''} onChange={onChange} placeholder="Olive oil, salt, pepper, rice" maxLength={300} autoComplete="off" />}
      </Field>
    </div>
  );
};

export default ShopStation;
