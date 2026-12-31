# ZYNQO Retail Intelligence — AI Agent Skill

A standalone, zero-dependency AI Agent Skill built from the **ZYNQO Smart Grocery Management System** schema and workflows. Compatible with **Agensi** and any agent platform supporting the open `SKILL.md` standard.

## What You Get

- **`SKILL.md`**: Complete agent trigger metadata and deterministic workflow instructions.
- **Working Analytics Engine (`scripts/`)**: Pure Node.js (ESM, zero npm dependencies, zero network access):
  - `validate_data.mjs` — Validates ZYNQO JSON/CSV exports and strips customer PII (phone numbers).
  - `analyze_store.mjs` — Runs inventory health, expiry value-at-risk, clearance discount tiers, sales/profit margin analysis, ABC ranking, and demand/reorder forecasting.
  - `generate_report.mjs` — Produces formatted Markdown or JSON business reports in **English (`en`)** or **Tamil (`ta`)**.
- **Reference Guides (`references/`)**: Exact ZYNQO data schema, formulas/thresholds, bilingual Q&A patterns, and security/privacy design.
- **Report Templates (`assets/`)**: Clean English and Tamil executive report templates.
- **Sample Data & Examples (`examples/`)**: Realistic 14-item grocery catalog and anonymized 14-day sales history (JSON + CSV) plus example conversations.
- **Automated Test Suite (`tests/run_tests.mjs`)**: Verifies calculations, RBAC masking, PII scrubbing, CSV parsing, bilingual reporting, and path-traversal protection.

## Requirements

- **Node.js 18 or newer**
- No `npm install`, no API keys, no internet connection required.

## Quickstart

```bash
# 1. Validate sample data & inspect PII scrubbing
node scripts/validate_data.mjs \
  --products examples/sample-products.json \
  --bills examples/sample-bills.json

# 2. Run structured JSON retail intelligence (Owner role)
node scripts/analyze_store.mjs \
  --products examples/sample-products.json \
  --bills examples/sample-bills.json \
  --as-of 2026-12-31 \
  --expiry-days 15 \
  --forecast-days 14 \
  --role owner

# 3. Generate an English executive report
node scripts/generate_report.mjs \
  --products examples/sample-products.json \
  --bills examples/sample-bills.json \
  --as-of 2026-12-31 \
  --lang en

# 4. Generate a Tamil (தமிழ்) executive report
node scripts/generate_report.mjs \
  --products examples/sample-products.json \
  --bills examples/sample-bills.json \
  --as-of 2026-12-31 \
  --lang ta

# 5. Run the automated test suite
node tests/run_tests.mjs
```

## Security & Role Boundaries

- **100% Offline**: Zero network imports (`fetch`, `http`, `https`) and zero external telemetry.
- **Zero Hardcoded Secrets**: Never requires or stores API keys, passwords, or session tokens.
- **Role-Aware Output**: `--role employee` removes purchase prices, inventory cost values, revenue totals, and profit margins.
- **PII Redaction**: Customer phone numbers are never included in analytics outputs or reports.
- **Read-Only**: Input files are never modified.

## License

MIT License — See `LICENSE`.
