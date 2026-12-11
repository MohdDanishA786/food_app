-- Online Food Delivery Database - Normalized 3NF Relational Schema (SQLite)
-- All monetary amounts are stored in integer paise (1 INR = 100 paise).
-- All timestamps are stored as ISO-8601 UTC strings (e.g. 2026-12-01T07:30:00.000Z).

PRAGMA foreign_keys = ON;

DROP TABLE IF EXISTS export_metadata;
DROP TABLE IF EXISTS reviews;
DROP TABLE IF EXISTS order_events;
DROP TABLE IF EXISTS delivery_assignments;
DROP TABLE IF EXISTS order_item_customizations;
DROP TABLE IF EXISTS order_items;
DROP TABLE IF EXISTS orders;
DROP TABLE IF EXISTS coupons;
DROP TABLE IF EXISTS menu_item_customizations;
DROP TABLE IF EXISTS menu_items;
DROP TABLE IF EXISTS menu_categories;
DROP TABLE IF EXISTS staff_memberships;
DROP TABLE IF EXISTS restaurant_service_areas;
DROP TABLE IF EXISTS restaurants;
DROP TABLE IF EXISTS addresses;
DROP TABLE IF EXISTS users;

CREATE TABLE users (
    user_id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('customer', 'restaurant_staff', 'delivery_partner', 'admin')),
    is_suspended INTEGER NOT NULL DEFAULT 0 CHECK (is_suspended IN (0, 1)),
    partner_available INTEGER NOT NULL DEFAULT 1 CHECK (partner_available IN (0, 1)),
    default_address TEXT,
    created_at_utc TEXT NOT NULL
);

CREATE TABLE addresses (
    address_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    street TEXT NOT NULL,
    locality TEXT NOT NULL,
    pincode TEXT NOT NULL CHECK (length(pincode) = 6),
    is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
    created_at_utc TEXT NOT NULL
);

CREATE TABLE restaurants (
    restaurant_id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    cuisine_type TEXT NOT NULL,
    neighborhood TEXT NOT NULL,
    address TEXT NOT NULL,
    delivery_fee_paise INTEGER NOT NULL CHECK (delivery_fee_paise >= 0),
    price_for_two_paise INTEGER NOT NULL DEFAULT 50000 CHECK (price_for_two_paise > 0),
    estimated_delivery_minutes INTEGER NOT NULL DEFAULT 35 CHECK (estimated_delivery_minutes > 0),
    open_time_ist TEXT NOT NULL DEFAULT '08:00',
    close_time_ist TEXT NOT NULL DEFAULT '23:00',
    is_open INTEGER NOT NULL DEFAULT 1 CHECK (is_open IN (0, 1)),
    is_paused INTEGER NOT NULL DEFAULT 0 CHECK (is_paused IN (0, 1)),
    created_at_utc TEXT NOT NULL
);

CREATE TABLE restaurant_service_areas (
    service_area_id TEXT PRIMARY KEY,
    restaurant_id TEXT NOT NULL REFERENCES restaurants(restaurant_id) ON DELETE CASCADE,
    locality TEXT NOT NULL,
    pincode TEXT NOT NULL CHECK (length(pincode) = 6),
    UNIQUE (restaurant_id, pincode)
);

CREATE TABLE staff_memberships (
    membership_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    restaurant_id TEXT NOT NULL REFERENCES restaurants(restaurant_id) ON DELETE CASCADE,
    staff_role TEXT NOT NULL CHECK (staff_role IN ('manager', 'kitchen_staff')),
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    joined_at_utc TEXT NOT NULL,
    UNIQUE (user_id, restaurant_id)
);

CREATE TABLE menu_categories (
    category_id TEXT PRIMARY KEY,
    restaurant_id TEXT NOT NULL REFERENCES restaurants(restaurant_id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    display_order INTEGER NOT NULL DEFAULT 1,
    UNIQUE (restaurant_id, name)
);

CREATE TABLE menu_items (
    menu_item_id TEXT PRIMARY KEY,
    restaurant_id TEXT NOT NULL REFERENCES restaurants(restaurant_id) ON DELETE CASCADE,
    category_id TEXT NOT NULL REFERENCES menu_categories(category_id) ON DELETE RESTRICT,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    price_paise INTEGER NOT NULL CHECK (price_paise > 0),
    is_veg INTEGER NOT NULL CHECK (is_veg IN (0, 1)),
    is_available INTEGER NOT NULL DEFAULT 1 CHECK (is_available IN (0, 1)),
    created_at_utc TEXT NOT NULL,
    UNIQUE (restaurant_id, name)
);

CREATE TABLE menu_item_customizations (
    customization_id TEXT PRIMARY KEY,
    menu_item_id TEXT NOT NULL REFERENCES menu_items(menu_item_id) ON DELETE CASCADE,
    option_type TEXT NOT NULL CHECK (option_type IN ('variant', 'addon')),
    option_name TEXT NOT NULL,
    price_delta_paise INTEGER NOT NULL CHECK (price_delta_paise >= 0),
    is_required INTEGER NOT NULL DEFAULT 0 CHECK (is_required IN (0, 1)),
    UNIQUE (menu_item_id, option_type, option_name)
);

CREATE TABLE coupons (
    coupon_id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    discount_type TEXT NOT NULL CHECK (discount_type IN ('flat', 'percent')),
    discount_value INTEGER NOT NULL CHECK (discount_value > 0),
    max_discount_paise INTEGER NOT NULL CHECK (max_discount_paise >= 0),
    min_order_paise INTEGER NOT NULL CHECK (min_order_paise >= 0),
    max_uses_per_user INTEGER NOT NULL DEFAULT 1 CHECK (max_uses_per_user > 0),
    expires_at_utc TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))
);

CREATE TABLE orders (
    order_id TEXT PRIMARY KEY,
    order_code TEXT NOT NULL UNIQUE,
    customer_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
    restaurant_id TEXT NOT NULL REFERENCES restaurants(restaurant_id) ON DELETE RESTRICT,
    delivery_address TEXT NOT NULL,
    delivery_locality TEXT NOT NULL DEFAULT '',
    delivery_pincode TEXT NOT NULL DEFAULT '',
    kitchen_instructions TEXT NOT NULL DEFAULT '',
    delivery_instructions TEXT NOT NULL DEFAULT '',
    items_subtotal_paise INTEGER NOT NULL CHECK (items_subtotal_paise > 0),
    addons_total_paise INTEGER NOT NULL DEFAULT 0 CHECK (addons_total_paise >= 0),
    food_subtotal_paise INTEGER NOT NULL CHECK (food_subtotal_paise = items_subtotal_paise + addons_total_paise),
    delivery_fee_paise INTEGER NOT NULL CHECK (delivery_fee_paise >= 0),
    packaging_fee_paise INTEGER NOT NULL DEFAULT 0 CHECK (packaging_fee_paise >= 0),
    coupon_code TEXT REFERENCES coupons(code) ON DELETE SET NULL,
    discount_paise INTEGER NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
    total_paise INTEGER NOT NULL CHECK (
        total_paise = food_subtotal_paise + delivery_fee_paise + packaging_fee_paise - discount_paise
        AND total_paise >= 0
    ),
    payment_method TEXT NOT NULL DEFAULT 'COD' CHECK (payment_method IN ('COD')),
    cod_collected INTEGER NOT NULL DEFAULT 0 CHECK (cod_collected IN (0, 1)),
    current_status TEXT NOT NULL CHECK (
        current_status IN (
            'Placed',
            'Accepted',
            'Preparing',
            'Ready for Pickup',
            'Picked Up',
            'Delivered',
            'Cancelled',
            'Rejected'
        )
    ),
    estimated_prep_minutes INTEGER,
    rejection_reason TEXT NOT NULL DEFAULT '',
    cancellation_reason TEXT NOT NULL DEFAULT '',
    placed_at_utc TEXT NOT NULL,
    delivered_at_utc TEXT,
    CHECK (
        (current_status = 'Delivered' AND delivered_at_utc IS NOT NULL)
        OR (current_status <> 'Delivered' AND delivered_at_utc IS NULL)
    )
);

CREATE TABLE order_items (
    order_item_id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL REFERENCES orders(order_id) ON DELETE CASCADE,
    menu_item_id TEXT NOT NULL REFERENCES menu_items(menu_item_id) ON DELETE RESTRICT,
    customization_key TEXT NOT NULL DEFAULT 'default',
    dish_name_snapshot TEXT NOT NULL,
    base_unit_price_paise INTEGER NOT NULL CHECK (base_unit_price_paise > 0),
    addons_unit_price_paise INTEGER NOT NULL DEFAULT 0 CHECK (addons_unit_price_paise >= 0),
    unit_price_paise INTEGER NOT NULL CHECK (unit_price_paise = base_unit_price_paise + addons_unit_price_paise),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    line_total_paise INTEGER NOT NULL CHECK (line_total_paise = unit_price_paise * quantity),
    UNIQUE (order_id, menu_item_id, customization_key)
);

CREATE TABLE order_item_customizations (
    order_item_customization_id TEXT PRIMARY KEY,
    order_item_id TEXT NOT NULL REFERENCES order_items(order_item_id) ON DELETE CASCADE,
    option_type TEXT NOT NULL CHECK (option_type IN ('variant', 'addon')),
    option_name_snapshot TEXT NOT NULL,
    price_delta_paise_snapshot INTEGER NOT NULL CHECK (price_delta_paise_snapshot >= 0)
);

CREATE TABLE delivery_assignments (
    assignment_id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL UNIQUE REFERENCES orders(order_id) ON DELETE CASCADE,
    partner_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
    assigned_by_user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
    assigned_at_utc TEXT NOT NULL
);

CREATE TABLE order_events (
    event_id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL REFERENCES orders(order_id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK (
        status IN (
            'Placed',
            'Accepted',
            'Preparing',
            'Ready for Pickup',
            'Picked Up',
            'Delivered',
            'Cancelled',
            'Rejected'
        )
    ),
    actor_user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
    occurred_at_utc TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    UNIQUE (order_id, status)
);

CREATE TABLE reviews (
    review_id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL UNIQUE REFERENCES orders(order_id) ON DELETE CASCADE,
    customer_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
    restaurant_id TEXT NOT NULL REFERENCES restaurants(restaurant_id) ON DELETE CASCADE,
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment TEXT NOT NULL DEFAULT '',
    created_at_utc TEXT NOT NULL
);

CREATE TABLE export_metadata (
    export_id INTEGER PRIMARY KEY CHECK (export_id = 1),
    exported_at_utc TEXT NOT NULL,
    source_database TEXT NOT NULL,
    orders_count INTEGER NOT NULL CHECK (orders_count >= 0),
    order_items_count INTEGER NOT NULL CHECK (order_items_count >= 0),
    order_events_count INTEGER NOT NULL CHECK (order_events_count >= 0)
);

CREATE INDEX idx_addresses_user ON addresses(user_id);
CREATE INDEX idx_service_areas_pincode ON restaurant_service_areas(pincode);
CREATE INDEX idx_staff_memberships_restaurant ON staff_memberships(restaurant_id);
CREATE INDEX idx_menu_categories_restaurant ON menu_categories(restaurant_id);
CREATE INDEX idx_menu_items_restaurant ON menu_items(restaurant_id);
CREATE INDEX idx_menu_customizations_item ON menu_item_customizations(menu_item_id);
CREATE INDEX idx_orders_customer_placed ON orders(customer_id, placed_at_utc DESC);
CREATE INDEX idx_orders_restaurant_status ON orders(restaurant_id, current_status);
CREATE INDEX idx_orders_placed_at ON orders(placed_at_utc);
CREATE INDEX idx_orders_delivered_at ON orders(delivered_at_utc);
CREATE INDEX idx_order_items_order ON order_items(order_id);
CREATE INDEX idx_order_items_menu_item ON order_items(menu_item_id);
CREATE INDEX idx_order_item_cust_item ON order_item_customizations(order_item_id);
CREATE INDEX idx_delivery_assignments_partner ON delivery_assignments(partner_id);
CREATE INDEX idx_order_events_order_time ON order_events(order_id, occurred_at_utc);
CREATE INDEX idx_reviews_restaurant ON reviews(restaurant_id);
