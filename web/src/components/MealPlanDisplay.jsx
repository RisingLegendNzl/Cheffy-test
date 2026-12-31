// web/src/components/MealPlanDisplay.jsx
// The Meals screen: day dots, the day's food on the scale, one card per meal, how they fit together, and everything that's in the day.

import React, { useMemo } from 'react';
import { Copy } from 'lucide-react';
import { exportMealPlanToClipboard } from '../utils/mealPlanExporter';
import { DayDots, Icon, MealPicture, TapeName, Ticket } from '../prep/pieces';
import { DayScale } from '../prep/scale';
import { DayNutrition } from './Nutrition';
import { MissingLabels } from './MissingLabels';
import { NotChecked } from './PlanNeeds';
import { DayTogether } from './Together';
import { Button, useAction } from '../prep/Button';
import { useTurn } from '../prep/motion';

const NO_MEALS = [];

const sumMacros = (meals) => {
    const total = (field) => Math.round(meals.reduce((sum, meal) => sum + (meal[field] || 0), 0));
    return {
        calories: total('subtotal_kcal'),
        protein: total('subtotal_protein'),
        fat: total('subtotal_fat'),
        carbs: total('subtotal_carbs'),
    };
};

/** "snack_1" → "Snack 1" */
const slotName = (type, index) => {
    const text = String(type || '').replace(/[_-]+/g, ' ').trim() || `Meal ${index + 1}`;
    return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
};

const MealCard = ({ meal, index, eaten, onOpen, onToggle }) => {
    const slot = slotName(meal.type, index);
    return (
        <li className="ps-card ps-meal">
            <button type="button" className="ps-meal-open" onClick={onOpen} aria-label={`${slot}: ${meal.name}. Open recipe`}>
                <span className="ps-meal-tray">
                    <MealPicture meal={meal} eaten={eaten} />
                    <Ticket size={14} className="is-tight ps-meal-kcal">{Math.round(meal.subtotal_kcal || 0).toLocaleString()} kcal</Ticket>
                </span>
                <span className="ps-meal-text">
                    <span className="ps-meal-slot">{slot}<Icon name="go" size={14} strokeWidth={3} /></span>
                    <TapeName name={meal.name} smallSize={15} />
                    <span className="ps-macros">
                        <span>P <b>{Math.round(meal.subtotal_protein || 0)}g</b></span>
                        <span>F <b>{Math.round(meal.subtotal_fat || 0)}g</b></span>
                        <span>C <b>{Math.round(meal.subtotal_carbs || 0)}g</b></span>
                    </span>
                </span>
            </button>
            <button type="button" className="ps-tick" aria-pressed={eaten} aria-label={`${slot} eaten`} title={eaten ? 'Mark as not eaten' : 'Mark as eaten'} onClick={onToggle}>
                <Icon name="check" size={24} strokeWidth={3} />
            </button>
        </li>
    );
};

const MealPlanDisplay = ({
    mealPlan,
    results,
    selectedDay,
    setSelectedDay,
    nutritionalTargets,
    eatenMeals,
    onToggleMealEaten,
    onViewRecipe,
    onReadLabel,
    showToast,
    about,
    formData,
    onSwap,
}) => {
    const copy = useAction(async () => {
        try {
            const result = await exportMealPlanToClipboard(mealPlan || [], results);
            if (result.success) return true; // the button says so
            if (showToast) showToast(result.message, 'error');
        } catch (error) {
            console.error('[MealPlanDisplay] Error copying meals:', error);
            if (showToast) showToast('Failed to copy meal plan', 'error');
        }
        return false;
    });

    const turn = useTurn(selectedDay);
    const dayData = mealPlan?.[selectedDay - 1];
    const dayMeals = Array.isArray(dayData?.meals) ? dayData.meals : NO_MEALS;
    const eatenToday = eatenMeals?.[`day${selectedDay}`];

    // Everything planned for the day, and the part marked as eaten
    const totals = useMemo(() => {
        const meals = dayMeals.filter((meal) => meal && meal.name);
        return {
            planned: sumMacros(meals),
            eaten: sumMacros(meals.filter((meal) => eatenToday?.[meal.name])),
        };
    }, [dayMeals, eatenToday]);

    // A plan opened again without its targets is measured against its own totals
    const target = nutritionalTargets?.calories > 0
        ? Object.fromEntries(Object.keys(totals.planned).map((key) => [key, Math.round(nutritionalTargets[key] || 0)]))
        : totals.planned;

    const doneDays = useMemo(() => (mealPlan || []).flatMap((day, i) => {
        const meals = (day?.meals || []).filter((meal) => meal && meal.name);
        const eaten = eatenMeals?.[`day${i + 1}`] || {};
        return meals.length > 0 && meals.every((meal) => eaten[meal.name]) ? [i + 1] : [];
    }), [mealPlan, eatenMeals]);

    let problem = null;
    if (!mealPlan || mealPlan.length === 0) problem = 'There are no meals yet. Make a plan to get started.';
    else if (selectedDay < 1 || selectedDay > mealPlan.length) problem = `That day isn't in this plan. Choose a day from 1 to ${mealPlan.length}.`;
    else if (!dayData || !Array.isArray(dayData.meals)) problem = `The meals for day ${selectedDay} couldn't be loaded.`;
    if (problem) return <div className="ps-screen"><p className="ps-note" role="alert">{problem}</p></div>;

    return (
        <div className="ps-screen">
            {mealPlan.length > 1 && (
                <DayDots count={mealPlan.length} active={selectedDay} done={doneDays} onSelect={setSelectedDay} label="Choose a day" />
            )}

            <DayScale eaten={totals.eaten} target={target} />

            <NotChecked about={about} formData={formData} />
            <MissingLabels results={results} onReadLabel={onReadLabel} />

            <ul key={selectedDay} className={`ps-meals ${turn}`}>
                {dayMeals.map((meal, index) => (meal && meal.name ? (
                    <MealCard
                        key={`${selectedDay}-${meal.name}-${index}`}
                        meal={meal}
                        index={index}
                        eaten={Boolean(eatenToday?.[meal.name])}
                        onOpen={() => onViewRecipe && onViewRecipe(meal)}
                        onToggle={() => onToggleMealEaten && onToggleMealEaten(selectedDay, meal.name)}
                    />
                ) : null))}
            </ul>

            <DayTogether day={dayData} results={results} about={formData} onSwap={onSwap && (({ key, index, wish }) => onSwap({ key, wish, place: `${selectedDay - 1}.${index}` }))} />

            <DayNutrition meals={dayMeals.filter((meal) => meal && meal.name)} isEaten={(meal) => Boolean(eatenToday?.[meal.name])} results={results} targets={nutritionalTargets} />

            <Button className="is-plain is-wide ps-noprint" onClick={copy.run} busy={copy.busy} busyLabel="Copying…" done={copy.done} doneLabel="Copied">
                <Copy size={18} />
                Copy the whole plan
            </Button>
        </div>
    );
};

export default MealPlanDisplay;
