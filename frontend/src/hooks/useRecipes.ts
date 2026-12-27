import { useState, useEffect, useCallback } from 'react';
import type { Recipe } from '../types/recipe';
import { apiService } from '../services/api';

interface UseRecipesReturn {
  recipes: Recipe[];
  trendingRecipes: Recipe[];
  recentRecipes: Recipe[];
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
  /** Apply a change the server has already accepted, without refetching everything. */
  updateLocal: (id: number, changes: Partial<Recipe>) => void;
  removeLocal: (id: number) => void;
}

export const useRecipes = (): UseRecipesReturn => {
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [trendingRecipes, setTrendingRecipes] = useState<Recipe[]>([]);
  const [recentRecipes, setRecentRecipes] = useState<Recipe[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchRecipes = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      // The list endpoint has no ingredients or steps, so fetch every recipe
      const response = await apiService.getRecipes();
      const allRecipes = await Promise.all(response.recipes.map((recipe) => apiService.getRecipe(recipe.id)));

      // Remove duplicates, newest first
      const sortedRecipes = [...new Map(allRecipes.map((r) => [r.id, r])).values()].sort(
        (a, b) => new Date(b.date_added || 0).getTime() - new Date(a.date_added || 0).getTime(),
      );

      setRecipes(sortedRecipes);
      setRecentRecipes(sortedRecipes.slice(0, 5));
      setTrendingRecipes(await apiService.getTrendingRecipes());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch recipes');
      console.error('Error fetching recipes:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRecipes();
  }, [fetchRecipes]);

  const updateLocal = useCallback((id: number, changes: Partial<Recipe>) => {
    setRecipes((prev) => prev.map((r) => (r.id === id ? { ...r, ...changes } : r)));
  }, []);

  const removeLocal = useCallback((id: number) => {
    setRecipes((prev) => prev.filter((r) => r.id !== id));
  }, []);

  return {
    recipes,
    trendingRecipes,
    recentRecipes,
    loading,
    error,
    refetch: fetchRecipes,
    updateLocal,
    removeLocal,
  };
};
