import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Box, Button, Card, CardActions, CardContent, CardMedia, Dialog, DialogActions, DialogContent,
  DialogTitle, TextField, ToggleButton, ToggleButtonGroup, Typography,
} from '@mui/material';
import { ViewList, ViewModule } from '@mui/icons-material';
import { useCartContext } from '../../contexts/CartContext';
import { send } from '../../services/send';
import { getShortErrorMessage, type APIError } from '../../utils/errorHandler';
import PageHeader from '../common/PageHeader';
import EmptyState from '../common/EmptyState';
import LoadingState from '../common/LoadingState';
import ErrorState from '../common/ErrorState';
import { useNotify } from '../common/notify';

interface Order {
  id: number;
  created_at: string;
  instacart_url: string | null;
  recipe_names: string[];
  top_recipe_image: string | null;
  total_price: number | null;
  items_data: { title: string };
}

type ViewMode = 'card' | 'list';

const orderName = (order: Order) => order.recipe_names?.[0] || order.items_data?.title || 'Shopping List';

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' });

export default function OrderHistory() {
  const notify = useNotify();
  const { refreshCart } = useCartContext();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('card');
  const [pricing, setPricing] = useState<Order | null>(null);
  const [price, setPrice] = useState('');
  const [deleting, setDeleting] = useState<Order | null>(null);

  const load = useCallback(async () => {
    setError('');
    try {
      setOrders(await send<Order[]>('/cart/order-history/'));
    } catch (e) {
      setError(getShortErrorMessage(e as APIError));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const attempt = async (action: () => Promise<void>) => {
    try {
      await action();
    } catch (e) {
      notify(getShortErrorMessage(e as APIError), 'error');
    }
  };

  const reorder = (order: Order) =>
    attempt(async () => {
      await send(`/cart/reorder/${order.id}/`, 'POST');
      await refreshCart();
      notify('Order added to your cart');
    });

  const savePrice = (event: FormEvent) => {
    event.preventDefault();
    if (!pricing || !(parseFloat(price) >= 0)) return;
    const total_price = parseFloat(price);
    attempt(async () => {
      await send(`/cart/order-history/${pricing.id}/set-price/`, 'POST', { price: total_price });
      setOrders(prev => prev && prev.map(o => (o.id === pricing.id ? { ...o, total_price } : o)));
      setPricing(null);
    });
  };

  const confirmDelete = () => {
    if (!deleting) return;
    const { id } = deleting;
    setDeleting(null);
    attempt(async () => {
      await send(`/cart/order-history/${id}/delete/`, 'DELETE');
      setOrders(prev => prev && prev.filter(o => o.id !== id));
    });
  };

  if (!orders) {
    return error ? <ErrorState message={error} onRetry={load} /> : <LoadingState label="Loading orders…" />;
  }

  return (
    <Box sx={{ maxWidth: 800, mx: 'auto' }}>
      <PageHeader
        title="Order history"
        actions={
          <ToggleButtonGroup size="small" exclusive value={viewMode} onChange={(_, v: ViewMode | null) => v && setViewMode(v)}>
            <ToggleButton value="card" aria-label="Card view"><ViewModule fontSize="small" /></ToggleButton>
            <ToggleButton value="list" aria-label="List view"><ViewList fontSize="small" /></ToggleButton>
          </ToggleButtonGroup>
        }
      />

      {orders.length === 0 ? (
        <EmptyState
          title="No orders yet"
          description="Orders you send to Instacart show up here."
          action={<Button component={Link} to="/cart" variant="contained">Go to cart</Button>}
        />
      ) : orders.map(order => {
        const count = order.recipe_names?.length || 0;
        const card = viewMode === 'card';
        return (
          <Card key={order.id} sx={{ mb: card ? 2 : 1, display: 'flex', flexDirection: { xs: 'column', sm: 'row' } }}>
            {card && order.top_recipe_image && (
              <CardMedia component="img" image={order.top_recipe_image} alt="" sx={{ width: { sm: 160 }, height: { xs: 140, sm: 'auto' } }} />
            )}
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <CardContent sx={{ pb: 0 }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2 }}>
                  <Box>
                    <Typography variant="h3" component="h2">{orderName(order)}</Typography>
                    <Typography variant="body2" color="text.secondary">{count === 1 ? '1 recipe' : `${count} recipes`}</Typography>
                  </Box>
                  <Box sx={{ textAlign: 'right' }}>
                    <Typography variant="body2" color="text.secondary">{formatDate(order.created_at)}</Typography>
                    {order.total_price != null && (
                      <Typography variant="subtitle2">${Number(order.total_price).toFixed(2)}</Typography>
                    )}
                  </Box>
                </Box>
                {card && count > 0 && (
                  <Box component="ul" sx={{ my: 1, pl: 2.5, color: 'text.secondary', typography: 'body2' }}>
                    {order.recipe_names.map((name, index) => <li key={index}>{name}</li>)}
                  </Box>
                )}
              </CardContent>
              <CardActions sx={{ flexWrap: 'wrap', px: 1 }}>
                <Button size="small" onClick={() => reorder(order)}>Reorder</Button>
                <Button size="small" onClick={() => { setPricing(order); setPrice(order.total_price?.toString() || ''); }}>Set price</Button>
                {order.instacart_url && (
                  <Button size="small" href={order.instacart_url} target="_blank" rel="noopener noreferrer">View on Instacart</Button>
                )}
                <Button size="small" color="error" onClick={() => setDeleting(order)}>Delete</Button>
              </CardActions>
            </Box>
          </Card>
        );
      })}

      <Dialog open={!!pricing} onClose={() => setPricing(null)}>
        <form onSubmit={savePrice}>
          <DialogTitle>Set order price</DialogTitle>
          <DialogContent>
            <TextField
              autoFocus
              fullWidth
              margin="dense"
              label="Price ($)"
              type="number"
              value={price}
              onChange={e => setPrice(e.target.value)}
              slotProps={{ htmlInput: { min: 0, step: '0.01' } }}
            />
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setPricing(null)}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={!price}>Save</Button>
          </DialogActions>
        </form>
      </Dialog>

      <Dialog open={!!deleting} onClose={() => setDeleting(null)}>
        <DialogTitle>Delete this order?</DialogTitle>
        <DialogActions>
          <Button onClick={() => setDeleting(null)}>Cancel</Button>
          <Button color="error" variant="contained" onClick={confirmDelete}>Delete</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
