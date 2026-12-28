import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Box, Button, Collapse, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, LinearProgress, List,
  ListSubheader, Typography, useMediaQuery, useTheme,
} from '@mui/material';
import { ArrowBack, Close, ExpandMore } from '@mui/icons-material';
import { useCartContext } from '../../contexts/CartContext';
import { apiService } from '../../services/api';
import { formatAmount, shoppingApi, type WalmartResult } from '../../services/shoppingApi';
import { getShortErrorMessage, type APIError } from '../../utils/errorHandler';
import type { ShoppingItem, ShoppingList } from '../../types/cart';
import EmptyState from '../common/EmptyState';
import LoadingState from '../common/LoadingState';
import ErrorState from '../common/ErrorState';
import { useNotify } from '../common/notify';
import UndoPopup from '../UndoPopup';
import ShoppingRow from './ShoppingRow';
import ProductPicker from './ProductPicker';
import { capitalize, money } from '../../utils/format';
import { useServerConfig } from '../../services/serverConfig';

interface OrderSummaryProps {
  open: boolean;
  onClose: () => void;
}

export default function OrderSummary({ open, onClose }: OrderSummaryProps) {
  const { cart, refreshCart, removeBulkItems, undoAction, undoRemoval, clearUndo } = useCartContext();
  const notify = useNotify();
  const fullScreen = useMediaQuery(useTheme().breakpoints.down('sm'));
  const [list, setList] = useState<ShoppingList | null>(null);
  const [error, setError] = useState('');
  const [ordering, setOrdering] = useState(false);
  const [saving, setSaving] = useState(false);
  const config = useServerConfig();
  // Counts changed here, shown before the server confirms them.
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const latest = useRef(0);
  const searches = useRef(new Map<string, WalmartResult[]>());
  const [showRecipes, setShowRecipes] = useState(false);
  // The item being picked; `queue` holds what follows it when going through several.
  const [picking, setPicking] = useState<{ name: string; queue: string[] } | null>(null);

  // The server merges duplicates and leaves out the pantry.
  const load = useCallback(async () => {
    const request = ++latest.current;
    try {
      const data = await shoppingApi.getList();
      if (request !== latest.current) return;
      setList(data);
      setQuantities({});
      setError('');
    } catch (e) {
      if (request === latest.current) setError(getShortErrorMessage(e as APIError));
    }
  }, []);

  useEffect(() => {
    if (open) refreshCart();
  }, [open, refreshCart]);

  useEffect(() => {
    if (open) load();
  }, [open, cart, load]);

  const removeIngredient = async (ingredient: ShoppingItem) => {
    try {
      await removeBulkItems(ingredient.item_ids);
    } catch (e) {
      notify(getShortErrorMessage(e as APIError), 'error');
    }
    load();
  };

  const order = async () => {
    setOrdering(true);
    try {
      const { data } = await apiService.post('/cart/instacart/');
      if (!data.success || !data.redirect_url) throw new Error('No Instacart link returned');
      window.open(data.redirect_url, '_blank', 'noopener,noreferrer');
      onClose();
    } catch {
      notify('Failed to create the Instacart list. Please try again.', 'error');
    } finally {
      setOrdering(false);
    }
  };

  const copyList = async () => {
    const text = list?.items.map(i => `${i.name} ${formatAmount(i.quantity, i.unit)}`.trim()).join('\n') ?? '';
    try {
      await navigator.clipboard.writeText(text);
      notify('List copied');
    } catch {
      notify("Couldn't copy the list", 'error');
    }
  };

  const saveOrder = async () => {
    setSaving(true);
    try {
      await apiService.post('/cart/order/');
      notify('Saved to order history');
      onClose();
    } catch {
      notify('Could not save the order. Please try again.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const items = list?.items ?? [];
  const matched = items.filter(i => i.walmart);
  const unmatched = items.filter(i => !i.walmart);
  // One entry per product, even when an ingredient is listed in two units.
  const countOf = (i: ShoppingItem) => quantities[i.name] ?? i.walmart?.count ?? 1;
  const walmartCounts = new Map<string, number>();
  matched.forEach(i => walmartCounts.set(i.walmart!.item_id, countOf(i)));
  const walmartCart = `https://www.walmart.com/sc/cart/addToCart?items=${[...walmartCounts].map(([id, n]) => (n > 1 ? `${id}_${n}` : id)).join(',')}`;
  const total = matched.reduce((sum, i) => sum + (i.walmart!.price ?? 0) * countOf(i), 0);
  const unpriced = matched.filter(i => i.walmart!.price == null).length;

  const pickingItem = picking && items.find(i => i.name === picking.name);
  const chooseAll = () => setPicking({ name: unmatched[0].name, queue: unmatched.slice(1).map(i => i.name) });
  const nextPick = () => setPicking(p => (p?.queue.length ? { name: p.queue[0], queue: p.queue.slice(1) } : null));
  const picked = () => {
    load();
    nextPick();
  };

  const setCount = async (item: ShoppingItem, count: number) => {
    setQuantities(q => ({ ...q, [item.name]: count }));
    const { item_id, title, price, image } = item.walmart!;
    try {
      await shoppingApi.setWalmartProduct(item.name, item_id, { title, price, image, count });
    } catch (e) {
      notify(getShortErrorMessage(e as APIError), 'error');
    }
  };

  const forget = async (item: ShoppingItem) => {
    try {
      await shoppingApi.setWalmartProduct(item.name, '');
    } catch (e) {
      notify(getShortErrorMessage(e as APIError), 'error');
    }
    load();
  };

  const close = () => {
    setPicking(null);
    onClose();
  };

  const aisles = [...new Set(items.map(i => i.aisle))];

  return (
    <Dialog open={open} onClose={close} maxWidth="sm" fullWidth fullScreen={fullScreen} slotProps={{ paper: { sx: { height: { sm: '85vh' } } } }}>
      <DialogTitle component="div" sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2 }}>
        {pickingItem && (
          <IconButton aria-label="Back to the list" onClick={() => setPicking(null)}>
            <ArrowBack />
          </IconButton>
        )}
        <Box sx={{ flex: 1, minWidth: 0, pl: pickingItem ? 0 : 1 }}>
          <Typography variant="h2" component="h2">
            {pickingItem ? capitalize(pickingItem.name) : 'Your order'}
          </Typography>
          {list && (
            <Typography variant="body2" color="text.secondary">
              {pickingItem
                ? `${formatAmount(pickingItem.quantity, pickingItem.unit) || 'Some'} needed${picking!.queue.length ? ` · ${picking!.queue.length} more after this` : ''}`
                : `${items.length} ${items.length === 1 ? 'item' : 'items'}`}
            </Typography>
          )}
        </Box>
        {pickingItem && picking!.queue.length > 0 && <Button onClick={nextPick}>Skip</Button>}
        <IconButton aria-label="Close" onClick={close}>
          <Close />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers sx={{ px: { xs: 2, sm: 3 }, py: 0 }}>
        {error && <ErrorState message={error} onRetry={load} />}
        {!list ? (
          !error && <LoadingState />
        ) : pickingItem ? (
          <ProductPicker
            key={pickingItem.name}
            item={pickingItem}
            canSearch={config?.walmart_search ?? false}
            cache={searches}
            onSaved={picked}
          />
        ) : (
          <>
            {items.length === 0 ? (
              <Box sx={{ mt: 2 }}><EmptyState title="Nothing to order" /></Box>
            ) : (
              <Box sx={{ mt: 2, p: 2, borderRadius: 3, bgcolor: '#f1f8f1' }}>
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
                  <Typography variant="subtitle2">
                    {unmatched.length
                      ? `${matched.length} of ${items.length} matched to a Walmart product`
                      : 'Everything is ready for your Walmart cart'}
                  </Typography>
                  {matched.length > 0 && unmatched.length > 0 && (
                    <Button size="small" onClick={chooseAll} sx={{ flexShrink: 0 }}>Choose the rest</Button>
                  )}
                </Box>
                <LinearProgress
                  variant="determinate"
                  value={(matched.length / items.length) * 100}
                  aria-label="Items matched to a Walmart product"
                  sx={{ mt: 1.25, height: 8, borderRadius: 4, bgcolor: '#dcebdc' }}
                />
              </Box>
            )}

            {aisles.map(aisle => (
              <List
                key={aisle}
                disablePadding
                subheader={<ListSubheader disableGutters sx={{ typography: 'subtitle2', color: 'primary.dark', pt: 2, pb: 0.5 }}>{capitalize(aisle)}</ListSubheader>}
              >
                {items.filter(i => i.aisle === aisle).map(item => (
                  <ShoppingRow
                    key={item.item_ids.join('-')}
                    item={item}
                    quantity={countOf(item)}
                    onQuantity={(n) => setCount(item, n)}
                    onChoose={() => setPicking({ name: item.name, queue: [] })}
                    onForget={() => forget(item)}
                    onRemove={() => removeIngredient(item)}
                  />
                ))}
              </List>
            ))}

            <Box sx={{ py: 2 }}>
              <Button
                color="inherit"
                onClick={() => setShowRecipes(v => !v)}
                aria-expanded={showRecipes}
                endIcon={<ExpandMore sx={{ transform: showRecipes ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />}
                sx={{ px: 0 }}
              >
                From {cart.recipes.length} {cart.recipes.length === 1 ? 'recipe' : 'recipes'}
              </Button>
              <Collapse in={showRecipes}>
                {cart.recipes.map(recipe => (
                  <Box key={recipe.recipe_id} sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, py: 0.5, typography: 'body2' }}>
                    <span>{recipe.name}</span>
                    <Box component="span" sx={{ color: 'text.secondary', flexShrink: 0 }}>{recipe.serving_size}×</Box>
                  </Box>
                ))}
              </Collapse>
              {list.in_pantry.length > 0 && (
                <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                  Left off, already in your pantry: {list.in_pantry.map(i => i.name).join(', ')}
                </Typography>
              )}
            </Box>
          </>
        )}
      </DialogContent>

      {!pickingItem && (
        <DialogActions sx={{ flexDirection: 'column', alignItems: 'stretch', gap: 1, '& > :not(style) ~ :not(style)': { ml: 0 } }}>
          {total > 0 && (
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <Typography variant="body2" color="text.secondary">
                Estimated total{unpriced ? `, not counting ${unpriced} without a price` : ''}
              </Typography>
              <Typography variant="h3" component="span">{money(total)}</Typography>
            </Box>
          )}
          {matched.length > 0 ? (
            <Button size="large" variant="contained" href={walmartCart} target="_blank" rel="noopener noreferrer">
              Add {walmartCounts.size} to Walmart cart
            </Button>
          ) : (
            <Button size="large" variant="contained" onClick={chooseAll} disabled={!unmatched.length}>
              Choose Walmart products
            </Button>
          )}
          {config?.instacart && (
            <Button variant="outlined" onClick={order} loading={ordering} disabled={!items.length}>
              Order with Instacart
            </Button>
          )}
          <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
            <Button onClick={copyList} disabled={!items.length}>Copy list</Button>
            <Button onClick={saveOrder} loading={saving} disabled={!items.length}>Save as shopped</Button>
          </Box>
        </DialogActions>
      )}

      {undoAction && (
        <UndoPopup type={undoAction.type} data={undoAction.data} onUndo={undoRemoval} onDismiss={clearUndo} />
      )}
    </Dialog>
  );
}
