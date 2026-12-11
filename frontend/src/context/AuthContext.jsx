import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, getStoredToken, setStoredToken } from '../api/client';

const AuthContext = createContext(null);

const ACTIVE_PANEL_KEY = 'ofd_active_panel';
const SELECTED_RESTAURANT_KEY = 'ofd_selected_restaurant_id';

export const PANEL_META = {
  customer: { role: 'customer', label: 'Customer Panel', path: '/customer' },
  restaurant_staff: {
    role: 'restaurant_staff',
    label: 'Restaurant Panel',
    path: '/restaurant',
  },
  delivery_partner: {
    role: 'delivery_partner',
    label: 'Delivery Partner Panel',
    path: '/delivery',
  },
  admin: { role: 'admin', label: 'Platform Admin Panel', path: '/admin' },
};

export function getDefaultPanelForUser(user) {
  const roles = user?.roles?.length ? user.roles : user?.role ? [user.role] : [];
  if (roles.includes('admin')) return 'admin';
  if (roles.includes('restaurant_staff')) return 'restaurant_staff';
  if (roles.includes('delivery_partner')) return 'delivery_partner';
  return roles[0] || 'customer';
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sessionNotice, setSessionNotice] = useState('');
  const [activePanel, setActivePanelState] = useState(
    () => localStorage.getItem(ACTIVE_PANEL_KEY) || ''
  );
  const [selectedRestaurantId, setSelectedRestaurantIdState] = useState(
    () => localStorage.getItem(SELECTED_RESTAURANT_KEY) || ''
  );

  const syncPanelsForUser = useCallback((userData, preferExisting = true) => {
    const roles = userData?.roles || [userData?.role].filter(Boolean);
    const storedPanel = preferExisting ? localStorage.getItem(ACTIVE_PANEL_KEY) : null;
    const nextPanel =
      storedPanel && roles.includes(storedPanel)
        ? storedPanel
        : getDefaultPanelForUser(userData);
    setActivePanelState(nextPanel);
    localStorage.setItem(ACTIVE_PANEL_KEY, nextPanel);

    const restIds = userData?.restaurantIds || [];
    const storedRest = preferExisting ? localStorage.getItem(SELECTED_RESTAURANT_KEY) : null;
    const nextRest =
      storedRest && restIds.includes(storedRest) ? storedRest : restIds[0] || '';
    setSelectedRestaurantIdState(nextRest);
    if (nextRest) {
      localStorage.setItem(SELECTED_RESTAURANT_KEY, nextRest);
    } else {
      localStorage.removeItem(SELECTED_RESTAURANT_KEY);
    }
    return nextPanel;
  }, []);

  const clearPrivateSession = useCallback(() => {
    setStoredToken(null);
    localStorage.removeItem(ACTIVE_PANEL_KEY);
    localStorage.removeItem(SELECTED_RESTAURANT_KEY);
    localStorage.removeItem('ofd_cart_state');
    setUser(null);
    setActivePanelState('');
    setSelectedRestaurantIdState('');
  }, []);

  const refreshMe = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return null;
    }
    try {
      const data = await apiFetch('/auth/me');
      setUser(data.user);
      syncPanelsForUser(data.user, true);
      setSessionNotice('');
      return data.user;
    } catch (err) {
      clearPrivateSession();
      if (err.status === 403) {
        setSessionNotice(err.message);
      }
      return null;
    } finally {
      setLoading(false);
    }
  }, [clearPrivateSession, syncPanelsForUser]);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const login = useCallback(
    async (email, password) => {
      const data = await apiFetch('/auth/login', {
        method: 'POST',
        body: { email, password },
        token: null,
      });
      setStoredToken(data.token);
      setUser(data.user);
      setSessionNotice('');
      const defaultPanel = syncPanelsForUser(data.user, false);
      return { user: data.user, defaultPanel };
    },
    [syncPanelsForUser]
  );

  const register = useCallback(
    async (formData) => {
      const data = await apiFetch('/auth/register', {
        method: 'POST',
        body: formData,
        token: null,
      });
      setStoredToken(data.token);
      setUser(data.user);
      setSessionNotice('');
      const defaultPanel = syncPanelsForUser(data.user, false);
      return { user: data.user, defaultPanel };
    },
    [syncPanelsForUser]
  );

  const logout = useCallback(() => {
    clearPrivateSession();
    setSessionNotice('');
  }, [clearPrivateSession]);

  const setActivePanel = useCallback((panelRole) => {
    const roles = user?.roles?.length ? user.roles : [user?.role].filter(Boolean);
    if (!PANEL_META[panelRole] || !roles.includes(panelRole)) return false;
    setActivePanelState(panelRole);
    localStorage.setItem(ACTIVE_PANEL_KEY, panelRole);
    return true;
  }, [user]);

  const setSelectedRestaurantId = useCallback((restId) => {
    setSelectedRestaurantIdState(restId);
    if (restId) {
      localStorage.setItem(SELECTED_RESTAURANT_KEY, restId);
    } else {
      localStorage.removeItem(SELECTED_RESTAURANT_KEY);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        sessionNotice,
        activePanel,
        selectedRestaurantId,
        setActivePanel,
        setSelectedRestaurantId,
        login,
        register,
        logout,
        refreshMe,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
