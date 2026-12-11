import React from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { PANEL_META, getDefaultPanelForUser, useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';

export default function Navbar() {
  const { user, activePanel, setActivePanel, logout } = useAuth();
  const { totals, cart, clearCart } = useCart();
  const navigate = useNavigate();
  const location = useLocation();

  const userRoles = user ? (user.roles?.length ? user.roles : [user.role]) : [];
  const currentPanel =
    activePanel && userRoles.includes(activePanel)
      ? activePanel
      : user
      ? getDefaultPanelForUser(user)
      : 'customer';

  const linkClass = ({ isActive }) =>
    `rounded-lg px-3 py-1.5 text-sm font-medium transition ${
      isActive ? 'bg-red-100 text-red-800' : 'text-stone-700 hover:bg-stone-100'
    }`;

  function handlePanelSwitch(nextRole) {
    if (!userRoles.includes(nextRole)) return;
    setActivePanel(nextRole);
    const meta = PANEL_META[nextRole];
    navigate(meta.path);
  }

  function handleLogout() {
    clearCart();
    logout();
    navigate('/login');
  }

  return (
    <header className="sticky top-0 z-40 border-b border-stone-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex flex-wrap items-center gap-4">
          <Link
            to={user ? (PANEL_META[currentPanel]?.path || '/customer') : '/customer'}
            className="flex items-center gap-2"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-600 text-sm font-bold text-white">
              BB
            </span>
            <div>
              <span className="block text-sm font-bold leading-tight text-stone-900">
                BengaluruBites
              </span>
              <span className="block text-[11px] text-stone-500">Order &amp; SQL Platform</span>
            </div>
          </Link>

          <nav className="flex flex-wrap items-center gap-1">
            {(!user || currentPanel === 'customer') && (
              <>
                <NavLink to="/customer" end className={linkClass}>
                  Restaurants
                </NavLink>
                {user && (
                  <>
                    <NavLink to="/customer/orders" className={linkClass}>
                      My Orders
                    </NavLink>
                    <NavLink to="/customer/account" className={linkClass}>
                      Addresses &amp; Apply
                    </NavLink>
                  </>
                )}
              </>
            )}

            {user && currentPanel === 'restaurant_staff' && (
              <NavLink to="/restaurant" className={linkClass}>
                Restaurant Queue &amp; Menu
              </NavLink>
            )}

            {user && currentPanel === 'delivery_partner' && (
              <NavLink to="/delivery" className={linkClass}>
                Delivery Tasks
              </NavLink>
            )}

            {user && currentPanel === 'admin' && (
              <NavLink to="/admin" className={linkClass}>
                Platform Admin
              </NavLink>
            )}

            {user && userRoles.includes('admin') && currentPanel === 'admin' && (
              <NavLink to="/analytics" className={linkClass}>
                SQL Analytics
              </NavLink>
            )}
          </nav>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Switch Panel menu ONLY shown when user holds multiple authorized roles */}
          {user && userRoles.length > 1 && (
            <div className="flex items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-1">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                Switch panel:
              </span>
              <select
                aria-label="Switch panel"
                value={
                  location.pathname.startsWith('/restaurant')
                    ? 'restaurant_staff'
                    : location.pathname.startsWith('/delivery')
                    ? 'delivery_partner'
                    : location.pathname.startsWith('/admin')
                    ? 'admin'
                    : location.pathname.startsWith('/customer')
                    ? 'customer'
                    : currentPanel
                }
                onChange={(e) => handlePanelSwitch(e.target.value)}
                className="bg-transparent text-xs font-bold text-red-700 focus:outline-none"
              >
                {userRoles.map((r) => (
                  <option key={r} value={r}>
                    {PANEL_META[r]?.label || r}
                  </option>
                ))}
              </select>
            </div>
          )}

          {totals.itemCount > 0 && cart.restaurant && (!user || userRoles.includes('customer')) && (
            <Link
              to={user ? '/customer/checkout' : `/customer/restaurants/${cart.restaurant.id}`}
              className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
            >
              Cart ({totals.itemCount})
            </Link>
          )}

          {user ? (
            <div className="flex items-center gap-2">
              <div className="hidden text-right sm:block">
                <p className="text-xs font-semibold text-stone-800">{user.fullName}</p>
                <p className="text-[11px] text-stone-500">
                  {PANEL_META[currentPanel]?.label || currentPanel}
                </p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100"
              >
                Sign Out
              </button>
            </div>
          ) : (
            <Link
              to="/login"
              className="rounded-lg bg-stone-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-stone-800"
            >
              Sign In
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
