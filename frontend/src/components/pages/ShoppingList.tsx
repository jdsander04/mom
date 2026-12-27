import { useCallback, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Box, Button, Card, Checkbox, Collapse, List, ListItem, ListItemButton, ListItemIcon,
  ListItemText, Typography,
} from '@mui/material';
import { ExpandLess, ExpandMore } from '@mui/icons-material';
import { CARD_RULE } from '../../theme';
import PageHeader from '../common/PageHeader';
import EmptyState from '../common/EmptyState';
import LoadingState from '../common/LoadingState';
import ErrorState from '../common/ErrorState';
import { useNotify } from '../common/notify';
import { formatAmount, shoppingApi, useLoadOnFocus } from '../../services/shoppingApi';
import { getShortErrorMessage, type APIError } from '../../utils/errorHandler';
import type { ShoppingItem, ShoppingList as ShoppingData } from '../../types/cart';

const keyOf = (item: ShoppingItem) => item.item_ids.join('-');

function Row({ item, onToggle }: { item: ShoppingItem; onToggle: (item: ShoppingItem) => void }) {
  return (
    <ListItem disablePadding divider>
      <ListItemButton
        role="checkbox"
        aria-checked={item.checked}
        onClick={() => onToggle(item)}
        sx={{ minHeight: 60, borderRadius: 0, gap: 1 }}
      >
        <ListItemIcon sx={{ minWidth: 0 }}>
          <Checkbox edge="start" checked={item.checked} tabIndex={-1} disableRipple inputProps={{ 'aria-hidden': true }} />
        </ListItemIcon>
        <ListItemText
          primary={item.name}
          sx={{ textDecoration: item.checked ? 'line-through' : 'none', color: item.checked ? 'text.secondary' : 'text.primary' }}
        />
        <Typography variant="body2" color="text.secondary" sx={{ flexShrink: 0 }}>
          {formatAmount(item.quantity, item.unit)}
        </Typography>
      </ListItemButton>
    </ListItem>
  );
}

export default function ShoppingList() {
  const notify = useNotify();
  const [list, setList] = useState<ShoppingData | null>(null);
  const [error, setError] = useState('');
  const [showPantry, setShowPantry] = useState(false);
  // A response that started before the latest tick is stale and must not overwrite it.
  const version = useRef(0);
  const saving = useRef(0);

  const load = useCallback(async () => {
    const started = ++version.current;
    try {
      const data = await shoppingApi.getList();
      if (started !== version.current || saving.current > 0) return;
      setList(data);
      setError('');
    } catch (e) {
      setError(getShortErrorMessage(e as APIError));
    }
  }, []);

  useLoadOnFocus(load);

  const setChecked = (key: string, checked: boolean) => {
    const apply = (items: ShoppingItem[]) => items.map(i => (keyOf(i) === key ? { ...i, checked } : i));
    setList(prev => prev && { items: apply(prev.items), in_pantry: apply(prev.in_pantry) });
  };

  const toggle = async (item: ShoppingItem) => {
    const checked = !item.checked;
    version.current++;
    saving.current++;
    setChecked(keyOf(item), checked);
    try {
      await shoppingApi.setChecked(item.item_ids, checked);
    } catch (e) {
      setChecked(keyOf(item), !checked);
      notify(`Couldn't update ${item.name}: ${getShortErrorMessage(e as APIError)}`, 'error');
    } finally {
      if (--saving.current === 0) load();
    }
  };

  if (!list) {
    return error ? <ErrorState message={error} onRetry={load} /> : <LoadingState label="Loading your list…" />;
  }

  const aisles = [...new Set(list.items.map(i => i.aisle || 'Other'))].sort((a, b) => a.localeCompare(b));
  const done = list.items.filter(i => i.checked).length;

  return (
    <Box>
      <PageHeader
        title="Shopping list"
        subtitle={list.items.length ? `${done} of ${list.items.length} picked up` : undefined}
      />
      {error && <ErrorState title="Couldn't refresh" message={error} onRetry={load} />}

      {list.items.length === 0 && (
        <EmptyState
          title="Nothing to buy"
          description={list.in_pantry.length ? 'Everything in your cart is already in your pantry.' : 'Add recipes to your cart to build a list.'}
          action={<Button component={Link} to="/recipes" variant="contained">Browse recipes</Button>}
        />
      )}

      {aisles.map(aisle => (
        <Box key={aisle} component="section" sx={{ mb: 3 }}>
          <Card>
            <Typography variant="subtitle2" component="h2" color="primary.dark" sx={{ px: 2, py: 1.5, borderBottom: CARD_RULE, textTransform: 'capitalize' }}>
              {aisle}
            </Typography>
            <List disablePadding>
              {list.items
                .filter(i => (i.aisle || 'Other') === aisle)
                .sort((a, b) => Number(a.checked) - Number(b.checked) || a.name.localeCompare(b.name))
                .map(item => <Row key={keyOf(item)} item={item} onToggle={toggle} />)}
            </List>
          </Card>
        </Box>
      ))}

      {list.in_pantry.length > 0 && (
        <Box component="section">
          <Button
            fullWidth
            color="inherit"
            onClick={() => setShowPantry(v => !v)}
            aria-expanded={showPantry}
            endIcon={showPantry ? <ExpandLess /> : <ExpandMore />}
            sx={{ justifyContent: 'space-between', minHeight: 48 }}
          >
            In your pantry ({list.in_pantry.length})
          </Button>
          <Collapse in={showPantry}>
            <Card>
              <List disablePadding>
                {list.in_pantry.map(item => <Row key={keyOf(item)} item={item} onToggle={toggle} />)}
              </List>
            </Card>
          </Collapse>
        </Box>
      )}
    </Box>
  );
}
