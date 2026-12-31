# {{STORE_NAME}} — Retail Intelligence Report

**Date:** {{AS_OF_DATE}} | **Role:** {{ROLE_LABEL}} | **Expiry Window:** {{EXPIRY_WINDOW_DAYS}} days | **Forecast Coverage:** {{FORECAST_DAYS}} days

## 1. Executive Summary

- **Active SKUs:** {{TOTAL_SKUS}} ({{TOTAL_UNITS}} total units)
- **Expired Items:** {{EXPIRED_COUNT}}
- **Expiring Soon ({{EXPIRY_WINDOW_DAYS}}d):** {{EXPIRING_SOON_COUNT}}
- **Low Stock / Out of Stock:** {{LOW_STOCK_COUNT}} low / {{OUT_OF_STOCK_COUNT}} out
- **Stock Valuation (Cost / Retail):** {{INVENTORY_COST_VALUE}} / {{INVENTORY_RETAIL_VALUE}} *(owner mode only)*
- **Sales Revenue ({{OBSERVATION_DAYS}}d):** {{TOTAL_REVENUE}} across {{TOTAL_BILLS}} bill(s) *(owner mode only)*
- **Gross Profit:** {{GROSS_PROFIT}} ({{PROFIT_MARGIN_PCT}}% margin) *(owner mode only)*

## 2. Priority Action Plan

- **[CRITICAL / HIGH / MEDIUM / LOW]** {{ACTION_TITLE}} — {{ACTION_DETAIL}}

## 3. Expiry Risk & Clearance Plan

Total stock cost at risk: **{{TOTAL_RISK_COST}}** *(owner mode only)*

### Expired — Remove Immediately
| SKU | Product | Qty | Expiry Date | Days Overdue | Action |
| --- | --- | ---: | --- | ---: | --- |
| {{SKU}} | {{PRODUCT_NAME}} | {{QTY}} {{UNIT}} | {{EXPIRY_DATE}} | {{DAYS_OVERDUE}} | Remove from shelf immediately and write off |

### Near Expiry — Clearance Suggestions
| SKU | Product | Qty | Days Left | Discount | Clearance Price |
| --- | --- | ---: | ---: | ---: | ---: |
| {{SKU}} | {{PRODUCT_NAME}} | {{QTY}} {{UNIT}} | {{DAYS_LEFT}} | {{DISCOUNT_PCT}}% | {{CLEARANCE_PRICE}} |

## 4. Demand Forecast & Reorder Plan

{{FORECAST_NOTE}}

| SKU | Product | Stock | Daily Sales | Runway (d) | Reorder Qty | Urgency |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| {{SKU}} | {{PRODUCT_NAME}} | {{QTY}} {{UNIT}} | {{VELOCITY}}/d | {{RUNWAY_DAYS}} | {{REORDER_QTY}} {{UNIT}} | {{URGENCY}} |

## 5. Top Revenue & Profit Products (ABC Analysis) *(Owner Mode Only)*

| Class | SKU | Product | Units Sold | Revenue | Profit | Margin |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| {{ABC_CLASS}} | {{SKU}} | {{PRODUCT_NAME}} | {{UNITS_SOLD}} | {{REVENUE}} | {{PROFIT}} | {{MARGIN_PCT}}% |

---
*Generated offline by ZYNQO Retail Intelligence Agent Skill. Customer personal information excluded.*
