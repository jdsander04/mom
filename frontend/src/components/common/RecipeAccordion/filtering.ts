import type { Recipe } from '../../../types/recipe';
import { notMadeLately } from './recipeUtils';

export type SortKey = 'newest' | 'oldest' | 'most_made' | 'longest_ago' | 'name';

export const SORT_OPTIONS: Array<[SortKey, string]> = [
  ['newest', 'Newest first'],
  ['oldest', 'Oldest first'],
  ['most_made', 'Most made'],
  ['longest_ago', 'Made longest ago'],
  ['name', 'Name A–Z'],
];

export interface Filters {
  query: string;
  sort: SortKey;
  favorites: boolean;
  stale: boolean;
  tags: string[];
}

export const NO_FILTERS: Filters = { query: '', sort: 'newest', favorites: false, stale: false, tags: [] };

const time = (value?: string | null) => (value ? new Date(value).getTime() : 0);

const COMPARE: Record<SortKey, (a: Recipe, b: Recipe) => number> = {
  newest: (a, b) => time(b.date_added) - time(a.date_added),
  oldest: (a, b) => time(a.date_added) - time(b.date_added),
  most_made: (a, b) => (b.times_made || 0) - (a.times_made || 0),
  longest_ago: (a, b) => time(a.last_made_at) - time(b.last_made_at),
  name: (a, b) => a.name.localeCompare(b.name),
};

/** Applies the chips and sort. Selected tags must all be present. */
export const filterRecipes = (recipes: Recipe[], { favorites, stale, tags, sort }: Filters): Recipe[] =>
  recipes
    .filter((r) => (!favorites || r.favorite) && (!stale || notMadeLately(r)) && tags.every((t) => r.tags?.includes(t)))
    .sort(COMPARE[sort]);
