// web/src/components/EmptyTabState.jsx
// What the Meals and Shopping tabs show before there's a plan.

import React from 'react';
import { Cheffy } from '../prep/brand';
import { Shelves, Tape, Tub } from '../prep/pieces';

const TAB_META = {
    meals: { title: 'No meals yet', description: 'Make a plan and your meals for each day will be packed here.' },
    ingredients: { title: 'No shopping list yet', description: 'Make a plan and everything you need to buy will be listed here with its price.' },
};

const EmptyTabState = ({ tab = 'meals', onStart }) => {
    const { title, description } = TAB_META[tab] || TAB_META.meals;
    return (
        <div className="ps-screen">
            <section className="ps-card ps-empty">
                <Cheffy size={132} />
                <h2><Tape size={21} turn={-1.4}>{title}</Tape></h2>
                <p>{description}</p>
                {onStart && <button type="button" className="ps-btn is-red is-wide ps-phone" onClick={onStart}>Set up your plan</button>}
            </section>
            <div aria-hidden="true"><Shelves items={[0, 1, 2, 3].map((id) => ({ id, name: '\u00a0', tub: <Tub ghost /> }))} /></div>
        </div>
    );
};

export default EmptyTabState;
