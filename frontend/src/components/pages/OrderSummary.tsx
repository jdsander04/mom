import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, List, ListItem,
  ListItemText, ListSubheader, useMediaQuery, useTheme,
} from '@mui/material';
import { Close, Delete } from '@mui/icons-material';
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
  const latest = useRef(0);

  // The server merges duplicates and leaves out the pantry, exactly as sent to Instacart.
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

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth fullScreen={fullScreen}>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        Order summary
        <IconButton onClick={onClose} aria-label="Close"><Close /></IconButton>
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
                  <ListItemText primary={recipe.name} secondary={`× ${recipe.serving_size} recipe`} />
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
                    <ListItemText primary={item.name} secondary={formatAmount(item.quantity, item.unit)} />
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

      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={order} loading={ordering} disabled={!list?.items.length}>
          Order with Instacart
        </Button>
      </DialogActions>

      {undoAction && (
        <UndoPopup type={undoAction.type} data={undoAction.data} onUndo={undoRemoval} onDismiss={clearUndo} />
      )}
    </Dialog>
  );
}
