import { useState } from 'react';
import type { FormEvent } from 'react';
import { Box, Button, IconButton, Link, TextField, Typography } from '@mui/material';
import { Add, Remove } from '@mui/icons-material';
import { shoppingApi } from '../../services/shoppingApi';
import { getShortErrorMessage, type APIError } from '../../utils/errorHandler';
import type { ShoppingItem } from '../../types/cart';
import { useNotify } from '../common/notify';

interface Props {
  item: ShoppingItem;
  quantity: number;
  onQuantity: (quantity: number) => void;
  onSaved: () => void;
}

/** Which Walmart product to buy for one ingredient, and how many. */
export default function WalmartChoice({ item, quantity, onQuantity, onSaved }: Props) {
  const notify = useNotify();
  const [editing, setEditing] = useState(false);
  const [link, setLink] = useState('');

  const save = async (product: string) => {
    try {
      await shoppingApi.setWalmartProduct(item.name, product);
      setEditing(false);
      setLink('');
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
          <Link component="button" type="button" onClick={() => setEditing(true)}>Change</Link>
        </>
      ) : (
        <>
          <Link href={`https://www.walmart.com/search?q=${encodeURIComponent(item.name)}`} target="_blank" rel="noopener noreferrer">
            Find on Walmart
          </Link>
          <Link component="button" type="button" onClick={() => setEditing(true)}>Add product link</Link>
        </>
      )}
    </Box>
  );
}
