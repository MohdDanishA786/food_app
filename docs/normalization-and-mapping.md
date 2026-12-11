# Database Normalization (1NF → 2NF → 3NF) & MongoDB-to-SQLite Mapping

## 1. Concrete Normalization Walkthrough

Consider an initial **unnormalized (0NF)** order sheet captured when a customer places an order:

```text
UNNORMALIZED_ORDER
(order_id, order_code, placed_at_utc, customer_id, customer_name, customer_phone,
 delivery_address, restaurant_id, restaurant_name, restaurant_neighborhood,
 delivery_fee_paise, items_list [(menu_item_id, dish_name, variant, addons, unit_price_paise, qty)],
 coupon_code, discount_paise, current_status, partner_id, partner_name)
```

For example, order `ORD-1001` placed by `Ananya Rao`:
- Restaurant: `Indiranagar Spice Route` (`Indiranagar`)
- Items: `[(Ghee Roast Chicken, Large, [Extra Ghee], 37500, 2), (Malabar Parotta & Veg Kurma, Regular, [], 18500, 1)]`

### Step 1: First Normal Form (1NF) — Eliminate Repeating Groups & Ensure Atomic Values
`items_list` and `addons` are multi-valued repeating groups. To reach **1NF**, every attribute must be atomic and each row must be uniquely identified by `(order_id, menu_item_id, customization_key)`:

```text
ORDER_1NF(
  order_id, menu_item_id, customization_key,   -- Composite Key
  order_code, placed_at_utc, delivery_address, current_status,
  customer_id, customer_name, customer_phone,
  restaurant_id, restaurant_name, restaurant_neighborhood, delivery_fee_paise,
  dish_name_snapshot, unit_price_paise, quantity, line_total_paise
)
```

### Step 2: Second Normal Form (2NF) — Remove Partial Dependencies
In `ORDER_1NF`, non-key attributes must depend on the **entire** composite key `(order_id, menu_item_id, customization_key)`:
- `order_code`, `placed_at_utc`, `delivery_address`, `customer_id`, `restaurant_id`, and `coupon_code` depend **only on `order_id`**.
- Catalog dish attributes (`menu_items.name`, `menu_items.price_paise`) depend **only on `menu_item_id`**.
- **`quantity`** and **`line_total_paise`** depend on the full order line (`(order_id, menu_item_id, customization_key)`): how many units of *that specific customized dish* were bought in *that order*. That is why `quantity` belongs strictly to **`order_items`**, never to `orders` or `menu_items`.
- Individual variant/add-on selections move into **`order_item_customizations`** so multiple add-ons remain atomic and normalized.

### Step 3: Third Normal Form (3NF) — Remove Transitive Dependencies
In **3NF**, no non-key attribute depends transitively on the primary key through another non-key attribute:
1. `order_id → restaurant_id → {restaurant_name, cuisine_type, neighborhood, address}`
   - A restaurant's name belongs in **`restaurants`**, not inside `orders`, eliminating update anomalies if a restaurant updates its name, hours, or address.
2. `order_id → customer_id → {customer_name, email, phone}` → extracted to **`users`** and **`addresses`**.
3. `restaurant_id → category_id → category_name` → extracted to **`menu_categories`** and **`restaurant_service_areas`**.
4. `order_id → coupon_code → {discount_type, min_order_paise, expires_at_utc}` → extracted to **`coupons`** (while `orders.discount_paise` snapshots the exact applied INR reduction).
5. `order_id → partner_id → {partner_name, partner_phone}` → extracted to **`delivery_assignments`**.
6. Workflow history → extracted to **`order_events(event_id, order_id, status, actor_user_id, occurred_at_utc, note)`** with `UNIQUE(order_id, status)`.
7. Staff association → extracted to **`staff_memberships(membership_id, user_id, restaurant_id, staff_role, is_active, joined_at_utc)`** supporting many-to-many manager-to-restaurant assignments.
8. Verified ratings → extracted to **`reviews(review_id, order_id, customer_id, restaurant_id, rating, comment, created_at_utc)`** (`UNIQUE(order_id)`).

---

## 2. MongoDB Documents to SQLite 3NF Tables Mapping

During `export-sqlite`, MongoDB `ObjectId` values become 24-character hex `TEXT` primary keys in SQLite so all relationships and foreign keys remain exact.

| MongoDB Collection | SQLite Table(s) | Transformation Notes |
| :--- | :--- | :--- |
| `users` | `users` | `_id` → `user_id`; `passwordHash` omitted; `partnerProfile.isAvailable` → `partner_available (1/0)`. |
| `addresses` | `addresses` | Customer saved addresses with `locality`, `pincode`, and `is_default`. |
| `restaurants` | `restaurants`, `restaurant_service_areas` | Scalar fields → `restaurants`; embedded `serviceAreas[]` → normalized `restaurant_service_areas`. |
| `staffmemberships` | `staff_memberships` | Preserves `UNIQUE(user_id, restaurant_id)` and `is_active`. |
| `menuitems` | `menu_categories`, `menu_items`, `menu_item_customizations` | Distinct `(restaurantId, category)` → `menu_categories`; dish fields → `menu_items`; `variants[]` & `addons[]` → `menu_item_customizations`. |
| `coupons` | `coupons` | Discount rules, minimum order, per-user usage limit, and UTC expiry. |
| `orders` | `orders` | Immutable snapshot of address, item/addon/food subtotals, delivery & packaging fees, coupon discount, and COD total. |
| `orderitems` | `order_items`, `order_item_customizations` | Line quantities & unit price snapshot → `order_items`; selected variant & add-ons → `order_item_customizations`. |
| `deliveryassignments` | `delivery_assignments` | `UNIQUE(order_id)` enforces at most one active partner per order. |
| `orderevents` | `order_events` | `UNIQUE(order_id, status)` prevents duplicate stage events. |
| `reviews` | `reviews` | `UNIQUE(order_id)` ensures one verified review per delivered order. |
| *(Export metadata)* | `export_metadata` | Singleton snapshot timestamp & row counts written inside the atomic transaction. |
