import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert, Box, Button, ButtonBase, Card, Dialog, DialogContent, DialogTitle, IconButton, Popover, Stack, Tooltip, Typography,
} from '@mui/material';
import { Add, AddShoppingCart, ArrowDropDown, ChevronLeft, ChevronRight, Close, ShoppingCart } from '@mui/icons-material';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import { apiService } from '../../services/api';
import { useLoadOnFocus } from '../../services/shoppingApi';
import type { Recipe, RecipeSummary } from '../../types/recipe';
import RecipeDetails from '../common/RecipeAccordion/RecipeDetails';
import CustomCalendar from '../common/CustomCalendar';
import PageHeader from '../common/PageHeader';
import ErrorState from '../common/ErrorState';
import LoadingState from '../common/LoadingState';
import { useNotify } from '../common/notify';
import AddMealDialog from './planner/AddMealDialog';
import ShopDialog from './planner/ShopDialog';
import { MEALS, dayKey, findRecipe, mealCount, toDayPlan } from './planner/plan';
import type { DayPlan, Meal, MealType, Plans } from './planner/plan';

const columns = { display: 'grid', gridTemplateColumns: { xs: '1fr', md: '96px repeat(4, minmax(0, 1fr))' }, columnGap: 1 };

const MealPlanner = () => {
  const notify = useNotify();
  const [anchor, setAnchor] = useState<Dayjs>(dayjs());
  const [plans, setPlans] = useState<Plans | null>(null);
  const [error, setError] = useState(false);
  const [recipes, setRecipes] = useState<RecipeSummary[] | null>(null);
  const [adding, setAdding] = useState<{ day: Dayjs; meal: MealType } | null>(null);
  const [shopping, setShopping] = useState<{ title: string; days: Dayjs[] } | null>(null);
  const [detail, setDetail] = useState<(Recipe & { warnings?: string[] }) | null>(null);
  const [calendarAnchor, setCalendarAnchor] = useState<HTMLElement | null>(null);

  // Saves run one after another, and a reload never overwrites an edit still being saved.
  const latest = useRef<Plans>({});
  const queue = useRef(Promise.resolve());
  const pending = useRef(0);
  const edits = useRef(0);

  const load = useCallback(async () => {
    const before = edits.current;
    try {
      const [{ data: calendar }, library] = await Promise.all([
        apiService.get<{ meal_plans: ({ date: string } & Partial<DayPlan>)[] }>('/calendar/0/'),
        apiService.getRecipes(),
      ]);
      setRecipes(library.recipes);
      if (pending.current > 0 || edits.current !== before) return;
      latest.current = Object.fromEntries(calendar.meal_plans.map((p) => [p.date, toDayPlan(p)]));
      setPlans(latest.current);
      setError(false);
    } catch (e) {
      console.error('Error loading the meal plan:', e);
      setError(true);
    }
  }, []);

  useLoadOnFocus(load);
  useEffect(() => { latest.current = plans ?? latest.current; }, [plans]);

  const change = (day: Dayjs, meal: MealType, update: (meals: Meal[]) => Meal[]) => {
    const key = dayKey(day);
    const current = latest.current[key] ?? toDayPlan();
    const next = { ...current, [meal]: update(current[meal]) };
    latest.current = { ...latest.current, [key]: next };
    setPlans(latest.current);
    edits.current += 1;
    pending.current += 1;
    let failed = false;
    queue.current = queue.current
      .then(async () => { await apiService.post(`/calendar/0/${key}/`, next); })
      .catch((e) => {
        console.error('Error saving the meal plan:', e);
        failed = true;
        notify('Could not save the meal plan', 'error');
      })
      .finally(() => {
        pending.current -= 1;
        if (failed && pending.current === 0) load();
      });
  };

  const viewRecipe = async (meal: Meal) => {
    const id = findRecipe(recipes ?? [], meal)?.id;
    if (!id) {
      notify('That recipe is no longer in your library', 'info');
      return;
    }
    try {
      setDetail(await apiService.getRecipe(id));
    } catch {
      notify('Could not load the recipe', 'error');
    }
  };

  if (!plans || !recipes) {
    return (
      <>
        <PageHeader title="Meal planner" />
        {error ? <ErrorState message="Could not load your meal plan." onRetry={load} /> : <LoadingState />}
      </>
    );
  }

  const start = anchor.startOf('week');
  const week = Array.from({ length: 7 }, (_, i) => start.add(i, 'day'));
  const planned = mealCount(plans, week);
  const thisWeek = start.isSame(dayjs().startOf('week'), 'day');

  return (
    <>
      <PageHeader
        title="Meal planner"
        subtitle={planned ? `${planned} ${planned === 1 ? 'meal' : 'meals'} planned this week` : 'Nothing planned this week yet'}
        actions={(
          <Button
            variant="contained"
            startIcon={<ShoppingCart />}
            disabled={planned === 0}
            onClick={() => setShopping({ title: 'Shop for the week', days: week })}
          >
            Shop for this week
          </Button>
        )}
      />
      {error && <ErrorState title="Couldn't refresh" message="Showing what was loaded before." onRetry={load} />}

      <Stack direction="row" alignItems="center" spacing={0.5} sx={{ mb: 2 }}>
        <IconButton aria-label="Previous week" onClick={() => setAnchor(anchor.subtract(1, 'week'))}><ChevronLeft /></IconButton>
        <Button color="inherit" endIcon={<ArrowDropDown />} onClick={(e) => setCalendarAnchor(e.currentTarget)} sx={{ minWidth: 180 }}>
          {start.format('MMM D')} – {week[6].format('MMM D')}
        </Button>
        <IconButton aria-label="Next week" onClick={() => setAnchor(anchor.add(1, 'week'))}><ChevronRight /></IconButton>
        {!thisWeek && <Button onClick={() => setAnchor(dayjs())}>Today</Button>}
      </Stack>

      <Box sx={{ ...columns, display: { xs: 'none', md: 'grid' }, px: 1.5, mb: 0.5 }}>
        <span />
        {MEALS.map((m) => <Typography key={m.key} variant="subtitle2" color="text.secondary">{m.title}</Typography>)}
      </Box>

      <Stack spacing={1}>
        {week.map((day) => {
          const label = day.format('dddd, MMM D');
          const isToday = day.isSame(dayjs(), 'day');
          return (
            <Card key={dayKey(day)} component="section" aria-label={label} sx={{ p: 1.5, borderColor: isToday ? 'primary.main' : 'divider' }}>
              <Box sx={columns}>
                <Box sx={{ display: 'flex', flexDirection: { xs: 'row', md: 'column' }, alignItems: { xs: 'center', md: 'flex-start' }, gap: { xs: 1, md: 0 } }}>
                  <Typography variant="h3" component="h2" color={isToday ? 'primary' : 'text.primary'}>{day.format('ddd')}</Typography>
                  <Typography variant="body2" color="text.secondary">{isToday ? 'Today' : day.format('MMM D')}</Typography>
                  {mealCount(plans, [day]) > 0 && (
                    <Tooltip title="Shop for this day">
                      <IconButton size="small" aria-label={`Shop for ${label}`} sx={{ ml: { xs: 'auto', md: -0.5 } }}
                        onClick={() => setShopping({ title: `Shop for ${label}`, days: [day] })}>
                        <AddShoppingCart fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  )}
                </Box>
                {MEALS.map(({ key, title }) => (
                  <Box key={key} sx={{ display: 'flex', flexDirection: { xs: 'row', md: 'column' }, alignItems: { xs: 'center', md: 'stretch' }, gap: 0.5, minWidth: 0 }}>
                    <Typography variant="body2" color="text.secondary" sx={{ display: { md: 'none' }, width: 76, flexShrink: 0 }}>{title}</Typography>
                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, flex: { xs: 1, md: 'none' }, minWidth: 0 }}>
                      {plans[dayKey(day)]?.[key].map((meal, index) => {
                        const image = findRecipe(recipes, meal)?.image_url;
                        return (
                          <Box key={`${meal.id}-${index}`} sx={{ display: 'flex', alignItems: 'center', bgcolor: 'action.hover', borderRadius: 1 }}>
                            <ButtonBase onClick={() => viewRecipe(meal)} sx={{ flex: 1, minWidth: 0, justifyContent: 'flex-start', gap: 1, p: 0.5, borderRadius: 1, textAlign: 'left', font: 'inherit' }}>
                              {image && <Box component="img" src={image} alt="" sx={{ width: 28, height: 28, borderRadius: 0.5, objectFit: 'cover', flexShrink: 0 }} />}
                              <Typography variant="body2" title={meal.name} sx={{ overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                                {meal.name}
                              </Typography>
                            </ButtonBase>
                            <IconButton size="small" aria-label={`Remove ${meal.name} from ${label} ${title.toLowerCase()}`}
                              onClick={() => change(day, key, (list) => list.filter((_, i) => i !== index))}>
                              <Close sx={{ fontSize: 16 }} />
                            </IconButton>
                          </Box>
                        );
                      })}
                    </Box>
                    <IconButton size="small" aria-label={`Add ${title.toLowerCase()} on ${label}`} onClick={() => setAdding({ day, meal: key })}
                      sx={{ alignSelf: { md: 'flex-start' }, color: 'text.disabled', '&:hover': { color: 'primary.main' } }}>
                      <Add fontSize="small" />
                    </IconButton>
                  </Box>
                ))}
              </Box>
            </Card>
          );
        })}
      </Stack>

      <Popover
        open={!!calendarAnchor}
        anchorEl={calendarAnchor}
        onClose={() => setCalendarAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
      >
        <CustomCalendar value={anchor} onChange={(day) => { setAnchor(day); setCalendarAnchor(null); }} />
      </Popover>

      {adding && (
        <AddMealDialog
          title={`${MEALS.find((m) => m.key === adding.meal)?.title} on ${adding.day.format('dddd, MMM D')}`}
          recipes={recipes}
          onClose={() => setAdding(null)}
          onPick={(recipe) => {
            change(adding.day, adding.meal, (list) => [...list, { id: recipe.id, name: recipe.name }]);
            setAdding(null);
          }}
        />
      )}

      {shopping && <ShopDialog {...shopping} plans={plans} recipes={recipes} onClose={() => setShopping(null)} />}

      <Dialog open={!!detail} onClose={() => setDetail(null)} maxWidth="md" fullWidth>
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2 }}>
          {detail?.name}
          <IconButton aria-label="Close" onClick={() => setDetail(null)}><Close /></IconButton>
        </DialogTitle>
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
    </>
  );
};

export default MealPlanner;
