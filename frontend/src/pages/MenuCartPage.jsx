import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { formatInr } from '../utils/format';
import { getDishImage, getRestaurantImage } from '../utils/media';
import { EmptyState, ErrorAlert, LoadingState } from '../components/StateViews';

export default function MenuCartPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { cart, totals, addItem, updateQuantity, clearCart } = useCart();

  const [restaurant, setRestaurant] = useState(null);
  const [menuItems, setMenuItems] = useState([]);
  const [dishQuery, setDishQuery] = useState('');
  const [vegFilter, setVegFilter] = useState('all'); // 'all' | 'veg' | 'nonveg'
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadMenu = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch(`/restaurants/${id}`);
      setRestaurant(data.restaurant);
      setMenuItems(data.menuItems || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadMenu();
  }, [loadMenu]);

  const filteredItems = useMemo(() => {
    return menuItems.filter((item) => {
      if (vegFilter === 'veg' && !item.isVeg) return false;
      if (vegFilter === 'nonveg' && item.isVeg) return false;
      if (dishQuery.trim()) {
        const q = dishQuery.trim().toLowerCase();
        return (
          item.name.toLowerCase().includes(q) ||
          (item.description || '').toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [menuItems, vegFilter, dishQuery]);

  const groupedMenu = useMemo(() => {
    const groups = new Map();
    for (const item of filteredItems) {
      if (!groups.has(item.category)) groups.set(item.category, []);
      groups.get(item.category).push(item);
    }
    return Array.from(groups.entries());
  }, [filteredItems]);

  const cartQtyById = useMemo(() => {
    if (!cart.restaurant || cart.restaurant.id !== id) return new Map();
    return new Map(cart.items.map((i) => [i.menuItem.id, i.quantity]));
  }, [cart, id]);

  if (loading) return <LoadingState label="Loading restaurant menu..." />;
  if (error) return <ErrorAlert message={error} onRetry={loadMenu} />;
  if (!restaurant) return <EmptyState title="Restaurant not found" />;

  const canCheckout = !user || (user.roles ? user.roles.includes('customer') : user.role === 'customer');

  return (
    <div className="space-y-6 pb-20 lg:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/customer" className="text-xs font-semibold text-red-700 hover:underline">
          ← Back to all restaurants
        </Link>
      </div>

      {/* Photographic Restaurant Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-stone-900 text-white shadow-md">
        <img
          src={getRestaurantImage(restaurant.name)}
          alt={restaurant.name}
          className="absolute inset-0 h-full w-full object-cover opacity-70"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-stone-950/90 via-stone-900/75 to-stone-900/40" />

        <div className="relative z-10 flex flex-wrap items-end justify-between gap-4 p-6 sm:p-8">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex rounded-full bg-red-500/25 px-3 py-1 text-xs font-semibold text-red-100 ring-1 ring-inset ring-red-300/40 backdrop-blur-sm">
                {restaurant.neighborhood} • {restaurant.cuisineType}
              </span>
              {restaurant.deliveredOrderCount > 0 && (
                <span className="inline-flex rounded-full bg-emerald-500/25 px-3 py-1 text-xs font-semibold text-emerald-100 ring-1 ring-inset ring-emerald-300/40 backdrop-blur-sm">
                  {restaurant.deliveredOrderCount} delivered orders
                </span>
              )}
            </div>
            <h1 className="mt-2.5 text-2xl font-extrabold sm:text-3xl">{restaurant.name}</h1>
            <p className="mt-1 text-sm text-stone-200">{restaurant.address}</p>
          </div>
          <div className="rounded-2xl bg-white/95 px-4 py-3 text-right text-stone-900 shadow-sm backdrop-blur-sm">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">
              Delivery Fee
            </p>
            <p className="text-lg font-bold text-stone-900">
              {formatInr(restaurant.deliveryFeePaise)}
            </p>
          </div>
        </div>
      </div>

      {/* Menu Search, Veg/Non-Veg Filter & Category Jump Chips */}
      <div className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <input
            type="text"
            value={dishQuery}
            onChange={(e) => setDishQuery(e.target.value)}
            placeholder={`Search dishes in ${restaurant.name}...`}
            className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-red-500 focus:bg-white focus:outline-none sm:max-w-sm"
          />

          <div className="flex flex-wrap items-center gap-2">
            {[
              { key: 'all', label: 'All' },
              { key: 'veg', label: 'Veg Only', dot: 'bg-emerald-600' },
              { key: 'nonveg', label: 'Non-Veg', dot: 'bg-red-600' },
            ].map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setVegFilter(opt.key)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  vegFilter === opt.key
                    ? 'border-red-600 bg-red-50 text-red-800'
                    : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                }`}
              >
                {opt.dot && <span className={`h-2 w-2 rounded-full ${opt.dot}`} />}
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {groupedMenu.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-stone-100 pt-2.5">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-stone-400">
              Jump to:
            </span>
            {groupedMenu.map(([cat]) => (
              <a
                key={cat}
                href={`#cat-${cat.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                className="rounded-lg bg-stone-100 px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-red-100 hover:text-red-800"
              >
                {cat}
              </a>
            ))}
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {groupedMenu.length === 0 ? (
            <EmptyState
              title="No matching dishes"
              description="Try clearing your dish search or Veg/Non-Veg filter."
              action={
                <button
                  type="button"
                  onClick={() => {
                    setDishQuery('');
                    setVegFilter('all');
                  }}
                  className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  Show Full Menu
                </button>
              }
            />
          ) : (
            groupedMenu.map(([category, items]) => (
              <section
                key={category}
                id={`cat-${category.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                className="space-y-3 scroll-mt-24"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-stone-600">
                    {category}
                  </h2>
                  <span className="text-xs text-stone-400">{items.length} item(s)</span>
                </div>
                <div className="space-y-3">
                  {items.map((item) => {
                    const qty = cartQtyById.get(item.id) || 0;
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-3.5 shadow-sm transition hover:border-red-200 sm:p-4"
                      >
                        <div className="flex min-w-0 flex-1 items-start gap-3.5">
                          <img
                            src={getDishImage(item, restaurant.name)}
                            alt={item.name}
                            loading="lazy"
                            className="h-20 w-20 shrink-0 rounded-xl object-cover shadow-sm sm:h-24 sm:w-24"
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                  item.isVeg ? 'border-emerald-600' : 'border-red-600'
                                }`}
                                title={item.isVeg ? 'Vegetarian' : 'Non-Vegetarian'}
                              >
                                <span
                                  className={`h-2 w-2 rounded-full ${
                                    item.isVeg ? 'bg-emerald-600' : 'bg-red-600'
                                  }`}
                                />
                              </span>
                              {item.isBestseller && (
                                <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-800">
                                  ★ Bestseller
                                </span>
                              )}
                              {!item.isAvailable && (
                                <span className="rounded bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-500">
                                  Unavailable
                                </span>
                              )}
                            </div>
                            <h3 className="text-base font-semibold text-stone-900">{item.name}</h3>
                            {item.description && (
                              <p className="line-clamp-2 text-xs leading-relaxed text-stone-500">
                                {item.description}
                              </p>
                            )}
                            <div className="flex items-center gap-3 pt-0.5">
                              <p className="text-sm font-bold text-stone-900">
                                {formatInr(item.pricePaise)}
                              </p>
                              {item.qtySold > 0 && (
                                <span className="text-[11px] text-stone-400">
                                  {item.qtySold} ordered
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="shrink-0">
                          {!item.isAvailable || !restaurant.isOpen ? (
                            <span className="text-xs font-medium text-stone-400">
                              Not orderable
                            </span>
                          ) : qty === 0 ? (
                            <button
                              type="button"
                              onClick={() => addItem(restaurant, item)}
                              className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-red-700"
                            >
                              + Add
                            </button>
                          ) : (
                            <div className="flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 px-2 py-1">
                              <button
                                type="button"
                                onClick={() => updateQuantity(item.id, qty - 1)}
                                className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-sm font-bold text-red-700 shadow-sm hover:bg-red-100"
                              >
                                -
                              </button>
                              <span className="min-w-[20px] text-center text-sm font-bold text-stone-900">
                                {qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateQuantity(item.id, Math.min(50, qty + 1))}
                                className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-sm font-bold text-red-700 shadow-sm hover:bg-red-100"
                              >
                                +
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>

        <aside className="lg:col-span-1">
          <div className="sticky top-20 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h2 className="text-base font-bold text-stone-900">Your Cart</h2>
              {cart.items.length > 0 && (
                <button
                  type="button"
                  onClick={clearCart}
                  className="text-xs font-semibold text-red-600 hover:underline"
                >
                  Clear
                </button>
              )}
            </div>

            {cart.items.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-sm font-medium text-stone-600">Your cart is empty</p>
                <p className="mt-1 text-xs text-stone-400">
                  Add dishes from a menu to start a Cash-on-Delivery order.
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <div className="flex items-center gap-2.5 rounded-xl bg-stone-50 p-2.5 text-xs text-stone-600">
                  <img
                    src={getRestaurantImage(cart.restaurant?.name)}
                    alt={cart.restaurant?.name}
                    className="h-9 w-9 rounded-lg object-cover"
                  />
                  <div>
                    <p className="text-[11px] text-stone-400">Ordering from</p>
                    <p className="font-semibold text-stone-900">{cart.restaurant?.name}</p>
                  </div>
                </div>

                <ul className="space-y-3">
                  {cart.items.map(({ menuItem, quantity }) => (
                    <li key={menuItem.id} className="flex items-center justify-between gap-2 text-sm">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-stone-900">{menuItem.name}</p>
                        <p className="text-xs text-stone-500">
                          {formatInr(menuItem.pricePaise)} × {quantity}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateQuantity(menuItem.id, quantity - 1)}
                          className="h-6 w-6 rounded border border-stone-300 text-xs font-bold hover:bg-stone-100"
                        >
                          -
                        </button>
                        <span className="w-5 text-center text-xs font-semibold">{quantity}</span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(menuItem.id, Math.min(50, quantity + 1))}
                          className="h-6 w-6 rounded border border-stone-300 text-xs font-bold hover:bg-stone-100"
                        >
                          +
                        </button>
                      </div>
                      <span className="w-20 text-right font-semibold text-stone-900">
                        {formatInr(menuItem.pricePaise * quantity)}
                      </span>
                    </li>
                  ))}
                </ul>

                <div className="space-y-1.5 border-t border-stone-100 pt-3 text-sm">
                  <div className="flex justify-between text-stone-600">
                    <span>Food Subtotal</span>
                    <span>{formatInr(totals.foodSubtotalPaise)}</span>
                  </div>
                  <div className="flex justify-between text-stone-600">
                    <span>Delivery Fee</span>
                    <span>{formatInr(totals.deliveryFeePaise)}</span>
                  </div>
                  <div className="flex justify-between border-t border-stone-100 pt-2 text-base font-bold text-stone-900">
                    <span>Total (COD)</span>
                    <span>{formatInr(totals.totalPaise)}</span>
                  </div>
                </div>

                {!canCheckout ? (
                  <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
                    You are currently signed in as <strong>{user.role}</strong>. Sign in as a
                    Customer to place an order.
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (!user) {
                        navigate('/login', { state: { from: '/customer/checkout' } });
                      } else {
                        navigate('/customer/checkout');
                      }
                    }}
                    className="w-full rounded-xl bg-red-600 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-red-700"
                  >
                    {user ? 'Proceed to Checkout →' : 'Sign In to Checkout →'}
                  </button>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Mobile Sticky Checkout Bar */}
      {totals.itemCount > 0 && canCheckout && (
        <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-stone-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur lg:hidden">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <div>
              <p className="text-xs text-stone-500">
                {totals.itemCount} item(s) • {cart.restaurant?.name}
              </p>
              <p className="text-sm font-bold text-stone-900">
                Total {formatInr(totals.totalPaise)} (COD)
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (!user) {
                  navigate('/login', { state: { from: '/customer/checkout' } });
                } else {
                  navigate('/customer/checkout');
                }
              }}
              className="rounded-xl bg-red-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-red-700"
            >
              {user ? 'Checkout →' : 'Sign In →'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
