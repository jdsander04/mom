import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Typography } from '@mui/material';
import RecipeCard from '../common/RecipeCard';
import RecipeDetails from '../common/RecipeAccordion/RecipeDetails';
import type { Nutrition } from '../common/RecipeAccordion/RecipeDetails';
import PageHeader from '../common/PageHeader';
import EmptyState from '../common/EmptyState';
import ErrorState from '../common/ErrorState';
import LoadingState from '../common/LoadingState';
import { useNotify } from '../common/notify';
import { useRecipes } from '../../hooks/useRecipes';
import { apiService } from '../../services/api';
import type { Recipe } from '../../types/recipe';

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

const getCalories = (recipe: Recipe) =>
  Math.round(recipe.nutrients.find((n) => n.macro.toLowerCase().includes('calorie'))?.mass ?? 0);

const getNutrition = (recipe: Recipe) => {
  const nutrition: Nutrition = {};
  recipe.nutrients?.forEach(({ macro, mass }) => {
    if (NUTRIENT_KEYS[macro]) nutrition[NUTRIENT_KEYS[macro]] = mass;
  });
  return nutrition;
};

const HomePage = () => {
  const navigate = useNavigate();
  const notify = useNotify();
  const { trendingRecipes, recentRecipes, loading, error, refetch } = useRecipes();
  const [preview, setPreview] = useState<(Recipe & { warnings?: string[] }) | null>(null);
  const [copying, setCopying] = useState(false);

  const openRecipe = async (recipe: Recipe) => {
    // Anything that is not trending comes from this household's library.
    if (!recipe.is_trending) {
      navigate(`/recipes?recipeId=${recipe.id}`);
      return;
    }
    try {
      setPreview(await apiService.getRecipe(recipe.id));
    } catch (err) {
      console.error('Failed to load recipe details:', err);
      setPreview(recipe);
    }
  };

  const copyRecipe = async () => {
    if (!preview) return;
    setCopying(true);
    try {
      await apiService.copyRecipe(preview.id);
      notify('Added to your library');
      setPreview(null);
      refetch();
    } catch (err) {
      console.error('Failed to copy recipe:', err);
      notify('Could not add the recipe to your library. Please try again.', 'error');
    } finally {
      setCopying(false);
    }
  };

  const sections = [
    { title: 'Recent recipes', recipes: recentRecipes, emptyTitle: 'No recipes yet', empty: 'Recipes you add to your library appear here.' },
    { title: 'Popular recipes', recipes: trendingRecipes, emptyTitle: 'No popular recipes yet', empty: 'This list updates weekly.' },
  ];

  const content = () => {
    if (loading) return <LoadingState label="Loading recipes…" />;
    if (error) return <ErrorState title="Could not load recipes" message={error} onRetry={refetch} />;
    return (
      <Stack spacing={4}>
        {sections.map((section) => (
          <Box component="section" key={section.title}>
            <Typography variant="h2" sx={{ mb: 2 }}>{section.title}</Typography>
            {section.recipes.length === 0 ? (
              <EmptyState title={section.emptyTitle} description={section.empty} />
            ) : (
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2 }}>
                {section.recipes.map((recipe) => (
                  <RecipeCard
                    key={recipe.id}
                    title={recipe.name}
                    subtitle={recipe.description}
                    image={recipe.image_url || ''}
                    calories={getCalories(recipe)}
                    servings={recipe.serves || 1}
                    onClick={() => openRecipe(recipe)}
                    sourceUrl={recipe.source_url}
                  />
                ))}
              </Box>
            )}
          </Box>
        ))}
      </Stack>
    );
  };

  return (
    <>
      <PageHeader title="Home" />
      {content()}

      <Dialog open={!!preview} onClose={() => setPreview(null)} maxWidth="md" fullWidth>
        <DialogTitle>{preview?.name}</DialogTitle>
        <DialogContent>
          {preview && (
            <>
              {!!preview.warnings?.length && (
                <Alert severity="warning" sx={{ mb: 2 }}>{preview.warnings.join('. ')}</Alert>
              )}
              <RecipeDetails
                imageUrl={preview.image_url}
                ingredients={preview.ingredients?.map((i) => i.original_text || `${i.quantity} ${i.unit} ${i.name}`.trim()) ?? []}
                instructions={[...(preview.steps ?? [])].sort((a, b) => a.order - b.order).map((s) => s.description)}
                nutrition={getNutrition(preview)}
              />
            </>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPreview(null)} disabled={copying}>Cancel</Button>
          <Button onClick={copyRecipe} variant="contained" disabled={copying}>
            {copying ? 'Adding…' : 'Add to library'}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};

export default HomePage;
