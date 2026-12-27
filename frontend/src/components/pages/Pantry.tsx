import { useCallback, useState } from 'react';
import type { FormEvent } from 'react';
import { Autocomplete, Box, Button, Card, IconButton, List, ListItem, ListItemText, TextField } from '@mui/material';
import { Delete } from '@mui/icons-material';
import PageHeader from '../common/PageHeader';
import EmptyState from '../common/EmptyState';
import LoadingState from '../common/LoadingState';
import ErrorState from '../common/ErrorState';
import { useNotify } from '../common/notify';
import { shoppingApi, useLoadOnFocus } from '../../services/shoppingApi';
import { getShortErrorMessage, type APIError } from '../../utils/errorHandler';
import type { PantryItem } from '../../types/cart';

const COMMON_ITEMS = [
  'Baking powder', 'Baking soda', 'Black pepper', 'Brown sugar', 'Butter', 'Canned tomatoes', 'Chicken broth',
  'Cinnamon', 'Cumin', 'Eggs', 'Flour', 'Garlic', 'Garlic powder', 'Honey', 'Ketchup', 'Milk', 'Mustard',
  'Olive oil', 'Onion powder', 'Onions', 'Oregano', 'Paprika', 'Pasta', 'Rice', 'Salt', 'Soy sauce', 'Sugar',
  'Tomato paste', 'Vanilla extract', 'Vegetable oil', 'Vinegar',
];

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

  const addItem = async (value: string) => {
    if (!value.trim() || adding) return;
    setAdding(true);
    try {
      await shoppingApi.addPantryItem(value.trim());
      setName('');
      await load();
    } catch (e) {
      notify(getShortErrorMessage(e as APIError), 'error');
    } finally {
      setAdding(false);
    }
  };

  const add = (event: FormEvent) => {
    event.preventDefault();
    addItem(name);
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

  const owned = new Set(items.map(item => item.name.toLowerCase()));
  const suggestions = COMMON_ITEMS.filter(item => !owned.has(item.toLowerCase()));

  return (
    <Box>
      <PageHeader title="Pantry" subtitle="Things you already have. They're left off your shopping list and Instacart orders." />
      {error && <ErrorState title="Couldn't refresh" message={error} onRetry={load} />}

      <Box component="form" onSubmit={add} sx={{ display: 'flex', gap: 1, mb: 3 }}>
        <Autocomplete
          fullWidth
          freeSolo
          openOnFocus
          options={suggestions}
          inputValue={name}
          onInputChange={(_, value) => setName(value)}
          value={null}
          // picking a suggestion adds it straight away; typed text is added on Enter by the form
          onChange={(_, value, reason) => reason === 'selectOption' && value && addItem(value)}
          renderInput={params => <TextField {...params} label="Add an item" />}
        />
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
