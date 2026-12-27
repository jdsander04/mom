import { useState } from 'react';
import type { FormEvent } from 'react';
import { Alert, Button, Stack } from '@mui/material';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { accountApi, errorMessage } from '../../services/accountApi';
import { useNotify } from '../common/notify';
import AuthShell from './AuthShell';
import PasswordField from './PasswordField';

const ResetPassword = () => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const notify = useNotify();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const uid = params.get('uid');
  const token = params.get('token');
  const mismatch = !!confirm && password !== confirm;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!uid || !token || password !== confirm) return;
    setLoading(true);
    setError('');
    try {
      await accountApi.confirmPasswordReset(uid, token, password);
      notify('Password changed. Log in with your new password.');
      navigate('/login', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Choose a new password">
      {uid && token ? (
        <Stack component="form" spacing={2} onSubmit={submit}>
          {error && <Alert severity="error">{error}</Alert>}
          <PasswordField
            label="New password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            helperText="At least 8 characters. This also revokes any AI agent keys."
          />
          <PasswordField
            label="Confirm password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            error={mismatch}
            helperText={mismatch ? 'Passwords do not match' : undefined}
          />
          <Button type="submit" variant="contained" disabled={loading || mismatch}>
            {loading ? 'Saving…' : 'Change password'}
          </Button>
        </Stack>
      ) : (
        <Stack spacing={2}>
          <Alert severity="error">This reset link is incomplete. Request a new one.</Alert>
          <Button component={Link} to="/login" variant="outlined">Back to log in</Button>
        </Stack>
      )}
    </AuthShell>
  );
};

export default ResetPassword;
