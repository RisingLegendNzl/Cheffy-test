/**
 * Cheffy Canonical DB Build Script
 *
 * This script runs at build time (via `npm run prebuild`).
 * It reads all raw data files from /Data/CanonicalNutrition/,
 * then /data/canonical-nutrition.json and /data/usda-foods.json for foods those files don't have,
 * cleans and parses them, transforms them to the final schema (Plan A),
 * runs sanity checks, and generates a single, fast CommonJS module
 * at /api/_canon.js for in-memory lookups.
 *
 * The generated module is committed, so run `npm run build:canon` after
 * changing any of the data and commit the result with it.
 */

const fs = require('fs');
const path = require('path');
// [MODIFIED] Use the normalize script from its correct location
const { normalizeKey } = require('./normalize.js'); // Use shared normalizer
const { isHotPath } = require('../api/nutrition-hotpath.js');

// --- [FIX] Use __dirname to create reliable paths ---
// __dirname is the directory of the *current script* (e.g., /vercel/path/scripts)
const SCRIPT_DIR = __dirname;
// Project root is one level up (e.g., /vercel/path)
const PROJECT_ROOT = path.join(SCRIPT_DIR, '..');

const DATA_DIR = path.join(PROJECT_ROOT, 'Data', 'CanonicalNutrition');
const API_DIR = path.join(PROJECT_ROOT, 'api');
// --- [END FIX] ---

const MANIFEST_FILE = 'manifest.json';
const ALIASES_FILE = 'aliases.json';
const SECOND_LIST_FILE = path.join(PROJECT_ROOT, 'data', 'canonical-nutrition.json');
const FSANZ_FILE = path.join(PROJECT_ROOT, 'data', 'fsanz-foods.json');
const USDA_FILE = path.join(PROJECT_ROOT, 'data', 'usda-foods.json');
const OUTPUT_MODULE_FILE = '_canon.js';
const OUTPUT_MANIFEST_FILE = '_canon.manifest.json';

/**
 * Cleans header/footer text and parses *all* JSON arrays from a file.
 * @param {string} content - Raw file content.
 * @returns {Array} - A single, merged array of all items found.
 */
function cleanAndParseJson(content) {
  // 1. Clean headers/footers (e.g., "———-Produce-Start————-")
  // [FIX] Also remove single-line JS comments
  const cleanedContent = content.replace(/———-.*?———-|\(.*\)/g, '').replace(/\/\/.*/g, '');

  // 2. Find all occurrences of JSON arrays (text blocks starting with '[' and ending with ']')
  const jsonMatches = cleanedContent.match(/\[.*?\]/gs); // 'g' for global, 's' for dotall

  if (!jsonMatches || jsonMatches.length === 0) {
    console.warn('  -> No JSON arrays found in file.');
    return [];
  }

  // 3. Parse each match and concatenate
  let allEntries = [];
  for (const match of jsonMatches) {
    try {
      const parsedArray = JSON.parse(match);
      if (Array.isArray(parsedArray)) {
        allEntries = allEntries.concat(parsedArray);
      }
    } catch (e) {
      // This is a WARNING, not an ERROR. We log it and continue.
      console.warn(
        `  -> Found a JSON-like block but failed to parse: ${e.message}`
      );
      console.warn(
        `  -> Block (first 100 chars): ${match.substring(0, 100)}...`
      );
    }
  }

  return allEntries;
}

/**
 * Reads the second list (JSON with comments) in the same shape as the other files.
 * @returns {Array} - Its items, ready to add after the main files.
 */
function readSecondList() {
  const text = fs.readFileSync(SECOND_LIST_FILE, 'utf8').replace(/^\s*\/\/.*$/gm, '');
  const { ingredients } = JSON.parse(text);
  return Object.entries(ingredients).map(([key, item]) => ({
    name: key.replace(/_/g, ' '),
    category: 'extra',
    state: item.state,
    energy_kcal: item.kcal,
    protein_g: item.protein,
    fat_g: item.fat,
    carbs_g: item.carbs,
    fiber_g: item.fiber,
    source: item.source,
    notes: item.notes,
  }));
}

/** The foods from data/usda-foods.json, in the same shape. Their other names count before the ones in aliases.json. */
function readUsdaFoods() {
  const { source, foods } = JSON.parse(fs.readFileSync(USDA_FILE, 'utf8'));
  return Object.entries(foods).map(([name, food]) => ({
    name, also: food.also, category: 'usda', state: food.state, source,
    energy_kcal: food.kcal, protein_g: food.protein, fat_g: food.fat, carbs_g: food.carbs, fiber_g: food.fiber,
  }));
}

/**
 * Turns aliases.json (list entry -> everyday names) into a lookup of name -> list entry.
 * @param {object} canon - The finished list.
 * @param {Array<string>} warnings - An array to push warnings into.
 * @returns {object} - Map of normalized everyday name -> list key.
 */
function readAliases(canon, usdaFoods, warnings) {
  const file = JSON.parse(fs.readFileSync(path.join(DATA_DIR, ALIASES_FILE), 'utf8'));
  const aliases = {};
  for (const { keys, also = [] } of Object.values(JSON.parse(fs.readFileSync(FSANZ_FILE, 'utf8')).foods)) {
    for (const alias of also.map((other) => normalizeKey(other))) if (!isHotPath(alias)) aliases[alias] = keys[0];
  }
  for (const { name, also } of usdaFoods) {
    const key = normalizeKey(name);
    for (const alias of also.map((other) => normalizeKey(other))) if ((canon[key] || isHotPath(key)) && alias !== key && !isHotPath(alias) && !canon[alias]) aliases[alias] = aliases[alias] || key;
  }
  for (const [target, names] of Object.entries(file)) {
    if (target.startsWith('_')) continue;
    // Entries are written as list keys; the list itself stores the normalized form.
    const key = isHotPath(target) ? target : normalizeKey(target);
    if (!isHotPath(key) && !canon[key]) {
      warnings.push(`Alias target '${target}' is not on any nutrition list. Its names were skipped.`);
      continue;
    }
    for (const name of names) {
      const alias = normalizeKey(name);
      if (alias !== key && !isHotPath(alias) && !canon[alias] && !aliases[alias]) aliases[alias] = key;
    }
  }
  return Object.fromEntries(Object.entries(aliases).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/**
 * Runs sanity checks on a single transformed CanonRow.
 * @param {object} item - The transformed item (CanonRow schema).
 * @param {Array<string>} warnings - An array to push warnings into.
 */
function runSanityChecks(item, warnings) {
  const {
    key,
    kcal_per_100g: kcal,
    protein_g_per_100g: p,
    fat_g_per_100g: f,
    carb_g_per_100g: c,
    fiber_g_per_100g: fiber,
  } = item;

  // 1. Calorie balance check (±12%)
  const estimatedKcal = p * 4 + c * 4 + f * 9;
  if (kcal > 0.1 && Math.abs(kcal - estimatedKcal) / kcal > 0.12) {
    warnings.push(
      `[${key}] Calorie mismatch: Stated ${kcal} kcal, but P/F/C calculates to ${estimatedKcal.toFixed(
        0
      )} kcal.`
    );
  }

  // 2. Fiber check
  if (fiber > c) {
    warnings.push(
      `[${key}] Fiber > Carbs: Fiber ${fiber}g, Carbs ${c}g. (Note: This is common for high-fiber, low-carb items)`
    );
  }
}

/**
 * Main build function.
 */
async function run() {
  console.log('=======================================');
  console.log('[build-canon] SCRIPT EXECUTION STARTED');
  console.log('=======================================');
  console.log(`[build-canon] Node.js CWD: ${process.cwd()}`);
  console.log(`[build-canon] __dirname (SCRIPT_DIR): ${SCRIPT_DIR}`);
  console.log(`[build-canon] Resolved PROJECT_ROOT: ${PROJECT_ROOT}`);
  console.log(`[build-canon] Resolved DATA_DIR: ${DATA_DIR}`);
  console.log(`[build-canon] Resolved API_DIR: ${API_DIR}`);

  // --- [FIX] Declare all variables in the outer scope, *before* the try block ---
  let manifestData = {
    version: '0.0.0-error',
    builtAt: new Date().toISOString(),
    totalItems: 0,
    categories: {},
    warnings: ['Build script failed during initialization'],
    duplicateKeysFound: 0,
  };
  let canonVersion = '0.0.0-dev';
  let filesToProcess = [];
  const allEntries = [];
  const warnings = [];
  const categoryCounts = {};
  let totalItems = 0;
  let duplicates = [];
  // --- [END FIX] ---

  try {
    // 1. Read Manifest
    const manifestPath = path.join(DATA_DIR, MANIFEST_FILE);
    console.log(`[build-canon] Reading manifest from: ${manifestPath}`);
    const manifestContent = fs.readFileSync(manifestPath, 'utf8');
    const manifest = JSON.parse(manifestContent);

    canonVersion = manifest.canon_version || canonVersion;
    filesToProcess = manifest.source_files || [];

    console.log(
      `[build-canon] Manifest OK. Version ${canonVersion}. Found ${filesToProcess.length} files.`
    );
    console.log(`[build-canon] Reading source data files...`);

    // 2. Read and Parse All Files
    for (const fileName of filesToProcess) {
      const filePath = path.join(DATA_DIR, fileName);
      console.log(`[build-canon] Processing file: ${fileName}`);
      try {
        const fileContent = fs.readFileSync(filePath, 'utf8');
        const entries = cleanAndParseJson(fileContent);

        if (entries.length > 0) {
          console.log(`  -> Parsed ${entries.length} entries from ${fileName}.`);
          allEntries.push(...entries);
        }
      } catch (e) {
        warnings.push(`Failed to read file ${fileName}: ${e.message}`);
      }
    }
    // The main files win where both lists have a food.
    const mainKeys = new Set(allEntries.map((item) => normalizeKey(item.name || '')));
    const extras = readSecondList().filter((item) => !mainKeys.has(normalizeKey(item.name)));
    console.log(`  -> Added ${extras.length} more foods from the second list.`);
    allEntries.push(...extras);
    const usdaFoods = readUsdaFoods();
    console.log(`  -> Added ${usdaFoods.length} foods from the USDA's list.`);
    allEntries.push(...usdaFoods);
    console.log(`[build-canon] Total raw entries aggregated: ${allEntries.length}`);

    // 3. Transform, Normalize, and De-duplicate
    console.log('[build-canon] Normalizing and transforming entries...');
    const CANON = {};
    duplicates = []; // Assign to outer scope var

    for (const item of allEntries) {
      if (!item.name) {
        warnings.push(
          `Skipping item with no 'name' field: ${JSON.stringify(item)}`
        );
        continue;
      }

      const key = normalizeKey(item.name);
      if (CANON[key]) {
        duplicates.push(
          `Duplicate key '${key}' (from '${item.name}'). '${CANON[key].name}' won.`
        );
        continue;
      }

      // --- [Plan A] Transform Schema ---
      const canonItem = {
        key: key,
        name: item.display_name || item.name,
        category: item.category || 'misc',
        state: item.state || 'raw',
        kcal_per_100g: item.energy_kcal || 0,
        protein_g_per_100g: item.protein_g || 0,
        fat_g_per_100g: item.fat_g || 0,
        carb_g_per_100g: item.carbs_g || 0,
        fiber_g_per_100g: item.fiber_g || 0,
        source: item.source || 'unknown',
        notes: item.notes || '',
        fallback_source: item.fallback_source || null,
      };
      // --- End Transform ---

      runSanityChecks(canonItem, warnings);

      CANON[key] = canonItem;
      categoryCounts[canonItem.category] =
        (categoryCounts[canonItem.category] || 0) + 1;
    }

    totalItems = Object.keys(CANON).length; // Assign to outer scope var
    console.log(`[build-canon] Processed ${totalItems} unique items.`);

    // 4. Generate Output Module (CommonJS format)
    console.log('[build-canon] Generating module content...');
    const sortedKeys = Object.keys(CANON).sort();
    const sortedCanon = {};
    sortedKeys.forEach((key) => {
      sortedCanon[key] = CANON[key];
    });

    const aliases = readAliases(sortedCanon, usdaFoods, warnings);
    console.log(`[build-canon] Added ${Object.keys(aliases).length} everyday names.`);

    // No build date in here: the same data must always give the same file.
    const outputContent = `
/**
 * AUTO-GENERATED FILE (Do not edit)
 * Source: /Data/CanonicalNutrition/, /data/canonical-nutrition.json, /data/usda-foods.json and the names in /data/fsanz-foods.json
 * Rebuild: npm run build:canon
 * Version: ${canonVersion}
 * Total Items: ${totalItems}
 */

const CANON_VERSION = "${canonVersion}";

const CANON = ${JSON.stringify(sortedCanon, null, 2)};

// Everyday name -> key in CANON or in nutrition-hotpath.js
const CANON_ALIASES = ${JSON.stringify(aliases, null, 2)};

/**
 * Gets a canonical nutrition item by its normalized key.
 * @param {string} key - The normalized key (e.g., "chicken_breast")
 * @returns {object | null} The canonical item or null if not found.
 */
function canonGet(key) {
  return CANON[key] || null;
}

module.exports = {
  CANON_VERSION,
  CANON,
  CANON_ALIASES,
  canonGet
};
`;

    if (duplicates.length > 0) {
      console.log(`[build-canon] Found ${duplicates.length} duplicate keys. See manifest for details.`);
      warnings.push(...duplicates);
    }

    // 5. Generate Output Manifest
    console.log('[build-canon] Generating build manifest...');
    // --- [FIX] Assign to the outer-scoped variable ---
    manifestData = {
      version: canonVersion,
      builtAt: new Date().toISOString(),
      totalItems: totalItems,
      categories: categoryCounts,
      warnings: warnings,
      duplicateKeysFound: duplicates.length,
    };
    // --- [END FIX] ---

    // 6. Write Files
    // Create api directory if it doesn't exist
    if (!fs.existsSync(API_DIR)) {
      console.log(`[build-canon] API directory not found. Creating: ${API_DIR}`);
      fs.mkdirSync(API_DIR, { recursive: true });
    }

    const modulePath = path.join(API_DIR, OUTPUT_MODULE_FILE);
    fs.writeFileSync(modulePath, outputContent);
    console.log(`[build-canon] Successfully wrote module to ${modulePath}`);

    const outputManifestPath = path.join(API_DIR, OUTPUT_MANIFEST_FILE);
    fs.writeFileSync(outputManifestPath, JSON.stringify(manifestData, null, 2));
    console.log(
      `[build-canon] Successfully wrote manifest to ${outputManifestPath}`
    );

    console.log('=========================================');
    console.log('[build-canon] SCRIPT EXECUTION SUCCEEDED');
    console.log('=========================================');
  } catch (e) {
    console.error('!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!');
    console.error('[build-canon] SCRIPT EXECUTION FAILED');
    console.error(e); // This will print the error

    // --- [FIX] Write a failure manifest using the outer-scoped variable ---
    warnings.push(`FATAL BUILD ERROR: ${e.message}`);
    // Check if manifestData is still at its initial error state or was populated
    if (manifestData.totalItems === 0) {
        manifestData.warnings = warnings;
    } else {
        // If error happened after parsing, we can still provide some data
        manifestData = {
           ...manifestData,
           warnings: warnings,
           builtAt: new Date().toISOString(),
        };
    }
    
    try {
      const outputManifestPath = path.join(API_DIR, OUTPUT_MANIFEST_FILE);
      // We are *guaranteed* manifestData is initialized now.
      fs.writeFileSync(outputManifestPath, JSON.stringify(manifestData, null, 2));
      console.log('[build-canon] Wrote failure manifest.');
    } catch (writeError) {
      console.error('[build-canon] Could not even write failure manifest.', writeError);
    }
    // --- [END FIX] ---

    console.error('!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!');
    process.exit(1); // Fail the build
  }
}

// Run the script
run();


