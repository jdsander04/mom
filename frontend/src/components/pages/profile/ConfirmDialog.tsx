import type { ReactNode } from 'react';
import { Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle } from '@mui/material';

export interface Confirmation {
  title: string;
  body: ReactNode;
  action: string;
  onConfirm: () => void;
}

const ConfirmDialog = ({ confirmation, onClose }: { confirmation: Confirmation | null; onClose: () => void }) => (
  <Dialog open={!!confirmation} onClose={onClose} maxWidth="xs" fullWidth>
    <DialogTitle>{confirmation?.title}</DialogTitle>
    <DialogContent>
      <DialogContentText>{confirmation?.body}</DialogContentText>
    </DialogContent>
    <DialogActions>
      <Button onClick={onClose}>Cancel</Button>
      <Button
        variant="contained"
        onClick={() => {
          confirmation?.onConfirm();
          onClose();
        }}
      >
        {confirmation?.action}
      </Button>
    </DialogActions>
  </Dialog>
);

export default ConfirmDialog;
