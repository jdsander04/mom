import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  Box, Button, ButtonBase, Card, Chip, Collapse, Dialog, DialogActions, DialogContent, DialogContentText,
  DialogTitle, GlobalStyles, IconButton, Menu, MenuItem, Tooltip, Typography,
} from '@mui/material';
import {
  AddShoppingCart, Check, ExpandMore, Favorite, FavoriteBorder, MoreVert, OutdoorGrill, RemoveShoppingCart,
  Restaurant, WarningAmber,
} from '@mui/icons-material';
import { useCartContext } from '../../../contexts/CartContext';
import { apiService } from '../../../services/api';
import type { Recipe } from '../../../types/recipe';
import { useNotify } from '../notify';
import CookingMode from './CookingMode';
import RecipeDetails from './RecipeDetails';
import RecipeWarnings from './RecipeWarnings';
import { formatIngredients, formatSteps, getCalories, getNutrition, isWebUrl, lastMadeLabel, openSource, printRecipe } from './recipeUtils';

interface RecipeAccordionProps {
  recipe: Recipe;
  variant?: 'expanded' | 'list';
  initialOpen?: boolean;
  onUpdate: (id: number, changes: Partial<Recipe>) => void;
  onDeleted: (id: number) => void;
  onEdit: (id: number) => void;
}

// Snapshots are cropped from the top rather than stretched as a card changes shape.
const transitionStyles = {
  '::view-transition-group(*)': { animationDuration: '0.38s', animationTimingFunction: 'cubic-bezier(0.2, 0, 0, 1)' },
  '::view-transition-group(*.recipe-card)': { borderRadius: 12 },
  '::view-transition-image-pair(*.recipe-card)': { overflow: 'clip', borderRadius: 12 },
  '::view-transition-old(*.recipe-card), ::view-transition-new(*.recipe-card)': { height: '100%', objectFit: 'cover', objectPosition: 'top' },
  '::view-transition-old(*.recipe-image), ::view-transition-new(*.recipe-image)': { height: '100%', objectFit: 'cover' },
} as const;

const clampServings = (value: number) => Math.min(3, Math.max(1, Math.round(value)));

const RecipeAccordion = ({ recipe, variant = 'list', initialOpen = false, onUpdate, onDeleted, onEdit }: RecipeAccordionProps) => {
  const [open, setOpen] = useState(initialOpen);
  const [localServings, setLocalServings] = useState(1);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [cooking, setCooking] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const { cart, refreshCart, removeRecipe } = useCartContext();
  const notify = useNotify();

  const inCart = cart?.recipes?.find((r) => r.recipe_id === recipe.id);
  const servings = inCart ? clampServings(inCart.serving_size || 1) : localServings;
  const calories = getCalories(recipe);
  const panelId = `recipe-${recipe.id}-panel`;
  // In the grid a closed recipe is a photo card; opened, it takes the whole row.
  const grid = variant === 'expanded';
  const tile = grid && !open;
  const animates = grid && 'startViewTransition' in document && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The thumbnail and the large photo share a transition name, so one grows into the other.
  const morphs = animates && !!recipe.image_url;
  const imageName = morphs ? `recipe-image-${recipe.id}` : undefined;
  // The grid row the card was in when opened, so it grows there instead of dropping below its neighbours.
  const [row, setRow] = useState<number>();

  const toggleOpen = () => {
    const card = cardRef.current;
    if (!grid || !card?.parentElement) return setOpen(!open);
    const cards = Array.from(card.parentElement.children) as HTMLElement[];
    const nextRow = open ? undefined : new Set(cards.map((c) => c.offsetTop).filter((top) => top < card.offsetTop)).size + 1;
    const change = () => {
      setRow(nextRow);
      setOpen(!open);
    };
    if (!animates) return change();
    // Name the cards near the screen only for this change, so each one slides to its new place.
    const named = cards.filter((c) => {
      const box = c.getBoundingClientRect();
      return box.bottom > -window.innerHeight / 2 && box.top < window.innerHeight * 1.5;
    });
    named.forEach((c, i) => {
      c.style.viewTransitionName = `recipe-card-${i}`;
      c.style.setProperty('view-transition-class', 'recipe-card');
    });
    document.startViewTransition(() => flushSync(change)).finished.finally(() => {
      named.forEach((c) => {
        c.style.viewTransitionName = '';
        c.style.removeProperty('view-transition-class');
      });
    });
  };

  useEffect(() => {
    if (!initialOpen) return;
    const timeout = setTimeout(() => cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 100);
    return () => clearTimeout(timeout);
  }, [initialOpen]);

  const run = async (action: () => Promise<void>, failure: string) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      console.error(failure, error);
      notify(failure, 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggleCart = () =>
    run(async () => {
      if (inCart) {
        await removeRecipe(recipe.id);
        await refreshCart();
        notify('Removed from cart', 'success');
      } else {
        await apiService.addRecipeToCart(recipe.id, servings);
        await refreshCart();
        notify('Added to cart', 'success');
      }
    }, 'Could not update the cart');

  const changeServings = (delta: number) => {
    const next = clampServings(servings + delta);
    setLocalServings(next);
    if (!inCart) return;
    run(async () => {
      await apiService.updateRecipeServingSize(recipe.id, next);
      await refreshCart();
    }, 'Could not update the servings');
  };

  const toggleFavorite = () =>
    run(async () => {
      await apiService.updateRecipe(recipe.id, { favorite: !recipe.favorite });
      onUpdate(recipe.id, { favorite: !recipe.favorite });
    }, 'Could not update the favorite');

  const madeIt = () =>
    run(async () => {
      await apiService.post(`/recipes/${recipe.id}/made/`);
      onUpdate(recipe.id, { last_made_at: new Date().toISOString(), times_made: (recipe.times_made || 0) + 1 });
      notify(`Marked "${recipe.name}" as made`, 'success');
    }, 'Could not mark as made');

  const remove = () =>
    run(async () => {
      await apiService.deleteRecipe(recipe.id);
      setConfirmDelete(false);
      notify('Recipe deleted', 'success');
      onDeleted(recipe.id);
    }, 'Could not delete the recipe');

  const fromMenu = (action: () => void) => () => {
    setMenuAnchor(null);
    action();
  };

  const meta = [
    calories > 0 && `${calories} cal`,
    recipe.serves && recipe.serves > 0 && `Serves ${recipe.serves}`,
    lastMadeLabel(recipe),
  ].filter(Boolean).join(' · ');

  return (
    <Card ref={cardRef} sx={{
      gridColumn: grid && open ? '1 / -1' : undefined, gridRow: grid && open ? row : undefined, display: 'flex', flexDirection: 'column',
      // The open recipe stands out from the closed ones around it.
      ...(open && { borderColor: 'primary.light', boxShadow: '0 0 0 2px rgba(76,175,80,0.55), 0 8px 28px rgba(46,125,50,0.28)' }),
    }}>
      <Box sx={tile
        ? { display: 'flex', flexDirection: 'column', flex: 1 }
        : { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, pr: 1 }}>
        <ButtonBase
          onClick={toggleOpen}
          aria-expanded={open}
          aria-controls={panelId}
          sx={tile
            ? { flex: 1, flexDirection: 'column', alignItems: 'stretch', justifyContent: 'flex-start', textAlign: 'left', font: 'inherit' }
            : { flex: '1 1 260px', minWidth: 0, justifyContent: 'flex-start', gap: 1.5, p: 1.5, textAlign: 'left', font: 'inherit' }}
        >
          {!tile && <ExpandMore sx={{ color: 'text.secondary', transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />}
          {tile && (
            recipe.image_url ? (
              <Box component="img" src={recipe.image_url} alt="" loading="lazy" sx={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', display: 'block', viewTransitionName: imageName, viewTransitionClass: 'recipe-image' }} />
            ) : (
              <Box sx={{ width: '100%', aspectRatio: '4 / 3', bgcolor: '#f1f8f1', color: 'primary.light', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Restaurant sx={{ fontSize: 48 }} />
              </Box>
            )
          )}
          {grid && open && !recipe.image_url && <Restaurant sx={{ color: 'text.disabled' }} />}
          {/* Named so it slides over rather than cross-fading when the thumbnail leaves */}
          <Box sx={{ minWidth: 0, p: tile ? 1.5 : 0, viewTransitionName: morphs ? `recipe-title-${recipe.id}` : undefined }}>
            <Typography variant="h3" component="span" sx={{ display: 'block', overflowWrap: 'anywhere' }}>{recipe.name}</Typography>
            {meta && <Typography variant="body2" color="text.secondary">{meta}</Typography>}
            {(!!recipe.tags?.length || !!recipe.warnings?.length) && (
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 0.5 }}>
                {recipe.warnings?.map((w) => (
                  <Chip key={w} component="span" size="small" color="warning" variant="outlined" icon={<WarningAmber />} label={w} />
                ))}
                {recipe.tags?.map((tag) => <Chip key={tag} component="span" size="small" label={tag} />)}
              </Box>
            )}
          </Box>
        </ButtonBase>

        <Box sx={tile
          ? { display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 1, pb: 1 }
          : { display: 'flex', alignItems: 'center', ml: 'auto', pb: { xs: 1, sm: 0 } }}>
          <Box sx={{ display: 'flex', alignItems: 'center', border: 1, borderColor: 'divider', borderRadius: 1, mr: 0.5 }}>
            <IconButton size="small" aria-label="Fewer batches" disabled={busy || servings <= 1} onClick={() => changeServings(-1)}>−</IconButton>
            <Typography variant="body2" sx={{ minWidth: 24, textAlign: 'center' }} aria-label="Batches for cart">{servings}×</Typography>
            <IconButton size="small" aria-label="More batches" disabled={busy || servings >= 3} onClick={() => changeServings(1)}>+</IconButton>
          </Box>
          <Tooltip title={inCart ? 'Remove from cart' : 'Add to cart'}>
            <IconButton aria-label={inCart ? 'Remove from cart' : 'Add to cart'} color={inCart ? 'primary' : 'default'} disabled={busy} onClick={toggleCart}>
              {inCart ? <RemoveShoppingCart /> : <AddShoppingCart />}
            </IconButton>
          </Tooltip>
          <Tooltip title={recipe.favorite ? 'Unfavorite' : 'Favorite'}>
            <IconButton aria-label="Favorite" aria-pressed={!!recipe.favorite} color={recipe.favorite ? 'error' : 'default'} disabled={busy} onClick={toggleFavorite}>
              {recipe.favorite ? <Favorite /> : <FavoriteBorder />}
            </IconButton>
          </Tooltip>
          <IconButton aria-label="More actions" onClick={(e) => setMenuAnchor(e.currentTarget)}>
            <MoreVert />
          </IconButton>
        </Box>
      </Box>

      <Menu anchorEl={menuAnchor} open={!!menuAnchor} onClose={() => setMenuAnchor(null)}>
        <MenuItem onClick={fromMenu(() => onEdit(recipe.id))}>Edit recipe</MenuItem>
        {isWebUrl(recipe.source_url) && <MenuItem onClick={fromMenu(() => openSource(recipe.source_url))}>View source</MenuItem>}
        <MenuItem onClick={fromMenu(() => { if (!printRecipe(recipe)) notify('Allow pop-ups to print', 'warning'); })}>Print recipe</MenuItem>
        <MenuItem onClick={fromMenu(() => setConfirmDelete(true))}>Delete recipe</MenuItem>
      </Menu>

      {animates && <GlobalStyles styles={transitionStyles} />}

      {/* The view transition animates the change itself, so the panel must not also slide. */}
      <Collapse in={open} id={panelId} unmountOnExit timeout={animates ? 0 : 'auto'}>
        <Box sx={{ p: 2, borderTop: 1, borderColor: 'divider', display: 'flex', flexDirection: 'column', gap: 2 }}>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
            <Button variant="contained" startIcon={<OutdoorGrill />} onClick={() => setCooking(true)}>Start cooking</Button>
            <Button variant="outlined" startIcon={<Check />} disabled={busy} onClick={madeIt}>Made it</Button>
            {isWebUrl(recipe.source_url) && <Button onClick={() => openSource(recipe.source_url)}>View source</Button>}
          </Box>
          <RecipeWarnings warnings={recipe.warnings} />
          <RecipeDetails
            imageUrl={recipe.image_url}
            imageTransitionName={open ? imageName : undefined}
            ingredients={formatIngredients(recipe)}
            instructions={formatSteps(recipe)}
            nutrition={getNutrition(recipe)}
          />
        </Box>
      </Collapse>

      {cooking && <CookingMode recipe={recipe} onClose={() => setCooking(false)} onMade={madeIt} />}

      <Dialog open={confirmDelete} onClose={() => setConfirmDelete(false)}>
        <DialogTitle>Delete recipe</DialogTitle>
        <DialogContent>
          <DialogContentText>Delete "{recipe.name}"? This cannot be undone.</DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmDelete(false)}>Cancel</Button>
          <Button onClick={remove} color="error" disabled={busy}>Delete</Button>
        </DialogActions>
      </Dialog>
    </Card>
  );
};

export default RecipeAccordion;
