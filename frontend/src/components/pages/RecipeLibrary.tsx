import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button, Typography } from '@mui/material';
import { Add } from '@mui/icons-material';
import VerticalContainer from '../common/VerticalContainer/VerticalContainer';
import RecipeGrid from '../common/VerticalContainer/RecipeGrid';
import AddRecipeDialog from '../common/RecipeAccordion/AddRecipeDialog';
import RecipeAccordion from '../common/RecipeAccordion/RecipeAccordion';
import RecipeFilters from '../common/RecipeAccordion/RecipeFilters';
import RecipeFormDialog from '../common/RecipeAccordion/RecipeFormDialog';
import { filterRecipes, NO_FILTERS } from '../common/RecipeAccordion/filtering';
import PageHeader from '../common/PageHeader';
import EmptyState from '../common/EmptyState';
import LoadingState from '../common/LoadingState';
import ErrorState from '../common/ErrorState';
import { useNotify } from '../common/notify';
import { useAuth } from '../../contexts/AuthContext';
import { useRecipes } from '../../hooks/useRecipes';
import { apiService } from '../../services/api';
import type { Recipe } from '../../types/recipe';

const RecipeLibrary = () => {
  const [searchParams] = useSearchParams();
  const targetRecipeId = Number(searchParams.get('recipeId')) || null;
  const { token } = useAuth();
  const { recipes, loading, error, refetch, updateLocal, removeLocal } = useRecipes();
  const notify = useNotify();
  const [filters, setFilters] = useState(NO_FILTERS);
  const [view, setView] = useState<'expanded' | 'list'>('expanded');
  const [addOpen, setAddOpen] = useState(false);
  // null = closed; {} = new recipe
  const [form, setForm] = useState<{ recipe?: Recipe } | null>(null);
  const [search, setSearch] = useState<{ query: string; ids: number[] } | null>(null);

  const query = filters.query.trim();
  const searchActive = query.length >= 3;

  useEffect(() => {
    if (!searchActive) return;
    let cancelled = false;
    const timeout = setTimeout(async () => {
      try {
        const results = await apiService.searchRecipes(query);
        if (!cancelled) setSearch({ query, ids: results.map((r) => r.id) });
      } catch (err) {
        console.error('Search failed:', err);
        if (cancelled) return;
        notify('Search failed', 'error');
        setSearch({ query, ids: [] });
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [query, searchActive, notify]);

  const searching = searchActive && search?.query !== query;
  const visible = useMemo(() => {
    // While a new search is in flight, keep showing the previous results
    const matches = searchActive && search ? recipes.filter((r) => search.ids.includes(r.id)) : recipes;
    return filterRecipes(matches, filters);
  }, [recipes, filters, search, searchActive]);
  const allTags = useMemo(() => [...new Set(recipes.flatMap((r) => r.tags || []))].sort(), [recipes]);

  const editRecipe = async (id: number) => {
    try {
      setForm({ recipe: await apiService.getRecipe(id) });
    } catch (err) {
      console.error('Failed to load recipe for editing:', err);
      notify('Could not load that recipe', 'error');
    }
  };

  if (!token) return <EmptyState title="Please log in to view recipes." />;
  const addButton = (
    <Button variant="contained" startIcon={<Add />} onClick={() => setAddOpen(true)}>Add recipe</Button>
  );

  const Container = view === 'expanded' ? RecipeGrid : VerticalContainer;

  const renderRecipes = () => {
    // Only on first load: a refetch must not collapse open recipes
    if (loading && recipes.length === 0) return <LoadingState label="Loading recipes…" />;
    if (error && recipes.length === 0) return <ErrorState title="Could not load recipes" message={error} onRetry={refetch} />;
    if (recipes.length === 0) {
      return <EmptyState title="No recipes yet" description="Add one from a link, a photo, or type it in." action={addButton} />;
    }
    return (
      <>
        <RecipeFilters filters={filters} onChange={setFilters} allTags={allTags} view={view} onViewChange={setView} />
        {searching && <Typography role="status" variant="body2" color="text.secondary" sx={{ mb: 1 }}>Searching…</Typography>}
        {visible.length === 0 && !searching ? (
          <EmptyState
            title="No recipes match"
            description="Try another search or remove a filter."
            action={<Button onClick={() => setFilters({ ...NO_FILTERS, sort: filters.sort })}>Clear filters</Button>}
          />
        ) : (
          <Container>
            {visible.map((recipe) => (
              <RecipeAccordion
                key={recipe.id}
                recipe={recipe}
                variant={view}
                initialOpen={targetRecipeId === recipe.id}
                onUpdate={updateLocal}
                onDeleted={removeLocal}
                onEdit={editRecipe}
              />
            ))}
          </Container>
        )}
      </>
    );
  };

  return (
    <>
      <PageHeader
        title="Recipes"
        subtitle={recipes.length ? `${visible.length} of ${recipes.length} shown` : undefined}
        actions={addButton}
      />

      {/* The dialogs stay outside, so loading states never unmount them mid-poll */}
      {renderRecipes()}

      <AddRecipeDialog open={addOpen} onClose={() => setAddOpen(false)} onCustom={() => setForm({})} onAdded={refetch} />
      {form && (
        <RecipeFormDialog recipe={form.recipe} tagOptions={allTags} onClose={() => setForm(null)} onSaved={refetch} />
      )}
    </>
  );
};

export default RecipeLibrary;
