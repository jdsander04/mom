import { useCallback, useEffect, useState } from 'react';
import type { FormEvent, MutableRefObject } from 'react';
import { Box, Button, ButtonBase, InputAdornment, Link, Skeleton, TextField, Typography } from '@mui/material';
import { Search } from '@mui/icons-material';
import { shoppingApi, type WalmartResult } from '../../services/shoppingApi';
import { getShortErrorMessage, type APIError } from '../../utils/errorHandler';
import type { ShoppingItem } from '../../types/cart';
import { useNotify } from '../common/notify';
import { money } from '../../utils/format';

interface Props {
  item: ShoppingItem;
  canSearch: boolean;
  /** Results by query, so going back to an item does not use up another search. */
  cache: MutableRefObject<Map<string, WalmartResult[]>>;
  onSaved: () => void;
}

const grid = { display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', sm: '1fr 1fr 1fr' }, gap: 1.5 };

/** Pick the Walmart product to buy for one ingredient. Remount (key) per item. */
export default function ProductPicker({ item, canSearch, cache, onSaved }: Props) {
  const notify = useNotify();
  const [query, setQuery] = useState(item.name);
  const [results, setResults] = useState<WalmartResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [link, setLink] = useState('');

  const search = useCallback(async (text: string) => {
    const known = cache.current.get(text);
    if (known) {
      setResults(known);
      return;
    }
    setSearching(true);
    try {
      const found = await shoppingApi.searchWalmart(text);
      cache.current.set(text, found);
      setResults(found);
    } catch (e) {
      notify(getShortErrorMessage(e as APIError), 'error');
      setResults(null);
    } finally {
      setSearching(false);
    }
  }, [cache, notify]);

  // Searches are limited each month: one when the item is opened, then only on request.
  useEffect(() => {
    if (canSearch) search(item.name);
  }, [canSearch, item.name, search]);

  const save = async (product: string, details?: { title: string; price: number | null; image: string }) => {
    setSaving(true);
    try {
      await shoppingApi.setWalmartProduct(item.name, product, details);
      onSaved();
    } catch (e) {
      notify(getShortErrorMessage(e as APIError), 'error');
      setSaving(false);
    }
  };

  const submitSearch = (e: FormEvent) => {
    e.preventDefault();
    if (query.trim()) search(query.trim());
  };

  const submitLink = (e: FormEvent) => {
    e.preventDefault();
    if (link.trim()) save(link.trim());
  };

  return (
    <Box sx={{ py: 2 }}>
      {canSearch && (
        <Box component="form" onSubmit={submitSearch} sx={{ display: 'flex', gap: 1, mb: 2 }}>
          <TextField
            fullWidth
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            slotProps={{
              htmlInput: { 'aria-label': 'Search Walmart' },
              input: { startAdornment: <InputAdornment position="start"><Search fontSize="small" /></InputAdornment> },
            }}
          />
          <Button type="submit" variant="outlined" disabled={searching || !query.trim()}>Search</Button>
        </Box>
      )}

      {searching ? (
        <Box sx={grid} role="status" aria-label="Searching Walmart">
          {[0, 1, 2, 3, 4, 5].map((n) => <Skeleton key={n} variant="rounded" height={200} />)}
        </Box>
      ) : results && (
        results.length ? (
          <Box sx={grid}>
            {results.map((r) => {
              const chosen = item.walmart?.item_id === r.item_id;
              return (
                <ButtonBase
                  key={r.item_id}
                  disabled={saving}
                  aria-pressed={chosen}
                  onClick={() => save(r.item_id, { title: r.name, price: r.price, image: r.image })}
                  sx={{
                    display: 'flex', flexDirection: 'column', alignItems: 'stretch', justifyContent: 'flex-start',
                    textAlign: 'left', p: 1.25, borderRadius: 3, border: 2, borderColor: chosen ? 'primary.main' : 'divider',
                    '&:hover': { borderColor: 'primary.main', bgcolor: '#f6faf6' },
                    '&.Mui-focusVisible': { borderColor: 'primary.main', boxShadow: '0 0 0 3px rgba(46,125,50,0.3)' },
                  }}
                >
                  <Box sx={{ height: 104, mb: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: '#fff' }}>
                    {r.image && <Box component="img" src={r.image} alt="" referrerPolicy="no-referrer" sx={{ maxWidth: '100%', maxHeight: '100%' }} />}
                  </Box>
                  {r.price != null && <Typography variant="subtitle2">{money(r.price)}</Typography>}
                  <Typography variant="body2" sx={{ display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', lineHeight: 1.35 }}>
                    {r.name}
                  </Typography>
                </ButtonBase>
              );
            })}
          </Box>
        ) : <Typography color="text.secondary">No products found. Try different words.</Typography>
      )}

      <Box sx={{ mt: 3, pt: 2, borderTop: 1, borderColor: 'divider' }}>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          Not here? Find it on{' '}
          <Link href={`https://www.walmart.com/search?q=${encodeURIComponent(query)}`} target="_blank" rel="noopener noreferrer">
            walmart.com
          </Link>
          {' '}and paste its link.
        </Typography>
        <Box component="form" onSubmit={submitLink} sx={{ display: 'flex', gap: 1 }}>
          <TextField fullWidth value={link} onChange={(e) => setLink(e.target.value)} placeholder="Product link"
            slotProps={{ htmlInput: { 'aria-label': `Walmart link for ${item.name}` } }} />
          <Button type="submit" variant="outlined" disabled={saving || !link.trim()}>Save</Button>
        </Box>
      </Box>
    </Box>
  );
}
