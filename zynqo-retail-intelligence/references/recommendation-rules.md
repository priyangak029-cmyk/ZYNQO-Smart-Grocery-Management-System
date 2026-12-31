# ZYNQO Retail Intelligence — Recommendation Rules & Formulas

Every number produced by `scripts/analyze_store.mjs` and `scripts/generate_report.mjs` comes from deterministic, auditable math with zero hidden heuristics or black-box estimates.

## 1. Inventory & Stock Alerts

For each SKU with current stock `quantity` and threshold `low_stock_limit` (default `10`):
- **Out of stock:** `quantity <= 0`
- **Low stock:** `0 < quantity <= low_stock_limit`
- **Sorting:** Low-stock items are ranked ascending by `quantity / low_stock_limit` (most depleted first).
- **Stock Valuation (Owner mode only):**
  - `inventory_cost_value = sum(quantity * purchase_price)`
  - `inventory_retail_value = sum(quantity * selling_price)`
  - `potential_gross_margin_value = inventory_retail_value - inventory_cost_value`

---

## 2. Smart Expiry Risk & Clearance Discount Tiers

Remaining shelf life is calculated in UTC calendar days:
```text
days_left = expiry_date - as_of_date
```

Only items with `quantity > 0` are flagged as expired or expiring soon.

| Condition | Tier | Suggested Discount | Recommended Action |
| --- | --- | ---: | --- |
| `days_left < 0` | `expired_remove` | 100% | Remove from shelf immediately and write off |
| `0 <= days_left <= 2` | `urgent_clearance` | 40% | Apply 40% flash clearance or bundle promo today |
| `3 <= days_left <= 5` | `priority_markdown` | 25% | Apply 25% markdown and move to front counter |
| `6 <= days_left <= 10` | `early_markdown` | 15% | Apply 15% early clearance to accelerate sell-through |
| `11 <= days_left <= expiry_window_days` | `monitor` | 10% | Rotate stock FIFO; consider 10% promo if slow |

Default `expiry_window_days` is `15` (configurable via `--expiry-days 1..365`).

### Suggested Clearance Price & Value at Risk
- `suggested_clearance_price = round2(selling_price * (1 - discount_pct / 100))`
- `value_at_risk_cost = round2(quantity * purchase_price)` *(Owner mode only)*

### Projected Unsold Units Before Expiry
When sales history is available and `0 < days_left <= expiry_window_days`:
- If `stock_runway_days > days_left`, the script adds:
  ```text
  projected_unsold_units = round2(max(0, quantity - daily_velocity * days_left))
  ```
This warns the owner when current sell-through pace will not clear the batch in time.

---

## 3. Demand Forecasting & Reorder Planning

Requires a bills file (`bills.length > 0`).

### Observation Window
```text
observation_days = max(1, (latest_bill_date - earliest_bill_date) + 1)
```

### Daily Sales Velocity & Stockout Runway
```text
daily_velocity = units_sold / observation_days
stock_runway_days = quantity > 0 ? round2(quantity / daily_velocity) : 0
```

### Target Reorder Quantity
Configurable via `--forecast-days` (default `14`, range `1..180`) and `--safety-days` (default `3`, range `0..60`):
```text
target_units = ceil(daily_velocity * (forecast_days + safety_days))
recommended_reorder_qty = max(0, ceil(target_units - quantity))
```

A SKU appears in `reorder_plan` when:
- `daily_velocity > 0`
- `recommended_reorder_qty > 0`
- `stock_runway_days <= forecast_days` **OR** `quantity <= low_stock_limit`

### Reorder Urgency Levels
- `critical`: `stock_runway_days <= 2`
- `high`: `2 < stock_runway_days <= 7`
- `normal`: `stock_runway_days > 7`

In **Owner mode**, each reorder entry also includes:
```text
estimated_reorder_cost = round2(recommended_reorder_qty * purchase_price)
```

---

## 4. Slow-Mover / Dead-Stock Detection

A SKU is flagged as a slow mover when **both** conditions hold:
1. `units_sold === 0` **OR** (`observation_days >= 7` **AND** `daily_velocity < 0.25`)
2. `quantity >= max(5, low_stock_limit)`

In **Owner mode**, slow movers are sorted descending by `capital_tied_up_cost = round2(quantity * purchase_price)`. In **Employee mode**, cost is omitted and items are sorted descending by `quantity`.

---

## 5. Sales, Profit & ABC Classification (Owner Mode Only)

- `total_revenue = sum(bill.total_amount)`
- `total_cost = sum(item.quantity * item_unit_cost)` (uses `item.purchase_price` when present, otherwise catalog `purchase_price`)
- `gross_profit = round2(total_revenue - total_cost)`
- `profit_margin_pct = total_revenue > 0 ? round2((gross_profit / total_revenue) * 100) : 0`
- `avg_bill_value = bills.length > 0 ? round2(total_revenue / bills.length) : 0`

### ABC Revenue Ranking
Products are sorted descending by `revenue`. Cumulative revenue share assigns each SKU a class:
- **Class A:** `cumulative_share <= 80%` (core revenue drivers — never allow stockouts)
- **Class B:** `80% < cumulative_share <= 95%` (steady contributors)
- **Class C:** `cumulative_share > 95%` (long-tail items — control shelf space and reorder size)

---

## 6. Recommendation Priority Order

| Priority | Area | Trigger |
| --- | --- | --- |
| `critical` | `expiry` | At least 1 expired batch with `quantity > 0` |
| `critical` | `inventory` | At least 1 out-of-stock SKU (`quantity <= 0`) |
| `high` | `clearance` | At least 1 SKU expiring within `0..5` days |
| `high` / `medium` | `procurement` | `reorder_plan` non-empty (`high` if any item is `critical`, otherwise `medium`) |
| `low` | `merchandising` | At least 1 slow-moving SKU detected |

---

## 7. Known Forecasting Limitations
- Trailing average velocity does not automatically adjust for festivals, paydays, school holidays, or weather.
- Very short sales windows (1–3 days) amplify daily variance; use 7–30 days of bills for more reliable reorder quantities.
- For highly perishable items, owners should verify that `forecast_days + safety_days` does not exceed the supplier batch's remaining shelf life.
