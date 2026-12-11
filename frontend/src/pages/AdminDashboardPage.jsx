import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api/client';
import { formatInr, formatIstDateTime, formatIstShort } from '../utils/format';
import StatusTimeline from '../components/StatusTimeline';
import { EmptyState, ErrorAlert, LoadingState, StatusBadge } from '../components/StateViews';

export default function AdminDashboardPage() {
  const [tab, setTab] = useState('orders'); // 'orders' | 'applications' | 'users' | 'audit'
  const [overview, setOverview] = useState(null);
  const [orders, setOrders] = useState([]);
  const [statusFilter, setStatusFilter] = useState('All');
  const [inspectedOrder, setInspectedOrder] = useState(null);
  const [reassignPartnerId, setReassignPartnerId] = useState('');
  const [reassignReason, setReassignReason] = useState('');

  const [applications, setApplications] = useState([]);
  const [usersData, setUsersData] = useState({ users: [], restaurants: [] });
  const [grantForm, setGrantForm] = useState({ userId: '', restaurantId: '', staffRole: 'manager' });

  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState('');
  const [error, setError] = useState('');
  const [banner, setBanner] = useState('');

  const loadAdmin = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [ov, ordRes, appRes, usrRes] = await Promise.all([
        apiFetch('/admin/overview'),
        apiFetch(`/admin/orders${statusFilter !== 'All' ? `?status=${encodeURIComponent(statusFilter)}` : ''}`),
        apiFetch('/admin/applications'),
        apiFetch('/admin/users'),
      ]);
      setOverview(ov);
      setOrders(ordRes.orders || []);
      setApplications(appRes.applications || []);
      setUsersData(usrRes);

      if (ov.partners?.length > 0 && !reassignPartnerId) {
        setReassignPartnerId(ov.partners[0].id);
      }
      if (usrRes.users?.length > 0 && !grantForm.userId) {
        setGrantForm((prev) => ({
          ...prev,
          userId: usrRes.users[0].id,
          restaurantId: usrRes.restaurants?.[0]?.id || '',
        }));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, reassignPartnerId, grantForm.userId]);

  useEffect(() => {
    loadAdmin();
  }, [loadAdmin]);

  async function handleInspectOrder(orderId) {
    setError('');
    try {
      const res = await apiFetch(`/admin/orders/${orderId}`);
      setInspectedOrder(res.order);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleReassign(orderId) {
    if (!reassignPartnerId) return;
    setBusyKey(`reassign-${orderId}`);
    setError('');
    setBanner('');
    try {
      const res = await apiFetch(`/admin/orders/${orderId}/reassign`, {
        method: 'POST',
        body: { partnerId: reassignPartnerId, reason: reassignReason },
      });
      setInspectedOrder(res.order);
      setReassignReason('');
      setBanner(
        `Reassigned ${res.order.orderCode} to ${res.order.assignment?.partner?.fullName}. Audit log recorded.`
      );
      await loadAdmin();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyKey('');
    }
  }

  async function handleApplicationDecision(appId, decision) {
    setBusyKey(`app-${appId}`);
    setError('');
    setBanner('');
    try {
      await apiFetch(`/admin/applications/${appId}/${decision}`, {
        method: 'POST',
        body: { reviewNote: decision === 'approve' ? 'Approved by Platform Admin' : 'Rejected by Platform Admin' },
      });
      setBanner(`Application ${decision}d and recorded in audit log.`);
      await loadAdmin();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyKey('');
    }
  }

  async function handleToggleSuspension(targetUser) {
    setBusyKey(`suspend-${targetUser.id}`);
    setError('');
    setBanner('');
    try {
      const next = !targetUser.isSuspended;
      await apiFetch(`/admin/users/${targetUser.id}/suspension`, {
        method: 'PATCH',
        body: { isSuspended: next, reason: next ? 'Suspended via Platform Admin Panel' : '' },
      });
      setBanner(
        `${targetUser.fullName} has been ${next ? 'suspended' : 'reactivated'}.`
      );
      await loadAdmin();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyKey('');
    }
  }

  async function handleGrantMembership(e) {
    e.preventDefault();
    setBusyKey('grant-membership');
    setError('');
    setBanner('');
    try {
      await apiFetch('/admin/memberships', {
        method: 'POST',
        body: grantForm,
      });
      setBanner('Restaurant membership granted and audit log recorded.');
      await loadAdmin();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyKey('');
    }
  }

  async function handleToggleMembership(m) {
    setBusyKey(`mem-${m.id}`);
    setError('');
    setBanner('');
    try {
      await apiFetch(`/admin/memberships/${m.id}`, {
        method: 'PATCH',
        body: { isActive: !m.isActive },
      });
      setBanner(`Membership at ${m.restaurantName} ${!m.isActive ? 'reactivated' : 'revoked'}.`);
      await loadAdmin();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyKey('');
    }
  }

  const metrics = overview?.metrics;
  const pendingAppsCount = applications.filter((a) => a.status === 'pending').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wide text-purple-700">
            Platform Admin Panel
          </span>
          <h1 className="mt-1 text-2xl font-bold text-stone-900">
            Platform Governance, Approvals &amp; Dispatch Control
          </h1>
          <p className="text-xs text-stone-500">
            Full platform visibility across orders, restaurants, partners, role applications, and
            audit trails.
          </p>
        </div>
        <button
          type="button"
          onClick={loadAdmin}
          className="rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100"
        >
          Refresh Data
        </button>
      </div>

      {banner && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {banner}
        </div>
      )}
      {error && <ErrorAlert message={error} onRetry={loadAdmin} />}

      {metrics && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase text-stone-500">Total Orders</p>
            <p className="mt-1 text-2xl font-bold text-stone-900">{metrics.totalOrders}</p>
            <p className="text-[11px] text-stone-400">Active: {metrics.activeOrders}</p>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase text-stone-500">Delivered Sales</p>
            <p className="mt-1 text-2xl font-bold text-emerald-700">
              {formatInr(metrics.deliveredFoodSalesPaise)}
            </p>
            <p className="text-[11px] text-stone-400">{metrics.deliveredOrdersCount} delivered</p>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase text-stone-500">Active Restaurants</p>
            <p className="mt-1 text-2xl font-bold text-stone-900">
              {metrics.activeRestaurantsCount}
            </p>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase text-stone-500">Available Partners</p>
            <p className="mt-1 text-2xl font-bold text-sky-700">
              {metrics.availablePartnersCount} / {metrics.totalPartnersCount}
            </p>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase text-stone-500">Pending Approvals</p>
            <p className="mt-1 text-2xl font-bold text-amber-600">{pendingAppsCount}</p>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 pb-3">
        {[
          { key: 'orders', label: `Platform Orders (${orders.length})` },
          { key: 'applications', label: `Role Applications (${pendingAppsCount} pending)` },
          { key: 'users', label: `Users & Memberships (${usersData.users.length})` },
          { key: 'audit', label: `Audit Log (${overview?.auditLogs?.length || 0})` },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
              tab === t.key
                ? 'bg-purple-700 text-white shadow-sm'
                : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingState label="Loading admin console..." />
      ) : tab === 'orders' ? (
        <div className="grid gap-6 lg:grid-cols-5">
          <div className="space-y-3 lg:col-span-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold uppercase text-stone-600">All Platform Orders</h2>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold"
              >
                <option value="All">All Stages</option>
                <option value="Placed">Placed</option>
                <option value="Accepted">Accepted</option>
                <option value="Preparing">Preparing</option>
                <option value="Ready for Pickup">Ready for Pickup</option>
                <option value="Picked Up">Picked Up</option>
                <option value="Delivered">Delivered</option>
              </select>
            </div>

            <div className="max-h-[600px] space-y-2.5 overflow-y-auto pr-1">
              {orders.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => handleInspectOrder(o.id)}
                  className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-4 text-left transition ${
                    inspectedOrder?.id === o.id
                      ? 'border-purple-500 bg-purple-50/40'
                      : 'border-stone-200 bg-white hover:border-purple-300'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold text-stone-900">
                        {o.orderCode}
                      </span>
                      <StatusBadge status={o.currentStatus} />
                    </div>
                    <p className="mt-1 text-xs font-medium text-stone-700">
                      {o.restaurant?.name} → {o.customer?.fullName}
                    </p>
                    <p className="text-[11px] text-stone-500">
                      Placed {formatIstShort(o.placedAt)} • Rider:{' '}
                      {o.assignment?.partner?.fullName || 'Unassigned'}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-stone-900">{formatInr(o.totalPaise)}</p>
                    <span className="text-[11px] font-semibold text-purple-700">Inspect →</span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-4 lg:col-span-2">
            {!inspectedOrder ? (
              <EmptyState
                title="Select an order to inspect"
                description="Click any order on the left to inspect its timeline or reassign its delivery partner."
              />
            ) : (
              <>
                <StatusTimeline
                  currentStatus={inspectedOrder.currentStatus}
                  nextStatus={inspectedOrder.nextStatus}
                  events={inspectedOrder.events}
                />

                {!['Delivered', 'Picked Up'].includes(inspectedOrder.currentStatus) && (
                  <div className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
                    <h3 className="text-sm font-bold text-stone-900">
                      Resolve / Reassign Delivery Partner
                    </h3>
                    <p className="text-xs text-stone-500">
                      Current Rider:{' '}
                      <strong>
                        {inspectedOrder.assignment?.partner?.fullName || 'Unassigned'}
                      </strong>
                    </p>
                    <select
                      value={reassignPartnerId}
                      onChange={(e) => setReassignPartnerId(e.target.value)}
                      className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
                    >
                      {(overview?.partners || []).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.fullName} ({p.isAvailable ? 'Online' : 'Offline'})
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={reassignReason}
                      onChange={(e) => setReassignReason(e.target.value)}
                      placeholder="Audit reason (optional)..."
                      className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
                    />
                    <button
                      type="button"
                      disabled={busyKey === `reassign-${inspectedOrder.id}`}
                      onClick={() => handleReassign(inspectedOrder.id)}
                      className="w-full rounded-xl bg-purple-700 py-2 text-xs font-semibold text-white hover:bg-purple-800 disabled:opacity-60"
                    >
                      {busyKey === `reassign-${inspectedOrder.id}`
                        ? 'Reassigning...'
                        : 'Assign / Reassign Partner'}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      ) : tab === 'applications' ? (
        <div className="space-y-3">
          {applications.length === 0 ? (
            <EmptyState title="No role applications" />
          ) : (
            applications.map((app) => (
              <div
                key={app.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-bold text-stone-900">{app.applicantName}</span>
                    <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-semibold text-stone-700">
                      {app.requestedRole}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                        app.status === 'pending'
                          ? 'bg-amber-100 text-amber-800'
                          : app.status === 'approved'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {app.status}
                    </span>
                  </div>
                  <p className="text-xs text-stone-500">
                    {app.applicantEmail} • {app.applicantPhone} • Submitted{' '}
                    {formatIstShort(app.createdAt)}
                  </p>
                  {app.restaurantName && (
                    <p className="text-xs text-stone-700">
                      Target Restaurant: <strong>{app.restaurantName}</strong>
                    </p>
                  )}
                  {app.vehicleInfo && (
                    <p className="text-xs text-stone-700">Vehicle: {app.vehicleInfo}</p>
                  )}
                  {app.note && <p className="text-xs italic text-stone-600">&ldquo;{app.note}&rdquo;</p>}
                  {app.reviewedAt && (
                    <p className="text-[11px] text-stone-400">
                      Reviewed by {app.reviewedByName} at {formatIstDateTime(app.reviewedAt)}
                    </p>
                  )}
                </div>

                {app.status === 'pending' && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busyKey === `app-${app.id}`}
                      onClick={() => handleApplicationDecision(app.id, 'approve')}
                      className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={busyKey === `app-${app.id}`}
                      onClick={() => handleApplicationDecision(app.id, 'reject')}
                      className="rounded-xl border border-red-300 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      ) : tab === 'users' ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            {usersData.users.map((u) => (
              <div
                key={u.id}
                className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-stone-900">{u.fullName}</span>
                    {u.roles.map((r) => (
                      <span
                        key={r}
                        className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-semibold text-stone-700"
                      >
                        {r}
                      </span>
                    ))}
                    {u.isSuspended && (
                      <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700">
                        SUSPENDED
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-stone-500">
                    {u.email} • {u.phone}
                  </p>
                  {u.memberships.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {u.memberships.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          disabled={busyKey === `mem-${m.id}`}
                          onClick={() => handleToggleMembership(m)}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                            m.isActive
                              ? 'border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
                              : 'border-stone-200 bg-stone-100 text-stone-500 line-through'
                          }`}
                          title="Click to revoke or reactivate membership"
                        >
                          {m.restaurantName} ({m.isActive ? 'Active — Click to Revoke' : 'Revoked — Click to Restore'})
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {!u.roles.includes('admin') && (
                  <button
                    type="button"
                    disabled={busyKey === `suspend-${u.id}`}
                    onClick={() => handleToggleSuspension(u)}
                    className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
                      u.isSuspended
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                        : 'border border-red-300 bg-red-50 text-red-700 hover:bg-red-100'
                    }`}
                  >
                    {u.isSuspended ? 'Reactivate User' : 'Suspend Access'}
                  </button>
                )}
              </div>
            ))}
          </div>

          <form
            onSubmit={handleGrantMembership}
            className="h-fit space-y-3 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm"
          >
            <h2 className="text-base font-bold text-stone-900">Assign Restaurant Membership</h2>
            <p className="text-xs text-stone-500">
              Grant a user manager/staff access to any restaurant.
            </p>
            <select
              value={grantForm.userId}
              onChange={(e) => setGrantForm((f) => ({ ...f, userId: e.target.value }))}
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
            >
              {usersData.users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName} ({u.email})
                </option>
              ))}
            </select>
            <select
              value={grantForm.restaurantId}
              onChange={(e) => setGrantForm((f) => ({ ...f, restaurantId: e.target.value }))}
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
            >
              {usersData.restaurants.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.neighborhood})
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={busyKey === 'grant-membership'}
              className="w-full rounded-xl bg-purple-700 py-2.5 text-xs font-semibold text-white hover:bg-purple-800 disabled:opacity-60"
            >
              Grant Restaurant Access
            </button>
          </form>
        </div>
      ) : (
        /* Audit Log Tab */
        <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-sm">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-stone-200 bg-stone-50 text-xs uppercase text-stone-500">
                <th className="px-4 py-3">Time (IST)</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {(overview?.auditLogs || []).map((log) => (
                <tr key={log.id}>
                  <td className="whitespace-nowrap px-4 py-3 text-stone-500">
                    {formatIstDateTime(log.occurredAt)}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs font-bold text-purple-800">
                    {log.action}
                  </td>
                  <td className="px-4 py-3 font-medium text-stone-800">{log.actorName}</td>
                  <td className="px-4 py-3 text-stone-600">{log.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
