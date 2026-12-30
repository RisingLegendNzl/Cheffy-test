// web/src/components/ShoppingListWithDetails.jsx
// The Shopping screen: the total on the till, then one list per aisle with a price ticket for each item.
// Tapping an item opens its product details, where the product and the number of packs can be changed.

import React, { useEffect, useState, useMemo } from 'react';
import ProductDetailModal from './ProductDetailModal';
import { BudgetSummary } from './BudgetSummary';
import { NotChecked, PlanNeeds, productNeeds } from './PlanNeeds';
import { dayRange, lastSpecials, shortDay } from '../helpers/dates';
import { storeAt } from '../helpers/countries';
import { noPriceNote } from '../helpers/budget';
import { formatIngredientName } from '../helpers/humanize';
import { weighedAs } from '../helpers/amounts';
import { canSwap } from '../helpers/swap';
import { chosenProduct, describeDeal, describeNeed, describeUnits, dollars, isSingle, priceList, priceOf } from '../helpers/packs';
import { Icon, Snap, Tape, Ticket } from '../prep/pieces';

const cheapestOf = (products) => products.reduce((best, current) => {
  if (!current) return best;
  return (current.unit_price_per_100 ?? Infinity) < (best?.unit_price_per_100 ?? Infinity) ? current : best;
}, products[0]);

// The order you'd walk the store in, and the names on the tape
const AISLES = [
  ['Meat', /^(meat|poultry|protein|deli)/],
  ['Seafood', /^(seafood|fish)/],
  ['Dairy', /^(dairy|eggs?)/],
  ['Fruit and veg', /^(produce|fruits?|veg|vegetables?|veggies)/],
  ['Bakery', /^(bakery|bread)/],
  ['Grains', /^(grains?|pasta|rice)/],
  ['Frozen', /^frozen/],
  ['Drinks', /^(drinks?|beverages?)/],
  ['Seasonings and sauces', /^(spices?|seasonings?|condiments?|sauces?)/],
  ['Pantry', /^(pantry|canned|oils?|fats?|baking|nuts?|snacks?)/],
];
// The store has these in its pantry aisle. That one is shut at first, and they'd look like they were missing.
const SEASONING = /\b(salt|pepper|peppercorns?|spices?|seasoning|herbs?|paprika|cumin|turmeric|cinnamon|nutmeg|oregano|thyme|rosemary|basil|parsley|coriander|dill|sage|bay leaves|chilli flakes|cayenne|cardamom|cloves|garam masala|(?:curry|chilli|garlic|onion|mustard|stock) powder|sauce|paste|passata|tamari|mirin|vinegar|mustard|mayo(?:nnaise)?|aioli|ketchup|sriracha|sambal|harissa|gochujang|miso|pesto|salsa|relish|chutney|dressing|stock|gravy)\b(?! crackers?)/i;
const OTHER = 'Other';
const SHUT_AT_FIRST = new Set(['Pantry']);

const aisleOf = (category, name) => {
  const text = String(category || '').toLowerCase().trim(), aisle = AISLES.find(([, pattern]) => pattern.test(text))?.[0] || OTHER;
  return aisle === 'Pantry' && SEASONING.test(String(name).split(/ (?:in|with) /)[0]) ? 'Seasonings and sauces' : aisle;
};

const money = (value) => `$${value.toLocaleString('en-NZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const countOf = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const Item = ({ product, onOpen }) => (
  <li className="ps-item">
    <button type="button" className="ps-item-open" onClick={onOpen}>
      <span>
        <span className="ps-item-name">{product.name}</span>
        {product.insteadOf && <span className="ps-item-need">Instead of {product.insteadOf}</span>}
        {product.need && <span className="ps-item-need">Need {product.need}{product.left && `, ${product.left} left over`}</span>}
      </span>
      {product.size ? <span className="ps-item-packs">{product.size}</span> : <span />}
      <span style={{ textAlign: 'right' }}>
        {product.atHome ? <span className="ps-tag is-quiet">At home</span> : product.price !== null ? <Ticket>{product.isGuess && 'Est. '}{money(product.price)}</Ticket> : <span className="ps-tag is-quiet">{product.units ? 'No price' : 'Not found'}</span>}
      </span>
      {(product.offSpecial > 0 || product.deal || product.needs) && (
        <span className="ps-item-deals">
          {product.needs && <span className={`ps-deal ${product.needs.isBad ? '' : 'is-open'}`}>{product.needs.short}</span>}
          {product.offSpecial > 0 && <span className="ps-deal">Special, {dollars(product.offSpecial)} off</span>}
          {product.deal && (product.applied
            ? <span className="ps-deal is-on">Deal applied, {dollars(product.saved)} off</span>
            : <span className="ps-deal is-open">{product.deal.terms}</span>)}
        </span>
      )}
    </button>
  </li>
);

const ShoppingListWithDetails = ({
  ingredients = [],
  results = {},
  totalCost = 0,
  budget = null,
  about = null,
  formData,
  mealPlan = [],
  storeName = 'Woolworths',
  onShowToast = () => {},
  onSelectSubstitute,
  onQuantityChange,
  labelState,
  onReadLabel,
  onSwap,
}) => {
  const [toggled, setToggled] = useState({});
  const [openKey, setOpenKey] = useState(null);
  const isGone = openKey !== null && !results[openKey]; // swapped for another food
  useEffect(() => { if (isGone) setOpenKey(null); }, [isGone]);

  const actualStoreName = useMemo(() => {
    for (const result of Object.values(results)) {
      for (const product of result.allProducts || result.products || []) {
        if (!product) continue;
        if (product.store) return product.store;
        if (storeAt(product.url)) return storeAt(product.url);
      }
    }
    return storeName || 'Woolworths';
  }, [results, storeName]);

  const { lines, saved: dealsSave } = useMemo(() => priceList(results), [results]);

  const products = useMemo(() => ingredients.map((item, idx) => {
    const normalizedKey = item.normalizedKey || item.originalIngredient?.toLowerCase().trim();
    const result = results[normalizedKey] || {};
    const { product: selectedProduct = null, units = 0, cost = null, saved = 0, applied = false, left = 0, isGuess = false, atHome = false } = lines[normalizedKey] || {};
    const price = priceOf(selectedProduct);

    const grams = Math.round(result.totalGramsRequired || 0), measure = result.requested_unit || result.targetSize?.unit || 'g';
    const state = weighedAs({ key: item.originalIngredient, stateHint: item.stateHint });

    return {
      id: `${normalizedKey}-${idx}`,
      normalizedKey,
      name: formatIngredientName(item.originalIngredient) || 'Unknown',
      price: cost, // of every pack needed, so the list adds up to the total
      deal: describeDeal(selectedProduct),
      saved,
      applied,
      // The deal's price already is the special
      offSpecial: selectedProduct?.was > price && !applied ? (selectedProduct.was - price) * units : 0,
      units,
      loose: isSingle(selectedProduct),
      size: selectedProduct ? describeUnits(units, selectedProduct) : '',
      ...describeNeed({ food: item.originalIngredient, needed: grams, left, unit: measure, state, product: selectedProduct }),
      isGuess, // sold by weight, or the store gave no price
      atHome,
      needs: productNeeds(selectedProduct),
      insteadOf: result.insteadOf,
      aisle: aisleOf(item.category, item.originalIngredient),
      soldAt: selectedProduct?.sold_at,
      priceFrom: selectedProduct?.checked_at, // foods found earlier this week have the price from then
    };
  }), [ingredients, results, lines]);

  const aisles = useMemo(() => [...AISLES.map(([name]) => name), OTHER]
    .map((name) => ({ name, items: products.filter((p) => p.aisle === name) }))
    .filter((aisle) => aisle.items.length > 0), [products]);

  const packs = products.reduce((sum, p) => sum + (p.loose ? 0 : p.units), 0);
  const pieces = products.reduce((sum, p) => sum + (p.loose ? p.units : 0), 0);
  const priceDays = products.map((p) => p.priceFrom).filter(Boolean), newSpecials = lastSpecials(actualStoreName);
  // One of the chain's stores, in New Zealand: "New World Remuera"
  const pricedAt = products.find(({ soldAt }) => soldAt?.startsWith(actualStoreName))?.soldAt || actualStoreName, noPrices = noPriceNote({ results, budget }, actualStoreName);

  const modalProductData = useMemo(() => {
    if (!openKey) return null;
    const freshResult = results[openKey];
    if (!freshResult) {
      return { result: { source: 'failed' }, currentSelection: null, absoluteCheapestProduct: null, substitutes: [], currentQuantity: 1 };
    }
    const allProducts = freshResult.allProducts || freshResult.products || [], currentSelection = chosenProduct(freshResult), line = lines[openKey];
    return {
      result: freshResult,
      currentSelection,
      absoluteCheapestProduct: cheapestOf(allProducts),
      substitutes: allProducts
        .filter(p => p && p.url !== currentSelection?.url)
        .sort((a, b) => (a.unit_price_per_100 ?? Infinity) - (b.unit_price_per_100 ?? Infinity)),
      currentQuantity: line?.units || 1,
      line: line && { ...line, others: line.others.map((key) => formatIngredientName(results[key]?.originalIngredient || key)) },
    };
  }, [openKey, results, lines]);

  const handleCopyList = async () => {
    try {
      const text = products.map(p => `${p.name} - ${p.atHome ? 'at home' : p.price !== null ? `${p.isGuess ? 'est. ' : ''}$${p.price.toFixed(2)}` : 'N/A'}${p.size ? ` (${p.size}${p.applied ? `, ${p.deal.price}` : ''})` : ''}`).join('\n');
      await navigator.clipboard.writeText(
        `${actualStoreName} Shopping List\nTotal: $${totalCost.toFixed(2)}\n${'─'.repeat(30)}\n${text}`
      );
      onShowToast('Shopping list copied to clipboard!', 'success');
    } catch (err) {
      console.error('Copy failed:', err);
      onShowToast('Failed to copy list');
    }
  };

  const handleShare = async () => {
    if (!navigator.share) return handleCopyList();
    try {
      await navigator.share({
        title: `${actualStoreName} Shopping List`,
        text: `Shopping list with ${products.length} items - Total: $${totalCost.toFixed(2)}`,
      });
    } catch (err) {
      if (err.name !== 'AbortError') console.error('Share failed:', err);
    }
    return undefined;
  };

  return (
    <div className="ps-screen">
      <h1 className="ps-printonly">Cheffy shopping list for {actualStoreName}</h1>
      <section aria-label="Total" className="ps-enamel ps-till">
        <div className="ps-pane-box">
          <b>{money(totalCost)}</b>
          <span>{countOf(products.length, 'item')}, <span className="ps-nowrap">{countOf(packs, 'pack')}{pieces > 0 && `, ${pieces} loose`}</span></span>
          {dealsSave > 0 && <span className="ps-till-deals">Multi-buys save {money(dealsSave)}</span>}
        </div>
        <div className="ps-till-acts">
          <Snap icon="copy" size={20} label="Copy list" onClick={handleCopyList} />
          <Snap icon="print" size={20} label="Print list" onClick={() => window.print()} />
          <Snap icon="share" size={20} label="Share list" onClick={handleShare} />
        </div>
      </section>
      {priceDays.length > 0 && <p className="ps-price-days">{pricedAt} prices from {dayRange(Math.min(...priceDays), Math.max(...priceDays))}{Math.min(...priceDays) < newSpecials && `. New specials started on ${shortDay(newSpecials)}, so prices and deals may have changed.`}</p>}

      {noPrices && <p className="ps-note ps-noprint" role="status">{noPrices}</p>}

      <NotChecked about={about} formData={formData} />
      <BudgetSummary budget={budget} about={about} results={results} mealPlan={mealPlan} />
      <PlanNeeds about={about} />

      {aisles.map(({ name, items }, i) => {
        const shut = toggled[name] ?? SHUT_AT_FIRST.has(name);
        const flip = () => setToggled((prev) => ({ ...prev, [name]: !shut }));
        const cost = items.reduce((sum, p) => sum + (p.price || 0), 0);
        const listId = `aisle-${i}`;
        const turn = [-1.8, 1, -1][i % 3];
        return (
          <section key={name} className="ps-aisle">
            <h2 className={shut ? 'ps-aisle-head' : 'ps-aisle-tab'}>
              {shut ? (
                <button type="button" className="ps-card ps-aisle-shut" aria-expanded="false" aria-controls={listId} onClick={flip}>
                  <Tape size={18} turn={turn}>{name}</Tape>
                  <span className="ps-aisle-count">{countOf(items.length, 'item')}</span>
                  <span className="ps-aisle-cost"><Ticket>{money(cost)}</Ticket><Icon name="go" size={20} strokeWidth={2.8} /></span>
                </button>
              ) : (
                <button type="button" className="ps-aisle-open" aria-expanded="true" aria-controls={listId} onClick={flip}><Tape size={18} turn={turn}>{name}</Tape></button>
              )}
            </h2>
            <ul id={listId} className={`ps-card ps-aisle-list ${shut ? 'is-shut' : ''}`}>
              {items.map((product) => <Item key={product.id} product={product} onOpen={() => setOpenKey(product.normalizedKey)} />)}
            </ul>
          </section>
        );
      })}

      {modalProductData && (
        <ProductDetailModal
          isOpen
          onClose={() => setOpenKey(null)}
          ingredientKey={openKey}
          normalizedKey={openKey}
          {...modalProductData}
          storeName={actualStoreName}
          labelState={labelState}
          onSelectSubstitute={onSelectSubstitute}
          onQuantityChange={onQuantityChange}
          onReadLabel={onReadLabel}
          onSwap={onSwap && !/^(?:(?:sea|table|cooking|rock) )*salt$/i.test(modalProductData.result.originalIngredient || '') && canSwap({ mealPlan, results }, openKey) ? () => onSwap({ key: openKey, place: null }) : undefined}
        />
      )}
    </div>
  );
};

export default ShoppingListWithDetails;
