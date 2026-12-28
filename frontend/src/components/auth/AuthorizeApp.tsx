import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Alert, Box, Button, Card, CardContent, Typography } from '@mui/material';
import { apiService } from '../../services/api';
import { getShortErrorMessage, type APIError } from '../../utils/errorHandler';
import LoadingState from '../common/LoadingState';

/** The page an app such as ChatGPT sends the browser to, to ask for access. */
export default function AuthorizeApp() {
  const { search } = useLocation();
  const [app, setApp] = useState<{ name: string; host: string } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    sessionStorage.removeItem('returnTo');
    apiService.get<{ name: string; host: string }>(`/oauth/approve/${search}`)
      .then(({ data }) => setApp(data))
      .catch((e) => setError(getShortErrorMessage(e as APIError)));
  }, [search]);

  const answer = async (allow: boolean) => {
    setBusy(true);
    try {
      const request = Object.fromEntries(new URLSearchParams(search));
      const { data } = await apiService.post<{ redirect: string }>('/oauth/approve/', { ...request, allow });
      window.location.assign(data.redirect);
    } catch (e) {
      setError(getShortErrorMessage(e as APIError));
      setBusy(false);
    }
  };

  return (
    <Box sx={{ maxWidth: 440, mx: 'auto', mt: 6, px: 2 }}>
      {error ? (
        <Alert severity="error">{error} Start connecting again from the app.</Alert>
      ) : !app ? (
        <LoadingState />
      ) : (
        <Card>
          <CardContent sx={{ p: 3 }}>
            <Typography variant="h2" component="h1" sx={{ mb: 1.5 }}>Let {app.name} use your Mom account?</Typography>
            <Typography color="text.secondary" sx={{ mb: 1 }}>
              It can read and change your recipes, meal plan, cart, shopping list, pantry and notes.
              It cannot change your password, keys or household.
            </Typography>
            <Typography color="text.secondary" sx={{ mb: 3 }}>
              You will be sent back to <strong>{app.host}</strong>. Only allow this if you just started connecting it.
            </Typography>
            <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end' }}>
              <Button color="inherit" disabled={busy} onClick={() => answer(false)}>Cancel</Button>
              <Button variant="contained" disabled={busy} onClick={() => answer(true)}>Allow</Button>
            </Box>
          </CardContent>
        </Card>
      )}
    </Box>
  );
}
