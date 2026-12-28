import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Alert, Box, Button, TextField, Typography } from '@mui/material';
import { apiService } from '../../../services/api';
import { getShortErrorMessage, type APIError } from '../../../utils/errorHandler';
import { useNotify } from '../../common/notify';
import Section from './Section';

interface Status { connected: boolean; email: string; error: string }

/** Recipe imports on the person's own ChatGPT plan. */
export default function ChatGPTSection() {
  const notify = useNotify();
  const [status, setStatus] = useState<Status | null>(null);
  const [signInUrl, setSignInUrl] = useState('');
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    apiService.get<Status>('/chatgpt/')
      .then(({ data }) => setStatus(data))
      .catch(() => notify("Couldn't check the ChatGPT sign-in", 'error'));
  }, [notify]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      notify(getShortErrorMessage(e as APIError), 'error');
    } finally {
      setBusy(false);
    }
  };

  const start = () => run(async () => {
    setSignInUrl((await apiService.post<{ url: string }>('/chatgpt/start/')).data.url);
  });

  const finish = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      setStatus((await apiService.post<Status>('/chatgpt/finish/', { url: address })).data);
      setSignInUrl('');
      setAddress('');
    });
  };

  const disconnect = () => run(async () => {
    setStatus((await apiService.delete<Status>('/chatgpt/')).data);
  });

  return (
    <Section title="ChatGPT" description="Read recipe photos and links using your own ChatGPT plan.">
      {!status ? null : status.connected ? (
        <Box>
          {status.error ? (
            <Alert severity="warning" sx={{ mb: 2 }}>
              The last request did not use your plan, so the server's key was used. {status.error}
            </Alert>
          ) : (
            <Alert severity="success" sx={{ mb: 2 }}>Using your ChatGPT plan{status.email ? ` (${status.email})` : ''}.</Alert>
          )}
          <Button color="error" variant="outlined" onClick={disconnect} disabled={busy}>Disconnect</Button>
        </Box>
      ) : !signInUrl ? (
        <Button variant="contained" onClick={start} disabled={busy}>Sign in with ChatGPT</Button>
      ) : (
        <Box component="form" onSubmit={finish}>
          <Box component="ol" sx={{ pl: 2.5, mt: 0, typography: 'body2', '& li': { mb: 1.5 } }}>
            <li>
              <Button variant="contained" size="small" href={signInUrl} target="_blank" rel="noopener noreferrer">
                Open OpenAI and approve
              </Button>
            </li>
            <li>Your browser then shows a page that won't load. That is expected. Copy its whole address.</li>
            <li>Paste it here.</li>
          </Box>
          <TextField fullWidth value={address} onChange={(e) => setAddress(e.target.value)} placeholder="http://127.0.0.1:47823/auth/callback?..."
            slotProps={{ htmlInput: { 'aria-label': 'Address from your browser' } }} />
          <Box sx={{ display: 'flex', gap: 1, mt: 1.5 }}>
            <Button type="submit" variant="contained" disabled={busy || !address.trim()} loading={busy}>Finish sign-in</Button>
            <Button color="inherit" onClick={() => setSignInUrl('')}>Cancel</Button>
          </Box>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Only your account uses your plan.</Typography>
        </Box>
      )}
    </Section>
  );
}
