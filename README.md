# Online Food Delivery Database (BengaluruBites)

A full-stack final-year CSE database & web engineering project combining **MongoDB** (operational writes & strict order state machine) with **SQLite** (normalized 3NF reporting schema & 18 analytical SQL queries).

> **Note:** All restaurants, customers, delivery partners, orders, and metrics in the seeded dataset are **simulated demo data** generated deterministically for academic evaluation.

## Architecture Overview

- **Frontend:** React, Vite, JavaScript, Tailwind CSS, React Router (`frontend/`)
- **Backend:** Node.js (`>=22.5.0`, using built-in `node:sqlite`), Express, Mongoose (`backend/`)
- **Operational DB (MongoDB):** Live customer ordering, restaurant staff kitchen board, delivery partner tasks, and atomic concurrency-safe status transitions.
- **Reporting DB (SQLite):** Strict Third Normal Form (`3NF`) schema ([schema.sql](file:///d:/project2/database/schema.sql)) with `PRAGMA foreign_keys = ON`. A repeatable export (`export-sqlite`) snapshots MongoDB collections into a temporary SQLite file, verifies `PRAGMA foreign_key_check`, and atomically swaps `database/reporting.db`.
- **Money & Timezones:** All prices are stored in **integer paise** (`100 paise = ₹1.00 INR`) and all timestamps in **UTC**, formatted in **`Asia/Kolkata` (IST)** for display and calendar/hour SQL grouping.

## Database Design & Documentation

- [ER Diagram (Mermaid + Cardinalities)](file:///d:/project2/docs/er-diagram.md)
- [Data Dictionary (Tables, Keys, Constraints)](file:///d:/project2/docs/data-dictionary.md)
- [Normalization (1NF → 2NF → 3NF) & MongoDB-to-SQLite Mapping](file:///d:/project2/docs/normalization-and-mapping.md)
- [Executable 3NF Schema (`schema.sql`)](file:///d:/project2/database/schema.sql)
- [18 Analytical SQL Queries (`analytics.sql`)](file:///d:/project2/database/analytics.sql)

---

## Windows PowerShell Setup & Run Commands

Ensure **Node.js 22.5+** (tested on v24.13.1) and **MongoDB Community Server** (listening on `127.0.0.1:27017`) are running locally.

### 1. Install Dependencies
```powershell
npm run install:all
```

### 2. Configure Environment Variables
```powershell
Copy-Item .env.example .env
```
Edit `.env` if your MongoDB URI or port differs from the defaults, and set a custom `JWT_SECRET`.

### 3. Seed Simulated Bengaluru Demo Data
```powershell
npm run seed
```
Seeds 6 Bengaluru restaurants, 30 dishes (including unsold items), 22 customers, 6 restaurant staff users, 6 delivery partners, and 120 orders across 14 IST days (`2026-11-26` to `2026-12-09`, including a zero-order day on `2026-12-03`).

### 4. Export MongoDB Snapshot to SQLite
```powershell
npm run export-sqlite
```

### 5. Start the Backend and Frontend (Two PowerShell Terminals)
**Terminal 1 — Express API (`http://localhost:4000`):**
```powershell
npm run dev:backend
```

**Terminal 2 — React + Vite UI (`http://localhost:5173`):**
```powershell
npm run dev:frontend
```

### 6. Run All 18 SQL Queries (`analytics.sql`)
```powershell
npm run analytics:run
```

### 7. Build Frontend & Run Automated Acceptance Test
```powershell
npm run build:frontend
npm run test:acceptance
```
*(After running the acceptance test, run `npm run seed` and `npm run export-sqlite` again if you want to reset to the exact 120-order baseline.)*

---

## Demo Accounts (Simulated)

All seeded accounts (including the initial Platform Admin created by `npm run seed`) share the password: **`DemoPassword@2026`**

| Role(s) | Name | Email | Scope |
| :--- | :--- | :--- | :--- |
| **Platform Admin** | Priya Menon | `admin@bengalurubites.in` | Full platform orders, approvals, suspensions, memberships, audit log |
| **Customer** | Ananya Rao | `customer1@bengalurubites.in` | Browse, cart, saved addresses, apply for access, checkout, tracking |
| **Multi-Role + Multi-Restaurant** | Vikram Shetty | `owner.multi@bengalurubites.in` | `Customer` + `Restaurant Staff` (`Jayanagar Tiffin Room` & `Malleshwaram Heritage Kitchen`) |
| **Restaurant A Manager** | Karthik Subramanian | `staff.indiranagar@bengalurubites.in` | `Indiranagar Spice Route` orders & menu only |
| **Restaurant B Manager** | Farhan Ahmed | `staff.koramangala@bengalurubites.in` | `Koramangala Biryani House` orders & menu only |
| **Delivery Partner 1** | Manjunath S | `partner1@bengalurubites.in` | Availability toggle & assigned deliveries only |
| **Delivery Partner 2** | Imran Khan | `partner2@bengalurubites.in` | Availability toggle & assigned deliveries only |

### Role-Based Panels
- **Common Login (`/login`):** Redirects single-role users directly to their dashboard; multi-role users see a **Switch panel** selector in the navbar containing only their authorized panels.
- **Customer Panel (`/customer`):** Browse/filter kitchens, manage saved addresses, apply for Restaurant or Delivery Partner access (`/customer/account`), checkout, and track live orders (`/customer/orders/:id`).
- **Restaurant Panel (`/restaurant`):** Manage menus/prices/availability, view daily IST order count & sales, advance orders (`Placed → Accepted → Preparing → Ready for Pickup`), and assign available riders. Multi-restaurant owners get a scoped restaurant selector.
- **Delivery Partner Panel (`/delivery`):** Toggle online/offline availability, confirm pickup & delivery for assigned orders, and view completed delivery history.
- **Platform Admin Panel (`/admin`):** Review pending role applications (`Approve`/`Reject`), suspend/reactivate users, grant/revoke restaurant memberships, inspect order timelines, reassign delivery partners, and view audit logs.

---

## Five-Minute Examiner Demo Script

1. **Browse & Single-Restaurant Cart Guard (0:00 – 1:00):**
   - Open `http://localhost:5173/login` and sign in with **Customer (Ananya Rao)**.
   - Open **Indiranagar Spice Route**, add 2 dishes (`Ghee Roast Chicken` and `Malabar Parotta & Veg Kurma`).
   - Navigate to **Koramangala Biryani House** and click `+ Add to Cart` on a dish to verify the modal asks before clearing the existing cart; click **Keep Existing Cart**.
2. **Checkout & Live Tracking (1:00 – 2:00):**
   - Click **Cart** → **Proceed to Checkout**, review the Cash-on-Delivery summary, and click **Place COD Order**.
   - On the tracking page, observe `Placed` completed with an IST timestamp, `Accepted` marked as **Up Next**, and the immutable itemized receipt total. Keep this tab open (it auto-refreshes every 4 seconds).
3. **Restaurant Staff Order Board (2:00 – 3:15):**
   - In a second window/incognito tab (or after signing out), sign in as **Staff — Indiranagar Spice Route** (`staff.indiranagar@bengalurubites.in`).
   - Verify only Indiranagar Spice Route orders appear. Advance the new order through `Accept Order` → `Start Preparing` → `Mark Ready for Pickup`, then assign **Manjunath S (`partner1`)**.
4. **Delivery Partner Ownership & Completion (3:15 – 4:15):**
   - Sign in as **Delivery Partner 1 (Manjunath S)** (`partner1@bengalurubites.in`) on `/partner`, confirm pickup (`Picked Up`), and confirm delivery (`Delivered`).
   - Switch back to the customer tracking tab (`/orders/<id>`) and confirm all 6 chronological IST timestamps are displayed.
5. **SQLite Snapshot Export & Analytical Findings (4:15 – 5:00):**
   - Run `npm run export-sqlite` (or click **Refresh SQLite Snapshot** on `/analytics`), verify the updated **Last Successful Snapshot Export** timestamp, and inspect Peak Hours, Restaurant Rankings, and Stage Bottleneck timings. Run `npm run analytics:run` in PowerShell to show all 18 SQL queries executing cleanly.

---

## Key Analytical Findings (Calculated from Simulated Seeded Data)

Baseline metrics from the deterministic 120-order simulated dataset (`2026-11-26` to `2026-12-09 IST`, 108 delivered orders, ₹82,690.00 total delivered food sales):

1. **Peak Ordering Hours (`Q06`, Asia/Kolkata):**
   - Dinner hour **`20:00 - 20:59 IST`** ranks **#1** with **27 orders placed** (22.5% of total demand).
   - Lunch hour **`13:00 - 13:59 IST`** ranks **#2** with **20 orders placed**.
   - Hours `12:00 - 12:59 IST`, `19:00 - 19:59 IST`, and `21:00 - 21:59 IST` tie at rank **#3** (`DENSE_RANK`) with **14 orders** each.
2. **Top Restaurants by Volume & Sales (`Q07`, `Q08`, `Q12`):**
   - **`Indiranagar Spice Route`** ranks **#1** in both delivered order count (**29 delivered orders**) and delivered food sales (**₹31,510.00**, avg ₹1,086.55/order).
   - **`Jayanagar Tiffin Room`** ranks **#2** in delivered orders (**26**) but **#4** in food sales (**₹10,055.00**, avg ₹386.73/order), whereas **`Koramangala Biryani House`** ranks **#3** in order count (**25**) and **#2** in food sales (**₹21,950.00**, avg ₹878.00/order).
3. **Delivery Speed & Stage Bottleneck (`Q09`, `Q10`, `Q18`):**
   - Average total placement-to-delivery time ranges from **40.88 minutes** (`Jayanagar Tiffin Room`) to **50.00 minutes** (`Whitefield Wok & Dimsum`).
   - Using consecutive `order_events` timestamps (`LEAD`), **`Preparing -> Ready for Pickup`** (kitchen preparation) is the slowest stage on average at **17.07 minutes**, followed closely by **`Picked Up -> Delivered`** (last-mile delivery) at **16.90 minutes**, while acceptance (`3.45 min`), prep initiation (`2.95 min`), and pickup handoff (`4.94 min`) together account for under 12 minutes.
