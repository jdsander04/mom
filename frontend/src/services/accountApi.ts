/** Account-level calls: preferences, household, API keys and password reset. */
import { send } from './send';

export interface Person {
  id: number;
  username: string;
}

export interface Household {
  is_owner: boolean;
  owner: Person;
  members: Person[];
  invite_code: string | null;
}

export interface ApiKey {
  id: number;
  name: string;
  created_at: string;
  last_used_at: string | null;
}

export interface Named {
  id: number;
  name: string;
}

export const errorMessage = (error: unknown) => {
  const { details, message } = (error ?? {}) as { details?: string; message?: string };
  return details || message || 'Something went wrong';
};

export const accountApi = {
  /** `path` is '/diet/pref' or '/diet-rest'. */
  async getNamed(path: string): Promise<Named[]> {
    const data = await send<{ preferences?: Named[]; restrictions?: Named[] }>(path);
    return data.preferences ?? data.restrictions ?? [];
  },
  addNamed: (path: string, name: string) => send<Named>(path, 'POST', { name }),
  deleteNamed: (path: string, id: number) => send(`${path}/${id}/`, 'DELETE'),
  async getSuggestions(path: string): Promise<string[]> {
    const data = await send<{ suggestions?: Named[] }>(path);
    return (data.suggestions ?? []).map((s) => s.name);
  },

  getHousehold: () => send<Household>('/household/'),
  createInvite: () => send<{ invite_code: string }>('/household/invite/', 'POST'),
  joinHousehold: (code: string) => send('/household/join/', 'POST', { code }),
  leaveHousehold: () => send('/household/leave/', 'POST'),
  removeMember: (id: number) => send(`/household/members/${id}/`, 'DELETE'),

  getApiKeys: () => send<ApiKey[]>('/api-keys/'),
  createApiKey: (name: string) => send<{ id: number; name: string; key: string }>('/api-keys/', 'POST', { name }),
  revokeApiKey: (id: number) => send(`/api-keys/${id}/`, 'DELETE'),

  requestPasswordReset: (email: string) => send('/auth/password-reset/', 'POST', { email }),
  confirmPasswordReset: (uid: string, token: string, password: string) =>
    send('/auth/password-reset/confirm/', 'POST', { uid, token, password }),
};
