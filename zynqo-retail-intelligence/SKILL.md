---
name: zynqo-retail-intelligence
description: Analyzes grocery and small-shop inventory, expiry dates, and sales exports from ZYNQO (JSON or CSV) to compute stockout forecasts, expiry value-at-risk, clearance discount plans, profit margin tiers, and bilingual (English/Tamil) business reports. Use when a shop owner asks for inventory analysis, expiry monitoring, sales or profit review, reorder planning, demand forecasting, or automated retail reports.
version: 1.0.0
license: MIT
category: retail-analytics
executionType: script-backed
tags:
  - grocery
  - retail
  - inventory
  - expiry-management
  - sales-analytics
  - demand-forecasting
  - small-business
  - tamil
permissions:
  - read:filesystem
  - execute:scripts
---

# ZYNQO Retail Intelligence

Turn ZYNQO grocery store exports (products, inventory, expiry dates, and sales bills) into verified, privacy-safe retail intelligence, actionable clearance and reorder plans, and ready-to-read English or Tamil shop-owner reports.

## What This Skill Does

This skill runs deterministic, offline Node.js analytics scripts over ZYNQO-compatible JSON or CSV data—requiring **zero external API keys, zero network calls, and zero third-party packages**.

It equips an AI agent to perform one focused job: **analyze a grocery or small shop's operational data and answer owner questions with exact, auditable numbers**.

Core capabilities implemented in `scripts/`:
- **Data Validation & Privacy Scrubbing** (`scripts/validate_data.mjs`): Verifies product and bill schemas, detects malformed dates or negative prices/quantities, and strips customer phone numbers/personal identifiers before reporting.
- **Inventory & Low-Stock Intelligence** (`scripts/analyze_store.mjs`): Flags out-of-stock, low-stock, and overstocked/slow-moving SKUs, plus calculates stock valuation at cost and retail.
- **Smart Expiry Monitoring**: Calculates expired and near-expiry items within a configurable lead window, computes **value at risk** (cost basis), and assigns tiered clearance discount recommendations.
- **Sales & Profit Margin Analysis**: Computes total revenue, gross profit, margin percentage, payment-method splits, daily trend, and ABC revenue/profit classification (owner-only scope).
- **Demand Forecasting & Reorder Planning**: Estimates daily sales velocity from recent bill history, days of stock remaining (runway), and recommended reorder quantities for a configurable target coverage window (default 14 days + safety buffer).
- **Automated Bilingual Reports** (`scripts/generate_report.mjs`): Produces clean Markdown or JSON business reports in **English (`en`)** or **Tamil (`ta`)**.

## When to Use This Skill

Trigger this skill when a user asks about:
- Grocery, kirana, mini-mart, or small-shop stock health, low stock, or dead stock.
- Which products are expired, expiring soon, or how much money is at risk from spoilage.
- What to reorder next, how many units to buy, or when a fast-moving item will run out.
- Daily/weekly sales summaries, net profit, profit margins, payment splits, or top/weakest SKUs.
- Natural-language retail questions such as *"What should I restock this week?"* or *"Which items need a clearance discount today?"*
- Automated owner reports in English or Tamil.

## Role & Privacy Rules (Mandatory)

Follow ZYNQO's role boundary at all times:
1. **Owner vs. Employee Scope**:
   - Pass `--role owner` (default) when assisting the Store Owner. Includes revenue, purchase cost, gross profit, margin %, and top profit drivers.
   - Pass `--role employee` when assisting a staff member. **Never expose** purchase prices, cost values, gross profit, or confidential revenue reports in employee mode.
2. **No PII Exposure**:
   - Never print customer phone numbers, personal addresses, passwords, password hashes, or session tokens.
   - Always run `validate_data.mjs` first on unknown external files to verify and scrub personal fields.
3. **Read-Only Guarantee**:
   - All scripts only read input files and print analysis output. Never overwrite a store's live database or source export unless the user explicitly provides a separate `--out` path.
4. **No Fabricated Numbers**:
   - Quote metrics strictly from script JSON/Markdown output. If sales history is missing, explicitly state that demand forecasts and velocity metrics are unavailable rather than inventing figures.

## Step-by-Step Workflow

### Step 1: Locate & Inspect Input Data
Ask for or locate the shop's ZYNQO export files:
- **Products file** (`.json` or `.csv`): Required for inventory, stock valuation, and expiry monitoring.
- **Bills file** (`.json` or `.csv`): Optional, required for sales, profit, velocity, and demand forecasting.
- If the user wants a demonstration first, use `examples/sample-products.json` and `examples/sample-bills.json`.

Consult `references/data-schema.md` for exact column names and formats.

### Step 2: Validate & Scrub Data
Run the validator before analyzing unfamiliar exports:
```bash
node scripts/validate_data.mjs \
  --products examples/sample-products.json \
  --bills examples/sample-bills.json
```
Check the returned `errors` and `warnings`. Resolve blocking schema errors before forecasting.

### Step 3: Run Store Intelligence Analysis
Execute `analyze_store.mjs` with the appropriate options:
```bash
node scripts/analyze_store.mjs \
  --products examples/sample-products.json \
  --bills examples/sample-bills.json \
  --as-of 2026-12-31 \
  --expiry-days 15 \
  --forecast-days 14 \
  --safety-days 3 \
  --currency "₹" \
  --role owner
```

Key flags:
- `--products <path>`: Path to products JSON or CSV (required).
- `--bills <path>`: Path to bills JSON or CSV (optional).
- `--as-of <YYYY-MM-DD>`: Reference date for expiry & demand window (defaults to today).
- `--expiry-days <n>`: Near-expiry alert lead window in days (default: `15`).
- `--forecast-days <n>`: Coverage days used for reorder quantity recommendations (default: `14`).
- `--safety-days <n>`: Extra safety stock buffer days (default: `3`).
- `--currency <symbol>`: Currency symbol for display (default: `₹`).
- `--role <owner|employee>`: Restricts confidential profit/cost output in `employee` mode (default: `owner`).
- `--top <n>`: Number of ranked items to return per list (default: `10`).

### Step 4: Generate a Formatted Business Report
Produce a human-ready Markdown or JSON report in English (`en`) or Tamil (`ta`):
```bash
node scripts/generate_report.mjs \
  --products examples/sample-products.json \
  --bills examples/sample-bills.json \
  --as-of 2026-12-31 \
  --lang en \
  --role owner
```
For Tamil reports, pass `--lang ta`.

### Step 5: Answer the Owner Clearly
Structure your response based on the user's question:
1. **Bottom Line First**: Summarize the top 2–3 urgent numbers (expired value at risk, items to reorder today, sales/profit headline if owner).
2. **Prioritized Action Plan**: Group actions into *Do Today* (expired removals, stockouts), *Do This Week* (clearance discounts, supplier reorders), and *Watchlist* (slow movers, low-margin SKUs).
3. **Explain the Math Transparently**: Reference thresholds from `references/recommendation-rules.md` whenever asked why a discount or reorder quantity was suggested.

## Output Format

When answering owner questions interactively, keep tables compact and scannable:
- Currency values rounded to 2 decimal places (or whole units in executive summaries).
- Every recommendation linked to an explicit SKU (`product_code`), current quantity, and numeric reason (e.g., `days_left: 2`, `runway_days: 3.5`).
- Clear separation between **observed facts** (from files) and **forecast estimates** (based on recent sales velocity).

## Reference Documents & Assets

- `references/data-schema.md`: ZYNQO table definitions and JSON/CSV export schemas.
- `references/recommendation-rules.md`: Exact formulas for expiry risk, discount tiers, velocity, reorder quantity, and ABC classification.
- `references/owner-qa-guide.md`: Natural-language prompt patterns (English & Tamil) and response style guide.
- `references/security-and-privacy.md`: Privacy scrubbing, role boundaries, offline guarantees, and marketplace security notes.
- `assets/report-template-en.md` / `assets/report-template-ta.md`: Report layout templates.
- `examples/`: Sample JSON/CSV store data, generated report output, and example conversations.

## Limits & Constraints

- **Offline Deterministic Analytics Only**: Does not call external LLMs, payment gateways, supplier APIs, or ZYNQO's live database over the network.
- **Simple Velocity Forecasting**: Forecasts use trailing daily average demand from the provided bill history. It does not model holidays, weather, or multi-year seasonality unless the agent notes those as manual owner adjustments.
- **No Automated Store Mutations**: Does not modify prices, write off stock, or place purchase orders directly in ZYNQO. Always present recommendations for human owner approval.
- **Single-Store Snapshot**: Designed for one store's export per run.
- **Node.js Requirement**: Requires Node.js 18+ (zero npm installs needed).
