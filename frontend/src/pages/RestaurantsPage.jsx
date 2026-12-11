import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api/client';
import { formatInr } from '../utils/format';
import { getRestaurantImage } from '../utils/media';
import { EmptyState, ErrorAlert, LoadingState } from '../components/StateViews';

const CUISINES = [
  'All', 'Coastal & Chettinad', 'Biryani & Kebabs', 'South Indian Tiffin',
  'Karnataka Meals', 'North Indian & Bowls', 'Pan-Asian',
];

export default function RestaurantsPage() {
  const [restaurants, setRestaurants] = useState([]);
  const [search, setSearch] = useState('');
  const [cuisine, setCuisine] = useState('All');
  const [sortBy, setSortBy] = useState('popular');
  const [pureVegOnly, setPureVegOnly] = useState(false);
  const [lowFeeOnly, setLowFeeOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadRestaurants = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (cuisine !== 'All') params.set('cuisine', cuisine);
      const data = await apiFetch(`/restaurants${params.size ? `?${params}` : ''}`);
      setRestaurants(data.restaurants || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [search, cuisine]);

  useEffect(() => { loadRestaurants(); }, [loadRestaurants]);

  const filteredAndSorted = useMemo(() => {
    let list = restaurants.filter((r) => (!pureVegOnly || r.isPureVeg) && (!lowFeeOnly || r.deliveryFeePaise <= 2500));
    if (sortBy === 'popular') list = [...list].sort((a, b) => b.deliveredOrderCount - a.deliveredOrderCount || a.name.localeCompare(b.name));
    else if (sortBy === 'fee') list = [...list].sort((a, b) => a.deliveryFeePaise - b.deliveryFeePaise || a.name.localeCompare(b.name));
    else list = [...list].sort((a, b) => a.name.localeCompare(b.name));
    return list;
  }, [restaurants, pureVegOnly, lowFeeOnly, sortBy]);

  const resetFilters = () => { setSearch(''); setCuisine('All'); setPureVegOnly(false); setLowFeeOnly(false); setSortBy('popular'); };

  return (
    <div className="space-y-8 pb-8">
      <section className="relative isolate -mx-4 overflow-hidden bg-[#e23744] px-4 py-12 text-white sm:mx-0 sm:rounded-3xl sm:px-10 sm:py-14">
        <div className="absolute -right-20 -top-24 -z-10 h-80 w-80 rounded-full border-[42px] border-white/10" />
        <div className="absolute -bottom-40 right-36 -z-10 h-80 w-80 rounded-full border-[52px] border-white/10" />
        <p className="text-sm font-semibold tracking-wide text-white/80">BENGALURUBITES · BENGALURU</p>
        <h1 className="mt-3 max-w-2xl text-3xl font-bold tracking-tight sm:text-5xl">Order food online</h1>
        <p className="mt-3 max-w-xl text-base text-white/85 sm:text-lg">Discover local kitchens and get your favourites delivered to your door.</p>
        <div className="mt-7 flex max-w-3xl flex-col gap-2 rounded-2xl bg-white p-2 shadow-xl sm:flex-row sm:items-center">
          <div className="flex shrink-0 items-center gap-2 border-b border-stone-200 px-3 py-2.5 text-sm text-stone-700 sm:border-b-0 sm:border-r">
            <span aria-hidden="true" className="text-[#e23744]">⌖</span>
            <span className="font-medium">Bengaluru</span>
            <span className="text-stone-400">⌄</span>
          </div>
          <label className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2">
            <span aria-hidden="true" className="text-lg text-stone-400">⌕</span>
            <input
              type="search"
              aria-label="Search restaurant or cuisine"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search for restaurant, cuisine, or neighbourhood"
              className="w-full bg-transparent text-sm text-stone-900 outline-none placeholder:text-stone-400"
            />
          </label>
        </div>
        <p className="mt-3 text-xs text-white/75">Browse demo restaurants serving Bengaluru. Availability and delivery charges vary by kitchen.</p>
      </section>

      <section aria-label="Browse by cuisine" className="space-y-4">
        <div className="flex items-end justify-between gap-3">
          <div><h2 className="text-xl font-semibold text-stone-900 sm:text-2xl">Explore cuisines</h2><p className="mt-1 text-sm text-stone-500">Find something delicious for today</p></div>
        </div>
        <div className="flex gap-3 overflow-x-auto pb-2">
          {CUISINES.map((value, index) => {
            const active = cuisine === value;
            const icons = ['🍽️', '🌶️', '🍛', '🥘', '🍚', '🥗', '🥢'];
            return <button key={value} type="button" onClick={() => setCuisine(value)} aria-pressed={active} className={`flex min-w-[112px] flex-col items-center gap-2 rounded-2xl border px-3 py-3 text-center transition hover:-translate-y-0.5 ${active ? 'border-[#e23744] bg-rose-50' : 'border-stone-200 bg-white hover:border-rose-200'}`}><span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#fff1f2] text-2xl">{icons[index]}</span><span className={`text-xs font-medium ${active ? 'text-[#c92e3b]' : 'text-stone-600'}`}>{value === 'All' ? 'All cuisines' : value}</span></button>;
          })}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><h2 className="text-xl font-semibold text-stone-900 sm:text-2xl">Restaurants in Bengaluru</h2><p className="mt-1 text-sm text-stone-500">{loading ? 'Finding kitchens…' : `${filteredAndSorted.length} places to explore`}</p></div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" aria-pressed={pureVegOnly} onClick={() => setPureVegOnly((v) => !v)} className={`rounded-lg border px-3 py-2 text-xs font-medium ${pureVegOnly ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-stone-300 bg-white text-stone-700 hover:border-stone-400'}`}>◉ Pure Veg</button>
          <button type="button" aria-pressed={lowFeeOnly} onClick={() => setLowFeeOnly((v) => !v)} className={`rounded-lg border px-3 py-2 text-xs font-medium ${lowFeeOnly ? 'border-[#e23744] bg-rose-50 text-[#c92e3b]' : 'border-stone-300 bg-white text-stone-700 hover:border-stone-400'}`}>Delivery under ₹25</button>
          <label className="ml-auto flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs text-stone-500">Sort by<select aria-label="Sort restaurants" value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="bg-transparent font-medium text-stone-800 outline-none"><option value="popular">Popular</option><option value="fee">Lowest fee</option><option value="name">Name A–Z</option></select></label>
        </div>
        {error && <ErrorAlert message={error} onRetry={loadRestaurants} />}
        {loading ? <LoadingState label="Loading Bengaluru restaurants…" /> : filteredAndSorted.length === 0 ? <EmptyState title="No restaurants found" description="Try a different search or clear your filters to see more places." action={<button type="button" onClick={resetFilters} className="rounded-lg bg-[#e23744] px-4 py-2 text-xs font-semibold text-white hover:bg-[#c92e3b]">Clear filters</button>} /> : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filteredAndSorted.map((r) => <Link key={r.id} to={`/customer/restaurants/${r.id}`} className="group overflow-hidden rounded-2xl border border-stone-200 bg-white transition hover:-translate-y-1 hover:border-stone-300 hover:shadow-lg">
              <div className="relative aspect-[1.7] overflow-hidden bg-stone-100"><img src={getRestaurantImage(r.name)} alt={`${r.name} food`} loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" /><div className="absolute left-3 top-3 flex gap-2"><span className="rounded-md bg-white/95 px-2.5 py-1 text-xs font-medium text-stone-700 shadow-sm">{r.neighborhood}</span>{r.isPureVeg && <span className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white">Pure veg</span>}</div><span className={`absolute right-3 top-3 rounded-md px-2.5 py-1 text-xs font-semibold text-white shadow-sm ${r.isOpen ? 'bg-emerald-600' : 'bg-stone-700'}`}>{r.isOpen ? 'Open' : 'Closed'}</span></div>
              <div className="p-4"><div className="flex items-start justify-between gap-2"><h3 className="text-lg font-semibold text-stone-900 group-hover:text-[#c92e3b]">{r.name}</h3>{r.deliveredOrderCount > 0 && <span className="shrink-0 rounded-md bg-emerald-700 px-2 py-1 text-xs font-semibold text-white">{r.deliveredOrderCount} delivered</span>}</div><p className="mt-1 text-sm text-stone-500">{r.cuisineType}</p><div className="mt-4 flex items-center justify-between border-t border-stone-100 pt-3 text-xs text-stone-600"><span>{r.availableDishCount} dishes</span><span>Delivery {formatInr(r.deliveryFeePaise)}</span><span className="font-semibold text-[#c92e3b]">View menu →</span></div></div>
            </Link>)}
          </div>
        )}
      </section>
    </div>
  );
}
