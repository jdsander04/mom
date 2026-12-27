import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { UNAUTHORIZED_EVENT } from '../services/api';

export interface User {
  id: number;
  username: string;
  email?: string;
}

interface AuthContextType {
  token: string | null;
  user: User | null;
  login: (username: string, password: string) => Promise<void>;
  signup: (username: string, password: string, email: string) => Promise<void>;
  logout: () => void;
  isAuthenticated: boolean;
  avatarUrl: string | null;
  refreshAvatar: () => Promise<void>;
  setAvatarUrl: (url: string | null) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function preloadImage(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = url;
  });
}

function storedUser(): User | null {
  try {
    return JSON.parse(localStorage.getItem('user') || 'null');
  } catch {
    return null;
  }
}

/** POSTs credentials to a login/signup endpoint; throws with the server's message on failure. */
async function authenticate(path: string, body: object, label: string): Promise<{ token: string; user: User }> {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    let message = `${label} failed`;
    try {
      const error = await response.json();
      message = error.message || message;
    } catch {
      message = `${label} failed (${response.status})`;
    }
    throw new Error(message);
  }

  return response.json();
}

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [token, setToken] = useState<string | null>(localStorage.getItem('token'));
  const [user, setUser] = useState<User | null>(storedUser);
  const [avatarUrl, setAvatarUrlState] = useState<string | null>(null);
  const lastObjectUrlRef = useRef<string | null>(null);

  const setAvatarUrl = useCallback((url: string | null) => {
    if (lastObjectUrlRef.current) URL.revokeObjectURL(lastObjectUrlRef.current);
    lastObjectUrlRef.current = url;
    setAvatarUrlState(url);
  }, []);

  const refreshAvatar = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch('/api/users/me/profile-image/file/', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        setAvatarUrl(null);
        return;
      }
      const objUrl = URL.createObjectURL(await res.blob());
      await preloadImage(objUrl);
      setAvatarUrl(objUrl);
    } catch {
      setAvatarUrl(null);
    }
  }, [token, setAvatarUrl]);

  // Loads the avatar on mount and whenever the user logs in.
  useEffect(() => {
    refreshAvatar();
  }, [refreshAvatar]);

  const startSession = (data: { token: string; user: User }) => {
    localStorage.setItem('token', data.token);
    localStorage.setItem('user', JSON.stringify(data.user));
    setToken(data.token);
    setUser(data.user);
  };

  const clearSession = useCallback(() => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setToken(null);
    setUser(null);
    setAvatarUrl(null);
  }, [setAvatarUrl]);

  useEffect(() => {
    window.addEventListener(UNAUTHORIZED_EVENT, clearSession);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, clearSession);
  }, [clearSession]);

  const login = async (username: string, password: string) => {
    startSession(await authenticate('/api/auth/login/', { username, password }, 'Login'));
  };

  const signup = async (username: string, password: string, email: string) => {
    startSession(await authenticate('/api/auth/signup/', { username, password, email }, 'Signup'));
  };

  const logout = () => {
    const current = localStorage.getItem('token');
    if (current) {
      // Best effort: the local session ends even if the server can't be reached.
      fetch('/api/auth/logout/', {
        method: 'POST',
        headers: { Authorization: `Bearer ${current}` },
        keepalive: true,
      }).catch(() => {});
    }
    clearSession();
  };

  return (
    <AuthContext.Provider value={{ token, user, login, signup, logout, isAuthenticated: !!token, avatarUrl, refreshAvatar, setAvatarUrl }}>
      {children}
    </AuthContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
