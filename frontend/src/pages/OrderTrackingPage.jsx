import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { formatInr, formatIstDateTime } from '../utils/format';
import { getRestaurantImage } from '../utils/media';
import StatusTimeline from '../components/StatusTimeline';
import { EmptyState, ErrorAlert, LoadingState, StatusBadge } from '../components/StateViews';

const LIVE_STATUS_COPY = {
  Placed: {
    headline: 'Order sent to restaurant',
    sub: 'Waiting for the kitchen to accept your order.',
    tone: 'from-amber-600 to-orange-600',
  },
  Accepted: {
    headline: 'Restaurant accepted your order',
    sub: 'Kitchen team will begin cooking shortly.',
    tone: 'from-sky-600 to-indigo-600',
  },
  Preparing: {
    headline: 'Chef is preparing your meal',
    sub: 'Freshly cooked in the restaurant kitchen.',
    tone: 'from-indigo-600 to-purple-600',
  },
  'Ready for Pickup': {
    headline: 'Packed & ready for pickup',
    sub: 'Waiting for your assigned delivery partner to collect it.',
    tone: 'from-purple-600 to-pink-600',
  },
  'Picked Up': {
    headline: 'Out for delivery to your address',
    sub: 'Keep Cash on Delivery ready at your doorstep.',
    tone: 'from-orange-600 to-red-600',
  },
  Delivered: {
    headline: 'Delivered — Enjoy your meal!',
    sub: 'Thank you for ordering with BengaluruBites.',
    tone: 'from-emerald-600 to-teal-600',
  },
};

export default function OrderTrackingPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { replaceWithItems } = useCart();

  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reordering, setReordering] = useState(false);
  const [error, setError] = useState('');
  const [lastPolledAt, setLastPolledAt] = useState(null);

  const fetchOrder = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      setError('');
      try {
        const data = await apiFetch(`/orders/${id}`);
        setOrder(data.order);
        setLastPolledAt(new Date().toISOString());
      } catch (err) {
        setError(err.message);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [id]
  );

  useEffect(() => {
    fetchOrder({ silent: false });
  }, [fetchOrder]);

  // Automatically refresh tracking page every 4s until order is Delivered
  useEffect(() => {
    if (!order || order.currentStatus === 'Delivered') return undefined;
    const interval = setInterval(() => {
      fetchOrder({ silent: true });
    }, 4000);
    return () => clearInterval(interval);
  }, [order, fetchOrder]);

  async function handleReorder() {
    if (!order) return;
    setReordering(true);
    setError('');
    try {
      const data = await apiFetch(`/restaurants/${order.restaurantId}`);
      const liveMenuById = new Map((data.menuItems || []).map((m) => [m.id, m]));
      const entries = [];
      for (const item of order.items) {
        const live = liveMenuById.get(item.menuItemId);
        if (live && live.isAvailable) {
          entries.push({ menuItem: live, quantity: item.quantity });
        }
      }
      if (entries.length === 0) {
        throw new Error('Dishes from this order are currently unavailable.');
      }
      replaceWithItems(data.restaurant, entries, () => {
        navigate('/customer/checkout');
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setReordering(false);
    }
  }

  if (loading) return <LoadingState label="Loading live order tracking..." />;
  if (error && !order) return <ErrorAlert message={error} onRetry={() => fetchOrder({ silent: false })} />;
  if (!order) return <EmptyState title="Order not found" />;

  const statusMeta = LIVE_STATUS_COPY[order.currentStatus] || LIVE_STATUS_COPY.Placed;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/customer/orders" className="text-xs font-semibold text-orange-700 hover:underline">
            ← Back to My Orders
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="font-mono text-2xl font-bold text-stone-900">{order.orderCode}</h1>
            <StatusBadge status={order.currentStatus} />
            {order.currentStatus !== 'Delivered' && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500">
                <span className="h-2 w-2 animate-pulse rounded-full bg-orange-500" />
                Auto-refreshing every 4s
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-stone-500">
            Placed on {formatIstDateTime(order.placedAt)}
            {lastPolledAt ? ` • Last synced ${formatIstDateTime(lastPolledAt)}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(user?.roles ? user.roles.includes('customer') : user?.role === 'customer') &&
            order.currentStatus === 'Delivered' && (
            <button
              type="button"
              disabled={reordering}
              onClick={handleReorder}
              className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-orange-700 disabled:opacity-60"
            >
              {reordering ? 'Loading...' : 'Reorder These Dishes'}
            </button>
          )}
          <button
            type="button"
            onClick={() => fetchOrder({ silent: true })}
            className="rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100"
          >
            Refresh Now
          </button>
        </div>
      </div>

      {error && <ErrorAlert message={error} />}

      {/* Swiggy/Zomato-style Live Status Banner */}
      <div className={`rounded-2xl bg-gradient-to-r ${statusMeta.tone} p-5 text-white shadow-sm`}>
        <p className="text-lg font-bold">{statusMeta.headline}</p>
        <p className="mt-0.5 text-sm text-white/90">{statusMeta.sub}</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          <StatusTimeline
            currentStatus={order.currentStatus}
            nextStatus={order.nextStatus}
            events={order.events}
          />

          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-bold text-stone-900">Fulfillment Details</h2>
            <div className="mt-3 grid gap-4 text-sm sm:grid-cols-2">
              <div className="flex items-center gap-3">
                <img
                  src={getRestaurantImage(order.restaurant?.name)}
                  alt={order.restaurant?.name || 'Restaurant'}
                  className="h-12 w-12 shrink-0 rounded-xl object-cover shadow-sm"
                />
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                    Restaurant
                  </p>
                  <p className="mt-0.5 font-semibold text-stone-900">{order.restaurant?.name}</p>
                  <p className="text-xs text-stone-500">{order.restaurant?.neighborhood}</p>
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                  Delivery Partner
                </p>
                {order.assignment?.partner ? (
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-stone-900">
                        {order.assignment.partner.fullName}
                      </p>
                      <p className="text-xs text-stone-500">{order.assignment.partner.phone}</p>
                    </div>
                    <a
                      href={`tel:${order.assignment.partner.phone}`}
                      className="rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-semibold text-stone-700 hover:bg-stone-100"
                    >
                      Call
                    </a>
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-stone-500">
                    Awaiting restaurant partner assignment
                  </p>
                )}
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                  Delivery Address Snapshot
                </p>
                <p className="mt-1 text-sm text-stone-800">{order.deliveryAddress}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2">
          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <div className="border-b border-stone-100 pb-3">
              <h2 className="text-base font-bold text-stone-900">Itemized Receipt</h2>
              <p className="text-xs text-stone-500">
                Payment Method: {order.paymentMethod} (Cash on Delivery)
              </p>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-stone-100 text-xs uppercase text-stone-500">
                    <th className="pb-2 font-semibold">Dish</th>
                    <th className="pb-2 text-center font-semibold">Qty</th>
                    <th className="pb-2 text-right font-semibold">Unit</th>
                    <th className="pb-2 text-right font-semibold">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {order.items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2.5 pr-2 font-medium text-stone-900">
                        {item.dishNameSnapshot}
                      </td>
                      <td className="py-2.5 text-center text-stone-700">{item.quantity}</td>
                      <td className="py-2.5 text-right text-stone-600">
                        {formatInr(item.unitPricePaise)}
                      </td>
                      <td className="py-2.5 text-right font-semibold text-stone-900">
                        {formatInr(item.lineTotalPaise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 space-y-1.5 border-t border-stone-100 pt-3 text-sm">
              <div className="flex justify-between text-stone-600">
                <span>Food Subtotal</span>
                <span>{formatInr(order.foodSubtotalPaise)}</span>
              </div>
              <div className="flex justify-between text-stone-600">
                <span>Delivery Fee</span>
                <span>{formatInr(order.deliveryFeePaise)}</span>
              </div>
              <div className="flex justify-between border-t border-stone-200 pt-2 text-base font-bold text-stone-900">
                <span>Receipt Total (COD)</span>
                <span>{formatInr(order.totalPaise)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
