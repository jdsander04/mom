import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Alert, Button, List, ListItem, ListItemText, Stack, TextField, Typography } from '@mui/material';
import { accountApi, errorMessage } from '../../../services/accountApi';
import type { ApiKey } from '../../../services/accountApi';
import { useNotify } from '../../common/notify';
import ErrorState from '../../common/ErrorState';
import LoadingState from '../../common/LoadingState';
import ConfirmDialog from './ConfirmDialog';
import type { Confirmation } from './ConfirmDialog';
import CopyField from './CopyField';
import Section from './Section';

const day = (iso: string) => new Date(iso).toLocaleDateString();

const ApiKeysSection = () => {
  const notify = useNotify();
  const [keys, setKeys] = useState<ApiKey[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<{ id: number; name: string; key: string } | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);

  const load = useCallback(async () => {
    setLoadError('');
    try {
      setKeys(await accountApi.getApiKeys());
    } catch (error) {
      setLoadError(errorMessage(error));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      setCreated(await accountApi.createApiKey(name.trim()));
      setName('');
      await load();
    } catch (error) {
      notify(errorMessage(error), 'error');
    } finally {
      setCreating(false);
    }
  };

  const revoke = async (key: ApiKey) => {
    try {
      await accountApi.revokeApiKey(key.id);
      if (created?.id === key.id) setCreated(null);
      await load();
      notify('Key revoked');
    } catch (error) {
      notify(errorMessage(error), 'error');
    }
  };

  return (
    <Section
      title="AI agent access"
      description="Create a key to let an AI agent use your recipes, meal plan, cart and pantry. It cannot change your account or household."
    >
      <Stack spacing={2}>
        <Stack component="form" direction="row" spacing={1} onSubmit={create}>
          <TextField label="Key name" value={name} onChange={(e) => setName(e.target.value)} fullWidth />
          <Button type="submit" variant="outlined" disabled={creating || !name.trim()} sx={{ flexShrink: 0 }}>
            Create key
          </Button>
        </Stack>

        {created && (
          <Stack spacing={1.5}>
            <Alert severity="warning" onClose={() => setCreated(null)}>
              Copy the key for “{created.name}” now. It will not be shown again.
            </Alert>
            <CopyField label="API key" value={created.key} />
            <CopyField
              label="Claude Code command"
              value={`claude mcp add --transport http mom ${window.location.origin}/mcp --header "Authorization: Bearer ${created.key}"`}
            />
          </Stack>
        )}

        {loadError ? (
          <ErrorState message={loadError} onRetry={load} />
        ) : !keys ? (
          <LoadingState />
        ) : keys.length === 0 ? (
          <Typography variant="body2" color="text.secondary">No keys yet.</Typography>
        ) : (
          <List dense disablePadding>
            {keys.map((key) => (
              <ListItem
                key={key.id}
                disableGutters
                divider
                secondaryAction={(
                  <Button color="error"
                    size="small"
                    onClick={() => setConfirmation({
                      title: `Revoke “${key.name}”?`,
                      body: 'Any agent using this key will stop working.',
                      action: 'Revoke',
                      onConfirm: () => revoke(key),
                    })}
                  >
                    Revoke
                  </Button>
                )}
              >
                <ListItemText
                  primary={key.name}
                  secondary={`Created ${day(key.created_at)} · ${key.last_used_at ? `last used ${day(key.last_used_at)}` : 'never used'}`}
                />
              </ListItem>
            ))}
          </List>
        )}
      </Stack>
      <ConfirmDialog confirmation={confirmation} onClose={() => setConfirmation(null)} />
    </Section>
  );
};

export default ApiKeysSection;
