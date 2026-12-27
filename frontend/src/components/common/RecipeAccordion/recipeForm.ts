import type { Recipe } from '../../../types/recipe';

export interface IngredientRow {
  key: string;
  name: string;
  quantity: number | '';
  unit: string;
  customUnit: boolean;
  original?: Recipe['ingredients'][number];
}

export interface StepRow {
  key: string;
  text: string;
}

export interface RecipeFormValue {
  name: string;
  serves: number | '';
  ingredients: IngredientRow[];
  steps: StepRow[];
  tags: string[];
}

export const commonUnits = [
  'cup', 'cups', 'tablespoon', 'tablespoons', 'tbsp', 'teaspoon', 'teaspoons', 'tsp',
  'ounce', 'ounces', 'oz', 'pound', 'pounds', 'lb', 'gram', 'grams', 'g', 'kilogram', 'kilograms', 'kg',
  'milliliter', 'milliliters', 'ml', 'liter', 'liters', 'l', 'fluid ounce', 'fluid ounces', 'fl oz',
  'piece', 'pieces', 'pcs', 'clove', 'cloves', 'slice', 'slices', 'can', 'cans', 'package', 'packages',
  'pinch', 'dash', 'to taste', 'as needed',
];

let nextKey = 0;
const newKey = () => `row-${nextKey++}`;

export const newIngredient = (): IngredientRow => ({ key: newKey(), name: '', quantity: '', unit: '', customUnit: false });
export const newStep = (text = ''): StepRow => ({ key: newKey(), text });

export const toFormValue = (recipe?: Recipe): RecipeFormValue => {
  const ingredients = (recipe?.ingredients || []).map((original) => ({
    key: newKey(),
    name: original.name,
    quantity: original.quantity || ('' as const),
    unit: original.unit || '',
    customUnit: !!original.unit && !commonUnits.includes(original.unit),
    original,
  }));
  const steps = [...(recipe?.steps || [])].sort((a, b) => a.order - b.order).map((s) => newStep(s.description));
  return {
    name: recipe?.name || '',
    serves: recipe?.serves || '',
    ingredients: ingredients.length ? ingredients : [newIngredient()],
    steps: steps.length ? steps : [newStep()],
    tags: recipe?.tags || [],
  };
};

/** The request body shared by create and update. */
export const toPayload = (value: RecipeFormValue) => ({
  name: value.name.trim(),
  serves: typeof value.serves === 'number' && value.serves > 0 ? value.serves : undefined,
  tags: value.tags,
  ingredients: value.ingredients
    .filter((i) => i.name.trim())
    .map((i) => {
      const quantity = i.quantity === '' ? 0 : Number(i.quantity);
      const name = i.name.trim();
      const unit = i.unit.trim();
      // Keep wording such as "(softened)" for lines the user did not touch
      const unchanged = i.original && i.original.name === i.name && i.original.unit === i.unit && (i.original.quantity || 0) === quantity;
      const original_text = (unchanged && i.original?.original_text) || `${i.quantity} ${unit} ${name}`.replace(/\s+/g, ' ').trim();
      return { name, quantity, unit, original_text };
    }),
  steps: value.steps.filter((s) => s.text.trim()).map((s, index) => ({ order: index + 1, description: s.text })),
});
