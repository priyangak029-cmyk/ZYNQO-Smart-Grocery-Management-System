# Example Conversations — ZYNQO Retail Intelligence

These examples show how an AI agent uses this skill's deterministic scripts to answer real shop-owner and employee questions using `examples/sample-products.json` and `examples/sample-bills.json` (`--as-of 2026-12-31`). Every figure below comes directly from running the scripts.

---

## Example 1: Owner — Expiry & Clearance Check (English)

**User (Store Owner):**
> Which items are expired or going to expire soon, and how much money is at risk?

**Agent Command:**
```bash
node scripts/analyze_store.mjs \
  --products examples/sample-products.json \
  --bills examples/sample-bills.json \
  --as-of 2026-12-31 \
  --expiry-days 15 \
  --role owner
```

**Agent Response:**
You have **₹2,898.00** in stock cost currently at risk across 6 items (**₹156.00 expired**, **₹2,742.00 expiring within 15 days**).

**Do Today — Remove Expired Stock**
- **Fresh Full Cream Milk 500ml** (`PRD-MILK-01`): 6 packs expired on `2026-12-29` (2 days overdue). Remove from shelf and write off (cost at risk: ₹156.00).

**Do Today / This Week — Tiered Clearance Markdowns**
| SKU | Product | Qty | Days Left | Suggested Discount | Clearance Price |
| --- | --- | ---: | ---: | ---: | ---: |
| `PRD-BREAD-01` | Whole Wheat Sandwich Bread | 9 pack | 1 | 40% | ₹27.00 |
| `PRD-CURD-01` | Set Curd Cup 400g | 12 cup | 2 | 40% | ₹21.60 |
| `PRD-PANEER-01` | Fresh Malai Paneer 200g | 7 pack | 4 | 25% | ₹71.25 |
| `PRD-JUICE-01` | Mango Fruit Drink 1L | 14 bottle | 8 | 15% | ₹89.25 |
| `PRD-BISCUIT-01` | Butter Cream Biscuits 250g | 18 pack | 13 | 10% | ₹36.00 |

*Note: Discounts follow the tiered shelf-life rules documented in `references/recommendation-rules.md`. Prices are suggestions pending your approval.*

---

## Example 2: Owner — Weekly Sales, Profit & Restock Plan (English)

**User (Store Owner):**
> How were my sales over the last 14 days, and what should I reorder now?

**Agent Response:**
Across **14 bills** (observed `2026-12-18` to `2026-12-31`):
- **Total Revenue:** ₹13,568.00 (avg bill: ₹969.14; UPI 56.16%, Cash 24.12%, Card 19.72%)
- **Gross Profit:** ₹2,756.00 (**20.31%** margin)
- **Class A Top Drivers:** Sona Masoori Rice 5kg (`PRD-RICE-01`, ₹4,480.00), Cold-Pressed Groundnut Oil 1L (`PRD-OIL-01`, ₹2,340.00), Toor Dal Premium 1kg (`PRD-DAL-01`, ₹1,600.00), and Assam Dust Tea 500g (`PRD-TEA-01`, ₹1,520.00).

**Estimated Reorder Plan (14-day coverage + 3-day safety buffer — est. budget ₹6,304.00):**
| SKU | Product | Stock | Daily Velocity | Runway | Reorder Qty | Urgency |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| `PRD-EGG-01` | Farm Fresh Eggs (Tray of 6) | 0 pack | 2.00/d | 0 d | 34 pack | critical |
| `PRD-OIL-01` | Cold-Pressed Groundnut Oil 1L | 5 bottle | 0.86/d | 5.83 d | 10 bottle | high |
| `PRD-SUGAR-01` | Refined White Sugar 1kg | 8 pack | 1.36/d | 5.89 d | 16 pack | high |
| `PRD-RICE-01` | Sona Masoori Rice 5kg | 6 bag | 1.00/d | 6.00 d | 11 bag | high |

*Observed vs. forecast:* Revenue, profit, and current stock are observed from your files. Velocity, runway, and reorder quantities are estimates from trailing 14-day average demand and do not automatically model upcoming holidays.

---

## Example 3: Owner — Tamil Business Summary

**User (Store Owner):**
> தமிழில் வணிக நுண்ணறிவு அறிக்கை உருவாக்கு.

**Agent Command:**
```bash
node scripts/generate_report.mjs \
  --products examples/sample-products.json \
  --bills examples/sample-bills.json \
  --as-of 2026-12-31 \
  --store-name "ZYNQO Demo Grocery" \
  --lang ta \
  --role owner
```

**Agent Response Excerpt:**
- **மொத்த விற்பனை (14 நாட்கள்):** ₹13,568.00 (14 பில்கள்)
- **மொத்த லாபம்:** ₹2,756.00 (20.31% விகிதம்)
- **[அவசரம்] 1 காலாவதியான பொருள் தொகுப்புகளை உடனே அகற்றவும்** — `PRD-MILK-01` (6 pack, ₹156.00)
- **[அவசரம்] 1 காலியான பொருட்களை உடனே நிரப்பவும்** — `PRD-EGG-01` (34 pack பரிந்துரை)
- **[உயர் முன்னுரிமை] 5 நாட்களில் காலாவதியாகும் 3 பொருட்களுக்கு தள்ளுபடி அறிவிக்கவும்** — `PRD-BREAD-01` (40%), `PRD-CURD-01` (40%), `PRD-PANEER-01` (25%)

---

## Example 4: Staff Member — Morning Shelf Checklist (Employee Mode)

**User (Employee):**
> Give me today's shelf check list for expired items and low stock.

**Agent Command:**
```bash
node scripts/analyze_store.mjs \
  --products examples/sample-products.json \
  --bills examples/sample-bills.json \
  --as-of 2026-12-31 \
  --role employee
```

**Agent Response:**
*Employee mode active: purchase prices, inventory cost values, revenue totals, and profit margins are hidden.*

- **Remove Immediately:** Fresh Full Cream Milk 500ml (`PRD-MILK-01`, 6 pack, expired `2026-12-29`).
- **Move to Front Clearance Counter:**
  - `PRD-BREAD-01` (9 pack, 1 day left) — 40% clearance label (`₹27.00`)
  - `PRD-CURD-01` (12 cup, 2 days left) — 40% clearance label (`₹21.60`)
  - `PRD-PANEER-01` (7 pack, 4 days left) — 25% clearance label (`₹71.25`)
- **Out of Stock / Low Stock Flag for Manager:** `PRD-EGG-01` (0 left), `PRD-RICE-01` (6 bags), `PRD-OIL-01` (5 bottles), `PRD-SUGAR-01` (8 packs).
