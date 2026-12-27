import { Button, Snackbar } from '@mui/material';
import type { CartRecipe, CartItem } from '../types/cart';

interface UndoPopupProps {
  type: 'recipe' | 'item' | 'bulk';
  data: CartRecipe | CartItem | CartItem[];
  onUndo: () => void;
  onDismiss: () => void;
}

export default function UndoPopup({ type, data, onUndo, onDismiss }: UndoPopupProps) {
  let message: string;
  if (type === 'recipe') {
    message = `Removed recipe: ${(data as CartRecipe).name}`;
  } else if (type === 'bulk') {
    const { length } = data as CartItem[];
    message = `Removed ${length} ingredient${length === 1 ? '' : 's'}`;
  } else {
    message = `Removed ingredient: ${(data as CartItem).name}`;
  }

  return (
    <Snackbar
      key={message}
      open
      autoHideDuration={5000}
      onClose={(_, reason) => reason !== 'clickaway' && onDismiss()}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      message={message}
      action={
        <>
          <Button color="inherit" size="small" onClick={onUndo}>Undo</Button>
          <Button color="inherit" size="small" onClick={onDismiss}>Dismiss</Button>
        </>
      }
    />
  );
}
