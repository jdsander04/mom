import { useCallback, useState } from 'react';
import type { FormEvent } from 'react';
import { Box, Button, Card, IconButton, List, ListItem, ListItemText, TextField } from '@mui/material';
import { Delete } from '@mui/icons-material';
import PageHeader from '../common/PageHeader';
import EmptyState from '../common/EmptyState';
import LoadingState from '../common/LoadingState';
import ErrorState from '../common/ErrorState';
import { useNotify } from '../common/notify';
import { shoppingApi, useLoadOnFocus } from '../../services/shoppingApi';
import { getShortErrorMessage, type APIError } from '../../utils/errorHandler';
import type { PantryItem } from '../../types/cart';

export default function Pantry() {
  const notify = useNotify();
  const [items, setItems] = useState<PantryItem[] | null>(null);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems(await shoppingApi.getPantry());
      setError('');
    } catch (e) {
      setError(getShortErrorMessage(e as APIError));
    }
  }, []);

  useLoadOnFocus(load);

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    setAdding(true);
    try {
      await shoppingApi.addPantryItem(name.trim());
      setName('');
      await load();
    } catch (e) {
      notify(getShortErrorMessage(e as APIError), 'error');
    } finally {
      setAdding(false);
    }
  };

  const remove = async (item: PantryItem) => {
    try {
      await shoppingApi.removePantryItem(item.id);
      setItems(prev => prev && prev.filter(i => i.id !== item.id));
    } catch (e) {
      notify(`Couldn't remove ${item.name}: ${getShortErrorMessage(e as APIError)}`, 'error');
    }
  };

  if (!items) {
    return error ? <ErrorState message={error} onRetry={load} /> : <LoadingState label="Loading your pantry…" />;
  }

  return (
    <Box sx={{ maxWidth: 640, mx: 'auto' }}>
      <PageHeader title="Pantry" subtitle="Things you already have. They're left off your shopping list and Instacart orders." />
      {error && <ErrorState title="Couldn't refresh" message={error} onRetry={load} />}

      <Box component="form" onSubmit={add} sx={{ display: 'flex', gap: 1, mb: 3 }}>
        <TextField fullWidth label="Add an item" value={name} onChange={e => setName(e.target.value)} />
        <Button type="submit" variant="contained" disabled={adding || !name.trim()}>Add</Button>
      </Box>

      {items.length === 0 ? (
        <EmptyState title="Your pantry is empty" description="Add staples like salt, oil or flour." />
      ) : (
        <Card>
          <List disablePadding>
            {[...items].sort((a, b) => a.name.localeCompare(b.name)).map(item => (
              <ListItem
                key={item.id}
                divider
                sx={{ minHeight: 56 }}
                secondaryAction={
                  <IconButton edge="end" aria-label={`Remove ${item.name}`} onClick={() => remove(item)}>
                    <Delete />
                  </IconButton>
                }
              >
                <ListItemText primary={item.name} />
              </ListItem>
            ))}
          </List>
        </Card>
      )}
    </Box>
  );
}
