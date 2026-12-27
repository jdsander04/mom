import type { Recipe } from '../../../types/recipe';
import type { Nutrition } from './RecipeDetails';

export const getCalories = (recipe: Recipe): number =>
  Math.round(recipe.nutrients?.find((n) => n.macro === 'calories')?.mass || 0);

const NUTRIENT_KEYS: Record<string, keyof Nutrition> = {
  calories: 'calories',
  fatContent: 'fat',
  saturatedFatContent: 'saturatedFat',
  unsaturatedFatContent: 'unsaturatedFat',
  cholesterolContent: 'cholesterol',
  sodiumContent: 'sodium',
  carbohydrateContent: 'carbs',
  fiberContent: 'fiber',
  sugarContent: 'sugar',
  proteinContent: 'protein',
};

export const getNutrition = (recipe: Recipe): Nutrition => {
  const nutrition: Nutrition = {};
  recipe.nutrients?.forEach(({ macro, mass }) => {
    const key = NUTRIENT_KEYS[macro];
    if (key) nutrition[key] = mass;
  });
  return nutrition;
};

export const formatIngredients = (recipe: Recipe): string[] =>
  recipe.ingredients?.map((i) => i.original_text || `${i.quantity} ${i.unit} ${i.name}`.trim()) || [];

export const formatSteps = (recipe: Recipe): string[] =>
  [...(recipe.steps || [])].sort((a, b) => a.order - b.order).map((s) => s.description);

export const isWebUrl = (value?: string): value is string => !!value && /^https?:\/\//i.test(value);

export const openSource = (url?: string) => {
  if (isWebUrl(url)) window.open(url, '_blank', 'noopener,noreferrer');
};

export const NOT_MADE_DAYS = 30;

export const notMadeLately = (recipe: Recipe): boolean =>
  !recipe.last_made_at || Date.now() - new Date(recipe.last_made_at).getTime() > NOT_MADE_DAYS * 86_400_000;

export const lastMadeLabel = (recipe: Recipe): string =>
  recipe.last_made_at ? `Last made ${new Date(recipe.last_made_at).toLocaleDateString()}` : '';

// Recipe text comes from scraped pages and is written into a same-origin window: escape it.
const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Returns false if the browser blocked the print window. */
export const printRecipe = (recipe: Recipe): boolean => {
  const printWindow = window.open('', '', 'width=800,height=600');
  if (!printWindow) return false;

  const title = escapeHtml(recipe.name);
  const calories = getCalories(recipe);
  const list = (items: string[]) => items.map((item) => `<li>${escapeHtml(item)}</li>`).join('');
  const warnings = recipe.warnings?.length ? `<p><strong>${escapeHtml(recipe.warnings.join('; '))}</strong></p>` : '';

  printWindow.document.write(`<!DOCTYPE html>
    <html>
      <head>
        <title>${title}</title>
        <style>
          body { font-family: Arial, sans-serif; padding: 20px; }
          img { max-width: 300px; height: auto; }
          h2 { font-size: 18px; }
          li { margin: 8px 0; line-height: 1.5; }
        </style>
      </head>
      <body>
        <h1>${title}</h1>
        <p><strong>Serves:</strong> ${recipe.serves || 1} | <strong>Calories:</strong> ${calories > 0 ? `${calories} cal per serving` : 'N/A'}</p>
        ${warnings}
        ${recipe.image_url ? `<img src="${escapeHtml(recipe.image_url)}" alt="${title}" />` : ''}
        <h2>Ingredients</h2>
        <ul>${list(formatIngredients(recipe))}</ul>
        <h2>Directions</h2>
        <ol>${list(formatSteps(recipe))}</ol>
      </body>
    </html>`);
  printWindow.document.close();
  printWindow.focus();
  setTimeout(() => {
    printWindow.print();
    printWindow.close();
  }, 250);
  return true;
};
