# Data Dictionary

All tables reside in the SQLite reporting database ([schema.sql](file:///d:/project2/database/schema.sql)) with `PRAGMA foreign_keys = ON`.
- **Money**: Stored in integer **paise** (`100 paise = ₹1.00 INR`) to prevent floating-point drift.
- **Timestamps**: Stored in **UTC** ISO-8601 format and formatted in **`Asia/Kolkata` (IST)** for display and calendar/hour reporting.

## Core Entities

1. **`users`**: `user_id (PK)`, `full_name`, `email (UNIQUE)`, `phone`, `role` (`customer`, `restaurant_staff`, `delivery_partner`, `admin`), `is_suspended`, `partner_available`, `default_address`, `created_at_utc`.
2. **`addresses`**: `address_id (PK)`, `user_id (FK → users)`, `label`, `street`, `locality`, `pincode (6 chars)`, `is_default`, `created_at_utc`.
3. **`restaurants`**: `restaurant_id (PK)`, `name`, `cuisine_type`, `neighborhood`, `address`, `delivery_fee_paise (>= 0)`, `price_for_two_paise (> 0)`, `estimated_delivery_minutes (> 0)`, `open_time_ist`, `close_time_ist`, `is_open`, `is_paused`, `created_at_utc`.
4. **`restaurant_service_areas`**: `service_area_id (PK)`, `restaurant_id (FK → restaurants)`, `locality`, `pincode`, `UNIQUE(restaurant_id, pincode)`.
5. **`staff_memberships`**: `membership_id (PK)`, `user_id (FK → users)`, `restaurant_id (FK → restaurants)`, `staff_role` (`manager`, `kitchen_staff`), `is_active`, `joined_at_utc`, `UNIQUE(user_id, restaurant_id)`.
6. **`menu_categories`**: `category_id (PK)`, `restaurant_id (FK → restaurants)`, `name`, `display_order`, `UNIQUE(restaurant_id, name)`.
7. **`menu_items`**: `menu_item_id (PK)`, `restaurant_id (FK → restaurants)`, `category_id (FK → menu_categories)`, `name`, `category`, `description`, `price_paise (> 0)`, `is_veg`, `is_available`, `created_at_utc`, `UNIQUE(restaurant_id, name)`.
8. **`menu_item_customizations`**: `customization_id (PK)`, `menu_item_id (FK → menu_items)`, `option_type` (`variant`, `addon`), `option_name`, `price_delta_paise (>= 0)`, `is_required`, `UNIQUE(menu_item_id, option_type, option_name)`.
9. **`coupons`**: `coupon_id (PK)`, `code (UNIQUE)`, `description`, `discount_type` (`flat`, `percent`), `discount_value (> 0)`, `max_discount_paise`, `min_order_paise`, `max_uses_per_user`, `expires_at_utc`, `is_active`.
10. **`orders`**: `order_id (PK)`, `order_code (UNIQUE)`, `customer_id (FK → users)`, `restaurant_id (FK → restaurants)`, `delivery_address`, `delivery_locality`, `delivery_pincode`, `kitchen_instructions`, `delivery_instructions`, `items_subtotal_paise`, `addons_total_paise`, `food_subtotal_paise`, `delivery_fee_paise`, `packaging_fee_paise`, `coupon_code (FK → coupons)`, `discount_paise`, `total_paise`, `payment_method ('COD')`, `cod_collected`, `current_status`, `estimated_prep_minutes`, `rejection_reason`, `cancellation_reason`, `placed_at_utc`, `delivered_at_utc`.
11. **`order_items`**: `order_item_id (PK)`, `order_id (FK → orders)`, `menu_item_id (FK → menu_items)`, `customization_key`, `dish_name_snapshot`, `base_unit_price_paise`, `addons_unit_price_paise`, `unit_price_paise`, `quantity (> 0)`, `line_total_paise`, `UNIQUE(order_id, menu_item_id, customization_key)`.
12. **`order_item_customizations`**: `order_item_customization_id (PK)`, `order_item_id (FK → order_items)`, `option_type`, `option_name_snapshot`, `price_delta_paise_snapshot`.
13. **`delivery_assignments`**: `assignment_id (PK)`, `order_id (FK → orders, UNIQUE)`, `partner_id (FK → users)`, `assigned_by_user_id (FK → users)`, `assigned_at_utc`.
14. **`order_events`**: `event_id (PK)`, `order_id (FK → orders)`, `status`, `actor_user_id (FK → users)`, `occurred_at_utc`, `note`, `UNIQUE(order_id, status)`.
15. **`reviews`**: `review_id (PK)`, `order_id (FK → orders, UNIQUE)`, `customer_id (FK → users)`, `restaurant_id (FK → restaurants)`, `rating (1..5)`, `comment`, `created_at_utc`.
16. **`export_metadata`**: `export_id (PK = 1)`, `exported_at_utc`, `source_database`, `orders_count`, `order_items_count`, `order_events_count`.
