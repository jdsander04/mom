import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import {
  Box, Button, Card, CardContent, CircularProgress, Divider, List, ListItem, ListItemText,
  TextField, Typography,
} from '@mui/material';
import { send } from '../../services/send';
import { getShortErrorMessage, type APIError } from '../../utils/errorHandler';
import PageHeader from '../common/PageHeader';
import LoadingState from '../common/LoadingState';
import ErrorState from '../common/ErrorState';
import { useNotify } from '../common/notify';

type Nutrient = { id: number; name: string; description?: string; value?: number };
// The backend may serialize Decimal fields as strings.
type RawBudget = { weekly_budget?: number | string; spent?: number | string } | null | undefined;
type Budget = { weekly_budget: number; spent: number };
type Totals = { totals?: Record<string, number>; calories?: number | string };

const toBudget = (b: RawBudget): Budget => ({
  weekly_budget: Number(b?.weekly_budget ?? 0) || 0,
  spent: Number(b?.spent ?? 0) || 0,
});

// camelCase / snake_case / kebab-case to Title Case
const formatLabel = (key: string) =>
  key
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .trim()
    .split(/\s+/)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');

export default function Health() {
  const notify = useNotify();
  const [data, setData] = useState<{ nutrients: Nutrient[]; budget: Budget } | null>(null);
  const [totals, setTotals] = useState<Totals | null>(null);
  const [error, setError] = useState('');
  // Deliberately not prefilled: a new budget has to be entered explicitly.
  const [input, setInput] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const json = await send<{ nutrients?: Nutrient[]; budget?: RawBudget }>('/health/');
      setData({ nutrients: json.nutrients || [], budget: toBudget(json.budget) });
    } catch (e) {
      setError(getShortErrorMessage(e as APIError));
      return;
    }
    // Totals are optional; the page works without them.
    send<Totals>('/health/nutrition-totals/').then(setTotals, () => setTotals(null));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const saveBudget = async (event: FormEvent) => {
    event.preventDefault();
    const weekly_budget = parseFloat(input);
    if (!(weekly_budget >= 0)) return;
    try {
      const budget = toBudget(await send<RawBudget>('/health/budget/', 'POST', { weekly_budget }));
      setData(prev => prev && { ...prev, budget });
      setInput('');
      notify('Budget saved');
    } catch (e) {
      notify(getShortErrorMessage(e as APIError), 'error');
    }
  };

  if (!data) {
    return error ? <ErrorState message={error} onRetry={load} /> : <LoadingState />;
  }

  const { nutrients, budget } = data;
  const hasBudget = budget.weekly_budget > 0;
  const percent = hasBudget ? (budget.spent / budget.weekly_budget) * 100 : 0;

  return (
    <Box sx={{ maxWidth: 960, mx: 'auto' }}>
      <PageHeader title="Health and budget" subtitle="Track your nutrients and weekly spending" />

      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: 2, alignItems: 'start' }}>
        <Card>
          <CardContent>
            <Typography variant="h3" component="h2" sx={{ mb: 2 }}>Budget</Typography>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 3 }}>
              <Box sx={{ position: 'relative', display: 'inline-flex' }}>
                <CircularProgress
                  variant="determinate"
                  size={140}
                  thickness={5}
                  value={100}
                  sx={{ color: 'divider' }}
                />
                <CircularProgress
                  variant="determinate"
                  size={140}
                  thickness={5}
                  value={Math.min(100, percent)}
                  color={percent < 50 ? 'success' : percent < 90 ? 'warning' : 'error'}
                  aria-label="Budget used"
                  sx={{ position: 'absolute', left: 0 }}
                />
                <Box sx={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                  <Typography variant="h3" component="p">${budget.spent.toFixed(2)}</Typography>
                  <Typography variant="caption" color="text.secondary">spent</Typography>
                </Box>
              </Box>

              <Box sx={{ flex: '1 1 160px' }}>
                <Typography variant="body2" color="text.secondary">Weekly budget</Typography>
                <Typography variant="h2" component="p">{hasBudget ? `$${budget.weekly_budget.toFixed(2)}` : 'Not set'}</Typography>
                {hasBudget && <Typography variant="caption" color="text.secondary">{percent.toFixed(0)}% used</Typography>}
              </Box>
            </Box>

            <Box component="form" onSubmit={saveBudget} sx={{ display: 'flex', gap: 1, mt: 3 }}>
              <TextField
                fullWidth
                type="number"
                label="Set weekly budget"
                placeholder="e.g. 50"
                value={input}
                onChange={e => setInput(e.target.value)}
                slotProps={{ htmlInput: { min: 0, step: '0.01' } }}
              />
              <Button type="submit" variant="contained" disabled={!input}>Save</Button>
            </Box>
          </CardContent>
        </Card>

        <Card>
          <CardContent>
            <Typography variant="h3" component="h2">Nutrients</Typography>
            {nutrients.length > 0 && (
              <>
                <List dense>
                  {nutrients.map(n => (
                    <ListItem key={n.id} disableGutters>
                      <ListItemText primary={`${n.name}${n.value != null ? ` — ${n.value}` : ''}`} secondary={n.description} />
                    </ListItem>
                  ))}
                </List>
                <Divider />
              </>
            )}
            <Typography variant="subtitle2" sx={{ mt: 2 }}>Aggregated totals</Typography>
            {totals?.totals ? (
              <List dense>
                {Object.entries({ ...totals.totals, calories: Number(totals.calories ?? 0) }).map(([key, value]) => (
                  <ListItem key={key} disableGutters divider sx={{ justifyContent: 'space-between', gap: 2 }}>
                    <Typography variant="body2">{formatLabel(key)}</Typography>
                    <Typography variant="body2" color="text.secondary">{Number(Number(value).toFixed(3))}</Typography>
                  </ListItem>
                ))}
              </List>
            ) : (
              <Typography variant="body2" color="text.secondary">Totals not available</Typography>
            )}
          </CardContent>
        </Card>
      </Box>
    </Box>
  );
}
