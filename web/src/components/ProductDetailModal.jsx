// web/src/components/ProductDetailModal.jsx
// One item on the shopping list: how much is needed, how many packs, the product chosen and the other
// products that would do. Choosing another product keeps the page open so the change can be seen.

import React, { useState } from 'react';
import { ExternalLink, Minus, Plus } from 'lucide-react';
import { formatIngredientName } from '../helpers/humanize';
import { parsePackSize } from '../helpers/packs';
import { Icon, TapeName, Ticket, Tub } from '../prep/pieces';
import { Sheet } from '../prep/Sheet';

const MODAL_Z = 9998; // below the recipe (9999)

const getPrice = (p) => {
  if (!p) return null;
  const num = parseFloat(p.price ?? p.current_price ?? p.product_price);
  return isNaN(num) ? null : num;
};
const getSize = (p) => p?.size || p?.product_size || p?.package_size || null;

// e.g. $3.00 for "1.5kg" → "$0.20 per 100g". Null when the size has no weight or volume ("each").
const getPricePer100 = (price, size) => {
  const pack = parsePackSize(size);
  if (price === null || !pack) return null;
  return `$${((price / pack.amount) * 100).toFixed(2)} per 100${pack.unit}`;
};

const ProductFacts = ({ product, best }) => {
  const price = getPrice(product), size = getSize(product), per100 = getPricePer100(price, size);
  return (
    <div className="ps-product-facts">
      {price !== null && <Ticket>${price.toFixed(2)}</Ticket>}
      {size && <span className="ps-item-packs">{size}</span>}
      {per100 && <span className="ps-product-per">{per100}</span>}
      {best && <span className="ps-tag" style={{ background: 'var(--ps-basil)', color: '#fff' }}>Cheapest</span>}
    </div>
  );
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
  onSelectSubstitute,
  onQuantityChange,
}) => {
  const [showAlternatives, setShowAlternatives] = useState(false);
  if (!isOpen) return null;

  const name = formatIngredientName(result?.originalIngredient || ingredientKey);
  const isFailed = result?.source === 'failed';

  const totalGrams = result?.totalGramsRequired || 0;
  // Unit of the amount above. Not quantityUnits: that is a suggested pack ("500g Bag").
  // Plans made before requested_unit existed fall back to the target pack's unit.
  const totalUnit = result?.requested_unit || result?.targetSize?.unit || 'g';

  const unitPrice = getPrice(currentSelection);
  const totalCost = unitPrice !== null ? unitPrice * currentQuantity : null;
  const isBest = (product) => Boolean(absoluteCheapestProduct && product?.url === absoluteCheapestProduct.url);
  const setPacks = (count) => onQuantityChange && onQuantityChange(normalizedKey, count);

  return (
    <Sheet label={name} onClose={onClose} zIndex={MODAL_Z} title={<h2 className="ps-sheet-title">Product details</h2>}>
      <div className="ps-screen">
        <div className="ps-product-top">
          <Tub name={name} w={104} h={94} scale={1.08} />
          <TapeName as="h3" name={name} size={22} smallSize={18} />
        </div>

        {isFailed ? (
          <p className="ps-note is-bad">We couldn't find this at the store you chose. You may need to pick it up somewhere else.</p>
        ) : (
          <>
            <section aria-label="Amounts" className="ps-enamel ps-readouts is-two">
              <div className="ps-pane-box"><b>{totalGrams > 0 ? `${Math.round(totalGrams).toLocaleString()}${totalUnit}` : '—'}</b><span>Needed</span></div>
              <div className="ps-pane-box"><b>{totalCost !== null ? `$${totalCost.toFixed(2)}` : '—'}</b><span>Total cost</span></div>
            </section>

            <div className="ps-card ps-row" style={{ padding: '9px 10px 9px 16px' }}>
              <p className="ps-label-text">Packs to buy</p>
              <div className="ps-count">
                <button type="button" className="ps-step-btn" aria-label="One pack fewer" disabled={currentQuantity <= 1} onClick={() => setPacks(Math.max(1, currentQuantity - 1))}><Minus size={20} /></button>
                <b role="status">{currentQuantity}</b>
                <button type="button" className="ps-step-btn" aria-label="One pack more" onClick={() => setPacks(currentQuantity + 1)}><Plus size={20} /></button>
              </div>
            </div>

            {currentSelection ? (
              <div className="ps-card ps-product">
                <p className="ps-product-name">{currentSelection.name || currentSelection.product_name || 'Product'}</p>
                <ProductFacts product={currentSelection} best={substitutes?.length > 0 && isBest(currentSelection)} />
                {currentSelection.url && (
                  <div className="ps-product-acts">
                    <a className="ps-btn" href={currentSelection.url} target="_blank" rel="noopener noreferrer">View in store<ExternalLink size={17} /></a>
                  </div>
                )}
              </div>
            ) : (
              <p className="ps-note is-bad">No product is chosen for this item.</p>
            )}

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
                    <div className="ps-product-acts">
                      <button type="button" className="ps-btn" onClick={() => onSelectSubstitute && onSelectSubstitute(normalizedKey, sub)}>Choose this</button>
                      {sub.url && <a className="ps-btn is-plain" href={sub.url} target="_blank" rel="noopener noreferrer">View<ExternalLink size={16} /></a>}
                    </div>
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
