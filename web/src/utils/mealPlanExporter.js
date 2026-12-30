// web/src/utils/mealPlanExporter.js
import { notesOf } from '../helpers/chefNotes.js';
import { addUp, describeAmount } from '../helpers/nutrition.js';
import { describeItem, describeWater } from '../helpers/amounts.js';

const NOTES = [
    "Carbs don't include fibre, the way Australian and New Zealand labels count them. Fibre is listed by itself. It still has energy, so protein x 4 + fat x 9 + carbs x 4 comes to less than the calories here.",
    'Energy in kJ per gram, as on those labels: protein 17, fat 37, carbs 17, fibre 8. 4.184 kJ is 1 kcal.',
    'Meat and fish are weighed raw. Rice, pasta and grains are weighed dry. An ingredient that is weighed cooked says so.',
    '"+" means at least that much: some of the ingredients have no number for it.',
    "The numbers come from the label of the product that was picked. Without a label they come from Cheffy's food table, which uses Food Standards Australia New Zealand's numbers for most fresh food.",
];

/**
 * Exports the entire meal plan to a clean, human-readable text format
 * and copies it to the clipboard.
 * 
 * @param {Array} mealPlan - Array of day objects containing meals
 * @param {object} results - The plan's foods, for the rest of the nutrition
 * @returns {Promise<{success: boolean, message: string}>}
 */
export const exportMealPlanToClipboard = async (mealPlan, results = {}) => {
    try {
        // Validate input
        if (!mealPlan || !Array.isArray(mealPlan) || mealPlan.length === 0) {
            return {
                success: false,
                message: 'No meal plan data to copy'
            };
        }

        // Generate the formatted text
        const textContent = formatMealPlanAsText(mealPlan, results);

        // Attempt to copy to clipboard
        const copySuccess = await copyToClipboard(textContent);

        if (copySuccess) {
            return {
                success: true,
                message: 'Meal plan copied to clipboard!'
            };
        } else {
            return {
                success: false,
                message: 'Failed to copy to clipboard'
            };
        }
    } catch (error) {
        console.error('[EXPORTER] Error exporting meal plan:', error);
        return {
            success: false,
            message: 'Error copying meal plan'
        };
    }
};

/**
 * Formats the meal plan data into a clean text structure
 * 
 * @param {Array} mealPlan - Array of day objects
 * @param {object} results - The plan's foods
 * @returns {string} - Formatted text content
 */
export const formatMealPlanAsText = (mealPlan, results) => {
    const lines = [];
    
    // Header
    lines.push('═══════════════════════════════════════════════');
    lines.push('          YOUR MEAL PLAN');
    lines.push('═══════════════════════════════════════════════');
    lines.push('');

    // Process each day
    mealPlan.forEach((day) => {
        const dayNumber = day.dayNumber || 'Unknown';
        const meals = day.meals || [];

        // Process each meal in the day
        meals.forEach((meal, mealIndex) => {
            // Skip invalid meals
            if (!meal || typeof meal !== 'object') {
                return;
            }

            // Extract meal data with defensive defaults
            const mealName = meal.name || `Meal ${mealIndex + 1}`;
            const mealType = meal.type || 'Meal';
            const description = meal.description || '';
            const instructions = Array.isArray(meal.instructions) ? meal.instructions : [];
            const items = Array.isArray(meal.items) ? meal.items : [];

            // Macros with safe fallbacks
            const kcal = Math.round(meal.subtotal_kcal || 0);
            const protein = Math.round(meal.subtotal_protein || 0);
            const fat = Math.round(meal.subtotal_fat || 0);
            const carbs = Math.round(meal.subtotal_carbs || 0);

            // Meal header
            lines.push(`Day ${dayNumber} – ${mealType}: ${mealName}`);
            lines.push('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
            
            // Macros line
            lines.push(`Macros: ${kcal} kcal | ${protein}g protein | ${fat}g fat | ${carbs}g carbs`);
            // "+" for what some of the foods have no number for
            const sum = addUp(items, results), rest = (sum?.rows || []).filter(({ id }) => !['energy', 'protein', 'fat', 'carbs'].includes(id));
            if (rest.length > 0) lines.push(`Also: ${rest.map(({ name, amount, unit, from }) => `${describeAmount(amount, unit)}${from < sum.foods ? '+' : ''} ${name.toLowerCase()}`).join(' | ')}`);
            lines.push('');

            // Ingredients section
            if (items.length > 0) {
                lines.push('Ingredients:');
                items.forEach((item) => {
                    if (item && item.key) lines.push(`  • ${describeItem(item)}`);
                });
                if (meal.water > 0) lines.push(`  • ${describeWater(meal.water)} water`);
                lines.push('');
            }

            // Description section
            if (description) {
                lines.push('Method:');
                lines.push(description);
                lines.push('');
            }

            // Instructions section
            if (instructions.length > 0) {
                lines.push('Instructions:');
                instructions.forEach((step, index) => {
                    lines.push(`  ${index + 1}. ${step}`);
                });
                lines.push('');
            }

            const notes = notesOf(meal);
            if (notes.length > 0) {
                lines.push("Chef's notes:");
                notes.forEach(({ label, text }) => lines.push(`  • ${label}: ${text}`));
                lines.push('');
            }

            // Add spacing between meals
            lines.push('');
        });
    });

    // How the numbers are counted, for anyone who checks them
    lines.push('About the numbers:');
    NOTES.forEach((note) => lines.push(`  • ${note}`));
    lines.push('');

    // Footer
    lines.push('═══════════════════════════════════════════════');
    lines.push('Generated by Cheffy');
    lines.push('═══════════════════════════════════════════════');

    return lines.join('\n');
};

/**
 * Attempts to copy text to clipboard using modern API with fallback
 * 
 * @param {string} text - Text content to copy
 * @returns {Promise<boolean>} - Success status
 */
const copyToClipboard = async (text) => {
    // Modern Clipboard API (preferred method)
    if (navigator.clipboard && navigator.clipboard.writeText) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch (error) {
            console.warn('[EXPORTER] Clipboard API failed, trying fallback:', error);
            // Fall through to fallback method
        }
    }

    // Fallback method for older browsers
    try {
        const textArea = document.createElement('textarea');
        textArea.value = text;
        
        // Style to make it invisible
        textArea.style.position = 'fixed';
        textArea.style.top = '-9999px';
        textArea.style.left = '-9999px';
        textArea.style.opacity = '0';
        
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();

        const successful = document.execCommand('copy');
        document.body.removeChild(textArea);

        return successful;
    } catch (error) {
        console.error('[EXPORTER] Fallback copy method failed:', error);
        return false;
    }
};