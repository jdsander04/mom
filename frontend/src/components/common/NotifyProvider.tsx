import { useCallback, useState } from 'react';
import type { ReactNode } from 'react';
import { Alert, Snackbar } from '@mui/material';
import type { AlertColor } from '@mui/material';
import { NotifyContext } from './notify';

const NotifyProvider = ({ children }: { children: ReactNode }) => {
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState<{ id: number; message: string; severity: AlertColor }>({
    id: 0,
    message: '',
    severity: 'success',
  });

  const notify = useCallback((message: string, severity: AlertColor = 'success') => {
    setNotice((prev) => ({ id: prev.id + 1, message, severity }));
    setOpen(true);
  }, []);

  return (
    <NotifyContext.Provider value={notify}>
      {children}
      <Snackbar
        key={notice.id}
        open={open}
        autoHideDuration={4000}
        onClose={(_, reason) => reason !== 'clickaway' && setOpen(false)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert severity={notice.severity} variant="filled" onClose={() => setOpen(false)}>
          {notice.message}
        </Alert>
      </Snackbar>
    </NotifyContext.Provider>
  );
};

export default NotifyProvider;
