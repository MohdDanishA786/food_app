import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { formatInr } from '../utils/format';
import { getRestaurantImage } from '../utils/media';
import { EmptyState, ErrorAlert } from '../components/StateViews';

const INSTRUCTION_CHIPS = [
  'Call on arrival',
  'Leave at security gate',
  'Do not ring doorbell',
];

export default function CheckoutPage() {
  const { user } = useAuth();
  const { cart, totals, clearCart } = useCart();
  const navigate = useNavigate();

  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [selectedInstruction, setSelectedInstruction] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (user?.defaultAddress && !deliveryAddress) {
      setDeliveryAddress(user.defaultAddress);
    }
  }, [user, deliveryAddress]);

  const savedPresets = [
    ...(user?.savedAddresses || []).map((addr, idx) => ({
      label: idx === 0 && user?.defaultAddress === addr ? 'Default Address' : `Saved #${idx + 1}`,
      address: addr,
    })),
    { label: 'Work — MG Road', address: 'Level 4, Prestige Meridian, MG Road, Bengaluru 560001' },
  ].filter((item, idx, arr) => arr.findIndex((x) => x.address === item.address) === idx);

  if (!user) {
    return (
      <EmptyState
        title="Sign in required"
        description="Please sign in with a customer account to place your order."
        action={
          <Link
            to="/login"
            className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
          >
            Go to Sign In
          </Link>
        }
      />
    );
  }

  const isCustomer = user.roles ? user.roles.includes('customer') : user.role === 'customer';
  if (!isCustomer) {
    return (
      <EmptyState
        title="Customer role required"
        description={`You are signed in as "${(user.roles || [user.role]).join(', ')}". Only customer accounts can place orders.`}
      />
    );
  }

  if (cart.items.length === 0 || !cart.restaurant) {
    return (
      <EmptyState
        title="Your cart is empty"
        description="Pick a Bengaluru restaurant and add dishes before checking out."
        action={
          <Link
            to="/"
            className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
          >
            Browse Restaurants
          </Link>
        }
      />
    );
  }

  async function handlePlaceOrder(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const fullAddress = selectedInstruction
        ? `${deliveryAddress.trim()} (${selectedInstruction})`
        : deliveryAddress.trim();

      const payload = {
        restaurantId: cart.restaurant.id,
        deliveryAddress: fullAddress,
        items: cart.items.map((i) => ({
          menuItemId: i.menuItem.id,
          quantity: i.quantity,
        })),
      };
      const data = await apiFetch('/orders', { method: 'POST', body: payload });
      clearCart();
      navigate(`/customer/orders/${data.order.id}`, { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <Link
          to={`/customer/restaurants/${cart.restaurant.id}`}
          className="text-xs font-semibold text-red-700 hover:underline"
        >
          ← Edit Cart at {cart.restaurant.name}
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-stone-900">Checkout (Cash on Delivery)</h1>
      </div>

      {error && <ErrorAlert message={error} />}

      <form onSubmit={handlePlaceOrder} className="grid gap-6 md:grid-cols-5">
        <div className="space-y-5 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm md:col-span-3">
          <div>
            <h2 className="text-base font-bold text-stone-900">Delivery Address</h2>
            <p className="mt-0.5 text-xs text-stone-500">
              Ordering for {user.fullName} ({user.phone})
            </p>
          </div>

          {/* Saved Address Quick Chips */}
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
              Quick Address Presets
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {savedPresets.map((preset) => {
                const active = deliveryAddress.trim() === preset.address;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setDeliveryAddress(preset.address)}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                      active
                        ? 'border-red-600 bg-red-50 text-red-800'
                        : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-stone-600">
              Full Street Address (Bengaluru)
            </label>
            <textarea
              required
              minLength={5}
              rows={3}
              value={deliveryAddress}
              onChange={(e) => setDeliveryAddress(e.target.value)}
              placeholder="Flat / Door No, Street, Neighborhood, Bengaluru PIN"
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm focus:border-red-500 focus:outline-none"
            />
            <p className="mt-1 text-xs text-stone-500">
              Address and dish prices are snapshotted with this order so future edits never alter
              your receipt.
            </p>
          </div>

          {/* Delivery Instructions */}
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
              Delivery Instructions (Optional)
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {INSTRUCTION_CHIPS.map((inst) => {
                const active = selectedInstruction === inst;
                return (
                  <button
                    key={inst}
                    type="button"
                    onClick={() => setSelectedInstruction(active ? '' : inst)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                      active
                        ? 'border-stone-900 bg-stone-900 text-white'
                        : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                    }`}
                  >
                    {inst}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900">
            <strong>Payment Method:</strong> Cash on Delivery (COD) — pay the delivery partner in
            cash or UPI at your doorstep upon arrival.
          </div>
        </div>

        <div className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm md:col-span-2">
          <div className="flex items-center gap-3 border-b border-stone-100 pb-3">
            <img
              src={getRestaurantImage(cart.restaurant.name)}
              alt={cart.restaurant.name}
              className="h-11 w-11 rounded-xl object-cover"
            />
            <div>
              <h2 className="text-base font-bold text-stone-900">Bill Details</h2>
              <p className="text-xs font-medium text-stone-500">{cart.restaurant.name}</p>
            </div>
          </div>

          <ul className="divide-y divide-stone-100 text-sm">
            {cart.items.map(({ menuItem, quantity }) => (
              <li key={menuItem.id} className="flex justify-between py-2">
                <span>
                  {menuItem.name} × {quantity}
                </span>
                <span className="font-semibold">
                  {formatInr(menuItem.pricePaise * quantity)}
                </span>
              </li>
            ))}
          </ul>

          <div className="space-y-1.5 border-t border-stone-100 pt-3 text-sm">
            <div className="flex justify-between text-stone-600">
              <span>Item Total</span>
              <span>{formatInr(totals.foodSubtotalPaise)}</span>
            </div>
            <div className="flex justify-between text-stone-600">
              <span>Delivery Fee</span>
              <span>{formatInr(totals.deliveryFeePaise)}</span>
            </div>
            <div className="flex justify-between text-stone-500">
              <span>Platform Fee</span>
              <span className="font-semibold text-emerald-700">FREE</span>
            </div>
            <div className="flex justify-between border-t border-stone-200 pt-2.5 text-base font-bold text-stone-900">
              <span>To Pay (COD)</span>
              <span>{formatInr(totals.totalPaise)}</span>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-red-600 py-3 text-sm font-semibold text-white shadow-sm hover:bg-red-700 disabled:opacity-60"
          >
            {submitting ? 'Placing Order...' : `Place Order • ${formatInr(totals.totalPaise)}`}
          </button>
        </div>
      </form>
    </div>
  );
}
