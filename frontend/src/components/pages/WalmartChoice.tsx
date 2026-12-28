import { useState } from 'react';
import type { FormEvent } from 'react';
import {
  Avatar, Box, Button, CircularProgress, IconButton, Link, List, ListItemAvatar, ListItemButton, ListItemText,
  TextField, Typography,
} from '@mui/material';
import { Add, Remove } from '@mui/icons-material';
import { shoppingApi, type WalmartResult } from '../../services/shoppingApi';
import { getShortErrorMessage, type APIError } from '../../utils/errorHandler';
import type { ShoppingItem } from '../../types/cart';
import { useNotify } from '../common/notify';

interface Props {
  item: ShoppingItem;
  quantity: number;
  onQuantity: (quantity: number) => void;
  onSaved: () => void;
  canSearch: boolean;
}

/** Which Walmart product to buy for one ingredient, and how many. */
export default function WalmartChoice({ item, quantity, onQuantity, onSaved, canSearch }: Props) {
  const notify = useNotify();
  const [editing, setEditing] = useState(false);
  const [link, setLink] = useState('');
  const [results, setResults] = useState<WalmartResult[] | null>(null);
  const [searching, setSearching] = useState(false);

  // Searches are limited each month, so only on request.
  const search = async () => {
    setSearching(true);
    try {
      setResults(await shoppingApi.searchWalmart(item.name));
    } catch (e) {
      notify(getShortErrorMessage(e as APIError), 'error');
    } finally {
      setSearching(false);
    }
  };

  const save = async (product: string) => {
    try {
      await shoppingApi.setWalmartProduct(item.name, product);
      setEditing(false);
      setLink('');
      setResults(null);
      onSaved();
    } catch (e) {
      notify(getShortErrorMessage(e as APIError), 'error');
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (link.trim()) save(link.trim());
  };

  if (editing) {
    return (
      <Box component="form" onSubmit={submit} sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, width: '100%', mt: 0.5 }}>
        <TextField autoFocus value={link} onChange={(e) => setLink(e.target.value)} placeholder="Paste the Walmart product link"
          slotProps={{ htmlInput: { 'aria-label': `Walmart link for ${item.name}` } }} sx={{ flex: '1 1 220px' }} />
        <Button type="submit" variant="outlined" disabled={!link.trim()}>Save</Button>
        {item.walmart_id && <Button color="error" onClick={() => save('')}>Forget</Button>}
        <Button color="inherit" onClick={() => setEditing(false)}>Cancel</Button>
      </Box>
    );
  }

  if (results) {
    return (
      <Box sx={{ width: '100%' }}>
        <List dense aria-label={`Walmart products for ${item.name}`}>
          {results.map((r) => (
            <ListItemButton key={r.item_id} onClick={() => save(r.item_id)} sx={{ px: 1 }}>
              <ListItemAvatar>
                <Avatar variant="rounded" src={r.image} alt="" imgProps={{ referrerPolicy: 'no-referrer' }} />
              </ListItemAvatar>
              <ListItemText primary={r.name} secondary={r.price != null ? `$${r.price.toFixed(2)}` : undefined} />
            </ListItemButton>
          ))}
        </List>
        {!results.length && <Typography variant="body2">Nothing found. Add a product link instead.</Typography>}
        <Button color="inherit" size="small" onClick={() => setResults(null)}>Cancel</Button>
      </Box>
    );
  }

  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 1.5, typography: 'body2' }}>
      {item.walmart_id ? (
        <>
          <Box sx={{ display: 'flex', alignItems: 'center' }}>
            <IconButton size="small" aria-label={`Fewer ${item.name}`} disabled={quantity <= 1} onClick={() => onQuantity(quantity - 1)}>
              <Remove fontSize="small" />
            </IconButton>
            <Typography variant="body2" sx={{ minWidth: 24, textAlign: 'center' }}>{quantity}</Typography>
            <IconButton size="small" aria-label={`More ${item.name}`} disabled={quantity >= 99} onClick={() => onQuantity(quantity + 1)}>
              <Add fontSize="small" />
            </IconButton>
          </Box>
          <Link href={`https://www.walmart.com/ip/${item.walmart_id}`} target="_blank" rel="noopener noreferrer">View product</Link>
          {canSearch && <Link component="button" type="button" disabled={searching} onClick={search}>Other matches</Link>}
          <Link component="button" type="button" onClick={() => setEditing(true)}>Change link</Link>
        </>
      ) : (
        <>
          {canSearch && (searching
            ? <CircularProgress size={16} aria-label="Searching" />
            : <Link component="button" type="button" onClick={search}>Find products</Link>)}
          <Link href={`https://www.walmart.com/search?q=${encodeURIComponent(item.name)}`} target="_blank" rel="noopener noreferrer">
            Find on Walmart
          </Link>
          <Link component="button" type="button" onClick={() => setEditing(true)}>Add product link</Link>
        </>
      )}
    </Box>
  );
}
