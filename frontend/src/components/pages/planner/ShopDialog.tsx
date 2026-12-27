import { useState } from 'react';
import {
  Alert, Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton,
  List, ListItem, Switch, Typography,
} from '@mui/material';
import { Add, Remove } from '@mui/icons-material';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import { useCartContext } from '../../../contexts/CartContext';
import { apiService } from '../../../services/api';
import type { RecipeSummary } from '../../../types/recipe';
import { useNotify } from '../../common/notify';
import { mealCount, plannedRecipes } from './plan';
import type { Plans } from './plan';

interface Props {
  title: string;
  days: Dayjs[];
  plans: Plans;
  recipes: RecipeSummary[];
  onClose: () => void;
}

const MAX_BATCHES = 20;

/** Review what will be shopped for before it goes in the cart. */
const ShopDialog = ({ title, days, plans, recipes, onClose }: Props) => {
  const { cart, refreshCart } = useCartContext();
  const notify = useNotify();
  const upcoming = days.filter((d) => !d.isBefore(dayjs(), 'day'));
  const hasEarlier = upcoming.length > 0 && mealCount(plans, days) > mealCount(plans, upcoming);
  const [includeEarlier, setIncludeEarlier] = useState(false);
  // Only what the user changed; everything else follows the plan.
  const [picked, setPicked] = useState<Record<number, boolean>>({});
  const [batchEdits, setBatchEdits] = useState<Record<number, number>>({});
  const [saving, setSaving] = useState(false);

  const { rows, missing } = plannedRecipes(plans, includeEarlier || upcoming.length === 0 ? days : upcoming, recipes);
  const items = rows.map(({ recipe, uses }) => {
    const inCart = cart?.recipes?.find((r) => r.recipe_id === recipe.id)?.serving_size;
    const batches = batchEdits[recipe.id] ?? Math.max(uses.length, inCart ?? 0);
    // Already in the cart in enough quantity: leave it alone unless asked.
    const checked = picked[recipe.id] ?? (inCart === undefined || inCart < batches);
    return { recipe, uses, inCart, batches, checked };
  });
  const selected = items.filter((i) => i.checked);

  const add = async () => {
    setSaving(true);
    const results = await Promise.allSettled(selected.map(({ recipe, inCart, batches }) =>
      inCart === undefined
        ? apiService.addRecipeToCart(recipe.id, batches)
        : apiService.updateRecipeServingSize(recipe.id, batches)));
    await refreshCart();
    setSaving(false);
    const failed = selected.filter((_, i) => results[i].status === 'rejected').map((i) => i.recipe.name);
    if (failed.length) {
      notify(`Could not add ${failed.join(', ')}`, 'error');
      return;
    }
    notify(`Added ${selected.length} ${selected.length === 1 ? 'recipe' : 'recipes'} to your cart`);
    onClose();
  };

  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        {hasEarlier && (
          <FormControlLabel
            control={<Switch checked={includeEarlier} onChange={(e) => setIncludeEarlier(e.target.checked)} />}
            label="Include days that have passed"
          />
        )}
        {missing > 0 && (
          <Alert severity="info" sx={{ mb: 1 }}>
            {missing} planned {missing === 1 ? 'meal is' : 'meals are'} no longer in your library and will be skipped.
          </Alert>
        )}
        {items.length === 0 ? (
          <Typography color="text.secondary">Nothing to shop for.</Typography>
        ) : (
          <List disablePadding>
            {items.map(({ recipe, uses, inCart, batches, checked }) => (
              <ListItem key={recipe.id} disableGutters divider sx={{ gap: 1, flexWrap: 'wrap' }}>
                <Checkbox
                  edge="start"
                  checked={checked}
                  onChange={() => setPicked((p) => ({ ...p, [recipe.id]: !checked }))}
                  inputProps={{ 'aria-label': `Add ${recipe.name}` }}
                />
                <Box sx={{ flex: '1 1 160px', minWidth: 0 }}>
                  <Typography fontWeight={500}>{recipe.name}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {uses.join(', ')}{inCart !== undefined && ` · in your cart at ${inCart}×`}
                  </Typography>
                </Box>
                <Box sx={{ display: 'flex', alignItems: 'center', ml: 'auto' }}>
                  <IconButton size="small" aria-label={`Fewer batches of ${recipe.name}`} disabled={batches <= 1}
                    onClick={() => { setBatchEdits((b) => ({ ...b, [recipe.id]: batches - 1 })); setPicked((p) => ({ ...p, [recipe.id]: true })); }}>
                    <Remove fontSize="small" />
                  </IconButton>
                  <Typography sx={{ minWidth: 32, textAlign: 'center' }}>{batches}×</Typography>
                  <IconButton size="small" aria-label={`More batches of ${recipe.name}`} disabled={batches >= MAX_BATCHES}
                    onClick={() => { setBatchEdits((b) => ({ ...b, [recipe.id]: batches + 1 })); setPicked((p) => ({ ...p, [recipe.id]: true })); }}>
                    <Add fontSize="small" />
                  </IconButton>
                </Box>
              </ListItem>
            ))}
          </List>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={add} disabled={saving || selected.length === 0}>
          {saving ? 'Adding…' : `Add ${selected.length} ${selected.length === 1 ? 'recipe' : 'recipes'} to cart`}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default ShopDialog;
