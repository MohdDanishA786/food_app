import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatInr, formatIstShort } from '../utils/format';
import { CompactTimeline } from '../components/StatusTimeline';
import { EmptyState, ErrorAlert, LoadingState, StatusBadge } from '../components/StateViews';

const PARTNER_ACTION = {
  'Ready for Pickup': { targetStatus: 'Picked Up', label: 'Confirm Pickup from Restaurant' },
  'Picked Up': { targetStatus: 'Delivered', label: 'Confirm Delivery & COD Collected' },
};

export default function PartnerTasksPage() {
  const { user } = useAuth();
  const [orders, setOrders] = useState([]);
  const [isAvailable, setIsAvailable] = useState(true);
  const [vehicleInfo, setVehicleInfo] = useState('Two-Wheeler');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busyOrderId, setBusyOrderId] = useState(null);
  const [togglingAvail, setTogglingAvail] = useState(false);
  const [error, setError] = useState('');
  const [banner, setBanner] = useState('');

  const loadTasks = useCallback(
    async ({ silent = false } = {}) => {
      if (!user || !user.roles?.includes('delivery_partner')) {
        setLoading(false);
        return;
      }
      if (!silent) setLoading(true);
      setError('');
      try {
        const data = await apiFetch('/partner/orders');
        setOrders(data.orders || []);
        setIsAvailable(data.isAvailable !== false);
        setVehicleInfo(data.vehicleInfo || 'Two-Wheeler');
      } catch (err) {
        setError(err.message);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [user]
  );

  useEffect(() => {
    loadTasks({ silent: false });
  }, [loadTasks]);

  useEffect(() => {
    if (!autoRefresh) return undefined;
    const timer = setInterval(() => loadTasks({ silent: true }), 8000);
    return () => clearInterval(timer);
  }, [autoRefresh, loadTasks]);

  async function handleToggleAvailability() {
    setTogglingAvail(true);
    setError('');
    setBanner('');
    try {
      const nextState = !isAvailable;
      const res = await apiFetch('/partner/availability', {
        method: 'PATCH',
        body: { isAvailable: nextState },
      });
      setIsAvailable(res.isAvailable);
      setBanner(
        res.isAvailable
          ? 'You are now Available Online for new assignments.'
          : 'You are now Offline. Restaurants cannot assign new deliveries to you.'
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setTogglingAvail(false);
    }
  }

  async function handlePartnerAdvance(orderId, targetStatus) {
    setBusyOrderId(orderId);
    setError('');
    setBanner('');
    try {
      const data = await apiFetch(`/partner/orders/${orderId}/status`, {
        method: 'PATCH',
        body: { targetStatus },
      });
      setOrders((prev) => prev.map((o) => (o.id === orderId ? data.order : o)));
      setBanner(`Order ${data.order.orderCode} updated to "${targetStatus}".`);
    } catch (err) {
      setError(err.message);
      loadTasks({ silent: true });
    } finally {
      setBusyOrderId(null);
    }
  }

  const activeDeliveries = orders.filter((o) => o.currentStatus !== 'Delivered');
  const completedDeliveries = orders.filter((o) => o.currentStatus === 'Delivered');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wide text-sky-600">
            Delivery Partner Panel
          </span>
          <h1 className="mt-1 text-2xl font-bold text-stone-900">{user?.fullName}</h1>
          <p className="text-xs text-stone-500">
            Vehicle: {vehicleInfo} • {activeDeliveries.length} active •{' '}
            {completedDeliveries.length} completed
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={togglingAvail}
            onClick={handleToggleAvailability}
            className={`rounded-xl px-4 py-2 text-xs font-bold shadow-sm transition ${
              isAvailable
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'bg-stone-700 text-white hover:bg-stone-800'
            }`}
          >
            {isAvailable ? '● Available Online (Click to Go Offline)' : '○ Offline (Click to Go Online)'}
          </button>
          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
              autoRefresh
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-stone-300 bg-white text-stone-600'
            }`}
          >
            {autoRefresh ? 'Live Sync (8s)' : 'Sync Off'}
          </button>
          <button
            type="button"
            onClick={() => loadTasks({ silent: false })}
            className="rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100"
          >
            Refresh
          </button>
        </div>
      </div>

      {banner && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {banner}
        </div>
      )}
      {error && <ErrorAlert message={error} onRetry={() => loadTasks({ silent: false })} />}

      {loading ? (
        <LoadingState label="Loading your delivery tasks..." />
      ) : (
        <>
          {/* Active Delivery Section */}
          <section className="space-y-3">
            <h2 className="text-base font-bold text-stone-900">
              Active Deliveries ({activeDeliveries.length})
            </h2>
            {activeDeliveries.length === 0 ? (
              <EmptyState
                title="No active deliveries assigned"
                description={
                  isAvailable
                    ? 'You are Online. New deliveries assigned by restaurants will appear here.'
                    : 'Switch yourself to Available Online to receive new delivery assignments.'
                }
              />
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {activeDeliveries.map((order) => {
                  const action = PARTNER_ACTION[order.currentStatus];
                  const isBusy = busyOrderId === order.id;

                  return (
                    <div
                      key={order.id}
                      className="flex flex-col justify-between rounded-2xl border-2 border-orange-200 bg-white p-5 shadow-sm"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-base font-bold text-stone-900">
                            {order.orderCode}
                          </span>
                          <StatusBadge status={order.currentStatus} />
                        </div>
                        <p className="text-xs text-stone-500">
                          Placed {formatIstShort(order.placedAt)}
                        </p>

                        <div className="space-y-2 rounded-xl bg-stone-50 p-3.5 text-xs">
                          <div>
                            <p className="text-[11px] font-bold uppercase text-stone-400">
                              Pickup Restaurant
                            </p>
                            <p className="font-semibold text-stone-900">
                              {order.restaurant?.name} ({order.restaurant?.neighborhood})
                            </p>
                            {order.restaurant?.address && (
                              <p className="text-stone-500">{order.restaurant.address}</p>
                            )}
                          </div>
                          <div className="border-t border-stone-200 pt-2">
                            <p className="text-[11px] font-bold uppercase text-stone-400">
                              Customer Drop-off
                            </p>
                            <p className="font-semibold text-stone-900">
                              {order.customer?.fullName} ({order.customer?.phone})
                            </p>
                            <p className="text-stone-600">{order.deliveryAddress}</p>
                          </div>
                          <div className="flex items-center justify-between border-t border-stone-200 pt-2">
                            <span className="font-semibold text-stone-700">
                              Cash on Delivery to Collect
                            </span>
                            <span className="text-sm font-bold text-stone-900">
                              {formatInr(order.totalPaise)}
                            </span>
                          </div>
                        </div>

                        <CompactTimeline currentStatus={order.currentStatus} events={order.events} />
                      </div>

                      <div className="mt-4 border-t border-stone-100 pt-4">
                        {action ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handlePartnerAdvance(order.id, action.targetStatus)}
                            className="w-full rounded-xl bg-orange-600 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-orange-700 disabled:opacity-60"
                          >
                            {isBusy ? 'Updating...' : action.label}
                          </button>
                        ) : (
                          <p className="text-center text-xs text-stone-500">
                            Waiting for restaurant to mark &ldquo;Ready for Pickup&rdquo;.
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Completed Delivery History */}
          <section className="space-y-3">
            <h2 className="text-base font-bold text-stone-900">
              Completed Delivery History ({completedDeliveries.length})
            </h2>
            {completedDeliveries.length === 0 ? (
              <EmptyState title="No completed deliveries yet" />
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-sm">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-stone-200 bg-stone-50 text-xs uppercase text-stone-500">
                      <th className="px-4 py-3">Order</th>
                      <th className="px-4 py-3">Restaurant</th>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3 text-right">COD Collected</th>
                      <th className="px-4 py-3 text-right">Delivered At (IST)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {completedDeliveries.map((o) => (
                      <tr key={o.id}>
                        <td className="px-4 py-3 font-mono font-bold text-stone-900">
                          {o.orderCode}
                        </td>
                        <td className="px-4 py-3 text-stone-700">{o.restaurant?.name}</td>
                        <td className="px-4 py-3 text-stone-600">{o.customer?.fullName}</td>
                        <td className="px-4 py-3 text-right font-semibold text-stone-900">
                          {formatInr(o.totalPaise)}
                        </td>
                        <td className="px-4 py-3 text-right text-stone-500">
                          {formatIstShort(o.deliveredAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
