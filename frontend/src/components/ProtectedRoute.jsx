import React from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { PANEL_META, getDefaultPanelForUser, useAuth } from '../context/AuthContext';
import { LoadingState } from './StateViews';

export default function ProtectedRoute({ allowedRoles, children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <LoadingState label="Verifying your session and permissions..." />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  const userRoles = Array.isArray(user.roles) ? user.roles : [user.role];
  const hasPermission =
    !allowedRoles || allowedRoles.some((role) => userRoles.includes(role));

  if (!hasPermission) {
    const fallbackPanel = getDefaultPanelForUser(user);
    const fallbackMeta = PANEL_META[fallbackPanel] || PANEL_META.customer;
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-red-200 bg-white p-8 text-center shadow-sm">
        <span className="inline-flex rounded-full bg-red-100 px-3 py-1 text-xs font-bold uppercase text-red-700">
          403 • Access Denied
        </span>
        <h1 className="mt-3 text-xl font-bold text-stone-900">
          You do not have permission to open this panel
        </h1>
        <p className="mt-2 text-sm text-stone-600">
          Signed in as <strong>{user.fullName}</strong> ({userRoles.join(', ')}). This route
          requires: <span className="font-mono">{allowedRoles.join(' or ')}</span>.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link
            to={fallbackMeta.path}
            className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700"
          >
            Go to {fallbackMeta.label}
          </Link>
        </div>
      </div>
    );
  }

  return children;
}
