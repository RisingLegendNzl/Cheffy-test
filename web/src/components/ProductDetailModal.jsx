// web/src/components/ProductDetailModal.jsx
// One item on the shopping list: how much is needed, how many to buy, the product chosen with its nutrition label, and the
// other products that would do. Choosing another product keeps the page open so the change can be seen.

import React, { useState } from 'react';
import { ExternalLink, Minus, Plus } from 'lucide-react';
import { shortDay } from '../helpers/dates';
import { formatIngredientName } from '../helpers/humanize';
import { costOf, describeDeal, dollars, isSingle, parsePackSize, priceOf, unitName } from '../helpers/packs';
import { Icon, TapeName, Ticket, Tub } from '../prep/pieces';
import { Sheet } from '../prep/Sheet';
import { ProductNutrition } from './Nutrition';
import { productNeeds } from './PlanNeeds';

const MODAL_Z = 9998; // below the recipe (9999)

const getSize = (p) => p?.size || p?.product_size || p?.package_size || null;

// e.g. $3.00 for "1.5kg" → "$0.20 per 100g", and $0.57 for "each" → "About 120g each, $0.48 per 100g".
// Null when nothing says what it weighs.
const getPricePer100 = (price, product) => {
  const pack = parsePackSize(getSize(product));
  const amount = product.pack_grams || pack?.amount, unit = pack?.unit || 'g';
  if (price === null || !amount) return null;
  const per100 = `$${((price / amount) * 100).toFixed(2)} per 100${unit}`;
  return amount === pack?.amount ? per100 : `About ${Math.round(amount).toLocaleString()}g${isSingle(product) ? ' each' : ''}, ${per100}`;
};

const ProductFacts = ({ product, best }) => {
  const price = priceOf(product), size = getSize(product), per100 = getPricePer100(price, product), deal = describeDeal(product);
  return (
    <div className="ps-product-facts">
      {price !== null && <Ticket>${price.toFixed(2)}</Ticket>}
      {product.was > price && <span className="ps-product-per">Was <s>{dollars(product.was)}</s>, save {dollars(product.was - price)}</span>}
      {size && <span className="ps-item-packs">{size}</span>}
      {per100 && <span className="ps-product-per">{per100}</span>}
      {product.checked_at && <span className="ps-product-per">Price from {shortDay(product.checked_at)}{product.sold_at && `, ${product.sold_at}`}</span>}
      {product.card && <span className="ps-product-per">Only with a membership card</span>}
      {deal && <span className="ps-deal is-open">{deal.terms} ({deal.price})</span>}
      {best && <span className="ps-tag" style={{ background: 'var(--ps-basil)', color: '#fff' }}>Cheapest per 100g</span>}
    </div>
  );
};

const NeedsNote = ({ product }) => {
  const needs = productNeeds(product);
  return needs && <p role="status" className={`ps-note ${needs.isBad ? 'is-bad' : ''}`} style={{ margin: '12px 0 0' }}>{needs.text}</p>;
};

/** Where the shopper is with the deal of the chosen product. It changes along with the number of packs. */
const DealNote = ({ product, line }) => {
  const deal = describeDeal(product);
  if (!deal || !line) return null;
  const { units, enough, cost, saved, applied, counted, others } = line;
  const text = applied ? [`Deal applied: ${deal.price}, so ${deal.each} each. You save ${dollars(saved)}.`] : [`${deal.terms}. Add ${product.deal.buy - counted} more to get ${deal.price}.`];
  if (others.length > 0) text.push(`It counts together with ${others.join(' and ')}.`);
  else if (applied && units > enough && cost < costOf(product, enough)) text.push(`You need ${enough}, but ${units} cost less.`);
  else if (!applied && product.deal.any) text.push('Others in the same deal count too.');
  return <p role="status" className={`ps-note ${applied ? 'is-good' : ''}`}>{text.join(' ')}</p>;
};

const ProductDetailModal = ({
  isOpen,
  onClose,
  ingredientKey,
  normalizedKey,
  result,
  currentSelection,
  absoluteCheapestProduct,
  substitutes,
  currentQuantity,
  line,
  storeName,
  labelState = {},
  onSelectSubstitute,
  onQuantityChange,
  onReadLabel,
  onSwap,
}) => {
  const [showAlternatives, setShowAlternatives] = useState(false);
  const [labelsOpen, setLabelsOpen] = useState({}); // of the other products, by their link
  if (!isOpen) return null;

  const name = formatIngredientName(result?.originalIngredient || ingredientKey);
  const isFailed = result?.source === 'failed';

  const totalGrams = result?.totalGramsRequired || 0;
  // Unit of the amount above. Not quantityUnits: that is a suggested pack ("500g Bag").
  // Plans made before requested_unit existed fall back to the target pack's unit.
  const totalUnit = result?.requested_unit || result?.targetSize?.unit || 'g';

  const totalCost = line?.cost ?? null;
  const isBest = (product) => Boolean(absoluteCheapestProduct && product?.url === absoluteCheapestProduct.url);
  const setUnits = (count) => onQuantityChange && onQuantityChange(normalizedKey, count);
  const unit = unitName(currentSelection, 1), units = unitName(currentSelection);
  const nutrition = (product) => (
    <ProductNutrition key={product?.url} product={product} picked={product?.url === currentSelection?.url} facts={result?.facts} food={result?.originalIngredient || ingredientKey} store={result?.store || storeName} state={labelState[product?.url]} onRead={() => onReadLabel?.(normalizedKey, product)} />
  );

  const swap = onSwap && <button type="button" className="ps-btn is-plain is-wide" onClick={onSwap}><Icon name="swap" size={18} strokeWidth={2.6} />Swap for something else</button>;

  return (
    <Sheet label={name} onClose={onClose} zIndex={MODAL_Z} title={<h2 className="ps-sheet-title">Product details</h2>}>
      <div className="ps-screen">
        <div className="ps-product-top">
          <Tub name={name} w={104} h={94} scale={1.08} />
          <TapeName as="h3" name={name} size={22} smallSize={18} />
        </div>

        {result?.insteadOf && <p className="ps-note">Instead of {result.insteadOf}, which {storeName} didn't have.</p>}

        {isFailed ? (
          <>
            {result.noAnswer
              ? <p className="ps-note">{storeName} gave no price for this.{line?.cost > 0 && ` It usually costs about ${dollars(line.cost)} for what you need.`}</p>
              : <p className="ps-note is-bad">We couldn't find this at the store you chose. You may need to pick it up somewhere else{swap ? ', or swap it' : ''}.</p>}
            {swap}
            {result.facts && nutrition(null)}
          </>
        ) : (
          <>
            <section aria-label="Amounts" className="ps-enamel ps-readouts is-two">
              <div className="ps-pane-box"><b>{totalGrams > 0 ? `${Math.round(totalGrams).toLocaleString()}${totalUnit}` : '—'}</b><span>Needed</span></div>
              <div className="ps-pane-box"><b>{totalCost !== null ? `$${totalCost.toFixed(2)}` : '—'}</b><span>Total cost</span></div>
            </section>

            <div className="ps-card ps-row" style={{ padding: '9px 10px 9px 16px' }}>
              <p className="ps-label-text">{units[0].toUpperCase() + units.slice(1)} to buy</p>
              <div className="ps-count">
                <button type="button" className="ps-step-btn" aria-label={`One ${unit} fewer`} disabled={currentQuantity <= 1} onClick={() => setUnits(Math.max(1, currentQuantity - 1))}><Minus size={20} /></button>
                <b role="status">{currentQuantity}</b>
                <button type="button" className="ps-step-btn" aria-label={`One ${unit} more`} onClick={() => setUnits(currentQuantity + 1)}><Plus size={20} /></button>
              </div>
            </div>

            <DealNote product={currentSelection} line={line} />
            {swap}

            {currentSelection ? (
              <div className="ps-card ps-product">
                <p className="ps-product-name">{currentSelection.name || currentSelection.product_name || 'Product'}</p>
                <ProductFacts product={currentSelection} best={substitutes?.length > 0 && isBest(currentSelection)} />
                <NeedsNote product={currentSelection} />
                {currentSelection.url && (
                  <div className="ps-product-acts">
                    <a className="ps-btn" href={currentSelection.url} target="_blank" rel="noopener noreferrer">View in store<ExternalLink size={17} /></a>
                  </div>
                )}
              </div>
            ) : (
              <p className="ps-note is-bad">No product is chosen for this item.</p>
            )}
            {currentSelection?.url ? nutrition(currentSelection) : result?.facts && nutrition(null)}

            {substitutes && substitutes.length > 0 && (
              <>
                <button type="button" className="ps-card ps-aisle-shut" aria-expanded={showAlternatives} onClick={() => setShowAlternatives(!showAlternatives)}>
                  <span className="ps-label-text">{substitutes.length === 1 ? '1 other product' : `${substitutes.length} other products`}</span>
                  <Icon name={showAlternatives ? 'down' : 'go'} size={20} strokeWidth={2.8} />
                </button>
                {showAlternatives && substitutes.map((sub, idx) => (
                  <div key={sub.url || idx} className="ps-card ps-product ps-in">
                    <p className="ps-product-name">{sub.name || sub.product_name || 'Product'}</p>
                    <ProductFacts product={sub} best={isBest(sub)} />
                    <NeedsNote product={sub} />
                    <div className="ps-product-acts">
                      <button type="button" className="ps-btn" onClick={() => onSelectSubstitute && onSelectSubstitute(normalizedKey, sub)}>Choose this</button>
                      {sub.url && <a className="ps-btn is-plain" href={sub.url} target="_blank" rel="noopener noreferrer">View<ExternalLink size={16} /></a>}
                    </div>
                    {sub.url && (
                      <button type="button" className="ps-nip-open" aria-expanded={Boolean(labelsOpen[sub.url])} onClick={() => setLabelsOpen((prev) => ({ ...prev, [sub.url]: !prev[sub.url] }))}>
                        Nutrition label<Icon name={labelsOpen[sub.url] ? 'down' : 'go'} size={16} strokeWidth={2.8} />
                      </button>
                    )}
                    {labelsOpen[sub.url] && nutrition(sub)}
                  </div>
                ))}
              </>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
};

export default ProductDetailModal;
