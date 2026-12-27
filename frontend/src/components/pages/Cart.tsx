import { useEffect, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Box, Button, Card, CardContent, Checkbox, CircularProgress, Collapse, Divider, IconButton,
  TextField, Typography,
} from '@mui/material';
import { Add, Delete, ExpandLess, ExpandMore, Remove } from '@mui/icons-material';
import { useCartContext } from '../../contexts/CartContext';
import type { CartItem } from '../../types/cart';
import { getShortErrorMessage, type APIError } from '../../utils/errorHandler';
import PageHeader from '../common/PageHeader';
import EmptyState from '../common/EmptyState';
import LoadingState from '../common/LoadingState';
import { useNotify } from '../common/notify';
import UndoPopup from '../UndoPopup';
import OrderSummary from './OrderSummary';

const round = (n: number) => Math.round(n * 100) / 100;
const blurOnEnter = (e: KeyboardEvent) => e.key === 'Enter' && (e.target as HTMLInputElement).blur();
const toggled = (set: Set<number>, id: number) => {
  const next = new Set(set);
  if (!next.delete(id)) next.add(id);
  return next;
};

/** Number field that saves on blur or Enter, so half-typed values are never sent. */
function AmountField({ value, label, min, disabled, onCommit }: {
  value: number; label: string; min: number; disabled?: boolean; onCommit: (n: number) => void;
}) {
  return (
    <TextField
      key={value}
      type="number"
      defaultValue={value}
      disabled={disabled}
      onBlur={e => {
        const next = parseFloat(e.target.value);
        if (Number.isFinite(next) && next >= min && next !== value) onCommit(next);
        else e.target.value = String(value);
      }}
      onKeyDown={blurOnEnter}
      slotProps={{ htmlInput: { min, step: 'any', 'aria-label': label } }}
      sx={{ width: 84 }}
    />
  );
}

export default function Cart() {
  const { cart, loading, undoAction, updateServingSize, removeRecipe, updateItemQuantity, removeItem, removeBulkItems, refreshCart, undoRemoval, clearUndo } = useCartContext();
  const notify = useNotify();
  const [orderSummaryOpen, setOrderSummaryOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [searchTerm, setSearchTerm] = useState('');
  const [busy, setBusy] = useState<Set<number>>(new Set());

  useEffect(() => {
    refreshCart();
  }, [refreshCart]);

  const attempt = async (action: () => Promise<void>) => {
    try {
      await action();
    } catch (error) {
      notify(getShortErrorMessage(error as APIError), 'error');
    }
  };

  const withBusy = async (itemId: number, action: () => Promise<void>) => {
    setBusy(prev => new Set(prev).add(itemId));
    await attempt(action);
    setBusy(prev => {
      const next = new Set(prev);
      next.delete(itemId);
      return next;
    });
  };

  const setQuantity = (itemId: number, quantity: number) =>
    withBusy(itemId, async () => {
      if (quantity <= 0) {
        await removeItem(itemId);
      } else {
        await updateItemQuantity(itemId, round(quantity));
        await refreshCart();
      }
    });

  const setMultiple = (recipeId: number, multiple: number) =>
    attempt(async () => {
      await updateServingSize(recipeId, Math.round(multiple));
      await refreshCart();
    });

  if (loading) return <LoadingState label="Loading cart…" />;

  const recipes = cart?.recipes ?? [];
  const allItems = recipes.flatMap(r => r.ingredients);
  const selectedIds = allItems.filter(i => selected.has(i.id)).map(i => i.id);
  const term = searchTerm.toLowerCase();
  const visible = (items: CartItem[]) =>
    items.filter(i => i.name.toLowerCase().includes(term)).sort((a, b) => a.name.localeCompare(b.name));

  const removeSelected = () =>
    attempt(async () => {
      await removeBulkItems(selectedIds);
      setSelected(new Set());
    });

  return (
    <Box>
      <PageHeader
        title="Cart"
        subtitle={recipes.length ? `${recipes.length} recipe${recipes.length === 1 ? '' : 's'} · ${allItems.length} ingredients` : undefined}
        actions={recipes.length > 0 && (
          <>
            <Button component={Link} to="/recipes" variant="outlined">Add recipes</Button>
            <Button component={Link} to="/shop" variant="outlined">Shopping list</Button>
            <Button variant="contained" onClick={() => setOrderSummaryOpen(true)}>Review order</Button>
          </>
        )}
      />

      {recipes.length === 0 ? (
        <EmptyState
          title="Your cart is empty"
          description="Add recipes from your library to get started."
          action={<Button component={Link} to="/recipes" variant="contained">Browse recipes</Button>}
        />
      ) : (
        <>
          <TextField fullWidth label="Search ingredients" value={searchTerm} onChange={e => setSearchTerm(e.target.value)} sx={{ mb: 2 }} />

          {selectedIds.length > 0 && (
            <Box sx={{ position: 'sticky', top: 72, zIndex: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2, p: 1, pl: 2, bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderRadius: 1 }}>
              <Typography variant="body2">{selectedIds.length} selected</Typography>
              <Button color="error" startIcon={<Delete />} onClick={removeSelected}>Remove selected</Button>
            </Box>
          )}

          {recipes.map(recipe => {
            const open = !collapsed.has(recipe.recipe_id);
            return (
              <Card key={recipe.recipe_id} sx={{ mb: 2 }}>
                <CardContent sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
                  <Box sx={{ flex: { xs: '1 1 100%', sm: 1 }, minWidth: 0 }}>
                    <Typography variant="h3" component="h2">{recipe.name}</Typography>
                    <Typography variant="body2" color="text.secondary">{recipe.ingredients.length} ingredients</Typography>
                  </Box>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, ml: 'auto' }}>
                    <AmountField
                      label={`Times to make ${recipe.name}`}
                      value={Math.round(recipe.serving_size)}
                      min={1}
                      onCommit={n => setMultiple(recipe.recipe_id, n)}
                    />
                    <Typography variant="body2" color="text.secondary">× recipe</Typography>
                    <IconButton
                      aria-label={open ? 'Hide ingredients' : 'Show ingredients'}
                      aria-expanded={open}
                      onClick={() => setCollapsed(prev => toggled(prev, recipe.recipe_id))}
                    >
                      {open ? <ExpandLess /> : <ExpandMore />}
                    </IconButton>
                    <IconButton aria-label={`Remove ${recipe.name}`} onClick={() => attempt(() => removeRecipe(recipe.recipe_id))}>
                      <Delete />
                    </IconButton>
                  </Box>
                </CardContent>

                <Collapse in={open}>
                  {visible(recipe.ingredients).map(item => {
                    const disabled = busy.has(item.id);
                    return (
                      <Box key={item.id}>
                        <Divider />
                        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: 0.5, px: 1, py: 0.5 }}>
                          <Box component="label" sx={{ flex: { xs: '1 1 100%', sm: 1 }, display: 'flex', alignItems: 'center', cursor: 'pointer' }}>
                            <Checkbox checked={selected.has(item.id)} onChange={() => setSelected(prev => toggled(prev, item.id))} />
                            <Typography variant="body2">{item.name}</Typography>
                          </Box>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                            <Button size="small" color="inherit" sx={{ minWidth: 36 }} disabled={disabled} aria-label={`Halve ${item.name}`} onClick={() => setQuantity(item.id, item.quantity * 0.5)}>½×</Button>
                            <Button size="small" color="inherit" sx={{ minWidth: 36 }} disabled={disabled} aria-label={`Double ${item.name}`} onClick={() => setQuantity(item.id, item.quantity * 2)}>2×</Button>
                            <IconButton size="small" disabled={disabled} aria-label={`Decrease ${item.name}`} onClick={() => setQuantity(item.id, round(item.quantity - 0.1))}>
                              <Remove fontSize="small" />
                            </IconButton>
                            <AmountField label={`Quantity of ${item.name}`} value={round(item.quantity)} min={0} disabled={disabled} onCommit={n => setQuantity(item.id, n)} />
                            <Typography variant="body2" color="text.secondary" sx={{ minWidth: 40 }}>{item.unit}</Typography>
                            <IconButton size="small" disabled={disabled} aria-label={`Increase ${item.name}`} onClick={() => setQuantity(item.id, item.quantity + 0.1)}>
                              <Add fontSize="small" />
                            </IconButton>
                            <IconButton size="small" disabled={disabled} aria-label={`Remove ${item.name}`} onClick={() => withBusy(item.id, () => removeItem(item.id))}>
                              {disabled ? <CircularProgress size={18} /> : <Delete fontSize="small" />}
                            </IconButton>
                          </Box>
                        </Box>
                      </Box>
                    );
                  })}
                </Collapse>
              </Card>
            );
          })}
        </>
      )}

      <OrderSummary open={orderSummaryOpen} onClose={() => setOrderSummaryOpen(false)} />

      {undoAction && !orderSummaryOpen && (
        <UndoPopup type={undoAction.type} data={undoAction.data} onUndo={undoRemoval} onDismiss={clearUndo} />
      )}
    </Box>
  );
}
