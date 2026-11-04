import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { api } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const savedUser = localStorage.getItem('motospec_user') || localStorage.getItem('motospec_one_user');
      return savedUser ? JSON.parse(savedUser) : null;
    } catch {
      return null;
    }
  });

  const [token, setToken] = useState(() => {
    return localStorage.getItem('motospec_token') || localStorage.getItem('motospec_one_token') || null;
  });

  const [loading, setLoading] = useState(true);

  // Validate active session on initial load
  useEffect(() => {
    async function verifySession() {
      if (!token) {
        setLoading(false);
        return;
      }
      try {
        const res = await api.getMe();
        if (res.success && res.user) {
          setUser(res.user);
          localStorage.setItem('motospec_user', JSON.stringify(res.user));
        } else {
          logout();
        }
      } catch (err) {
        console.warn('Session verification failed:', err.message);
        logout();
      } finally {
        setLoading(false);
      }
    }

    verifySession();

    // Listen for unauthorized 401 events from client API
    const handleUnauthorized = () => {
      logout();
    };
    window.addEventListener('auth:unauthorized', handleUnauthorized);

    // Listen for live user updates (e.g. role switch)
    const handleEntityChange = (e) => {
      if (e.detail?.entity === 'users' && e.detail?.action === 'update') {
        const updated = e.detail?.data;
        if (updated && user && updated.id === user.id) {
          setUser((prev) => {
            const next = { ...prev, ...updated };
            localStorage.setItem('motospec_user', JSON.stringify(next));
            return next;
          });
        }
      }
    };
    window.addEventListener('app:entity_change', handleEntityChange);

    return () => {
      window.removeEventListener('auth:unauthorized', handleUnauthorized);
      window.removeEventListener('app:entity_change', handleEntityChange);
    };
  }, [token, user]);

  const login = async (username, password) => {
    const res = await api.login({ username, password });
    if (res.success && res.token && res.user) {
      setToken(res.token);
      setUser(res.user);
      localStorage.setItem('motospec_token', res.token);
      localStorage.setItem('motospec_user', JSON.stringify(res.user));
      return res.user;
    }
    throw new Error(res.error || 'Authentication failed');
  };

  const logout = useCallback(() => {
    setUser(null);
    setToken(null);
    localStorage.removeItem('motospec_token');
    localStorage.removeItem('motospec_user');
    localStorage.removeItem('motospec_one_token');
    localStorage.removeItem('motospec_one_user');
  }, []);

  const changePassword = async (oldPassword, newPassword) => {
    const res = await api.changePassword({ oldPassword, newPassword });
    return res;
  };

  const isAdmin = user?.role === 'admin';
  const isMarketing = user?.role === 'marketing';
  const isSales = user?.role === 'sales';

  // Role permissions
  const canEdit = isAdmin || isMarketing; // Admin & Marketing can add & edit
  const canDelete = isAdmin;              // ONLY Admin can delete
  const canManageUsers = isAdmin;         // ONLY Admin can manage users

  const value = {
    user,
    token,
    loading,
    isAuthenticated: Boolean(token && user),
    isAdmin,
    isMarketing,
    isSales,
    canEdit,
    canDelete,
    canManageUsers,
    login,
    logout,
    changePassword,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

