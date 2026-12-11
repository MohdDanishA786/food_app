import React, { useCallback, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { formatInr, formatIstShort } from '../utils/format';
import { getRestaurantImage } from '../utils/media';
import { EmptyState, ErrorAlert, LoadingState, StatusBadge } from '../components/StateViews';
import { useEffect } from 'react';

export default function OrdersHistoryPage() {
  const { user } = useAuth();
  const { replaceWithItems } = useCart();
  const navigate = useNavigate();

  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reorderingId, setReorderingId] = useState(null);
  const [error, setError] = useState('');

  const loadOrders = useCallback(async () => {
    const isCustomer = user?.roles ? user.roles.includes('customer') : user?.role === 'customer';
    if (!user || !isCustomer) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch('/orders/my');
      setOrders(data.orders || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  async function handleReorder(e, order) {
    e.preventDefault();
    e.stopPropagation();
    setReorderingId(order.id);
    setError('');
    try {
      const data = await apiFetch(`/restaurants/${order.restaurantId}`);
      if (!data.restaurant?.isOpen) {
        throw new Error(`"${order.restaurant?.name}" is currently closed.`);
      }
      const liveMenuById = new Map((data.menuItems || []).map((m) => [m.id, m]));
      const entries = [];
      for (const item of order.items) {
        const live = liveMenuById.get(item.menuItemId);
        if (live && live.isAvailable) {
          entries.push({ menuItem: live, quantity: item.quantity });
        }
      }
      if (entries.length === 0) {
        throw new Error('None of the dishes from this order are currently available.');
      }
      replaceWithItems(data.restaurant, entries, () => {
        navigate('/customer/checkout');
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setReorderingId(null);
    }
  }

  if (!user) {
    return (
      <EmptyState
        title="Sign in to view your orders"
        action={
          <Link
            to="/login"
            className="rounded-xl bg-orange-600 px-4 py-2 text-sm font-semibold text-white"
          >
            Sign In
          </Link>
        }
      />
    );
  }

  if (loading) return <LoadingState label="Loading your order history..." />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">My Orders</h1>
          <p className="text-sm text-stone-500">Sorted newest to oldest (timestamps in Asia/Kolkata)</p>
        </div>
        <Link
          to="/"
          className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700"
        >
          + New Order
        </Link>
      </div>

      {error && <ErrorAlert message={error} onRetry={loadOrders} />}

      {orders.length === 0 ? (
        <EmptyState
          title="No orders placed yet"
          description="Browse Bengaluru restaurants to place your first Cash-on-Delivery order."
          action={
            <Link
              to="/"
              className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white"
            >
              Browse Restaurants
            </Link>
          }
        />
      ) : (
        <div className="space-y-3">
          {orders.map((o) => (
            <Link
              key={o.id}
              to={`/customer/orders/${o.id}`}
              className="block rounded-2xl border border-stone-200 bg-white p-4 shadow-sm transition hover:border-orange-300 hover:shadow-md sm:p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <img
                    src={getRestaurantImage(o.restaurant?.name)}
                    alt={o.restaurant?.name || 'Restaurant'}
                    className="h-14 w-14 shrink-0 rounded-xl object-cover shadow-sm"
                  />
                  <div>
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-sm font-bold text-stone-900">{o.orderCode}</span>
                      <StatusBadge status={o.currentStatus} />
                    </div>
                    <p className="mt-1 text-base font-semibold text-stone-800">
                      {o.restaurant?.name || 'Restaurant'}
                    </p>
                    <p className="text-xs text-stone-500">
                      Placed {formatIstShort(o.placedAt)} •{' '}
                      {o.items.map((i) => `${i.dishNameSnapshot} ×${i.quantity}`).join(', ')}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <p className="text-base font-bold text-stone-900">{formatInr(o.totalPaise)}</p>
                    <p className="text-xs text-stone-500">
                      {o.items.reduce((sum, i) => sum + i.quantity, 0)} item(s) • COD
                    </p>
                    <span className="mt-0.5 inline-block text-xs font-semibold text-orange-600">
                      Track &amp; Receipt →
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={reorderingId === o.id}
                    onClick={(e) => handleReorder(e, o)}
                    className="rounded-xl border border-orange-300 bg-orange-50 px-3 py-2 text-xs font-semibold text-orange-800 transition hover:bg-orange-100 disabled:opacity-60"
                  >
                    {reorderingId === o.id ? 'Loading...' : 'Reorder'}
                  </button>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
