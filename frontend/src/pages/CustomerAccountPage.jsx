import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatIstShort } from '../utils/format';
import { ErrorAlert, LoadingState } from '../components/StateViews';

const APP_STATUS_BADGE = {
  pending: 'bg-amber-100 text-amber-800',
  approved: 'bg-emerald-100 text-emerald-800',
  rejected: 'bg-red-100 text-red-800',
};

export default function CustomerAccountPage() {
  const { user, refreshMe } = useAuth();
  const [newAddress, setNewAddress] = useState('');
  const [savingAddr, setSavingAddr] = useState(false);

  const [restaurants, setRestaurants] = useState([]);
  const [applications, setApplications] = useState([]);
  const [loadingApps, setLoadingApps] = useState(true);

  const [requestedRole, setRequestedRole] = useState('delivery_partner');
  const [restaurantMode, setRestaurantMode] = useState('existing'); // 'existing' | 'new'
  const [restaurantId, setRestaurantId] = useState('');
  const [proposedName, setProposedName] = useState('');
  const [proposedCuisine, setProposedCuisine] = useState('');
  const [proposedNeighborhood, setProposedNeighborhood] = useState('');
  const [proposedAddress, setProposedAddress] = useState('');
  const [vehicleInfo, setVehicleInfo] = useState('Two-Wheeler');
  const [note, setNote] = useState('');
  const [submittingApp, setSubmittingApp] = useState(false);

  const [error, setError] = useState('');
  const [banner, setBanner] = useState('');

  const loadData = useCallback(async () => {
    setLoadingApps(true);
    try {
      const [restData, appData] = await Promise.all([
        apiFetch('/restaurants'),
        apiFetch('/applications/my'),
      ]);
      const rests = restData.restaurants || [];
      setRestaurants(rests);
      if (rests.length > 0 && !restaurantId) {
        setRestaurantId(rests[0].id);
      }
      setApplications(appData.applications || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingApps(false);
    }
  }, [restaurantId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleAddAddress(e) {
    e.preventDefault();
    if (newAddress.trim().length < 5) return;
    setSavingAddr(true);
    setError('');
    setBanner('');
    try {
      const nextAddresses = [...new Set([...(user.savedAddresses || []), newAddress.trim()])];
      await apiFetch('/auth/profile', {
        method: 'PATCH',
        body: { savedAddresses: nextAddresses, defaultAddress: newAddress.trim() },
      });
      await refreshMe();
      setNewAddress('');
      setBanner('Saved address added and set as default.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingAddr(false);
    }
  }

  async function handleRemoveAddress(addr) {
    setSavingAddr(true);
    setError('');
    try {
      const remaining = (user.savedAddresses || []).filter((a) => a !== addr);
      await apiFetch('/auth/profile', {
        method: 'PATCH',
        body: {
          savedAddresses: remaining,
          defaultAddress: remaining[0] || '',
        },
      });
      await refreshMe();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingAddr(false);
    }
  }

  async function handleSetDefaultAddress(addr) {
    setSavingAddr(true);
    setError('');
    try {
      await apiFetch('/auth/profile', {
        method: 'PATCH',
        body: { defaultAddress: addr },
      });
      await refreshMe();
      setBanner('Default delivery address updated.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingAddr(false);
    }
  }

  async function handleApply(e) {
    e.preventDefault();
    setSubmittingApp(true);
    setError('');
    setBanner('');
    try {
      const payload = {
        requestedRole,
        note,
        ...(requestedRole === 'delivery_partner' ? { vehicleInfo } : {}),
        ...(requestedRole === 'restaurant_staff' && restaurantMode === 'existing'
          ? { restaurantId }
          : {}),
        ...(requestedRole === 'restaurant_staff' && restaurantMode === 'new'
          ? {
              proposedRestaurant: {
                name: proposedName,
                cuisineType: proposedCuisine,
                neighborhood: proposedNeighborhood,
                address: proposedAddress,
              },
            }
          : {}),
      };
      await apiFetch('/applications', { method: 'POST', body: payload });
      setBanner(
        'Application submitted! You keep your Customer access while a Platform Admin reviews it.'
      );
      setNote('');
      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmittingApp(false);
    }
  }

  return (
    <div className="space-y-6 pb-8">
      <header className="relative isolate overflow-hidden rounded-3xl bg-[#e23744] px-5 py-6 text-white shadow-sm sm:px-8 sm:py-8">
        <div className="absolute -right-10 -top-24 -z-10 h-64 w-64 rounded-full border-[36px] border-white/10" />
        <div className="absolute -bottom-36 right-40 -z-10 h-64 w-64 rounded-full border-[36px] border-white/10" />
        <div className="flex items-center gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white text-lg font-bold text-[#e23744] shadow-sm">
            {(user?.fullName || 'U').trim().charAt(0).toUpperCase()}
          </span>
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-white/75">My account</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Hey {user?.fullName?.split(' ')[0] || 'there'}!</h1>
            <p className="mt-1 text-sm text-white/85">Manage your addresses and grow with BengaluruBites.</p>
          </div>
        </div>
      </header>

      {banner && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {banner}
        </div>
      )}
      {error && <ErrorAlert message={error} />}

      <div className="grid items-stretch gap-5 lg:grid-cols-2">
        {/* Saved Addresses */}
        <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-lg text-[#e23744]" aria-hidden="true">⌖</span>
            <div><h2 className="text-lg font-bold text-stone-900">Saved addresses</h2>
              <p className="mt-0.5 text-sm text-stone-500">Choose a saved spot for a quicker checkout.</p></div>
          </div>

          <ul className="mt-4 space-y-2.5">
            {(user?.savedAddresses || []).length === 0 ? (
                  <li className="rounded-xl border border-dashed border-stone-300 bg-stone-50 p-5 text-center text-sm text-stone-500">
                No saved addresses yet. Add one below to speed up your next order.
              </li>
            ) : (
              (user?.savedAddresses || []).map((addr) => {
                const isDefault = user.defaultAddress === addr;
                return (
                  <li
                    key={addr}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 p-3.5 text-sm transition hover:border-rose-200"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-stone-900">{addr}</p>
                      {isDefault && (
                        <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-emerald-800">
                          ✓ Default address
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {!isDefault && (
                        <button
                          type="button"
                          disabled={savingAddr}
                          onClick={() => handleSetDefaultAddress(addr)}
                          className="rounded-lg border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 transition hover:border-stone-400 hover:bg-stone-50 focus:outline-none focus:ring-2 focus:ring-[#e23744]"
                        >
                          Set Default
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={savingAddr}
                        onClick={() => handleRemoveAddress(addr)}
                        className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 focus:outline-none focus:ring-2 focus:ring-[#e23744]"
                      >
                        Remove
                      </button>
                    </div>
                  </li>
                );
              })
            )}
          </ul>

          <form onSubmit={handleAddAddress} className="mt-5 flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              required
              minLength={5}
              value={newAddress}
              onChange={(e) => setNewAddress(e.target.value)}
              placeholder="Add new Bengaluru address..."
              className="min-w-0 flex-1 rounded-xl border border-stone-300 px-3.5 py-3 text-sm outline-none transition placeholder:text-stone-400 focus:border-[#e23744] focus:ring-4 focus:ring-rose-100"
            />
            <button
              type="submit"
              disabled={savingAddr}
              className="rounded-xl bg-[#e23744] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#c92e3b] focus:outline-none focus:ring-4 focus:ring-rose-200 disabled:opacity-60"
            >
              Save Address
            </button>
          </form>
        </section>

        {/* Apply for Restaurant or Delivery Partner Role */}
        <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-lg text-[#e23744]" aria-hidden="true">✦</span>
            <div><h2 className="text-lg font-bold text-stone-900">Partner with us</h2>
              <p className="mt-0.5 text-sm leading-relaxed text-stone-500">Apply to manage a restaurant or deliver orders. Our team will review your request.</p></div>
          </div>

          <form onSubmit={handleApply} className="mt-4 space-y-3">
            <div>
              <label className="block text-xs font-semibold uppercase text-stone-500">
                Requested Role
              </label>
              <select
                value={requestedRole}
                onChange={(e) => setRequestedRole(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-3 text-sm font-medium outline-none transition focus:border-[#e23744] focus:ring-4 focus:ring-rose-100"
              >
                <option value="delivery_partner">Delivery Partner</option>
                <option value="restaurant_staff">Restaurant Staff / Owner</option>
              </select>
            </div>

            {requestedRole === 'delivery_partner' ? (
              <div>
                <label className="block text-xs font-semibold uppercase text-stone-500">
                  Vehicle Details
                </label>
                <input
                  type="text"
                  required
                  value={vehicleInfo}
                  onChange={(e) => setVehicleInfo(e.target.value)}
                  placeholder="e.g. Ather 450X EV"
                  className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-3 text-sm outline-none transition focus:border-[#e23744] focus:ring-4 focus:ring-rose-100"
                />
              </div>
            ) : (
              <div className="space-y-3 rounded-xl bg-stone-50 p-3">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setRestaurantMode('existing')}
                    className={`flex-1 rounded-lg py-1.5 text-xs font-semibold ${
                      restaurantMode === 'existing'
                        ? 'bg-white text-[#c92e3b] shadow-sm'
                        : 'text-stone-600'
                    }`}
                  >
                    Join Existing Restaurant
                  </button>
                  <button
                    type="button"
                    onClick={() => setRestaurantMode('new')}
                    className={`flex-1 rounded-lg py-1.5 text-xs font-semibold ${
                      restaurantMode === 'new'
                        ? 'bg-white text-[#c92e3b] shadow-sm'
                        : 'text-stone-600'
                    }`}
                  >
                    Register New Restaurant
                  </button>
                </div>

                {restaurantMode === 'existing' ? (
                  <select
                    value={restaurantId}
                    onChange={(e) => setRestaurantId(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-3 text-sm outline-none focus:border-[#e23744] focus:ring-4 focus:ring-rose-100"
                  >
                    {restaurants.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({r.neighborhood})
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      required
                      value={proposedName}
                      onChange={(e) => setProposedName(e.target.value)}
                      placeholder="Restaurant Name"
                      className="rounded-xl border border-stone-300 bg-white px-3.5 py-3 text-sm outline-none focus:border-[#e23744] focus:ring-4 focus:ring-rose-100"
                    />
                    <input
                      type="text"
                      required
                      value={proposedCuisine}
                      onChange={(e) => setProposedCuisine(e.target.value)}
                      placeholder="Cuisine Type"
                      className="rounded-xl border border-stone-300 bg-white px-3.5 py-3 text-sm outline-none focus:border-[#e23744] focus:ring-4 focus:ring-rose-100"
                    />
                    <input
                      type="text"
                      required
                      value={proposedNeighborhood}
                      onChange={(e) => setProposedNeighborhood(e.target.value)}
                      placeholder="Neighborhood"
                      className="rounded-xl border border-stone-300 bg-white px-3.5 py-3 text-sm outline-none focus:border-[#e23744] focus:ring-4 focus:ring-rose-100"
                    />
                    <input
                      type="text"
                      required
                      value={proposedAddress}
                      onChange={(e) => setProposedAddress(e.target.value)}
                      placeholder="Full Address"
                      className="rounded-xl border border-stone-300 bg-white px-3.5 py-3 text-sm outline-none focus:border-[#e23744] focus:ring-4 focus:ring-rose-100"
                    />
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold uppercase text-stone-500">
                Application Note
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Brief details for the Platform Admin..."
                className="mt-1.5 w-full rounded-xl border border-stone-300 px-3.5 py-3 text-sm outline-none focus:border-[#e23744] focus:ring-4 focus:ring-rose-100"
              />
            </div>

            <button
              type="submit"
              disabled={submittingApp}
              className="w-full rounded-xl bg-[#e23744] py-3 text-sm font-semibold text-white transition hover:bg-[#c92e3b] focus:outline-none focus:ring-4 focus:ring-rose-200 disabled:opacity-60"
            >
              {submittingApp ? 'Submitting...' : 'Submit Role Application'}
            </button>
          </form>

          <div className="mt-5 border-t border-stone-100 pt-4">
            <h3 className="text-sm font-bold text-stone-900">
              Application updates
            </h3>
            {loadingApps ? (
              <LoadingState label="Loading applications..." />
            ) : applications.length === 0 ? (
              <p className="mt-2 text-xs text-stone-400">No applications submitted yet.</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {applications.map((app) => (
                  <li
                    key={app.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-stone-100 bg-stone-50/80 p-3.5 text-sm"
                  >
                    <div>
                      <p className="font-semibold text-stone-900">
                        {app.requestedRole === 'restaurant_staff'
                          ? `Restaurant Access (${app.restaurantName || 'New'})`
                          : `Delivery Partner (${app.vehicleInfo || 'Rider'})`}
                      </p>
                      <p className="text-[11px] text-stone-500">
                        Submitted {formatIstShort(app.createdAt)}
                        {app.reviewNote ? ` • Note: ${app.reviewNote}` : ''}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        APP_STATUS_BADGE[app.status] || 'bg-stone-200 text-stone-700'
                      }`}
                    >
                      {app.status}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
