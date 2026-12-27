import { useCallback, useEffect, useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle,
  FormControlLabel, IconButton, Link, List, ListItem, Menu, MenuItem, Stack, Typography,
} from '@mui/material';
import { Add, Close, ShoppingCart } from '@mui/icons-material';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import { useAuth } from '../../contexts/AuthContext';
import { useCartContext } from '../../contexts/CartContext';
import { apiService } from '../../services/api';
import type { Recipe } from '../../types/recipe';
import type { APIError } from '../../utils/errorHandler';
import RecipeDetails from '../common/RecipeAccordion/RecipeDetails';
import CustomCalendar from '../common/CustomCalendar';
import RecipeCard from '../common/RecipeCard';
import PageHeader from '../common/PageHeader';
import EmptyState from '../common/EmptyState';
import ErrorState from '../common/ErrorState';
import LoadingState from '../common/LoadingState';
import { useNotify } from '../common/notify';

const MEALS = [
  { key: 'breakfast', title: 'Breakfast' },
  { key: 'lunch', title: 'Lunch' },
  { key: 'dinner', title: 'Dinner' },
  { key: 'snacks', title: 'Snacks' },
] as const;

type MealType = (typeof MEALS)[number]['key'];
interface Meal { id: number; name: string }
type MealPlan = { date: string } & Record<MealType, Meal[]>;

/** Older entries are plain recipe names rather than {id, name}. */
function toPlan(date: string, data: Partial<Record<MealType, (Meal | string)[]>> = {}): MealPlan {
  const meals = (list: (Meal | string)[] = []) => list.map((m) => (typeof m === 'string' ? { id: 0, name: m } : m));
  return {
    date,
    breakfast: meals(data.breakfast),
    lunch: meals(data.lunch),
    dinner: meals(data.dinner),
    snacks: meals(data.snacks),
  };
}

const CloseableTitle = ({ title, onClose }: { title?: string; onClose: () => void }) => (
  <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2 }}>
    {title}
    <IconButton aria-label="Close" onClick={onClose}><Close /></IconButton>
  </DialogTitle>
);

const MealPlanner = () => {
  const { token } = useAuth();
  const { refreshCart } = useCartContext();
  const notify = useNotify();
  const [selectedDate, setSelectedDate] = useState<Dayjs>(dayjs());
  const [mealPlan, setMealPlan] = useState<MealPlan | null>(null);
  const [planError, setPlanError] = useState(false);
  const [recipes, setRecipes] = useState<Recipe[] | null>(null);
  const [addingTo, setAddingTo] = useState<MealType | null>(null);
  const [detail, setDetail] = useState<(Recipe & { warnings?: string[] }) | null>(null);
  const [cartMenuAnchor, setCartMenuAnchor] = useState<HTMLElement | null>(null);
  const [selectedDates, setSelectedDates] = useState<string[]>([]);
  const [dateSelectionOpen, setDateSelectionOpen] = useState(false);

  const date = selectedDate.format('YYYY-MM-DD');
  const authHeaders = useCallback(
    () => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }),
    [token],
  );

  const loadPlan = useCallback(async (day: string, isStale: () => boolean = () => false) => {
    setMealPlan(null);
    setPlanError(false);
    try {
      const response = await fetch(`/api/calendar/1/${day}/`, { headers: authHeaders() });
      if (!response.ok && response.status !== 404) throw new Error(`HTTP ${response.status}`);
      const data = response.ok ? await response.json() : undefined;
      if (!isStale()) setMealPlan(toPlan(day, data));
    } catch (error) {
      console.error('Error loading meal plan:', error);
      // No empty fallback: saving over it would erase the real plan.
      if (!isStale()) setPlanError(true);
    }
  }, [authHeaders]);

  useEffect(() => {
    let stale = false;
    loadPlan(date, () => stale);
    return () => { stale = true; };
  }, [date, loadPlan]);

  useEffect(() => {
    const load = async () => {
      const { recipes: summaries } = await apiService.getRecipes();
      setRecipes(await Promise.all(summaries.map((r) => apiService.getRecipe(r.id))));
    };
    load().catch((error) => {
      console.error('Error loading recipes:', error);
      setRecipes([]);
      notify('Could not load your recipes', 'error');
    });
  }, [token, notify]);

  const savePlan = async (plan: MealPlan) => {
    const { date: day, ...meals } = plan;
    try {
      const response = await fetch(`/api/calendar/1/${day}/`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(meals),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const saved = toPlan(day, await response.json());
      // Ignore the reply if another day has been selected meanwhile.
      setMealPlan((current) => (current?.date === day ? saved : current));
    } catch (error) {
      console.error('Error saving meal plan:', error);
      notify('Could not save the meal plan', 'error');
    }
  };

  const addRecipe = (recipe: Recipe) => {
    if (!mealPlan || !addingTo) return;
    savePlan({ ...mealPlan, [addingTo]: [...mealPlan[addingTo], { id: recipe.id, name: recipe.name }] });
    setAddingTo(null);
  };

  const removeMeal = (meal: MealType, index: number) => {
    if (!mealPlan) return;
    savePlan({ ...mealPlan, [meal]: mealPlan[meal].filter((_, i) => i !== index) });
  };

  const viewRecipe = async (meal: Meal) => {
    const id = meal.id || recipes?.find((r) => r.name === meal.name)?.id;
    if (!id) {
      notify('That recipe is no longer in your library', 'info');
      return;
    }
    try {
      setDetail(await apiService.getRecipe(id));
    } catch (error) {
      const gone = (error as APIError).status === 404;
      notify(gone ? 'That recipe is no longer in your library' : 'Could not load the recipe', 'error');
    }
  };

  const addToCart = async (path: string, body: object) => {
    setCartMenuAnchor(null);
    try {
      const response = await fetch(path, { method: 'POST', headers: authHeaders(), body: JSON.stringify(body) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      const count = data.recipes.length;
      notify(`Added ${count} ${count === 1 ? 'recipe' : 'recipes'} to cart`);
      await refreshCart();
      return true;
    } catch (error) {
      console.error('Error adding to cart:', error);
      notify('Could not add to cart', 'error');
      return false;
    }
  };

  const addSelectedDates = async () => {
    if (await addToCart('/api/cart/meal-plans/', { dates: selectedDates })) {
      setSelectedDates([]);
      setDateSelectionOpen(false);
    }
  };

  const toggleDate = (value: string) =>
    setSelectedDates((prev) => (prev.includes(value) ? prev.filter((d) => d !== value) : [...prev, value]));

  // A week either side of today.
  const dateOptions = Array.from({ length: 15 }, (_, i) => dayjs().add(i - 7, 'day'));

  return (
    <>
      <PageHeader
        title="Meal planner"
        subtitle={selectedDate.format('dddd, MMMM D, YYYY')}
        actions={(
          <Button variant="contained" startIcon={<ShoppingCart />} onClick={(e) => setCartMenuAnchor(e.currentTarget)}>
            Add to cart
          </Button>
        )}
      />

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '340px 1fr' }, gap: 2, alignItems: 'start' }}>
        <Card>
          <CustomCalendar value={selectedDate} onChange={setSelectedDate} />
        </Card>

        {planError ? (
          <ErrorState message="Could not load this day’s meals." onRetry={() => loadPlan(date)} />
        ) : !mealPlan ? (
          <LoadingState />
        ) : (
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
            {MEALS.map(({ key, title }) => (
              <Card key={key}>
                <CardContent>
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Typography variant="h3" component="h2">{title}</Typography>
                    <IconButton color="primary" aria-label={`Add ${title.toLowerCase()} recipe`} onClick={() => setAddingTo(key)}>
                      <Add />
                    </IconButton>
                  </Stack>
                  {mealPlan[key].length === 0 ? (
                    <Typography variant="body2" color="text.secondary">Nothing planned</Typography>
                  ) : (
                    <List dense disablePadding>
                      {mealPlan[key].map((meal, index) => (
                        <ListItem
                          key={`${meal.id}-${index}`}
                          disableGutters
                          divider={index < mealPlan[key].length - 1}
                          secondaryAction={(
                            <IconButton edge="end" size="small" aria-label={`Remove ${meal.name}`} onClick={() => removeMeal(key, index)}>
                              <Close fontSize="small" />
                            </IconButton>
                          )}
                        >
                          <Link component="button" variant="body2" underline="hover" color="text.primary" textAlign="left" onClick={() => viewRecipe(meal)}>
                            {meal.name}
                          </Link>
                        </ListItem>
                      ))}
                    </List>
                  )}
                </CardContent>
              </Card>
            ))}
          </Box>
        )}
      </Box>

      <Dialog open={!!addingTo} onClose={() => setAddingTo(null)} maxWidth="sm" fullWidth>
        <CloseableTitle title={`Add to ${addingTo ?? ''}`} onClose={() => setAddingTo(null)} />
        <DialogContent>
          {!recipes ? (
            <LoadingState label="Loading recipes…" />
          ) : recipes.length === 0 ? (
            <EmptyState title="No recipes yet" description="Add recipes to your library first." />
          ) : (
            <Stack spacing={1.5}>
              {recipes.map((recipe) => (
                <RecipeCard
                  key={recipe.id}
                  title={recipe.name}
                  image={recipe.image_url || ''}
                  calories={Math.round(recipe.nutrients?.find((n) => n.macro === 'calories')?.mass ?? 0)}
                  servings={recipe.serves || 1}
                  onClick={() => addRecipe(recipe)}
                />
              ))}
            </Stack>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!detail} onClose={() => setDetail(null)} maxWidth="md" fullWidth>
        <CloseableTitle title={detail?.name} onClose={() => setDetail(null)} />
        <DialogContent>
          {detail && (
            <>
              {!!detail.warnings?.length && <Alert severity="warning" sx={{ mb: 2 }}>{detail.warnings.join('. ')}</Alert>}
              <RecipeDetails
                imageUrl={detail.image_url}
                ingredients={detail.ingredients.map((i) => i.original_text || `${i.quantity} ${i.unit} ${i.name}`.trim())}
                instructions={[...detail.steps].sort((a, b) => a.order - b.order).map((s) => s.description)}
              />
            </>
          )}
        </DialogContent>
      </Dialog>

      <Menu anchorEl={cartMenuAnchor} open={!!cartMenuAnchor} onClose={() => setCartMenuAnchor(null)}>
        <MenuItem onClick={() => addToCart('/api/cart/meal-plans/', { dates: [date] })}>This day</MenuItem>
        <MenuItem
          onClick={() => addToCart('/api/cart/week/', {
            start_date: selectedDate.startOf('week').format('YYYY-MM-DD'),
            end_date: selectedDate.endOf('week').format('YYYY-MM-DD'),
          })}
        >
          This week
        </MenuItem>
        <MenuItem onClick={() => { setCartMenuAnchor(null); setDateSelectionOpen(true); }}>Choose days…</MenuItem>
      </Menu>

      <Dialog open={dateSelectionOpen} onClose={() => setDateSelectionOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Choose days to add to cart</DialogTitle>
        <DialogContent>
          <Stack>
            {dateOptions.map((day) => {
              const value = day.format('YYYY-MM-DD');
              return (
                <FormControlLabel
                  key={value}
                  control={<Checkbox checked={selectedDates.includes(value)} onChange={() => toggleDate(value)} />}
                  label={day.format('ddd, MMM D')}
                />
              );
            })}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDateSelectionOpen(false)}>Cancel</Button>
          <Button onClick={addSelectedDates} variant="contained" disabled={selectedDates.length === 0}>
            Add {selectedDates.length} {selectedDates.length === 1 ? 'day' : 'days'}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};

export default MealPlanner;
