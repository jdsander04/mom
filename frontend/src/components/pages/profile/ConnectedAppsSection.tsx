import { useCallback, useEffect, useState } from 'react';
import { Button, List, ListItem, ListItemText, Typography } from '@mui/material';
import { apiService } from '../../../services/api';
import { useNotify } from '../../common/notify';
import Section from './Section';

interface Grant { id: number; name: string; created_at: string }

/** Apps allowed to use this account through OAuth. */
export default function ConnectedAppsSection() {
  const notify = useNotify();
  const [apps, setApps] = useState<Grant[]>([]);

  const load = useCallback(() => {
    apiService.get<Grant[]>('/oauth/grants/')
      .then(({ data }) => setApps(data))
      .catch(() => notify("Couldn't load connected apps", 'error'));
  }, [notify]);

  useEffect(load, [load]);

  const disconnect = async (id: number) => {
    try {
      await apiService.delete(`/oauth/grants/${id}/`);
      load();
    } catch {
      notify("Couldn't disconnect the app", 'error');
    }
  };

  return (
    <Section title="Connected apps" description={`To connect ChatGPT, add a custom MCP server with the address ${window.location.origin}/mcp and choose OAuth.`}>
      {apps.length === 0 ? (
        <Typography variant="body2" color="text.secondary">No apps connected.</Typography>
      ) : (
        <List disablePadding>
          {apps.map((app) => (
            <ListItem key={app.id} disableGutters secondaryAction={<Button color="error" onClick={() => disconnect(app.id)}>Disconnect</Button>}>
              <ListItemText primary={app.name} secondary={`Connected ${new Date(app.created_at).toLocaleDateString()}`} />
            </ListItem>
          ))}
        </List>
      )}
    </Section>
  );
}
