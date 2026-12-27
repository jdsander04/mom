import { useEffect, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Alert, Button, Link, Stack, TextField } from '@mui/material';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { accountApi, errorMessage } from '../../services/accountApi';
import AuthShell from './AuthShell';
import PasswordField from './PasswordField';
import { useServerConfig } from '../../services/serverConfig';

type Mode = 'login' | 'signup' | 'forgot';

const TITLES: Record<Mode, string> = { login: 'Log in', signup: 'Sign up', forgot: 'Reset password' };

function passwordProblems(password: string): string[] {
  return [
    password.length < 8 && 'at least 8 characters',
    !/[A-Z]/.test(password) && 'an uppercase letter',
    !/[a-z]/.test(password) && 'a lowercase letter',
    !/[0-9]/.test(password) && 'a number',
    !/[!@#$%^&*(),.?":{}|<>]/.test(password) && 'a special character',
  ].filter((p): p is string => !!p);
}

const Login = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { login, signup, isAuthenticated } = useAuth();
  const [mode, setMode] = useState<Mode>((location.state as { initialMode?: Mode } | null)?.initialMode ?? 'login');
  const [form, setForm] = useState({ username: '', email: '', password: '', confirmPassword: '' });
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const config = useServerConfig();
  const cannotEmail = mode === 'forgot' && config?.email === false;

  useEffect(() => {
    if (isAuthenticated) navigate('/');
  }, [isAuthenticated, navigate]);

  const isSignup = mode === 'signup';
  const problems = isSignup && form.password ? passwordProblems(form.password) : [];
  const mismatch = isSignup && !!form.confirmPassword && form.password !== form.confirmPassword;

  const field = (name: keyof typeof form) => ({
    name,
    value: form[name],
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setForm((prev) => ({ ...prev, [name]: e.target.value }));
      setError('');
    },
  });

  const switchMode = (next: Mode) => {
    setMode(next);
    setError('');
    setSent(false);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSignup && (passwordProblems(form.password).length > 0 || form.password !== form.confirmPassword)) {
      setError('Please fix the password');
      return;
    }
    setLoading(true);
    setError('');
    try {
      if (mode === 'forgot') {
        await accountApi.requestPasswordReset(form.email);
        setSent(true);
      } else {
        if (mode === 'login') await login(form.username, form.password);
        else await signup(form.username, form.password, form.email);
        navigate('/');
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title={TITLES[mode]}>
      <Stack component="form" spacing={2} onSubmit={submit}>
        {error && <Alert severity="error">{error}</Alert>}
        {sent && (
          <Alert severity="info">
            If an account uses that address, a reset link is on its way.
          </Alert>
        )}

        {cannotEmail && (
          <Alert severity="info">This server doesn't send email. Ask the person who runs it for a password reset link.</Alert>
        )}

        {mode !== 'forgot' && (
          <TextField {...field('username')} label="Username" autoComplete="username" required slotProps={{ htmlInput: { maxLength: 150 } }} />
        )}
        {mode !== 'login' && !cannotEmail && (
          <TextField
            {...field('email')}
            label="Email"
            type="email"
            autoComplete="email"
            required
          />
        )}
        {mode !== 'forgot' && (
          <PasswordField
            {...field('password')}
            label="Password"
            autoComplete={isSignup ? 'new-password' : 'current-password'}
            error={problems.length > 0}
            helperText={problems.length > 0 ? `Needs ${problems.join(', ')}.` : undefined}
          />
        )}
        {isSignup && (
          <PasswordField
            {...field('confirmPassword')}
            label="Confirm password"
            autoComplete="new-password"
            error={mismatch}
            helperText={mismatch ? 'Passwords do not match' : undefined}
          />
        )}

        {!cannotEmail && (
          <Button type="submit" variant="contained" disabled={loading}>
            {loading ? 'Please wait…' : mode === 'forgot' ? 'Send reset link' : TITLES[mode]}
          </Button>
        )}

        <Stack direction="row" justifyContent="space-between" flexWrap="wrap" useFlexGap spacing={1}>
          {mode === 'login' && (
            <Link component="button" type="button" variant="body2" onClick={() => switchMode('forgot')}>
              Forgot password?
            </Link>
          )}
          <Link component="button" type="button" variant="body2" onClick={() => switchMode(mode === 'login' ? 'signup' : 'login')}>
            {mode === 'login' ? 'Create an account' : 'Back to log in'}
          </Link>
        </Stack>
      </Stack>
    </AuthShell>
  );
};

export default Login;
