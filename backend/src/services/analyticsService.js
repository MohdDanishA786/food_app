const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');
const { env } = require('../config/env');
const { HttpError } = require('../utils/errors');

function openReadonlyDb() {
  if (!fs.existsSync(env.sqliteDbPath)) {
    throw new HttpError(
      404,
      'SQLite reporting snapshot not found. Run "npm run export-sqlite" or click "Export Snapshot" to generate it.'
    );
  }
  const db = new DatabaseSync(env.sqliteDbPath, { readOnly: true });
  db.exec('PRAGMA foreign_keys = ON;');
  return db;
}

function isValidIsoDate(val) {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val);
}

function getAnalyticsSummary({ startDate, endDate } = {}) {
  const db = openReadonlyDb();
  try {
    const metadata = db
      .prepare(
        `SELECT exported_at_utc, source_database, orders_count, order_items_count, order_events_count
         FROM export_metadata
         WHERE export_id = 1`
      )
      .get();

    const bounds = db
      .prepare(
        `SELECT
           MIN(strftime('%Y-%m-%d', placed_at_utc, '+330 minutes')) AS min_day_ist,
           MAX(strftime('%Y-%m-%d', placed_at_utc, '+330 minutes')) AS max_day_ist
         FROM orders`
      )
      .get();

    const effectiveStart = isValidIsoDate(startDate) ? startDate : bounds?.min_day_ist || '1970-01-01';
    const effectiveEnd = isValidIsoDate(endDate) ? endDate : bounds?.max_day_ist || '2099-12-31';

    const kpis = db
      .prepare(
        `SELECT
           COUNT(*) AS total_orders_placed,
           SUM(CASE WHEN current_status = 'Delivered' THEN 1 ELSE 0 END) AS delivered_orders,
           SUM(CASE WHEN current_status <> 'Delivered' THEN 1 ELSE 0 END) AS active_orders,
           COALESCE(SUM(CASE WHEN current_status = 'Delivered' THEN food_subtotal_paise ELSE 0 END), 0) AS delivered_food_sales_paise,
           COALESCE(ROUND(AVG(CASE WHEN current_status = 'Delivered' THEN food_subtotal_paise END)), 0) AS avg_delivered_food_paise
         FROM orders
         WHERE strftime('%Y-%m-%d', placed_at_utc, '+330 minutes') BETWEEN ? AND ?`
      )
      .get(effectiveStart, effectiveEnd);

    // Q06: Peak ordering hours (Asia/Kolkata)
    const peakHours = db
      .prepare(
        `WITH hourly_counts AS (
           SELECT
             CAST(strftime('%H', placed_at_utc, '+330 minutes') AS INTEGER) AS hour_ist,
             COUNT(*) AS orders_placed
           FROM orders
           WHERE strftime('%Y-%m-%d', placed_at_utc, '+330 minutes') BETWEEN ? AND ?
           GROUP BY hour_ist
         )
         SELECT
           DENSE_RANK() OVER (ORDER BY orders_placed DESC) AS demand_rank,
           printf('%02d:00 - %02d:59 IST', hour_ist, hour_ist) AS hour_window_ist,
           hour_ist,
           orders_placed
         FROM hourly_counts
         ORDER BY hour_ist ASC`
      )
      .all(effectiveStart, effectiveEnd);

    // Q07 + Q08 + Q09 + Q12: Restaurant performance (no item x event fan-out!)
    const restaurantRankings = db
      .prepare(
        `WITH order_stats AS (
           SELECT
             o.restaurant_id,
             COUNT(*) AS delivered_orders,
             SUM(o.food_subtotal_paise) AS delivered_food_sales_paise,
             ROUND(AVG(o.food_subtotal_paise)) AS avg_food_order_paise,
             ROUND(AVG((julianday(ev_del.occurred_at_utc) - julianday(ev_pl.occurred_at_utc)) * 1440.0), 2) AS avg_delivery_minutes
           FROM orders o
           JOIN order_events ev_pl ON ev_pl.order_id = o.order_id AND ev_pl.status = 'Placed'
           JOIN order_events ev_del ON ev_del.order_id = o.order_id AND ev_del.status = 'Delivered'
           WHERE o.current_status = 'Delivered'
             AND strftime('%Y-%m-%d', o.delivered_at_utc, '+330 minutes') BETWEEN ? AND ?
           GROUP BY o.restaurant_id
         )
         SELECT
           r.restaurant_id,
           r.name AS restaurant_name,
           r.neighborhood,
           r.cuisine_type,
           COALESCE(os.delivered_orders, 0) AS delivered_orders,
           COALESCE(os.delivered_food_sales_paise, 0) AS delivered_food_sales_paise,
           COALESCE(os.avg_food_order_paise, 0) AS avg_food_order_paise,
           os.avg_delivery_minutes,
           DENSE_RANK() OVER (ORDER BY COALESCE(os.delivered_orders, 0) DESC) AS count_rank,
           DENSE_RANK() OVER (ORDER BY COALESCE(os.delivered_food_sales_paise, 0) DESC) AS sales_rank
         FROM restaurants r
         LEFT JOIN order_stats os ON os.restaurant_id = r.restaurant_id
         ORDER BY sales_rank ASC, count_rank ASC, r.name ASC`
      )
      .all(effectiveStart, effectiveEnd);

    // Stage duration breakdown across delivered orders using LEAD()
    const stageTimings = db
      .prepare(
        `WITH stage_transitions AS (
           SELECT
             o.order_id,
             oe.status AS from_status,
             LEAD(oe.status) OVER (PARTITION BY oe.order_id ORDER BY oe.occurred_at_utc ASC) AS to_status,
             oe.occurred_at_utc AS started_at_utc,
             LEAD(oe.occurred_at_utc) OVER (PARTITION BY oe.order_id ORDER BY oe.occurred_at_utc ASC) AS ended_at_utc
           FROM orders o
           JOIN order_events oe ON oe.order_id = o.order_id
           WHERE o.current_status = 'Delivered'
             AND strftime('%Y-%m-%d', o.delivered_at_utc, '+330 minutes') BETWEEN ? AND ?
         ),
         durations AS (
           SELECT
             from_status,
             to_status,
             from_status || ' -> ' || to_status AS stage_name,
             (julianday(ended_at_utc) - julianday(started_at_utc)) * 1440.0 AS minutes
           FROM stage_transitions
           WHERE to_status IS NOT NULL
         )
         SELECT
           stage_name,
           from_status,
           to_status,
           COUNT(*) AS sample_size,
           ROUND(AVG(minutes), 2) AS avg_minutes,
           ROUND(MIN(minutes), 2) AS min_minutes,
           ROUND(MAX(minutes), 2) AS max_minutes
         FROM durations
         GROUP BY stage_name, from_status, to_status
         ORDER BY CASE from_status
           WHEN 'Placed' THEN 1
           WHEN 'Accepted' THEN 2
           WHEN 'Preparing' THEN 3
           WHEN 'Ready for Pickup' THEN 4
           WHEN 'Picked Up' THEN 5
           ELSE 6
         END ASC`
      )
      .all(effectiveStart, effectiveEnd);

    // Q10: Partner pickup-to-delivery timings
    const partnerTimings = db
      .prepare(
        `SELECT
           p.user_id AS partner_id,
           p.full_name AS partner_name,
           COUNT(o.order_id) AS completed_deliveries,
           ROUND(AVG((julianday(ev_del.occurred_at_utc) - julianday(ev_pick.occurred_at_utc)) * 1440.0), 2) AS avg_pickup_to_delivery_minutes
         FROM users p
         JOIN delivery_assignments da ON da.partner_id = p.user_id
         JOIN orders o ON o.order_id = da.order_id AND o.current_status = 'Delivered'
         JOIN order_events ev_pick ON ev_pick.order_id = o.order_id AND ev_pick.status = 'Picked Up'
         JOIN order_events ev_del ON ev_del.order_id = o.order_id AND ev_del.status = 'Delivered'
         WHERE p.role = 'delivery_partner'
           AND strftime('%Y-%m-%d', o.delivered_at_utc, '+330 minutes') BETWEEN ? AND ?
         GROUP BY p.user_id, p.full_name
         ORDER BY avg_pickup_to_delivery_minutes ASC`
      )
      .all(effectiveStart, effectiveEnd);

    // Q15: Current workflow stage counts (snapshot across all orders)
    const workflowCounts = db
      .prepare(
        `WITH workflow_stages(stage_seq, status_name) AS (
           VALUES
             (1, 'Placed'),
             (2, 'Accepted'),
             (3, 'Preparing'),
             (4, 'Ready for Pickup'),
             (5, 'Picked Up'),
             (6, 'Delivered')
         )
         SELECT
           ws.stage_seq,
           ws.status_name,
           COUNT(o.order_id) AS order_count
         FROM workflow_stages ws
         LEFT JOIN orders o ON o.current_status = ws.status_name
         GROUP BY ws.stage_seq, ws.status_name
         ORDER BY ws.stage_seq ASC`
      )
      .all();

    // Q16 + Q17: Daily order placement & delivered sales running total across full calendar span
    const dailySeries = db
      .prepare(
        `WITH RECURSIVE calendar_days(cal_day_ist) AS (
           SELECT date(?)
           UNION ALL
           SELECT date(cal_day_ist, '+1 day')
           FROM calendar_days
           WHERE cal_day_ist < date(?)
         ),
         placed_daily AS (
           SELECT
             strftime('%Y-%m-%d', placed_at_utc, '+330 minutes') AS day_ist,
             COUNT(*) AS orders_placed
           FROM orders
           WHERE strftime('%Y-%m-%d', placed_at_utc, '+330 minutes') BETWEEN ? AND ?
           GROUP BY day_ist
         ),
         delivered_daily AS (
           SELECT
             strftime('%Y-%m-%d', delivered_at_utc, '+330 minutes') AS day_ist,
             COUNT(*) AS orders_delivered,
             SUM(food_subtotal_paise) AS delivered_food_sales_paise
           FROM orders
           WHERE current_status = 'Delivered'
             AND strftime('%Y-%m-%d', delivered_at_utc, '+330 minutes') BETWEEN ? AND ?
           GROUP BY day_ist
         ),
         combined AS (
           SELECT
             cd.cal_day_ist,
             COALESCE(pd.orders_placed, 0) AS orders_placed,
             COALESCE(dd.orders_delivered, 0) AS orders_delivered,
             COALESCE(dd.delivered_food_sales_paise, 0) AS delivered_food_sales_paise
           FROM calendar_days cd
           LEFT JOIN placed_daily pd ON pd.day_ist = cd.cal_day_ist
           LEFT JOIN delivered_daily dd ON dd.day_ist = cd.cal_day_ist
         )
         SELECT
           cal_day_ist,
           orders_placed,
           LAG(orders_placed, 1, 0) OVER (ORDER BY cal_day_ist ASC) AS prev_day_orders_placed,
           orders_delivered,
           delivered_food_sales_paise,
           SUM(delivered_food_sales_paise) OVER (
             ORDER BY cal_day_ist ASC
             ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
           ) AS running_food_sales_paise
         FROM combined
         ORDER BY cal_day_ist ASC`
      )
      .all(
        effectiveStart,
        effectiveEnd,
        effectiveStart,
        effectiveEnd,
        effectiveStart,
        effectiveEnd
      );

    // Q11: Top 3 dishes per restaurant
    const topDishes = db
      .prepare(
        `WITH dish_totals AS (
           SELECT
             r.restaurant_id,
             r.name AS restaurant_name,
             mi.name AS dish_name,
             SUM(oi.quantity) AS total_quantity_sold,
             SUM(oi.line_total_paise) AS dish_sales_paise
           FROM restaurants r
           JOIN menu_items mi ON mi.restaurant_id = r.restaurant_id
           JOIN order_items oi ON oi.menu_item_id = mi.menu_item_id
           JOIN orders o ON o.order_id = oi.order_id AND o.current_status = 'Delivered'
           WHERE strftime('%Y-%m-%d', o.delivered_at_utc, '+330 minutes') BETWEEN ? AND ?
           GROUP BY r.restaurant_id, r.name, mi.menu_item_id, mi.name
         ),
         ranked AS (
           SELECT
             restaurant_name,
             dish_name,
             total_quantity_sold,
             dish_sales_paise,
             DENSE_RANK() OVER (
               PARTITION BY restaurant_id
               ORDER BY total_quantity_sold DESC, dish_sales_paise DESC
             ) AS dish_rank
           FROM dish_totals
         )
         SELECT restaurant_name, dish_rank, dish_name, total_quantity_sold, dish_sales_paise
         FROM ranked
         WHERE dish_rank <= 3
         ORDER BY restaurant_name ASC, dish_rank ASC, dish_name ASC`
      )
      .all(effectiveStart, effectiveEnd);

    // Q14: Unsold menu items
    const unsoldDishes = db
      .prepare(
        `SELECT
           r.name AS restaurant_name,
           mi.name AS dish_name,
           mi.category,
           mi.price_paise
         FROM menu_items mi
         JOIN restaurants r ON r.restaurant_id = mi.restaurant_id
         LEFT JOIN order_items oi ON oi.menu_item_id = mi.menu_item_id
         WHERE oi.order_item_id IS NULL
         ORDER BY r.name ASC, mi.name ASC`
      )
      .all();

    return {
      exportMetadata: metadata || null,
      dateBoundsIst: {
        minDayIst: bounds?.min_day_ist || null,
        maxDayIst: bounds?.max_day_ist || null,
        appliedStartIst: effectiveStart,
        appliedEndIst: effectiveEnd,
      },
      kpis,
      peakHours,
      restaurantRankings,
      stageTimings,
      partnerTimings,
      workflowCounts,
      dailySeries,
      topDishes,
      unsoldDishes,
    };
  } finally {
    db.close();
  }
}

module.exports = { getAnalyticsSummary };
