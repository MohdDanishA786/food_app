-- ============================================================================
-- Online Food Delivery Database - Analytical SQL Suite (18 Queries)
-- Target Engine: SQLite 3 (PRAGMA foreign_keys = ON)
-- Conventions:
--   * Monetary values stored in integer paise; INR values formatted as paise / 100.0
--   * Timestamps stored in UTC; calendar days and hours converted to Asia/Kolkata (+330 minutes)
--   * Demand metrics count by placement time (placed_at_utc)
--   * Revenue & completed-delivery metrics filter to current_status = 'Delivered'
--     and recognize sales on delivery date (delivered_at_utc)
--   * Joins never multiply order_items against order_events
--   * Tie handling: DENSE_RANK() assigns equal ranks to ties without gaps
-- ============================================================================

-- Q01
-- Business Question: Produce an itemized receipt for one order.
-- Example Parameter: order_code = 'ORD-1001' (substitute :order_id or :order_code in app code)
WITH target_order AS (
    SELECT order_id
    FROM orders
    WHERE order_code = 'ORD-1001'
)
SELECT
    o.order_code,
    o.current_status,
    datetime(o.placed_at_utc, '+330 minutes') AS placed_at_ist,
    u.full_name AS customer_name,
    u.phone AS customer_phone,
    o.delivery_address,
    r.name AS restaurant_name,
    r.neighborhood AS restaurant_neighborhood,
    oi.dish_name_snapshot,
    oi.quantity,
    oi.unit_price_paise,
    ROUND(oi.unit_price_paise / 100.0, 2) AS unit_price_inr,
    oi.line_total_paise,
    ROUND(oi.line_total_paise / 100.0, 2) AS line_total_inr,
    o.food_subtotal_paise,
    ROUND(o.food_subtotal_paise / 100.0, 2) AS food_subtotal_inr,
    o.delivery_fee_paise,
    ROUND(o.delivery_fee_paise / 100.0, 2) AS delivery_fee_inr,
    o.total_paise,
    ROUND(o.total_paise / 100.0, 2) AS total_inr,
    o.payment_method
FROM orders o
JOIN target_order t ON t.order_id = o.order_id
JOIN users u ON u.user_id = o.customer_id
JOIN restaurants r ON r.restaurant_id = o.restaurant_id
JOIN order_items oi ON oi.order_id = o.order_id
ORDER BY oi.dish_name_snapshot ASC;

-- Q02
-- Business Question: List a customer's orders from newest to oldest.
-- Example Parameter: email = 'customer1@bengalurubites.in'
WITH item_totals AS (
    SELECT
        order_id,
        COUNT(*) AS distinct_dishes,
        SUM(quantity) AS total_units
    FROM order_items
    GROUP BY order_id
)
SELECT
    o.order_code,
    u.full_name AS customer_name,
    r.name AS restaurant_name,
    o.current_status,
    it.distinct_dishes,
    it.total_units,
    ROUND(o.food_subtotal_paise / 100.0, 2) AS food_subtotal_inr,
    ROUND(o.total_paise / 100.0, 2) AS total_inr,
    datetime(o.placed_at_utc, '+330 minutes') AS placed_at_ist,
    datetime(o.delivered_at_utc, '+330 minutes') AS delivered_at_ist
FROM orders o
JOIN users u ON u.user_id = o.customer_id
JOIN restaurants r ON r.restaurant_id = o.restaurant_id
JOIN item_totals it ON it.order_id = o.order_id
WHERE u.email = 'customer1@bengalurubites.in'
ORDER BY o.placed_at_utc DESC;

-- Q03
-- Business Question: Show active orders for each restaurant.
SELECT
    r.name AS restaurant_name,
    r.neighborhood,
    o.order_code,
    o.current_status,
    c.full_name AS customer_name,
    COALESCE(p.full_name, 'Unassigned') AS partner_name,
    ROUND(o.total_paise / 100.0, 2) AS total_inr,
    datetime(o.placed_at_utc, '+330 minutes') AS placed_at_ist
FROM orders o
JOIN restaurants r ON r.restaurant_id = o.restaurant_id
JOIN users c ON c.user_id = o.customer_id
LEFT JOIN delivery_assignments da ON da.order_id = o.order_id
LEFT JOIN users p ON p.user_id = da.partner_id
WHERE o.current_status <> 'Delivered'
ORDER BY r.name ASC, o.placed_at_utc ASC;

-- Q04
-- Business Question: Reconstruct one order's tracking timeline.
-- Example Parameter: order_code = 'ORD-1001'
WITH workflow_stages(stage_seq, status_name) AS (
    VALUES
        (1, 'Placed'),
        (2, 'Accepted'),
        (3, 'Preparing'),
        (4, 'Ready for Pickup'),
        (5, 'Picked Up'),
        (6, 'Delivered')
),
target_order AS (
    SELECT order_id, order_code, current_status
    FROM orders
    WHERE order_code = 'ORD-1001'
)
SELECT
    t.order_code,
    ws.stage_seq,
    ws.status_name,
    CASE WHEN oe.event_id IS NOT NULL THEN 'Completed' ELSE 'Pending' END AS stage_state,
    datetime(oe.occurred_at_utc, '+330 minutes') AS occurred_at_ist,
    COALESCE(u.full_name, '-') AS actor_name,
    COALESCE(u.role, '-') AS actor_role,
    ROUND(
        (julianday(LEAD(oe.occurred_at_utc) OVER (ORDER BY ws.stage_seq)) - julianday(oe.occurred_at_utc)) * 1440.0,
        2
    ) AS minutes_to_next_stage
FROM target_order t
CROSS JOIN workflow_stages ws
LEFT JOIN order_events oe
    ON oe.order_id = t.order_id
    AND oe.status = ws.status_name
LEFT JOIN users u ON u.user_id = oe.actor_user_id
ORDER BY ws.stage_seq ASC;

-- Q05
-- Business Question: Count orders placed per calendar day (Asia/Kolkata).
SELECT
    strftime('%Y-%m-%d', placed_at_utc, '+330 minutes') AS order_day_ist,
    COUNT(*) AS orders_placed,
    SUM(CASE WHEN current_status = 'Delivered' THEN 1 ELSE 0 END) AS delivered_orders
FROM orders
GROUP BY order_day_ist
ORDER BY order_day_ist ASC;

-- Q06
-- Business Question: Rank hours by the number of orders placed (Asia/Kolkata).
-- Tie Handling: DENSE_RANK() assigns identical ranks to hours tied on order count without skipping rank numbers.
WITH hourly_counts AS (
    SELECT
        CAST(strftime('%H', placed_at_utc, '+330 minutes') AS INTEGER) AS hour_ist,
        COUNT(*) AS orders_placed
    FROM orders
    GROUP BY hour_ist
)
SELECT
    DENSE_RANK() OVER (ORDER BY orders_placed DESC) AS demand_rank,
    printf('%02d:00 - %02d:59 IST', hour_ist, hour_ist) AS hour_window_ist,
    hour_ist,
    orders_placed
FROM hourly_counts
ORDER BY demand_rank ASC, hour_ist ASC;

-- Q07
-- Business Question: Rank restaurants by delivered order count.
-- Tie Handling: DENSE_RANK() assigns equal ranks to restaurants tied on delivered order count.
WITH delivered_counts AS (
    SELECT
        r.restaurant_id,
        r.name AS restaurant_name,
        r.neighborhood,
        COUNT(o.order_id) AS delivered_order_count
    FROM restaurants r
    LEFT JOIN orders o
        ON o.restaurant_id = r.restaurant_id
        AND o.current_status = 'Delivered'
    GROUP BY r.restaurant_id, r.name, r.neighborhood
)
SELECT
    DENSE_RANK() OVER (ORDER BY delivered_order_count DESC) AS order_count_rank,
    restaurant_name,
    neighborhood,
    delivered_order_count
FROM delivered_counts
ORDER BY order_count_rank ASC, restaurant_name ASC;

-- Q08
-- Business Question: Rank restaurants by delivered food sales (excluding delivery fees).
-- Tie Handling: DENSE_RANK() assigns equal ranks to restaurants tied on delivered food sales.
WITH restaurant_sales AS (
    SELECT
        r.restaurant_id,
        r.name AS restaurant_name,
        r.neighborhood,
        COALESCE(SUM(oi.line_total_paise), 0) AS delivered_food_sales_paise
    FROM restaurants r
    LEFT JOIN orders o
        ON o.restaurant_id = r.restaurant_id
        AND o.current_status = 'Delivered'
    LEFT JOIN order_items oi
        ON oi.order_id = o.order_id
    GROUP BY r.restaurant_id, r.name, r.neighborhood
)
SELECT
    DENSE_RANK() OVER (ORDER BY delivered_food_sales_paise DESC) AS sales_rank,
    restaurant_name,
    neighborhood,
    delivered_food_sales_paise,
    ROUND(delivered_food_sales_paise / 100.0, 2) AS delivered_food_sales_inr
FROM restaurant_sales
ORDER BY sales_rank ASC, restaurant_name ASC;

-- Q09
-- Business Question: Calculate average placement-to-delivery time per restaurant.
SELECT
    r.name AS restaurant_name,
    r.neighborhood,
    COUNT(o.order_id) AS delivered_orders,
    ROUND(
        AVG((julianday(ev_deliv.occurred_at_utc) - julianday(ev_placed.occurred_at_utc)) * 1440.0),
        2
    ) AS avg_total_minutes,
    ROUND(
        MIN((julianday(ev_deliv.occurred_at_utc) - julianday(ev_placed.occurred_at_utc)) * 1440.0),
        2
    ) AS min_total_minutes,
    ROUND(
        MAX((julianday(ev_deliv.occurred_at_utc) - julianday(ev_placed.occurred_at_utc)) * 1440.0),
        2
    ) AS max_total_minutes
FROM restaurants r
JOIN orders o
    ON o.restaurant_id = r.restaurant_id
    AND o.current_status = 'Delivered'
JOIN order_events ev_placed
    ON ev_placed.order_id = o.order_id
    AND ev_placed.status = 'Placed'
JOIN order_events ev_deliv
    ON ev_deliv.order_id = o.order_id
    AND ev_deliv.status = 'Delivered'
GROUP BY r.restaurant_id, r.name, r.neighborhood
ORDER BY avg_total_minutes ASC;

-- Q10
-- Business Question: Calculate average pickup-to-delivery time per delivery partner.
SELECT
    p.full_name AS partner_name,
    p.phone AS partner_phone,
    COUNT(o.order_id) AS completed_deliveries,
    ROUND(
        AVG((julianday(ev_deliv.occurred_at_utc) - julianday(ev_pick.occurred_at_utc)) * 1440.0),
        2
    ) AS avg_pickup_to_delivery_minutes,
    ROUND(
        MIN((julianday(ev_deliv.occurred_at_utc) - julianday(ev_pick.occurred_at_utc)) * 1440.0),
        2
    ) AS fastest_delivery_minutes,
    ROUND(
        MAX((julianday(ev_deliv.occurred_at_utc) - julianday(ev_pick.occurred_at_utc)) * 1440.0),
        2
    ) AS slowest_delivery_minutes
FROM users p
JOIN delivery_assignments da ON da.partner_id = p.user_id
JOIN orders o
    ON o.order_id = da.order_id
    AND o.current_status = 'Delivered'
JOIN order_events ev_pick
    ON ev_pick.order_id = o.order_id
    AND ev_pick.status = 'Picked Up'
JOIN order_events ev_deliv
    ON ev_deliv.order_id = o.order_id
    AND ev_deliv.status = 'Delivered'
WHERE p.role = 'delivery_partner'
GROUP BY p.user_id, p.full_name, p.phone
ORDER BY avg_pickup_to_delivery_minutes ASC;

-- Q11
-- Business Question: Find the three best-selling dishes per restaurant by quantity sold (delivered orders).
-- Tie Handling: DENSE_RANK() ranks by quantity sold DESC (with food sales DESC as secondary criterion);
-- all dishes with rank <= 3 are returned, including ties at 3rd place.
WITH dish_totals AS (
    SELECT
        r.restaurant_id,
        r.name AS restaurant_name,
        mi.menu_item_id,
        mi.name AS dish_name,
        SUM(oi.quantity) AS total_quantity_sold,
        SUM(oi.line_total_paise) AS dish_sales_paise
    FROM restaurants r
    JOIN menu_items mi ON mi.restaurant_id = r.restaurant_id
    JOIN order_items oi ON oi.menu_item_id = mi.menu_item_id
    JOIN orders o
        ON o.order_id = oi.order_id
        AND o.current_status = 'Delivered'
    GROUP BY r.restaurant_id, r.name, mi.menu_item_id, mi.name
),
ranked_dishes AS (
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
SELECT
    restaurant_name,
    dish_rank,
    dish_name,
    total_quantity_sold,
    ROUND(dish_sales_paise / 100.0, 2) AS dish_sales_inr
FROM ranked_dishes
WHERE dish_rank <= 3
ORDER BY restaurant_name ASC, dish_rank ASC, dish_name ASC;

-- Q12
-- Business Question: Calculate average delivered order value per restaurant.
SELECT
    r.name AS restaurant_name,
    COUNT(o.order_id) AS delivered_orders,
    ROUND(AVG(o.food_subtotal_paise)) AS avg_food_subtotal_paise,
    ROUND(AVG(o.food_subtotal_paise) / 100.0, 2) AS avg_food_subtotal_inr,
    ROUND(AVG(o.total_paise)) AS avg_total_order_paise,
    ROUND(AVG(o.total_paise) / 100.0, 2) AS avg_total_order_inr
FROM restaurants r
JOIN orders o
    ON o.restaurant_id = r.restaurant_id
    AND o.current_status = 'Delivered'
GROUP BY r.restaurant_id, r.name
ORDER BY avg_food_subtotal_paise DESC;

-- Q13
-- Business Question: Find customers who have placed at least two delivered orders.
SELECT
    u.full_name AS customer_name,
    u.email,
    COUNT(o.order_id) AS delivered_orders,
    SUM(o.food_subtotal_paise) AS total_food_spend_paise,
    ROUND(SUM(o.food_subtotal_paise) / 100.0, 2) AS total_food_spend_inr,
    datetime(MAX(o.delivered_at_utc), '+330 minutes') AS last_delivered_ist
FROM users u
JOIN orders o
    ON o.customer_id = u.user_id
    AND o.current_status = 'Delivered'
WHERE u.role = 'customer'
GROUP BY u.user_id, u.full_name, u.email
HAVING COUNT(o.order_id) >= 2
ORDER BY delivered_orders DESC, total_food_spend_paise DESC;

-- Q14
-- Business Question: Find menu items that have never been ordered.
SELECT
    r.name AS restaurant_name,
    mi.name AS dish_name,
    mi.category,
    mi.price_paise,
    ROUND(mi.price_paise / 100.0, 2) AS price_inr,
    CASE WHEN mi.is_available = 1 THEN 'Available' ELSE 'Unavailable' END AS availability
FROM menu_items mi
JOIN restaurants r ON r.restaurant_id = mi.restaurant_id
LEFT JOIN order_items oi ON oi.menu_item_id = mi.menu_item_id
WHERE oi.order_item_id IS NULL
ORDER BY r.name ASC, mi.name ASC;

-- Q15
-- Business Question: Count orders currently at each workflow stage.
WITH workflow_stages(stage_seq, status_name) AS (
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
ORDER BY ws.stage_seq ASC;

-- Q16
-- Business Question: Calculate a running total of daily delivered food sales (recognized on delivery date in Asia/Kolkata).
WITH daily_delivered_sales AS (
    SELECT
        strftime('%Y-%m-%d', delivered_at_utc, '+330 minutes') AS delivery_day_ist,
        COUNT(*) AS delivered_orders,
        SUM(food_subtotal_paise) AS daily_food_sales_paise
    FROM orders
    WHERE current_status = 'Delivered'
    GROUP BY delivery_day_ist
)
SELECT
    delivery_day_ist,
    delivered_orders,
    daily_food_sales_paise,
    ROUND(daily_food_sales_paise / 100.0, 2) AS daily_food_sales_inr,
    SUM(daily_food_sales_paise) OVER (
        ORDER BY delivery_day_ist ASC
        ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
    ) AS running_food_sales_paise,
    ROUND(
        SUM(daily_food_sales_paise) OVER (
            ORDER BY delivery_day_ist ASC
            ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
        ) / 100.0,
        2
    ) AS running_food_sales_inr
FROM daily_delivered_sales
ORDER BY delivery_day_ist ASC;

-- Q17
-- Business Question: Compare each day's order count with the previous calendar day, including days with zero orders.
WITH RECURSIVE bounds AS (
    SELECT
        date(MIN(strftime('%Y-%m-%d', placed_at_utc, '+330 minutes'))) AS min_day,
        date(MAX(strftime('%Y-%m-%d', placed_at_utc, '+330 minutes'))) AS max_day
    FROM orders
),
calendar_days(cal_day_ist) AS (
    SELECT min_day FROM bounds WHERE min_day IS NOT NULL
    UNION ALL
    SELECT date(cal_day_ist, '+1 day')
    FROM calendar_days, bounds
    WHERE cal_day_ist < bounds.max_day
),
daily_orders AS (
    SELECT
        strftime('%Y-%m-%d', placed_at_utc, '+330 minutes') AS placed_day_ist,
        COUNT(*) AS order_count
    FROM orders
    GROUP BY placed_day_ist
),
filled_days AS (
    SELECT
        cd.cal_day_ist,
        COALESCE(d.order_count, 0) AS order_count
    FROM calendar_days cd
    LEFT JOIN daily_orders d ON d.placed_day_ist = cd.cal_day_ist
)
SELECT
    cal_day_ist,
    order_count,
    LAG(order_count, 1, 0) OVER (ORDER BY cal_day_ist ASC) AS previous_day_count,
    order_count - LAG(order_count, 1, 0) OVER (ORDER BY cal_day_ist ASC) AS day_over_day_diff
FROM filled_days
ORDER BY cal_day_ist ASC;

-- Q18
-- Business Question: Find the longest stage of each delivered order using consecutive event timestamps.
-- Tie Handling: DENSE_RANK() assigns rank 1 to all stages tied for the longest duration in an order.
WITH stage_transitions AS (
    SELECT
        o.order_id,
        o.order_code,
        r.name AS restaurant_name,
        oe.status AS from_status,
        LEAD(oe.status) OVER (
            PARTITION BY oe.order_id
            ORDER BY oe.occurred_at_utc ASC
        ) AS to_status,
        oe.occurred_at_utc AS started_at_utc,
        LEAD(oe.occurred_at_utc) OVER (
            PARTITION BY oe.order_id
            ORDER BY oe.occurred_at_utc ASC
        ) AS ended_at_utc
    FROM orders o
    JOIN restaurants r ON r.restaurant_id = o.restaurant_id
    JOIN order_events oe ON oe.order_id = o.order_id
    WHERE o.current_status = 'Delivered'
),
stage_durations AS (
    SELECT
        order_id,
        order_code,
        restaurant_name,
        from_status || ' -> ' || to_status AS stage_transition,
        ROUND((julianday(ended_at_utc) - julianday(started_at_utc)) * 1440.0, 2) AS duration_minutes
    FROM stage_transitions
    WHERE to_status IS NOT NULL
),
ranked_stages AS (
    SELECT
        order_code,
        restaurant_name,
        stage_transition,
        duration_minutes,
        DENSE_RANK() OVER (
            PARTITION BY order_id
            ORDER BY duration_minutes DESC
        ) AS duration_rank
    FROM stage_durations
)
SELECT
    order_code,
    restaurant_name,
    stage_transition AS longest_stage,
    duration_minutes
FROM ranked_stages
WHERE duration_rank = 1
ORDER BY duration_minutes DESC, order_code ASC;
