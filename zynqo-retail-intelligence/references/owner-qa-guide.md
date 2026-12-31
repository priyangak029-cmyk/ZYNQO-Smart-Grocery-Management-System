# Natural-Language Owner & Staff Q&A Guide

Use this guide to map everyday grocery shop questions (in English or Tamil) to the right ZYNQO Retail Intelligence script flags and deliver concise, trustworthy answers.

## 1. Quick Prompt-to-Command Mapping

| User Question (English) | Tamil Equivalent | Recommended Command Flags | Focus Section in Output |
| --- | --- | --- | --- |
| *"What expired or needs a discount today?"* | *"இன்று காலாவதியான அல்லது தள்ளுபடி வேண்டிய பொருட்கள் எவை?"* | `analyze_store.mjs --expiry-days 15 --role owner` | `expiry_intelligence` |
| *"What should I reorder this week?"* | *"இந்த வாரம் எந்தப் பொருட்களுக்கு ஆர்டர் போட வேண்டும்?"* | `analyze_store.mjs --forecast-days 7 --safety-days 3` | `demand_forecast.reorder_plan`, `stock_alerts` |
| *"Plan my restock for the next 2 weeks."* | *"அடுத்த 2 வாரங்களுக்கு தேவையான சரக்கு பட்டியல் கொடு."* | `analyze_store.mjs --forecast-days 14 --safety-days 3` | `demand_forecast.reorder_plan` |
| *"How were my sales and profit?"* | *"எனது விற்பனை மற்றும் லாபம் எப்படி இருந்தது?"* | `analyze_store.mjs --role owner` | `sales_summary` |
| *"Which items are tying up my cash?"* | *"எந்தப் பொருட்கள் மெதுவாக விற்கின்றன?"* | `analyze_store.mjs --role owner` | `demand_forecast.slow_movers` |
| *"Give me a morning checklist for my staff."* | *"பணியாளர்களுக்கான காலை சரக்கு சரிபார்ப்பு பட்டியல் கொடு."* | `generate_report.mjs --role employee --lang en|ta` | Employee-safe expiry + stock alerts |
| *"Send me a Tamil business report."* | *"தமிழில் வணிக நுண்ணறிவு அறிக்கை உருவாக்கு."* | `generate_report.mjs --lang ta --role owner` | Full Tamil Markdown report |

## 2. How to Structure Interactive Answers

Keep responses practical for a busy shop owner:
1. **Bottom Line First:** 2–3 crisp sentences with the most urgent numbers (expired batches, out-of-stock SKUs, headline revenue/profit if owner).
2. **Grouped Action Plan:**
   - **Do Today:** Remove expired batches; restock zero-stock staples; apply 40% flash discounts on `<= 2 days` expiry.
   - **Do This Week:** Apply 15%–25% markdowns; place supplier purchase orders using `recommended_reorder_qty`.
   - **Watchlist:** Review slow movers and check whether perishable reorder quantities fit remaining shelf life.
3. **Always Separate Facts from Forecasts:**
   - Label counts, stock on hand, and bill totals as **observed data**.
   - Label `daily_velocity`, `stock_runway_days`, `recommended_reorder_qty`, and `projected_unsold_units` as **estimates from trailing bill history**.

## 3. Handling Edge Cases Gracefully

- **No bills file provided:** Run with `--products` only. Answer inventory, expiry, and low-stock questions normally. State plainly that sales, profit, velocity, and reorder quantity forecasts require a bills export.
- **Employee role requested:** Always pass `--role employee`. Never infer or reveal `purchase_price`, `inventory_cost_value`, `value_at_risk_cost`, `estimated_reorder_cost`, `capital_tied_up_cost`, `total_revenue`, or `gross_profit`.
- **Invalid export file:** Run `validate_data.mjs` first. Report the exact SKU or bill row causing the error and suggest the correction before running analytics.
- **Holiday / festival questions:** Remind the owner that velocity math is a trailing average; suggest increasing `--forecast-days` or adding a manual buffer for festival weeks.

## 4. Tone & Language Checklist
- Use plain shopkeeper terms (*stock left*, *days until run-out*, *suggested markdown*, *money at risk*) rather than jargon.
- Match the user's language (`en` or `ta`). For Tamil answers, keep SKU codes (`PRD-...`) and numeric quantities unambiguous.
- Always present recommendations for **owner approval**—never claim an order was placed or a price was changed automatically.
