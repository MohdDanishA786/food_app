import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatInr, formatIstDateTime } from '../utils/format';
import { EmptyState, ErrorAlert, LoadingState } from '../components/StateViews';

export default function AnalyticsDashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [banner, setBanner] = useState('');

  const loadAnalytics = useCallback(async (customStart, customEnd) => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (customStart) params.set('startDate', customStart);
      if (customEnd) params.set('endDate', customEnd);
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await apiFetch(`/analytics/summary${qs}`);
      setData(res);
      if (!customStart && res.dateBoundsIst?.appliedStartIst) {
        setStartDate(res.dateBoundsIst.appliedStartIst);
      }
      if (!customEnd && res.dateBoundsIst?.appliedEndIst) {
        setEndDate(res.dateBoundsIst.appliedEndIst);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAnalytics('', '');
  }, [loadAnalytics]);

  async function handleExportSnapshot() {
    setExporting(true);
    setError('');
    setBanner('');
    try {
      const res = await apiFetch('/analytics/export', { method: 'POST' });
      setBanner(
        `SQLite snapshot refreshed atomically (${res.counts?.orders || 0} orders exported).`
      );
      await loadAnalytics(startDate, endDate);
    } catch (err) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  }

  const maxHourCount = useMemo(() => {
    if (!data?.peakHours?.length) return 1;
    return Math.max(...data.peakHours.map((h) => h.orders_placed), 1);
  }, [data]);

  const bottleneckStage = useMemo(() => {
    if (!data?.stageTimings?.length) return null;
    return [...data.stageTimings].sort((a, b) => b.avg_minutes - a.avg_minutes)[0];
  }, [data]);

  const dateRangeLabel = data?.dateBoundsIst
    ? `${data.dateBoundsIst.appliedStartIst} to ${data.dateBoundsIst.appliedEndIst} (Asia/Kolkata)`
    : 'All Dates';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wide text-orange-600">
            SQLite 3NF Reporting Snapshot (Simulated Demo Data)
          </span>
          <h1 className="mt-1 text-2xl font-bold text-stone-900">SQL Analytics Dashboard</h1>
          <p className="mt-1 text-xs text-stone-500">
            Last Successful Snapshot Export:{' '}
            <strong className="text-stone-800">
              {data?.exportMetadata?.exported_at_utc
                ? formatIstDateTime(data.exportMetadata.exported_at_utc)
                : 'Not exported yet'}
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label className="block text-[11px] font-semibold uppercase text-stone-500">
              From (IST)
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="rounded-xl border border-stone-300 px-2.5 py-1.5 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase text-stone-500">
              To (IST)
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="rounded-xl border border-stone-300 px-2.5 py-1.5 text-xs"
            />
          </div>
          <button
            type="button"
            onClick={() => loadAnalytics(startDate, endDate)}
            className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100"
          >
            Apply Filter
          </button>
          {user && (
            <button
              type="button"
              disabled={exporting}
              onClick={handleExportSnapshot}
              className="rounded-xl bg-orange-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
            >
              {exporting ? 'Exporting...' : 'Refresh SQLite Snapshot'}
            </button>
          )}
        </div>
      </div>

      {banner && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {banner}
        </div>
      )}
      {error && <ErrorAlert message={error} onRetry={() => loadAnalytics(startDate, endDate)} />}

      {loading ? (
        <LoadingState label="Running SQLite analytical queries..." />
      ) : !data ? (
        <EmptyState
          title="No SQLite snapshot available"
          description="Run the export script or sign in and click Refresh SQLite Snapshot."
        />
      ) : (
        <>
          {/* KPI Cards */}
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase text-stone-500">Orders Placed (count)</p>
              <p className="mt-2 text-2xl font-bold text-stone-900">
                {data.kpis?.total_orders_placed ?? 0}
              </p>
              <p className="mt-1 text-[11px] text-stone-400">{dateRangeLabel}</p>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase text-stone-500">
                Delivered Orders (count)
              </p>
              <p className="mt-2 text-2xl font-bold text-emerald-700">
                {data.kpis?.delivered_orders ?? 0}
              </p>
              <p className="mt-1 text-[11px] text-stone-400">
                Active in window: {data.kpis?.active_orders ?? 0} • {dateRangeLabel}
              </p>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase text-stone-500">
                Delivered Food Sales (INR)
              </p>
              <p className="mt-2 text-2xl font-bold text-stone-900">
                {formatInr(data.kpis?.delivered_food_sales_paise ?? 0)}
              </p>
              <p className="mt-1 text-[11px] text-stone-400">Excludes delivery fees • {dateRangeLabel}</p>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase text-stone-500">
                Avg Delivered Food Order (INR)
              </p>
              <p className="mt-2 text-2xl font-bold text-stone-900">
                {formatInr(data.kpis?.avg_delivered_food_paise ?? 0)}
              </p>
              <p className="mt-1 text-[11px] text-stone-400">Per delivered order • {dateRangeLabel}</p>
            </div>
          </section>

          {/* Q1: Peak Ordering Hours */}
          <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-stone-900">
                  1. Peak Ordering Hours (Orders Placed per Hour, Asia/Kolkata)
                </h2>
                <p className="text-xs text-stone-500">
                  Unit: Orders placed • Ranked with SQL <code>DENSE_RANK()</code> • Range:{' '}
                  {dateRangeLabel}
                </p>
              </div>
            </div>

            {data.peakHours.length === 0 ? (
              <p className="py-6 text-sm text-stone-500">No orders in selected date range.</p>
            ) : (
              <div className="mt-4 space-y-2.5">
                {data.peakHours.map((h) => {
                  const pct = Math.round((h.orders_placed / maxHourCount) * 100);
                  const isTop3 = h.demand_rank <= 3;
                  return (
                    <div key={h.hour_ist} className="grid grid-cols-12 items-center gap-3 text-xs">
                      <span className="col-span-4 font-medium text-stone-700 sm:col-span-3">
                        {h.hour_window_ist}
                      </span>
                      <div className="col-span-5 h-5 overflow-hidden rounded-full bg-stone-100 sm:col-span-7">
                        <div
                          className={`h-full rounded-full ${
                            isTop3 ? 'bg-orange-600' : 'bg-amber-400'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="col-span-3 text-right font-semibold text-stone-800 sm:col-span-2">
                        {h.orders_placed} orders (Rank #{h.demand_rank})
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Q2: Restaurant Rankings */}
          <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-bold text-stone-900">
              2. Restaurant Rankings (Delivered Orders &amp; Food Sales)
            </h2>
            <p className="text-xs text-stone-500">
              Units: Delivered orders (count), Food Sales (INR), Avg Delivery Time (minutes) •
              Range: {dateRangeLabel}
            </p>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-stone-200 text-xs uppercase text-stone-500">
                    <th className="py-2 pr-3">Sales Rank</th>
                    <th className="py-2 pr-3">Restaurant</th>
                    <th className="py-2 pr-3 text-right">Delivered Orders</th>
                    <th className="py-2 pr-3 text-right">Order Rank</th>
                    <th className="py-2 pr-3 text-right">Food Sales (INR)</th>
                    <th className="py-2 pr-3 text-right">Avg Food Value</th>
                    <th className="py-2 text-right">Avg Total Time (min)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {data.restaurantRankings.map((r) => (
                    <tr key={r.restaurant_id}>
                      <td className="py-2.5 pr-3 font-bold text-orange-700">#{r.sales_rank}</td>
                      <td className="py-2.5 pr-3">
                        <p className="font-semibold text-stone-900">{r.restaurant_name}</p>
                        <p className="text-xs text-stone-500">{r.neighborhood}</p>
                      </td>
                      <td className="py-2.5 pr-3 text-right font-medium">{r.delivered_orders}</td>
                      <td className="py-2.5 pr-3 text-right text-stone-600">#{r.count_rank}</td>
                      <td className="py-2.5 pr-3 text-right font-bold text-stone-900">
                        {formatInr(r.delivered_food_sales_paise)}
                      </td>
                      <td className="py-2.5 pr-3 text-right text-stone-700">
                        {formatInr(r.avg_food_order_paise)}
                      </td>
                      <td className="py-2.5 text-right font-medium text-stone-700">
                        {r.avg_delivery_minutes !== null ? `${r.avg_delivery_minutes} min` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Q3: Delivery Time & Stage Bottleneck */}
          <section className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-bold text-stone-900">
                3a. Stage-by-Stage Delivery Duration (Minutes)
              </h2>
              <p className="text-xs text-stone-500">
                Computed via SQL <code>LEAD()</code> across consecutive <code>order_events</code> •
                Range: {dateRangeLabel}
              </p>

              {bottleneckStage && (
                <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                  <strong>Longest Stage (Bottleneck):</strong> {bottleneckStage.stage_name} averages{' '}
                  <strong>{bottleneckStage.avg_minutes} min</strong> across{' '}
                  {bottleneckStage.sample_size} delivered order(s).
                </div>
              )}

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-stone-200 text-xs uppercase text-stone-500">
                      <th className="py-2 pr-2">Stage Transition</th>
                      <th className="py-2 pr-2 text-right">Avg (min)</th>
                      <th className="py-2 pr-2 text-right">Min</th>
                      <th className="py-2 text-right">Max</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {data.stageTimings.map((st) => {
                      const isBottleneck =
                        bottleneckStage && st.stage_name === bottleneckStage.stage_name;
                      return (
                        <tr key={st.stage_name} className={isBottleneck ? 'bg-amber-50/60' : ''}>
                          <td className="py-2 pr-2 font-medium text-stone-900">{st.stage_name}</td>
                          <td className="py-2 pr-2 text-right font-bold text-stone-900">
                            {st.avg_minutes} min
                          </td>
                          <td className="py-2 pr-2 text-right text-stone-500">{st.min_minutes}</td>
                          <td className="py-2 text-right text-stone-500">{st.max_minutes}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-bold text-stone-900">
                3b. Partner Pickup-to-Delivery Speed (Minutes)
              </h2>
              <p className="text-xs text-stone-500">
                Delivered orders only • Range: {dateRangeLabel}
              </p>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-stone-200 text-xs uppercase text-stone-500">
                      <th className="py-2 pr-2">Delivery Partner</th>
                      <th className="py-2 pr-2 text-right">Deliveries</th>
                      <th className="py-2 text-right">Avg Ride (min)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {data.partnerTimings.map((pt) => (
                      <tr key={pt.partner_id}>
                        <td className="py-2 pr-2 font-medium text-stone-900">{pt.partner_name}</td>
                        <td className="py-2 pr-2 text-right">{pt.completed_deliveries}</td>
                        <td className="py-2 text-right font-bold text-stone-900">
                          {pt.avg_pickup_to_delivery_minutes} min
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* Daily Trend & Running Sales */}
          <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-bold text-stone-900">
              4. Daily Order Volume &amp; Running Food Sales (Includes Zero-Order Days)
            </h2>
            <p className="text-xs text-stone-500">
              Uses SQL recursive calendar CTE, <code>LAG()</code>, and <code>SUM() OVER</code> •
              Sales recognized on delivery date (IST) • Range: {dateRangeLabel}
            </p>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-stone-200 text-xs uppercase text-stone-500">
                    <th className="py-2 pr-3">Date (IST)</th>
                    <th className="py-2 pr-3 text-right">Placed</th>
                    <th className="py-2 pr-3 text-right">Prev Day</th>
                    <th className="py-2 pr-3 text-right">Delivered</th>
                    <th className="py-2 pr-3 text-right">Daily Food Sales</th>
                    <th className="py-2 text-right">Running Total (INR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {data.dailySeries.map((day) => (
                    <tr
                      key={day.cal_day_ist}
                      className={day.orders_placed === 0 ? 'bg-stone-50 text-stone-500' : ''}
                    >
                      <td className="py-2 pr-3 font-mono font-medium">{day.cal_day_ist}</td>
                      <td className="py-2 pr-3 text-right font-semibold">{day.orders_placed}</td>
                      <td className="py-2 pr-3 text-right">{day.prev_day_orders_placed}</td>
                      <td className="py-2 pr-3 text-right">{day.orders_delivered}</td>
                      <td className="py-2 pr-3 text-right">
                        {formatInr(day.delivered_food_sales_paise)}
                      </td>
                      <td className="py-2 text-right font-bold text-stone-900">
                        {formatInr(day.running_food_sales_paise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Workflow Stage Counts & Unsold Dishes */}
          <section className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-bold text-stone-900">
                Current Orders by Workflow Stage (All Snapshotted Orders)
              </h2>
              <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {data.workflowCounts.map((wc) => (
                  <div key={wc.status_name} className="rounded-xl bg-stone-50 p-3">
                    <p className="text-xs font-medium text-stone-500">{wc.status_name}</p>
                    <p className="mt-1 text-xl font-bold text-stone-900">{wc.order_count}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-bold text-stone-900">
                Unsold Menu Items (Zero Orders Across Snapshot)
              </h2>
              {data.unsoldDishes.length === 0 ? (
                <p className="mt-3 text-sm text-stone-500">Every menu item has at least 1 order.</p>
              ) : (
                <ul className="mt-3 divide-y divide-stone-100 text-sm">
                  {data.unsoldDishes.map((d) => (
                    <li
                      key={`${d.restaurant_name}-${d.dish_name}`}
                      className="flex items-center justify-between py-2"
                    >
                      <div>
                        <p className="font-semibold text-stone-900">{d.dish_name}</p>
                        <p className="text-xs text-stone-500">
                          {d.restaurant_name} • {d.category}
                        </p>
                      </div>
                      <span className="font-semibold text-stone-700">
                        {formatInr(d.price_paise)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
