import { useEffect, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Box, Button, ButtonBase, Card, Checkbox, CircularProgress, Collapse, IconButton, InputAdornment, Menu,
  MenuItem, Popover, TextField, Typography,
} from '@mui/material';
import { Add, Delete, ExpandMore, MoreVert, Remove, Search } from '@mui/icons-material';
import { useCartContext } from '../../contexts/CartContext';
import type { CartItem } from '../../types/cart';
import { getShortErrorMessage, type APIError } from '../../utils/errorHandler';
import PageHeader from '../common/PageHeader';
import EmptyState from '../common/EmptyState';
import LoadingState from '../common/LoadingState';
import { useNotify } from '../common/notify';
import UndoPopup from '../UndoPopup';
import OrderSummary from './OrderSummary';
import { capitalize } from '../../utils/format';
import { formatAmount } from '../../services/shoppingApi';

const round = (n: number) => Math.round(n * 100) / 100;
/** Small amounts move by a quarter, larger ones by a whole. */
const stepUp = (q: number) => round(q + (q < 2 ? 0.25 : 1));
const stepDown = (q: number) => round(q - (q <= 2 ? 0.25 : 1));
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
      sx={{ width: 96, '& input': { textAlign: 'center' } }}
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
  const [selecting, setSelecting] = useState(false);
  const [editing, setEditing] = useState<{ id: number; anchor: HTMLElement } | null>(null);
  const [menu, setMenu] = useState<{ id: number; anchor: HTMLElement } | null>(null);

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
      stopSelecting();
    });

  const stopSelecting = () => {
    setSelecting(false);
    setSelected(new Set());
  };

  const edited = allItems.find(i => i.id === editing?.id);
  const editedBusy = !!edited && busy.has(edited.id);
  const menuRecipe = recipes.find(r => r.recipe_id === menu?.id);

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
          <Box sx={{ display: 'flex', gap: 1, mb: 2 }}>
            <TextField
              fullWidth
              placeholder="Search ingredients"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              slotProps={{
                htmlInput: { 'aria-label': 'Search ingredients' },
                input: { startAdornment: <InputAdornment position="start"><Search fontSize="small" /></InputAdornment> },
              }}
              sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'background.paper' } }}
            />
            <Button color="inherit" onClick={() => (selecting ? stopSelecting() : setSelecting(true))} sx={{ flexShrink: 0 }}>
              {selecting ? 'Done' : 'Select'}
            </Button>
          </Box>

          {selecting && (
            <Box sx={{ position: 'sticky', top: 72, zIndex: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2, p: 1, pl: 2, bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderRadius: 2 }}>
              <Typography variant="body2">{selectedIds.length} selected</Typography>
              <Button color="error" startIcon={<Delete />} disabled={!selectedIds.length} onClick={removeSelected}>Remove selected</Button>
            </Box>
          )}

          {recipes.map(recipe => {
            const open = !collapsed.has(recipe.recipe_id);
            const times = Math.round(recipe.serving_size);
            const items = visible(recipe.ingredients);
            return (
              <Card key={recipe.recipe_id} sx={{ mb: 2 }}>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, px: 2, py: 1.5 }}>
                  <ButtonBase
                    onClick={() => setCollapsed(prev => toggled(prev, recipe.recipe_id))}
                    aria-expanded={open}
                    sx={{ flex: { xs: '1 1 100%', sm: 1 }, minWidth: 0, justifyContent: 'flex-start', textAlign: 'left', gap: 1, borderRadius: 1 }}
                  >
                    <ExpandMore sx={{ color: 'text.secondary', transform: open ? 'none' : 'rotate(-90deg)', transition: 'transform 0.2s' }} />
                    <Box>
                      <Typography variant="h3" component="h2">{recipe.name}</Typography>
                      <Typography variant="body2" color="text.secondary">
                        {recipe.ingredients.length} ingredient{recipe.ingredients.length === 1 ? '' : 's'}
                      </Typography>
                    </Box>
                  </ButtonBase>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, ml: 'auto' }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', border: 1, borderColor: 'divider', borderRadius: 5 }}>
                      <IconButton size="small" aria-label={`Make ${recipe.name} fewer times`} disabled={times <= 1} onClick={() => setMultiple(recipe.recipe_id, times - 1)}>
                        <Remove fontSize="small" />
                      </IconButton>
                      <Typography variant="subtitle2" sx={{ minWidth: 32, textAlign: 'center' }}>{times}×</Typography>
                      <IconButton size="small" aria-label={`Make ${recipe.name} more times`} onClick={() => setMultiple(recipe.recipe_id, times + 1)}>
                        <Add fontSize="small" />
                      </IconButton>
                    </Box>
                    <IconButton aria-label={`Options for ${recipe.name}`} onClick={e => setMenu({ id: recipe.recipe_id, anchor: e.currentTarget })}>
                      <MoreVert />
                    </IconButton>
                  </Box>
                </Box>

                <Collapse in={open}>
                  <Box component="ul" sx={{ listStyle: 'none', m: 0, px: 2, pb: 1, borderTop: 1, borderColor: 'divider', columnGap: 4, columnCount: { xs: 1, md: items.length > 3 ? 2 : 1 } }}>
                    {items.map(item => (
                      <Box component="li" key={item.id} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minHeight: 48, breakInside: 'avoid' }}>
                        <Box component={selecting ? 'label' : 'span'} sx={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', cursor: selecting ? 'pointer' : 'auto' }}>
                          {selecting && <Checkbox size="small" checked={selected.has(item.id)} onChange={() => setSelected(prev => toggled(prev, item.id))} />}
                          <Typography>{capitalize(item.name)}</Typography>
                        </Box>
                        <Button
                          color="inherit"
                          disabled={busy.has(item.id)}
                          aria-label={`Change amount of ${item.name}`}
                          onClick={e => setEditing({ id: item.id, anchor: e.currentTarget })}
                          sx={{ flexShrink: 0, minWidth: 72, justifyContent: 'flex-end', fontWeight: 600, fontVariantNumeric: 'tabular-nums', '&:hover': { bgcolor: '#f1f8f1' } }}
                        >
                          {busy.has(item.id) ? <CircularProgress size={18} /> : formatAmount(item.quantity, item.unit) || '—'}
                        </Button>
                      </Box>
                    ))}
                  </Box>
                </Collapse>
              </Card>
            );
          })}

          <Popover
            open={!!edited}
            anchorEl={editing?.anchor}
            onClose={() => setEditing(null)}
            anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
            transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          >
            {edited && (
              <Box sx={{ p: 2, width: 240 }}>
                <Typography variant="subtitle2" sx={{ mb: 1.5 }}>{capitalize(edited.name)}</Typography>
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.5 }}>
                  <IconButton disabled={editedBusy || stepDown(edited.quantity) <= 0} aria-label={`Decrease ${edited.name}`} onClick={() => setQuantity(edited.id, stepDown(edited.quantity))}>
                    <Remove fontSize="small" />
                  </IconButton>
                  <AmountField label={`Quantity of ${edited.name}`} value={round(edited.quantity)} min={0} disabled={editedBusy} onCommit={n => setQuantity(edited.id, n)} />
                  <IconButton disabled={editedBusy} aria-label={`Increase ${edited.name}`} onClick={() => setQuantity(edited.id, stepUp(edited.quantity))}>
                    <Add fontSize="small" />
                  </IconButton>
                </Box>
                {edited.unit && <Typography variant="body2" color="text.secondary" align="center">{edited.unit}</Typography>}
                <Box sx={{ display: 'flex', gap: 1, mt: 1.5 }}>
                  <Button fullWidth size="small" variant="outlined" disabled={editedBusy} onClick={() => setQuantity(edited.id, edited.quantity * 0.5)}>Halve</Button>
                  <Button fullWidth size="small" variant="outlined" disabled={editedBusy} onClick={() => setQuantity(edited.id, edited.quantity * 2)}>Double</Button>
                </Box>
                <Button
                  fullWidth size="small" color="error" startIcon={<Delete />} disabled={editedBusy} sx={{ mt: 1 }}
                  onClick={() => {
                    setEditing(null);
                    withBusy(edited.id, () => removeItem(edited.id));
                  }}
                >
                  Remove from cart
                </Button>
              </Box>
            )}
          </Popover>

          <Menu anchorEl={menu?.anchor} open={!!menuRecipe} onClose={() => setMenu(null)}>
            <MenuItem
              sx={{ color: 'error.main' }}
              onClick={() => {
                setMenu(null);
                if (menuRecipe) attempt(() => removeRecipe(menuRecipe.recipe_id));
              }}
            >
              Remove recipe
            </MenuItem>
          </Menu>
        </>
      )}

      <OrderSummary open={orderSummaryOpen} onClose={() => setOrderSummaryOpen(false)} />

      {undoAction && !orderSummaryOpen && (
        <UndoPopup type={undoAction.type} data={undoAction.data} onUndo={undoRemoval} onDismiss={clearUndo} />
      )}
    </Box>
  );
}
