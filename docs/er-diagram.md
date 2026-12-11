# Entity-Relationship (ER) Diagram

The relational reporting schema models the complete food delivery lifecycle in Third Normal Form (3NF), preserving exact MongoDB ObjectId identifiers (`TEXT`) and enforcing referential integrity via foreign keys.

```mermaid
erDiagram
    USERS ||--o{ ADDRESSES : "saves"
    USERS ||--o{ STAFF_MEMBERSHIPS : "assigned to"
    RESTAURANTS ||--o{ STAFF_MEMBERSHIPS : "employs"
    RESTAURANTS ||--|{ RESTAURANT_SERVICE_AREAS : "serves"
    RESTAURANTS ||--|{ MENU_CATEGORIES : "organizes"
    MENU_CATEGORIES ||--o{ MENU_ITEMS : "groups"
    RESTAURANTS ||--|{ MENU_ITEMS : "offers"
    MENU_ITEMS ||--o{ MENU_ITEM_CUSTOMIZATIONS : "configures"
    USERS ||--o{ ORDERS : "places (customer)"
    RESTAURANTS ||--o{ ORDERS : "receives"
    COUPONS ||--o{ ORDERS : "discounts"
    ORDERS ||--|{ ORDER_ITEMS : "contains"
    MENU_ITEMS ||--o{ ORDER_ITEMS : "ordered in"
    ORDER_ITEMS ||--o{ ORDER_ITEM_CUSTOMIZATIONS : "snapshots"
    ORDERS ||--o| DELIVERY_ASSIGNMENTS : "fulfilled via"
    USERS ||--o{ DELIVERY_ASSIGNMENTS : "delivers (partner)"
    USERS ||--o{ DELIVERY_ASSIGNMENTS : "assigns (staff/admin)"
    ORDERS ||--|{ ORDER_EVENTS : "tracks"
    USERS ||--o{ ORDER_EVENTS : "triggers (actor)"
    ORDERS ||--o| REVIEWS : "rated by"
    USERS ||--o{ REVIEWS : "writes"
    RESTAURANTS ||--o{ REVIEWS : "receives"
```

## Cardinality Summary

- **Users → Addresses (`1 : 0..N`)**: Customers save multiple Bengaluru delivery addresses with locality and 6-digit PIN code.
- **Users ↔ Restaurants via Staff Memberships (`M : N`)**: A manager can oversee multiple restaurants, and a restaurant can have multiple staff members (`UNIQUE(user_id, restaurant_id)`).
- **Restaurants → Service Areas (`1 : 1..N`)**: Each restaurant serves specific Bengaluru PIN codes (`UNIQUE(restaurant_id, pincode)`).
- **Restaurants → Menu Categories → Menu Items (`1 : 1..N : 1..N`)**: Dishes are grouped under restaurant-scoped categories.
- **Menu Items → Customizations (`1 : 0..N`)**: Dishes support required variants (`Regular`, `Large`) and optional add-ons (`Extra Cheese`, `Extra Ghee`).
- **Orders → Order Items (`1 : 1..N`)**: Different customization selections on the same dish produce distinct `order_items` rows (`UNIQUE(order_id, menu_item_id, customization_key)`).
- **Order Items → Order Item Customizations (`1 : 0..N`)**: Snapshots selected variant/add-on names and prices at purchase time.
- **Coupons → Orders (`1 : 0..N`)**: Orders optionally apply one validated coupon code.
- **Orders → Delivery Assignments (`1 : 0..1`)**: At most one active delivery partner is assigned to an order (`order_id` is `UNIQUE`).
- **Orders → Order Events (`1 : 1..6`)**: Sequential events (`Placed → Accepted → Preparing → Ready for Pickup → Picked Up → Delivered`, or alternative endings `Cancelled` / `Rejected` from `Placed`).
- **Orders → Reviews (`1 : 0..1`)**: At most one verified rating (`1..5`) and review per delivered order (`order_id` is `UNIQUE`).
