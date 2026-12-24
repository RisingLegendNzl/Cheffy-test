"""
scripts/refresh-fsanz.py
========================
Puts the numbers of FSANZ's food composition database in data/fsanz-foods.json (energy, protein, fat, carbohydrate and fibre) and
data/fsanz-nutrients.json (vitamins, minerals and the rest). Which of FSANZ's foods is which of Cheffy's was worked out by hand, and
that part of both files stays as it is: only the numbers and FSANZ's names are written again.

For a new release: download "AFCD Release N - Nutrient profiles.xlsx" from
https://www.foodstandards.gov.au/science-data/food-nutrient-databases/afcd/australian-food-composition-database-download-excel-files
and run this from the top of the project. It needs Python with openpyxl.

    python3 -I scripts/refresh-fsanz.py "AFCD Release 3 - Nutrient profiles.xlsx"
"""

import json
import os
import sys

import openpyxl

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data')
FOODS, NUTRIENTS = (os.path.join(DATA, name) for name in ('fsanz-foods.json', 'fsanz-nutrients.json'))

# What Cheffy calls it: the column in FSANZ's file
MACROS = {
    'kj': 'Energy with dietary fibre, equated (kJ)', 'protein': 'Protein (g)', 'fat': 'Fat, total (g)',
    'carbs': 'Available carbohydrate, without sugar alcohols (g)', 'fibre': 'Total dietary fibre (g)',
}
MICROS = {
    'saturated': 'Total saturated fatty acids, equated (g)', 'sugars': 'Total sugars (g)', 'sodium': 'Sodium (Na) (mg)',
    'vitaminA': 'Vitamin A retinol equivalents (ug)', 'vitaminB1': 'Thiamin (B1) (mg)', 'vitaminB2': 'Riboflavin (B2) (mg)', 'vitaminB3': 'Niacin (B3) (mg)',
    'vitaminB5': 'Pantothenic acid (B5) (mg)', 'vitaminB6': 'Pyridoxine (B6) (mg)', 'vitaminB7': 'Biotin (B7) (ug)', 'folate': 'Total folates (ug)',
    'vitaminB12': 'Cobalamin (B12) (ug)', 'vitaminC': 'Vitamin C (mg)', 'vitaminD': 'Vitamin D3 equivalents (ug)', 'vitaminE': 'Vitamin E (mg)',
    'calcium': 'Calcium (Ca) (mg)', 'copper': 'Copper (Cu) (mg)', 'iodine': 'Iodine (I) (ug)', 'iron': 'Iron (Fe) (mg)', 'magnesium': 'Magnesium (Mg) (mg)',
    'manganese': 'Manganese (Mn) (mg)', 'phosphorus': 'Phosphorus (P) (mg)', 'potassium': 'Potassium (K) (mg)', 'selenium': 'Selenium (Se) (ug)',
    'zinc': 'Zinc (Zn) (mg)', 'omega3': 'Total long chain omega 3 fatty acids, equated (mg)',
}
KEPT = ('raw',)  # what isn't a number of FSANZ's


def read(path):
    """Every food in the file by its key: its name, and its numbers per 100 g."""
    book = openpyxl.load_workbook(path, read_only=True, data_only=True)
    sheet = next(one for one in book.worksheets if 'per 100 g' in one.title)
    rows = sheet.iter_rows(values_only=True)
    head = next(row for row in rows if row[0] == 'Public Food Key')
    columns = [' '.join(str(name).split()) for name in head]
    missing = [name for name in [*MACROS.values(), *MICROS.values()] if name not in columns]
    if missing:
        sys.exit(f'These columns have another name now: {missing}')
    return {row[0].strip(): {**dict(zip(columns, row)), 'Food Name': ' '.join(str(row[3]).split())} for row in rows if row[0]}


def tidy(value):
    """12.0 is 12, and three figures are plenty for an amount in milligrams."""
    value = float(f'{value:.4g}')
    return int(value) if value == int(value) else value


def numbers(row, names):
    """Only what FSANZ has. A nutrient that's left out isn't zero, it's unknown."""
    return {ours: tidy(row[theirs]) for ours, theirs in names.items() if isinstance(row[theirs], (int, float))}


def lines(entries):
    """JSON with one food on a line, so a change can be read."""
    return ',\n'.join(f'    {json.dumps(key, ensure_ascii=False)}: {json.dumps(value, ensure_ascii=False)}' for key, value in entries)


def write(path, data):
    parts = []
    for key, value in data.items():
        if key == 'foods':
            parts.append(f'  "foods": {{\n{lines(value.items())}\n  }}')
        else:
            parts.append(f'  {json.dumps(key)}: {json.dumps(value, ensure_ascii=False)}')
    with open(path, 'w', encoding='utf-8') as file:
        file.write('{\n' + ',\n'.join(parts) + '\n}\n')


def main(path):
    rows = read(path)
    with open(FOODS, encoding='utf-8') as file:
        foods = json.load(file)
    with open(NUTRIENTS, encoding='utf-8') as file:
        nutrients = json.load(file)

    table = {}
    for food in foods['foods'].values():
        row = rows[food['id']]
        table[row['Food Name']] = {**{key: value for key, value in food.items() if key not in MACROS}, **numbers(row, MACROS)}
    foods['foods'] = dict(sorted(table.items(), key=lambda one: one[0].lower()))

    known = nutrients['foods']
    wanted = {food['id'] for food in table.values()} | set(known) | {one if isinstance(one, str) else one[0] for one in nutrients['links'].values()} | set(nutrients['frozen'].values())
    nutrients['foods'] = {key: {'name': rows[key]['Food Name'], **{name: known.get(key, {})[name] for name in KEPT if name in known.get(key, {})}, **numbers(rows[key], MICROS)} for key in sorted(wanted, key=lambda one: rows[one]['Food Name'].lower())}
    write(FOODS, foods)
    write(NUTRIENTS, nutrients)
    print(f"{len(foods['foods'])} foods with their energy, {len(nutrients['foods'])} with vitamins and minerals")


if __name__ == '__main__':
    main(sys.argv[1])
