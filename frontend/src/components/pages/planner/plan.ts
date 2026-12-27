import type { Dayjs } from 'dayjs';
import type { RecipeSummary } from '../../../types/recipe';

export const MEALS = [
  { key: 'breakfast', title: 'Breakfast' },
  { key: 'lunch', title: 'Lunch' },
  { key: 'dinner', title: 'Dinner' },
  { key: 'snacks', title: 'Snacks' },
] as const;

export type MealType = (typeof MEALS)[number]['key'];
export interface Meal { id: number; name: string }
export type DayPlan = Record<MealType, Meal[]>;
export type Plans = Record<string, DayPlan>;

export const dayKey = (day: Dayjs) => day.format('YYYY-MM-DD');

/** Older entries are plain recipe names rather than {id, name}. */
export function toDayPlan(data: Partial<Record<MealType, (Meal | string)[]>> = {}): DayPlan {
  const meals = (list: (Meal | string)[] = []) => list.map((m) => (typeof m === 'string' ? { id: 0, name: m } : m));
  return { breakfast: meals(data.breakfast), lunch: meals(data.lunch), dinner: meals(data.dinner), snacks: meals(data.snacks) };
}

export const findRecipe = (recipes: RecipeSummary[], meal: Meal) =>
  recipes.find((r) => (meal.id ? r.id === meal.id : r.name === meal.name));

export const mealCount = (plans: Plans, days: Dayjs[]) =>
  days.reduce((total, day) => total + MEALS.reduce((n, { key }) => n + (plans[dayKey(day)]?.[key].length ?? 0), 0), 0);

/** The recipes planned on `days`, each with the meals it appears in. */
export function plannedRecipes(plans: Plans, days: Dayjs[], recipes: RecipeSummary[]) {
  const found = new Map<number, { recipe: RecipeSummary; uses: string[] }>();
  let missing = 0;
  days.forEach((day) => MEALS.forEach(({ key, title }) => plans[dayKey(day)]?.[key].forEach((meal) => {
    const recipe = findRecipe(recipes, meal);
    if (!recipe) {
      missing += 1;
      return;
    }
    const row = found.get(recipe.id) ?? { recipe, uses: [] };
    row.uses.push(`${day.format('ddd')} ${title.toLowerCase()}`);
    found.set(recipe.id, row);
  })));
  return { rows: [...found.values()], missing };
}
