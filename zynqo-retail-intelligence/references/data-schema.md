# ZYNQO Retail Intelligence — Data Schema Reference

This document defines the exact JSON and CSV input schemas accepted by `scripts/validate_data.mjs`, `scripts/analyze_store.mjs`, and `scripts/generate_report.mjs`. Schemas align directly with ZYNQO's SQLite tables (`products`, `bills`, and `bill_items`).

## 1. Products Dataset (Required)

Accepted formats:
- JSON array: `[ { ... }, { ... } ]`
- JSON wrapper object: `{ "products": [ { ... }, { ... } ] }`
- CSV file with header row (case-insensitive)

### Product Fields

| Field | Accepted Aliases | Type | Required | Description |
| --- | --- | --- | --- | --- |
| `product_code` | `code`, `id` | string | Yes | Unique SKU identifier (trimmed and uppercased automatically). |
| `name` | `product_name` | string | Yes | Display name of the grocery item. |
| `category` | — | string | No | Product category (defaults to `"General"`). |
| `purchase_price` | `cost_price` | number (>= 0) | Yes | Unit purchase/cost price. **Hidden in `employee` mode.** |
| `selling_price` | `price` | number (>= 0) | Yes | Unit retail selling price. |
| `quantity` | `stock`, `available_quantity` | number (>= 0) | Yes | Current units on hand. |
| `unit` | — | string | No | Measurement unit such as `kg`, `L`, `pack`, `pcs` (defaults to `"pcs"`). |
| `expiry_date` | — | string (`YYYY-MM-DD`) | Yes | Strict ISO calendar date of expiry. |
| `supplier` | — | string | No | Supplier/distributor name (defaults to `""`). |
| `low_stock_limit` | `reorder_level` | number (> 0) | No | Low-stock threshold (defaults to `10`). |

### Validation Rules
- Products list must be non-empty.
- Duplicate `product_code` values produce a blocking error.
- Negative `purchase_price`, `selling_price`, or `quantity` produces a blocking error.
- Invalid calendar dates (e.g., `2026-02-30` or `31-12-2026`) produce a blocking error.
- `selling_price < purchase_price` produces a non-blocking warning (possible loss-leader or pricing error).

### Sample CSV Header
```csv
product_code,name,category,purchase_price,selling_price,quantity,unit,expiry_date,supplier,low_stock_limit
```

---

## 2. Bills Dataset (Optional — Required for Sales, Profit & Forecasting)

Accepted formats:
- JSON array of bills: `[ { "bill_number": "...", "items": [ ... ] } ]`
- JSON wrapper object: `{ "bills": [ { ... } ] }`
- Flat CSV of bill line items (rows are grouped automatically by `bill_number`)

### Bill Fields (JSON)

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `bill_number` | string | Yes | Unique invoice identifier (e.g., `INV-2026-1001`). |
| `payment_method` | string | No | Payment mode such as `Cash`, `UPI`, `Card` (defaults to `"Cash"`). |
| `subtotal` | number | No | Auto-computed from line items if omitted. |
| `discount` | number | No | Bill-level discount amount (defaults to `0`). |
| `tax_amount` | number | No | Bill-level tax amount (defaults to `0`). |
| `total_amount` | number | No | Auto-computed as `max(0, subtotal - discount + tax_amount)` if omitted. |
| `created_at` | string | Yes | ISO timestamp or `YYYY-MM-DD` date string (first 10 chars validated). |
| `items` | array | Yes (non-empty recommended) | Array of bill line items. |

### Bill Line Item Fields

| Field | Accepted Aliases | Type | Required | Description |
| --- | --- | --- | --- | --- |
| `product_code` | — | string | Yes | SKU reference matching `products`. |
| `product_name` | — | string | No | Fallback display name if SKU is missing from catalog. |
| `quantity` | — | number (> 0) | Yes | Units sold in this line item. |
| `unit_price` | `selling_price` | number | Yes | Selling price per unit at time of sale. |
| `purchase_price` | — | number | No | Historical unit cost; falls back to catalog `purchase_price`. |
| `line_total` | — | number | No | Auto-computed as `quantity * unit_price` if omitted. |

### Flat CSV Bill Header
```csv
bill_number,created_at,payment_method,discount,tax_amount,product_code,product_name,quantity,unit_price,purchase_price,line_total
```

---

## 3. Automatic PII Scrubbing

To protect shopper privacy, `loadBills()` automatically strips the following fields whenever present and non-empty (in both JSON and CSV imports), incrementing `counts.redacted_pii_fields`:
- `customer_phone`
- `phone`
- `email`
- `customer_email`
- `address`
- `customer_address`

A warning is emitted so the user knows personal identifiers were removed before analysis.

---

## 4. Mapping to Existing ZYNQO App Tables

| ZYNQO SQLite Table | Skill Usage | Notes |
| --- | --- | --- |
| `products` | Direct match | Core catalog, stock count, unit cost, retail price, expiry date, supplier, low-stock limit. |
| `bills` | Direct match | `bill_number`, `payment_method`, `subtotal`, `discount`, `tax_amount`, `total_amount`, `created_at`. `customer_phone` is stripped. |
| `bill_items` | Direct match | Nested as `bill.items[]` in JSON or flat rows in CSV. |
| `users`, `stores`, `sync_ops`, `contact_messages` | **Excluded** | Authentication credentials, hashes, and contact messages are never needed or ingested. |
| `inventory_logs`, `expiry_logs` | Optional future extension | Current skill analyzes snapshot state and bill history only. |

---

## 5. Safety Limits
- Maximum file size per input: **10 MB**
- Maximum records per file: **50,000 rows**
- Output files written via `--out` are restricted to the current working directory.
