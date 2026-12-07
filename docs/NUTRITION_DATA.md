# Nutrition data & methodology

## Catalog
- 378 foods, 170 meal templates and 80 exercises in `packages/catalog`.
- Coverage by zone: pan-Indian 220, North 94, South 64, West 64, East 30, global 53, Central 13, Northeast 11. **Northeast and Central India are thin; expanding them is a priority.**
- 212 Jain-suitable foods, 73 vrat (fasting) foods, 238 with Hindi names.

## Values
Values are per 100 g / 100 ml **cooked, as eaten**, or per piece (with grams per piece). They represent typical home-style preparation with moderate oil, drawn from IFCT 2017 (NIN-ICMR), USDA FoodData Central and standard recipe calculations. Restaurant versions often have 20–50% more fat.

They are **estimates**. Recipes vary a lot between households and regions.

## Automated data-quality checks (run in CI)
- Energy must match macros within ±20% (or ±15 kcal), counting fibre at 2 kcal/g.
- Macro sums are physically possible, and fibre ≤ total carbs.
- Diet class agrees with allergens/tags (e.g. vegan foods can't contain dairy or honey; egg foods must declare egg).
- Jain foods contain no onion/garlic/root vegetables; vrat foods are vegetarian.
- Every template references existing foods. Every diet type has ≥3 templates per meal slot, and every slot has vrat templates.

## Before public launch (recommended)
1. Have a **registered dietitian** review values and portion defaults, especially regional dishes and fasting rules, which vary by community.
2. Have a native Hindi editor review translations.
3. Expand Northeast (Manipuri, Mizo, Khasi, Tripuri), Kashmiri, Bihari, Odia, Goan and Konkani coverage, and add more Indian languages (Tamil, Telugu, Bengali, Marathi, Gujarati, Kannada, Malayalam). The dictionary and `nameHi` structure are ready for this.
