import { useState } from 'react';
import { Avatar, Box, Button, IconButton, ListItem, Menu, MenuItem, Typography } from '@mui/material';
import { Add, MoreVert, Remove, ShoppingBasketOutlined } from '@mui/icons-material';
import { formatAmount } from '../../services/shoppingApi';
import type { ShoppingItem } from '../../types/cart';
import { capitalize, money } from '../../utils/format';

interface Props {
  item: ShoppingItem;
  quantity: number;
  onQuantity: (quantity: number) => void;
  onChoose: () => void;
  onForget: () => void;
  onRemove: () => void;
}

/** One thing to buy, with the Walmart product chosen for it. */
export default function ShoppingRow({ item, quantity, onQuantity, onChoose, onForget, onRemove }: Props) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const product = item.walmart;
  const pick = (action: () => void) => () => {
    setAnchor(null);
    action();
  };

  return (
    <ListItem disableGutters sx={{ gap: 1.5, py: 1.25, alignItems: 'flex-start', borderBottom: 1, borderColor: 'divider' }}>
      <Avatar
        variant="rounded"
        src={product?.image || undefined}
        alt=""
        slotProps={{ img: { referrerPolicy: 'no-referrer', style: { objectFit: 'contain' } } }}
        sx={{
          width: 52, height: 52,
          bgcolor: product?.image ? '#fff' : product ? '#e8f3e9' : '#f1f3f4',
          color: product ? 'primary.main' : 'text.disabled',
          border: product?.image ? 1 : 0, borderColor: 'divider',
        }}
      >
        <ShoppingBasketOutlined />
      </Avatar>

      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="subtitle1" sx={{ lineHeight: 1.35 }}>{capitalize(item.name)}</Typography>
        <Typography variant="body2" color="text.secondary">
          {formatAmount(item.quantity, item.unit) || 'Some'} needed
        </Typography>
        {product && (
          <>
            <Typography variant="body2" noWrap title={product.title} sx={{ mt: 0.5 }}>
              {product.title || 'Saved from your link'}
            </Typography>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mt: 0.75 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', border: 1, borderColor: 'divider', borderRadius: 5 }}>
                <IconButton size="small" aria-label={`Fewer ${item.name}`} disabled={quantity <= 1} onClick={() => onQuantity(quantity - 1)}>
                  <Remove fontSize="small" />
                </IconButton>
                <Typography variant="body2" sx={{ minWidth: 24, textAlign: 'center', fontWeight: 600 }}>{quantity}</Typography>
                <IconButton size="small" aria-label={`More ${item.name}`} disabled={quantity >= 99} onClick={() => onQuantity(quantity + 1)}>
                  <Add fontSize="small" />
                </IconButton>
              </Box>
              {product.price != null && <Typography variant="subtitle2">{money(product.price * quantity)}</Typography>}
            </Box>
          </>
        )}
      </Box>

      {!product && (
        <Button variant="outlined" size="small" onClick={onChoose} aria-label={`Choose ${item.name}`} sx={{ alignSelf: 'center', borderRadius: 5 }}>
          Choose
        </Button>
      )}
      <IconButton size="small" aria-label={`Options for ${item.name}`} onClick={(e) => setAnchor(e.currentTarget)} sx={{ alignSelf: 'center', mr: -0.5 }}>
        <MoreVert fontSize="small" />
      </IconButton>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}>
        {product && <MenuItem onClick={pick(onChoose)}>Change product</MenuItem>}
        {product && (
          <MenuItem component="a" href={`https://www.walmart.com/ip/${product.item_id}`} target="_blank" rel="noopener noreferrer" onClick={() => setAnchor(null)}>
            View on Walmart
          </MenuItem>
        )}
        {product && <MenuItem onClick={pick(onForget)}>Forget product</MenuItem>}
        <MenuItem onClick={pick(onRemove)} sx={{ color: 'error.main' }}>Remove from list</MenuItem>
      </Menu>
    </ListItem>
  );
}
