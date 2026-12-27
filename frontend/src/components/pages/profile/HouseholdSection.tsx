import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Box, Button, List, ListItem, ListItemText, Stack, TextField, Typography } from '@mui/material';
import { useCartContext } from '../../../contexts/CartContext';
import { accountApi, errorMessage } from '../../../services/accountApi';
import type { Household, Person } from '../../../services/accountApi';
import { useNotify } from '../../common/notify';
import ErrorState from '../../common/ErrorState';
import LoadingState from '../../common/LoadingState';
import ConfirmDialog from './ConfirmDialog';
import type { Confirmation } from './ConfirmDialog';
import CopyField from './CopyField';
import Section from './Section';

const HouseholdSection = () => {
  const notify = useNotify();
  const { refreshCart } = useCartContext();
  const [household, setHousehold] = useState<Household | null>(null);
  const [loadError, setLoadError] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);

  const load = useCallback(async () => {
    setLoadError('');
    try {
      setHousehold(await accountApi.getHousehold());
    } catch (error) {
      setLoadError(errorMessage(error));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (action: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await action();
      await load();
      // Joining or leaving swaps which cart is visible.
      await refreshCart();
      notify(done);
    } catch (error) {
      notify(errorMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const confirmJoin = (e: FormEvent) => {
    e.preventDefault();
    setConfirmation({
      title: 'Join this household?',
      body: 'You will see and change the owner’s recipes, cart, meal plan, pantry, orders and budget. Your own are hidden, not deleted, and come back when you leave.',
      action: 'Join',
      onConfirm: () =>
        run(async () => {
          await accountApi.joinHousehold(code.trim());
          setCode('');
        }, 'You joined the household'),
    });
  };

  const confirmLeave = () =>
    setConfirmation({
      title: 'Leave household?',
      body: 'You will go back to your own recipes, cart and plan.',
      action: 'Leave',
      onConfirm: () => run(accountApi.leaveHousehold, 'You left the household'),
    });

  const confirmRemove = (member: Person) =>
    setConfirmation({
      title: `Remove ${member.username}?`,
      body: 'They will lose access to this household and go back to their own recipes, cart and plan.',
      action: 'Remove',
      onConfirm: () => run(() => accountApi.removeMember(member.id), `${member.username} removed`),
    });

  const content = () => {
    if (loadError) return <ErrorState message={loadError} onRetry={load} />;
    if (!household) return <LoadingState />;

    const { is_owner, owner, members, invite_code } = household;
    return (
      <Stack spacing={2} alignItems="flex-start">
        {!is_owner && (
          <Typography variant="body2">
            You are in <strong>{owner.username}</strong>’s household. Your own recipes, cart and plan are hidden until you leave.
          </Typography>
        )}

        {members.length > 0 && (
          <Box sx={{ width: '100%' }}>
            <Typography variant="h4" component="h3">Members</Typography>
            <List dense disablePadding>
              {members.map((member) => (
                <ListItem
                  key={member.id}
                  disableGutters
                  divider
                  secondaryAction={is_owner && (
                    <Button size="small" color="error" disabled={busy} onClick={() => confirmRemove(member)}>Remove</Button>
                  )}
                >
                  <ListItemText primary={member.username} />
                </ListItem>
              ))}
            </List>
          </Box>
        )}

        {is_owner ? (
          <>
            {invite_code && <CopyField label="Invite code" value={invite_code} />}
            <Button
              variant="outlined"
              disabled={busy}
              onClick={() => run(accountApi.createInvite, 'Invite code created')}
            >
              {invite_code ? 'New code (replaces this one)' : 'Create invite code'}
            </Button>
          </>
        ) : (
          <Button variant="outlined" color="error" disabled={busy} onClick={confirmLeave}>Leave household</Button>
        )}

        {is_owner && members.length === 0 && (
          <Box component="form" onSubmit={confirmJoin} sx={{ width: '100%', pt: 2, borderTop: 1, borderColor: 'divider' }}>
            <Typography variant="h4" component="h3">Join someone else’s household</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
              Your own recipes, cart and plan are hidden while you are joined.
            </Typography>
            <Stack direction="row" spacing={1}>
              <TextField label="Invite code" value={code} onChange={(e) => setCode(e.target.value)} fullWidth />
              <Button type="submit" variant="outlined" disabled={busy || !code.trim()}>Join</Button>
            </Stack>
          </Box>
        )}
      </Stack>
    );
  };

  return (
    <Section title="Household" description="Share one recipe library, cart, meal plan and pantry.">
      {content()}
      <ConfirmDialog confirmation={confirmation} onClose={() => setConfirmation(null)} />
    </Section>
  );
};

export default HouseholdSection;
