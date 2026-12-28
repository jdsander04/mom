import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, List, ListItem,
  ListItemText, ListSubheader, useMediaQuery, useTheme,
} from '@mui/material';
import { Delete } from '@mui/icons-material';
import { useCartContext } from '../../contexts/CartContext';
import { apiService } from '../../services/api';
import { formatAmount, shoppingApi } from '../../services/shoppingApi';
import { getShortErrorMessage, type APIError } from '../../utils/errorHandler';
import type { ShoppingItem, ShoppingList } from '../../types/cart';
import EmptyState from '../common/EmptyState';
import LoadingState from '../common/LoadingState';
import ErrorState from '../common/ErrorState';
import { useNotify } from '../common/notify';
import UndoPopup from '../UndoPopup';
import WalmartChoice from './WalmartChoice';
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
  // How many of each Walmart product; one unless changed.
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const latest = useRef(0);

  // The server merges duplicates and leaves out the pantry.
  const load = useCallback(async () => {
    const request = ++latest.current;
    try {
      const data = await shoppingApi.getList();
      if (request !== latest.current) return;
      setList(data);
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

  const matched = list?.items.filter(i => i.walmart_id) ?? [];
  // One entry per product, even when an ingredient is listed in two units.
  const walmartCounts = new Map<string, number>();
  matched.forEach(i => walmartCounts.set(i.walmart_id!, quantities[i.name] ?? 1));
  const walmartCart = `https://www.walmart.com/sc/cart/addToCart?items=${[...walmartCounts].map(([id, n]) => (n > 1 ? `${id}_${n}` : id)).join(',')}`;

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth fullScreen={fullScreen}>
      <DialogTitle>
        Order summary
      </DialogTitle>

      <DialogContent dividers>
        {error && <ErrorState message={error} onRetry={load} />}
        {!list ? (
          !error && <LoadingState />
        ) : (
          <>
            <List dense disablePadding subheader={<ListSubheader disableGutters>Recipes ({cart.recipes.length})</ListSubheader>}>
              {cart.recipes.map(recipe => (
                <ListItem key={recipe.recipe_id} disableGutters>
                  <ListItemText primary={recipe.name} secondary={`${recipe.serving_size}×`} />
                </ListItem>
              ))}
            </List>

            {list.items.length === 0 ? (
              <Box sx={{ mt: 2 }}><EmptyState title="Nothing to order" /></Box>
            ) : (
              <List dense disablePadding subheader={<ListSubheader disableGutters>Items to order ({list.items.length})</ListSubheader>}>
                {list.items.map(item => (
                  <ListItem
                    key={item.item_ids.join('-')}
                    disableGutters
                    divider
                    secondaryAction={
                      <IconButton edge="end" aria-label={`Remove ${item.name}`} onClick={() => removeIngredient(item)}>
                        <Delete fontSize="small" />
                      </IconButton>
                    }
                  >
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <ListItemText primary={item.name} secondary={formatAmount(item.quantity, item.unit)} />
                      <WalmartChoice
                        item={item}
                        quantity={quantities[item.name] ?? 1}
                        onQuantity={(n) => setQuantities(q => ({ ...q, [item.name]: n }))}
                        onSaved={load}
                        canSearch={config?.walmart_search ?? false}
                      />
                    </Box>
                  </ListItem>
                ))}
              </List>
            )}

            {list.in_pantry.length > 0 && (
              <ListItemText
                sx={{ mt: 2 }}
                secondary={`Not ordered, already in your pantry: ${list.in_pantry.map(i => i.name).join(', ')}`}
              />
            )}
          </>
        )}
      </DialogContent>

      <DialogActions sx={{ flexWrap: 'wrap', rowGap: 1 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button onClick={copyList} disabled={!list?.items.length}>Copy list</Button>
        {config?.instacart && (
          <Button variant="outlined" onClick={order} loading={ordering} disabled={!list?.items.length}>
            Order with Instacart
          </Button>
        )}
        {matched.length > 0 && (
          <Button variant="contained" href={walmartCart} target="_blank" rel="noopener noreferrer">
            Add {walmartCounts.size} to Walmart cart
          </Button>
        )}
        <Button variant={matched.length ? 'outlined' : 'contained'} onClick={saveOrder} loading={saving} disabled={!list?.items.length}>
          Save as shopped
        </Button>
      </DialogActions>

      {undoAction && (
        <UndoPopup type={undoAction.type} data={undoAction.data} onUndo={undoRemoval} onDismiss={clearUndo} />
      )}
    </Dialog>
  );
}
