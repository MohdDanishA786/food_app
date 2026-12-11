import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatInr, formatIstShort } from '../utils/format';
import { CompactTimeline } from '../components/StatusTimeline';
import { EmptyState, ErrorAlert, LoadingState, StatusBadge } from '../components/StateViews';

const STAFF_NEXT_ACTION = {
  Placed: { targetStatus: 'Accepted', label: 'Accept Order' },
  Accepted: { targetStatus: 'Preparing', label: 'Start Preparing' },
  Preparing: { targetStatus: 'Ready for Pickup', label: 'Mark Ready for Pickup' },
};

const ASSIGNABLE = ['Accepted', 'Preparing', 'Ready for Pickup'];

export default function StaffBoardPage() {
  const { user, selectedRestaurantId, setSelectedRestaurantId } = useAuth();
  const [tab, setTab] = useState('orders'); // 'orders' | 'menu'
  const [restaurant, setRestaurant] = useState(null);
  const [dailyMetrics, setDailyMetrics] = useState(null);
  const [orders, setOrders] = useState([]);
  const [partners, setPartners] = useState([]);
  const [menuItems, setMenuItems] = useState([]);
  const [selectedPartnerByOrder, setSelectedPartnerByOrder] = useState({});
  const [filter, setFilter] = useState('active');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [actionBanner, setActionBanner] = useState('');

  // Add new dish form
  const [newDish, setNewDish] = useState({
    name: '',
    category: 'Mains',
    description: '',
    priceInr: '',
    isVeg: true,
  });

  // Inline price edit state
  const [editingPriceById, setEditingPriceById] = useState({});

  const activeRestId = selectedRestaurantId || user?.restaurantIds?.[0] || '';

  const loadBoard = useCallback(
    async ({ silent = false } = {}) => {
      if (!user || !user.roles?.includes('restaurant_staff') || !activeRestId) {
        setLoading(false);
        return;
      }
      if (!silent) setLoading(true);
      setError('');
      try {
        const [ordersData, partnersData, menuData] = await Promise.all([
          apiFetch(`/staff/orders?restaurantId=${activeRestId}`),
          apiFetch('/staff/partners'),
          apiFetch(`/staff/menu?restaurantId=${activeRestId}`),
        ]);
        setRestaurant(ordersData.restaurant);
        setDailyMetrics(ordersData.dailyMetrics);
        setOrders(ordersData.orders || []);
        setPartners(partnersData.partners || []);
        setMenuItems(menuData.menuItems || []);
      } catch (err) {
        setError(err.message);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [user, activeRestId]
  );

  useEffect(() => {
    loadBoard({ silent: false });
  }, [loadBoard]);

  useEffect(() => {
    if (!autoRefresh || tab !== 'orders') return undefined;
    const timer = setInterval(() => loadBoard({ silent: true }), 8000);
    return () => clearInterval(timer);
  }, [autoRefresh, tab, loadBoard]);

  async function handleAdvance(orderId, targetStatus) {
    setBusyId(orderId);
    setError('');
    setActionBanner('');
    try {
      const data = await apiFetch(`/staff/orders/${orderId}/status`, {
        method: 'PATCH',
        body: { targetStatus },
      });
      setOrders((prev) => prev.map((o) => (o.id === orderId ? data.order : o)));
      setActionBanner(`Order ${data.order.orderCode} moved to "${targetStatus}".`);
      loadBoard({ silent: true });
    } catch (err) {
      setError(err.message);
      loadBoard({ silent: true });
    } finally {
      setBusyId(null);
    }
  }

  async function handleAssignPartner(orderId) {
    const firstAvailable = partners.find((p) => p.isAvailable && !p.hasActiveDelivery);
    const partnerId = selectedPartnerByOrder[orderId] || firstAvailable?.id || '';
    if (!partnerId) {
      setError('No available delivery partner selected.');
      return;
    }
    setBusyId(orderId);
    setError('');
    setActionBanner('');
    try {
      const data = await apiFetch(`/staff/orders/${orderId}/assign`, {
        method: 'POST',
        body: { partnerId },
      });
      setOrders((prev) => prev.map((o) => (o.id === orderId ? data.order : o)));
      setActionBanner(
        `Assigned ${data.order.assignment?.partner?.fullName} to ${data.order.orderCode}.`
      );
      loadBoard({ silent: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleAvailability(item) {
    setBusyId(item.id);
    setError('');
    try {
      const res = await apiFetch(`/staff/menu/${item.id}`, {
        method: 'PATCH',
        body: { isAvailable: !item.isAvailable },
      });
      setMenuItems((prev) => prev.map((m) => (m.id === item.id ? res.menuItem : m)));
      setActionBanner(
        `"${res.menuItem.name}" marked ${res.menuItem.isAvailable ? 'Available' : 'Out of Stock'}.`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleUpdatePrice(item) {
    const rawInr = editingPriceById[item.id];
    const paise = Math.round(Number(rawInr) * 100);
    if (!Number.isInteger(paise) || paise < 100) {
      setError('Enter a valid price in INR (at least ₹1).');
      return;
    }
    setBusyId(item.id);
    setError('');
    try {
      const res = await apiFetch(`/staff/menu/${item.id}`, {
        method: 'PATCH',
        body: { pricePaise: paise },
      });
      setMenuItems((prev) => prev.map((m) => (m.id === item.id ? res.menuItem : m)));
      setEditingPriceById((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      setActionBanner(`Updated "${res.menuItem.name}" price to ${formatInr(paise)}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleAddDish(e) {
    e.preventDefault();
    const pricePaise = Math.round(Number(newDish.priceInr) * 100);
    if (!Number.isInteger(pricePaise) || pricePaise < 100) {
      setError('Enter a valid price in INR (at least ₹1).');
      return;
    }
    setBusyId('new-dish');
    setError('');
    setActionBanner('');
    try {
      const res = await apiFetch('/staff/menu', {
        method: 'POST',
        body: {
          restaurantId: activeRestId,
          name: newDish.name,
          category: newDish.category,
          description: newDish.description,
          pricePaise,
          isVeg: newDish.isVeg,
        },
      });
      setMenuItems((prev) => [...prev, res.menuItem]);
      setNewDish({ name: '', category: 'Mains', description: '', priceInr: '', isVeg: true });
      setActionBanner(`Added "${res.menuItem.name}" to ${restaurant?.name} menu.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  const managedRestaurants = user?.restaurants || [];
  const activeCount = orders.filter((o) => o.currentStatus !== 'Delivered').length;
  const placedCount = orders.filter((o) => o.currentStatus === 'Placed').length;
  const readyCount = orders.filter((o) => o.currentStatus === 'Ready for Pickup').length;
  const deliveredCount = orders.filter((o) => o.currentStatus === 'Delivered').length;

  const visibleOrders = orders.filter((o) => {
    if (filter === 'active') return o.currentStatus !== 'Delivered';
    if (filter === 'placed') return o.currentStatus === 'Placed';
    if (filter === 'ready') return o.currentStatus === 'Ready for Pickup';
    return o.currentStatus === 'Delivered';
  });

  const availablePartners = partners.filter((p) => p.isAvailable && !p.hasActiveDelivery);

  return (
    <div className="space-y-6">
      {/* Header + Multi-Restaurant Selector */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
            Restaurant Staff Panel
          </span>
          <h1 className="mt-1 text-2xl font-bold text-stone-900">
            {restaurant?.name || 'My Restaurant'}
          </h1>
          <p className="text-xs text-stone-500">
            Scoped strictly to your restaurant membership • {restaurant?.neighborhood}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {managedRestaurants.length > 1 && (
            <div className="flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5">
              <span className="text-[11px] font-bold uppercase text-indigo-700">
                Restaurant:
              </span>
              <select
                aria-label="Select managed restaurant"
                value={activeRestId}
                onChange={(e) => setSelectedRestaurantId(e.target.value)}
                className="bg-transparent text-xs font-bold text-indigo-950 focus:outline-none"
              >
                {managedRestaurants.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.neighborhood})
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
              autoRefresh
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-stone-300 bg-white text-stone-600'
            }`}
          >
            {autoRefresh ? '● Live Sync (8s)' : 'Live Sync Off'}
          </button>
          <button
            type="button"
            onClick={() => loadBoard({ silent: false })}
            className="rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100"
          >
            Refresh
          </button>
        </div>
      </div>

      {/* Daily Order Count & Sales Summary */}
      {dailyMetrics && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase text-stone-500">Today&apos;s Orders (IST)</p>
            <p className="mt-1.5 text-2xl font-bold text-stone-900">
              {dailyMetrics.todayOrdersPlaced}
            </p>
            <p className="text-[11px] text-stone-400">
              Delivered today: {dailyMetrics.todayDeliveredOrders}
            </p>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase text-stone-500">Today&apos;s Food Sales</p>
            <p className="mt-1.5 text-2xl font-bold text-emerald-700">
              {formatInr(dailyMetrics.todayFoodSalesPaise)}
            </p>
            <p className="text-[11px] text-stone-400">Delivered today in IST</p>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase text-stone-500">Active Queue</p>
            <p className="mt-1.5 text-2xl font-bold text-orange-600">
              {dailyMetrics.activeOrdersCount}
            </p>
            <p className="text-[11px] text-stone-400">Orders awaiting delivery</p>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase text-stone-500">Total Delivered Sales</p>
            <p className="mt-1.5 text-2xl font-bold text-stone-900">
              {formatInr(dailyMetrics.totalFoodSalesPaise)}
            </p>
            <p className="text-[11px] text-stone-400">
              Across {dailyMetrics.totalDeliveredCount} delivered orders
            </p>
          </div>
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 pb-3">
        <button
          type="button"
          onClick={() => setTab('orders')}
          className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
            tab === 'orders'
              ? 'bg-stone-900 text-white'
              : 'bg-white text-stone-700 border border-stone-200 hover:bg-stone-50'
          }`}
        >
          Incoming Order Queue ({activeCount} active)
        </button>
        <button
          type="button"
          onClick={() => setTab('menu')}
          className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
            tab === 'menu'
              ? 'bg-stone-900 text-white'
              : 'bg-white text-stone-700 border border-stone-200 hover:bg-stone-50'
          }`}
        >
          Manage Menu &amp; Prices ({menuItems.length} dishes)
        </button>
      </div>

      {actionBanner && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {actionBanner}
        </div>
      )}
      {error && <ErrorAlert message={error} onRetry={() => loadBoard({ silent: false })} />}

      {loading ? (
        <LoadingState label="Loading restaurant dashboard..." />
      ) : tab === 'orders' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { key: 'active', label: `All Active (${activeCount})` },
              { key: 'placed', label: `New / Placed (${placedCount})` },
              { key: 'ready', label: `Ready for Pickup (${readyCount})` },
              { key: 'delivered', label: `Delivered (${deliveredCount})` },
            ].map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setFilter(t.key)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  filter === t.key
                    ? 'bg-orange-600 text-white shadow-sm'
                    : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {visibleOrders.length === 0 ? (
            <EmptyState
              title="No orders in this queue"
              description="New customer orders for your restaurant will appear here automatically."
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {visibleOrders.map((order) => {
                const nextAction = STAFF_NEXT_ACTION[order.currentStatus];
                const canAssign = ASSIGNABLE.includes(order.currentStatus);
                const selectedPartnerId =
                  selectedPartnerByOrder[order.id] ||
                  order.assignment?.partnerId ||
                  availablePartners[0]?.id ||
                  '';
                const isBusy = busyId === order.id;

                return (
                  <div
                    key={order.id}
                    className="flex flex-col justify-between rounded-2xl border border-stone-200 bg-white p-5 shadow-sm"
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-base font-bold text-stone-900">
                          {order.orderCode}
                        </span>
                        <StatusBadge status={order.currentStatus} />
                      </div>
                      <p className="mt-1 text-xs text-stone-500">
                        Placed {formatIstShort(order.placedAt)} • Customer:{' '}
                        <span className="font-medium text-stone-700">
                          {order.customer?.fullName}
                        </span>
                      </p>
                      <p className="mt-1 text-xs text-stone-500">
                        Address: {order.deliveryAddress}
                      </p>

                      <ul className="mt-3 space-y-1 rounded-xl bg-stone-50 p-3 text-xs text-stone-700">
                        {order.items.map((item) => (
                          <li key={item.id} className="flex justify-between">
                            <span>
                              {item.dishNameSnapshot} × {item.quantity}
                            </span>
                            <span className="font-semibold">
                              {formatInr(item.lineTotalPaise)}
                            </span>
                          </li>
                        ))}
                        <li className="flex justify-between border-t border-stone-200 pt-1.5 font-bold text-stone-900">
                          <span>Order Total (COD)</span>
                          <span>{formatInr(order.totalPaise)}</span>
                        </li>
                      </ul>

                      <CompactTimeline currentStatus={order.currentStatus} events={order.events} />
                    </div>

                    <div className="mt-4 space-y-3 border-t border-stone-100 pt-4">
                      {nextAction && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleAdvance(order.id, nextAction.targetStatus)}
                          className="w-full rounded-xl bg-orange-600 py-2 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
                        >
                          {isBusy ? 'Updating...' : nextAction.label}
                        </button>
                      )}

                      {canAssign && (
                        <div className="flex flex-col gap-2 sm:flex-row">
                          <select
                            value={selectedPartnerId}
                            onChange={(e) =>
                              setSelectedPartnerByOrder((prev) => ({
                                ...prev,
                                [order.id]: e.target.value,
                              }))
                            }
                            className="flex-1 rounded-xl border border-stone-300 px-3 py-2 text-xs text-stone-800"
                          >
                            {partners.map((p) => (
                              <option
                                key={p.id}
                                value={p.id}
                                disabled={!p.isAvailable || p.hasActiveDelivery}
                              >
                                {p.fullName}{' '}
                                {!p.isAvailable
                                  ? '(Offline)'
                                  : p.hasActiveDelivery
                                  ? `(Busy: ${p.activeOrderCode})`
                                  : '(Available)'}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={isBusy || availablePartners.length === 0}
                            onClick={() => handleAssignPartner(order.id)}
                            className="rounded-xl bg-stone-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-60"
                          >
                            {order.assignment ? 'Reassign Partner' : 'Assign Partner'}
                          </button>
                        </div>
                      )}

                      {order.assignment?.partner && (
                        <p className="text-xs font-medium text-emerald-700">
                          Assigned Partner: {order.assignment.partner.fullName} (
                          {order.assignment.partner.phone})
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Menu Management Tab */
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            {menuItems.map((item) => {
              const draftPrice =
                editingPriceById[item.id] !== undefined
                  ? editingPriceById[item.id]
                  : (item.pricePaise / 100).toFixed(2);
              const priceChanged =
                editingPriceById[item.id] !== undefined &&
                Math.round(Number(draftPrice) * 100) !== item.pricePaise;

              return (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${
                          item.isVeg ? 'bg-emerald-600' : 'bg-red-600'
                        }`}
                      />
                      <p className="font-semibold text-stone-900">{item.name}</p>
                      <span className="rounded bg-stone-100 px-2 py-0.5 text-[11px] text-stone-600">
                        {item.category}
                      </span>
                    </div>
                    {item.description && (
                      <p className="mt-1 text-xs text-stone-500">{item.description}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1 rounded-xl border border-stone-200 px-2.5 py-1 text-xs">
                      <span className="text-stone-400">₹</span>
                      <input
                        type="number"
                        step="1"
                        min="1"
                        value={draftPrice}
                        onChange={(e) =>
                          setEditingPriceById((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        className="w-16 font-semibold text-stone-900 focus:outline-none"
                      />
                    </div>
                    {priceChanged && (
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => handleUpdatePrice(item)}
                        className="rounded-lg bg-orange-600 px-2.5 py-1.5 text-xs font-semibold text-white"
                      >
                        Save Price
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => handleToggleAvailability(item)}
                      className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                        item.isAvailable
                          ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                          : 'bg-red-100 text-red-700 hover:bg-red-200'
                      }`}
                    >
                      {item.isAvailable ? 'Available' : 'Out of Stock'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <form
            onSubmit={handleAddDish}
            className="h-fit space-y-3 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm"
          >
            <h2 className="text-base font-bold text-stone-900">Add New Dish</h2>
            <p className="text-xs text-stone-500">
              Adds a dish directly to <strong>{restaurant?.name}</strong>.
            </p>
            <input
              type="text"
              required
              value={newDish.name}
              onChange={(e) => setNewDish((d) => ({ ...d, name: e.target.value }))}
              placeholder="Dish Name"
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={newDish.category}
                onChange={(e) => setNewDish((d) => ({ ...d, category: e.target.value }))}
                placeholder="Category"
                className="rounded-xl border border-stone-300 px-3 py-2 text-xs"
              />
              <input
                type="number"
                required
                min="1"
                value={newDish.priceInr}
                onChange={(e) => setNewDish((d) => ({ ...d, priceInr: e.target.value }))}
                placeholder="Price (INR)"
                className="rounded-xl border border-stone-300 px-3 py-2 text-xs"
              />
            </div>
            <textarea
              rows={2}
              value={newDish.description}
              onChange={(e) => setNewDish((d) => ({ ...d, description: e.target.value }))}
              placeholder="Short description..."
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
            />
            <label className="flex items-center gap-2 text-xs font-medium text-stone-700">
              <input
                type="checkbox"
                checked={newDish.isVeg}
                onChange={(e) => setNewDish((d) => ({ ...d, isVeg: e.target.checked }))}
              />
              Vegetarian Dish
            </label>
            <button
              type="submit"
              disabled={busyId === 'new-dish'}
              className="w-full rounded-xl bg-stone-900 py-2.5 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-60"
            >
              {busyId === 'new-dish' ? 'Adding...' : '+ Add Dish to Menu'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
