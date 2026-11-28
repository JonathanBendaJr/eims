import { createContext, useContext, useState, useEffect } from 'react';
import type { ReactNode } from 'react';
import { authApi } from '../lib/api';

interface User {
  id: string;
  email: string;
  fullName: string;
  roles: string[];
  permissions: string[];
  mustChangePass: boolean;
}

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  hasPermission: (permission: string) => boolean;
  hasRole: (role: string) => boolean;
  isSuperAdmin: () => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('eims_access_token');
    if (token) {
      authApi.me()
        .then(({ data }) => setUser(data.data))
        .catch(() => {
          localStorage.removeItem('eims_access_token');
          localStorage.removeItem('eims_refresh_token');
        })
        .finally(() => setIsLoading(false));
    } else {
      setIsLoading(false);
    }
  }, []);

  const login = async (email: string, password: string) => {
    const { data } = await authApi.login(email, password);
    const { accessToken, refreshToken, user: userData } = data.data;
    localStorage.setItem('eims_access_token', accessToken);
    localStorage.setItem('eims_refresh_token', refreshToken);
    setUser(userData);
  };

  const refreshUser = async () => {
    try {
      const { data } = await authApi.me();
      setUser(data.data);
    } catch {}
  };

  const logout = async () => {
    const refreshToken = localStorage.getItem('eims_refresh_token') || '';
    try { await authApi.logout(refreshToken); } catch {}
    localStorage.removeItem('eims_access_token');
    localStorage.removeItem('eims_refresh_token');
    setUser(null);
  };

  const hasPermission = (permission: string): boolean => {
    if (!user) return false;
    if (user.roles.includes('Super Administrator')) return true;
    return user.permissions.includes(permission);
  };

  const hasRole = (role: string): boolean => {
    if (!user) return false;
    return user.roles.includes(role);
  };

  const isSuperAdmin = (): boolean => hasRole('Super Administrator');

  return (
    <AuthContext.Provider value={{ user, isLoading, isAuthenticated: !!user, login, logout, refreshUser, hasPermission, hasRole, isSuperAdmin }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
