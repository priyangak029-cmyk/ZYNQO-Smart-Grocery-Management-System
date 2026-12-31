import { round2 } from './data_loader.mjs';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidIsoDate(value) {
  if (!ISO_DATE_RE.test(String(value))) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function daysBetweenIso(fromIso, toIso) {
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / (1000 * 60 * 60 * 24));
}

export function todayIsoUtc() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Validate products and bills arrays without mutating source files.
 */
export function validateStoreData(products, bills = [], redactedPiiFields = 0) {
  const errors = [];
  const warnings = [];
  const seenCodes = new Set();

  if (!Array.isArray(products) || products.length === 0) {
    errors.push('Products dataset is empty.');
  }

  for (let i = 0; i < products.length; i += 1) {
    const p = products[i];
    const label = p.product_code || `row#${i + 1}`;
    if (!p.product_code) errors.push(`Product ${label}: missing product_code.`);
    if (p.product_code && seenCodes.has(p.product_code)) {
      errors.push(`Duplicate product_code detected: ${p.product_code}.`);
    }
    if (p.product_code) seenCodes.add(p.product_code);
    if (!p.name) errors.push(`Product ${label}: missing name.`);
    if (!Number.isFinite(p.purchase_price) || p.purchase_price < 0) {
      errors.push(`Product ${label}: invalid purchase_price.`);
    }
    if (!Number.isFinite(p.selling_price) || p.selling_price < 0) {
      errors.push(`Product ${label}: invalid selling_price.`);
    }
    if (Number.isFinite(p.purchase_price) && Number.isFinite(p.selling_price) && p.selling_price < p.purchase_price) {
      warnings.push(`Product ${label} (${p.name}): selling_price is below purchase_price.`);
    }
    if (!Number.isFinite(p.quantity) || p.quantity < 0) {
      errors.push(`Product ${label}: invalid quantity.`);
    }
    if (!isValidIsoDate(p.expiry_date)) {
      errors.push(`Product ${label}: invalid expiry_date "${p.expiry_date}" (expected YYYY-MM-DD).`);
    }
  }

  const seenBills = new Set();
  for (let i = 0; i < bills.length; i += 1) {
    const b = bills[i];
    const label = b.bill_number || `bill#${i + 1}`;
    if (!b.bill_number) errors.push(`Bill ${label}: missing bill_number.`);
    if (b.bill_number && seenBills.has(b.bill_number)) {
      warnings.push(`Duplicate bill_number detected: ${b.bill_number}.`);
    }
    if (b.bill_number) seenBills.add(b.bill_number);

    const datePart = String(b.created_at || '').slice(0, 10);
    if (!isValidIsoDate(datePart)) {
      errors.push(`Bill ${label}: invalid created_at date "${b.created_at}".`);
    }
    if (!Array.isArray(b.items) || b.items.length === 0) {
      warnings.push(`Bill ${label}: contains no line items.`);
    } else {
      for (const it of b.items) {
        if (!it.product_code) {
          errors.push(`Bill ${label}: line item missing product_code.`);
        } else if (!seenCodes.has(it.product_code)) {
          warnings.push(`Bill ${label}: references unknown product_code "${it.product_code}".`);
        }
        if (!Number.isFinite(it.quantity) || it.quantity <= 0) {
          errors.push(`Bill ${label}: invalid item quantity for ${it.product_code || 'unknown'}.`);
        }
      }
    }
  }

  if (redactedPiiFields > 0) {
    warnings.push(`Privacy check: automatically scrubbed ${redactedPiiFields} personal identifier field(s) from bills.`);
  }

  return {
    valid: errors.length === 0,
    counts: {
      products: products.length,
      bills: bills.length,
      bill_items: bills.reduce((sum, b) => sum + (b.items?.length ?? 0), 0),
      redacted_pii_fields: redactedPiiFields,
    },
    errors,
    warnings,
  };
}

/**
 * Determine tiered clearance discount recommendation based on remaining shelf life.
 */
function clearancePlanForDays(daysLeft) {
  if (daysLeft < 0) {
    return { tier: 'expired_remove', discount_pct: 100, action: 'Remove from shelf immediately and write off' };
  }
  if (daysLeft <= 2) {
    return { tier: 'urgent_clearance', discount_pct: 40, action: 'Apply 40% flash clearance or bundle promo today' };
  }
  if (daysLeft <= 5) {
    return { tier: 'priority_markdown', discount_pct: 25, action: 'Apply 25% markdown and move to front counter' };
  }
  if (daysLeft <= 10) {
    return { tier: 'early_markdown', discount_pct: 15, action: 'Apply 15% early clearance to accelerate sell-through' };
  }
  return { tier: 'monitor', discount_pct: 10, action: 'Rotate stock first-in first-out (FIFO); consider 10% promo if slow' };
}

/**
 * Core ZYNQO Retail Intelligence analyzer.
 * Strictly strips cost/profit/revenue details when role === 'employee'.
 */
export function analyzeStore(products, bills = [], options = {}) {
  const asOf = isValidIsoDate(options.asOf) ? options.asOf : todayIsoUtc();
  const rawExpiry = Number(options.expiryDays);
  const expiryDays = Math.max(1, Math.min(365, Number.isFinite(rawExpiry) ? rawExpiry : 15));
  const rawForecast = Number(options.forecastDays);
  const forecastDays = Math.max(1, Math.min(180, Number.isFinite(rawForecast) ? rawForecast : 14));
  const rawSafety = options.safetyDays === undefined || options.safetyDays === '' ? NaN : Number(options.safetyDays);
  const safetyDays = Math.max(0, Math.min(60, Number.isFinite(rawSafety) ? rawSafety : 3));
  const role = options.role === 'employee' ? 'employee' : 'owner';
  const currency = typeof options.currency === 'string' && options.currency.trim() ? options.currency.trim() : '₹';
  const rawTop = Number(options.top);
  const topN = Math.max(1, Math.min(50, Number.isFinite(rawTop) ? rawTop : 10));
  const isOwner = role === 'owner';

  const productByCode = new Map();
  for (const p of products) {
    productByCode.set(p.product_code, p);
  }

  // --- Inventory & Expiry Classification ---
  const expiredItems = [];
  const expiringSoonItems = [];
  const lowStockItems = [];
  const outOfStockItems = [];
  let totalUnits = 0;
  let inventoryCostValue = 0;
  let inventoryRetailValue = 0;

  for (const p of products) {
    const qty = Math.max(0, Number(p.quantity) || 0);
    const limit = Math.max(1, Number(p.low_stock_limit) || 10);
    const costVal = round2(qty * (Number(p.purchase_price) || 0));
    const retailVal = round2(qty * (Number(p.selling_price) || 0));
    totalUnits += qty;
    inventoryCostValue += costVal;
    inventoryRetailValue += retailVal;

    const daysLeft = isValidIsoDate(p.expiry_date) ? daysBetweenIso(asOf, p.expiry_date) : null;
    const plan = daysLeft !== null ? clearancePlanForDays(daysLeft) : null;

    if (qty <= 0) {
      outOfStockItems.push({
        product_code: p.product_code,
        name: p.name,
        category: p.category,
        supplier: p.supplier,
        quantity: qty,
        unit: p.unit,
        low_stock_limit: limit,
      });
    } else if (qty <= limit) {
      lowStockItems.push({
        product_code: p.product_code,
        name: p.name,
        category: p.category,
        supplier: p.supplier,
        quantity: qty,
        unit: p.unit,
        low_stock_limit: limit,
      });
    }

    if (daysLeft !== null && qty > 0) {
      if (daysLeft < 0) {
        const entry = {
          product_code: p.product_code,
          name: p.name,
          category: p.category,
          quantity: qty,
          unit: p.unit,
          expiry_date: p.expiry_date,
          days_left: daysLeft,
          recommended_action: plan.action,
        };
        if (isOwner) entry.value_at_risk_cost = costVal;
        expiredItems.push(entry);
      } else if (daysLeft <= expiryDays) {
        const discountedPrice = round2((Number(p.selling_price) || 0) * (1 - plan.discount_pct / 100));
        const entry = {
          product_code: p.product_code,
          name: p.name,
          category: p.category,
          quantity: qty,
          unit: p.unit,
          expiry_date: p.expiry_date,
          days_left: daysLeft,
          tier: plan.tier,
          recommended_discount_pct: plan.discount_pct,
          suggested_clearance_price: discountedPrice,
          recommended_action: plan.action,
        };
        if (isOwner) entry.value_at_risk_cost = costVal;
        expiringSoonItems.push(entry);
      }
    }
  }

  expiredItems.sort((a, b) => a.days_left - b.days_left);
  expiringSoonItems.sort((a, b) => a.days_left - b.days_left);
  lowStockItems.sort((a, b) => a.quantity / a.low_stock_limit - b.quantity / b.low_stock_limit);

  // --- Sales, Velocity & Profit Analysis ---
  const hasSalesHistory = bills.length > 0;
  let observationDays = 0;
  let totalRevenue = 0;
  let totalCost = 0;
  let totalDiscount = 0;
  const paymentMap = new Map();
  const dailyMap = new Map();
  const productSalesMap = new Map();

  if (hasSalesHistory) {
    const billDates = bills
      .map((b) => String(b.created_at || '').slice(0, 10))
      .filter(isValidIsoDate)
      .sort();

    if (billDates.length > 0) {
      const span = daysBetweenIso(billDates[0], billDates[billDates.length - 1]) + 1;
      observationDays = Math.max(1, span);
    } else {
      observationDays = 1;
    }

    for (const b of bills) {
      const rev = Number(b.total_amount) || 0;
      const disc = Number(b.discount) || 0;
      totalRevenue += rev;
      totalDiscount += disc;

      const pm = b.payment_method || 'Cash';
      const pmCurr = paymentMap.get(pm) || { payment_method: pm, bills_count: 0, total: 0 };
      pmCurr.bills_count += 1;
      pmCurr.total += rev;
      paymentMap.set(pm, pmCurr);

      const day = String(b.created_at || '').slice(0, 10);
      let billCost = 0;

      for (const it of b.items || []) {
        const catalog = productByCode.get(it.product_code);
        const qty = Number(it.quantity) || 0;
        const unitCost = Number.isFinite(it.purchase_price)
          ? Number(it.purchase_price)
          : Number(catalog?.purchase_price) || 0;
        const lineRev = Number(it.line_total) || qty * (Number(it.unit_price) || 0);
        const lineCost = qty * unitCost;
        billCost += lineCost;

        const prev = productSalesMap.get(it.product_code) || {
          product_code: it.product_code,
          product_name: it.product_name || catalog?.name || it.product_code,
          category: catalog?.category || 'General',
          units_sold: 0,
          revenue: 0,
          cost: 0,
        };
        prev.units_sold += qty;
        prev.revenue += lineRev;
        prev.cost += lineCost;
        productSalesMap.set(it.product_code, prev);
      }

      totalCost += billCost;
      if (isValidIsoDate(day)) {
        const dCurr = dailyMap.get(day) || { day, bills_count: 0, revenue: 0, cost: 0 };
        dCurr.bills_count += 1;
        dCurr.revenue += rev;
        dCurr.cost += billCost;
        dailyMap.set(day, dCurr);
      }
    }
  }

  const totalProfit = round2(totalRevenue - totalCost);
  const profitMarginPct = totalRevenue > 0 ? round2((totalProfit / totalRevenue) * 100) : 0;

  // --- Demand Forecasting & Reorder Planning ---
  const reorderPlan = [];
  const slowMovers = [];

  if (hasSalesHistory && observationDays > 0) {
    for (const p of products) {
      const sales = productSalesMap.get(p.product_code);
      const unitsSold = sales ? sales.units_sold : 0;
      const dailyVelocity = unitsSold / observationDays;
      const daysLeft = isValidIsoDate(p.expiry_date) ? daysBetweenIso(asOf, p.expiry_date) : 999;

      if (dailyVelocity > 0) {
        const runwayDays = p.quantity > 0 ? round2(p.quantity / dailyVelocity) : 0;
        const targetUnits = Math.ceil(dailyVelocity * (forecastDays + safetyDays));
        const recommendedQty = Math.max(0, Math.ceil(targetUnits - p.quantity));

        if (recommendedQty > 0 && (runwayDays <= forecastDays || p.quantity <= p.low_stock_limit)) {
          // Warn against over-ordering perishables if shelf life is shorter than coverage window
          const urgency = runwayDays <= 2 ? 'critical' : runwayDays <= 7 ? 'high' : 'normal';
          const entry = {
            product_code: p.product_code,
            name: p.name,
            supplier: p.supplier || 'Unassigned',
            current_stock: p.quantity,
            unit: p.unit,
            daily_velocity: round2(dailyVelocity),
            stock_runway_days: runwayDays,
            recommended_reorder_qty: recommendedQty,
            urgency,
          };
          if (isOwner) {
            entry.estimated_reorder_cost = round2(recommendedQty * (Number(p.purchase_price) || 0));
          }
          reorderPlan.push(entry);
        }

        // Flag if current stock will expire before it sells out at current velocity
        if (daysLeft > 0 && daysLeft <= expiryDays && p.quantity > 0 && runwayDays > daysLeft) {
          const itemRef = expiringSoonItems.find((x) => x.product_code === p.product_code);
          if (itemRef) {
            itemRef.projected_unsold_units = round2(Math.max(0, p.quantity - dailyVelocity * daysLeft));
          }
        }
      }

      // Slow mover: zero or very low velocity with meaningful shelf stock on hand
      const isSlow = unitsSold === 0 || (observationDays >= 7 && dailyVelocity < 0.25);
      if (isSlow && p.quantity >= Math.max(5, p.low_stock_limit)) {
        const entry = {
          product_code: p.product_code,
          name: p.name,
          category: p.category,
          quantity: p.quantity,
          unit: p.unit,
          units_sold_in_period: unitsSold,
          daily_velocity: round2(dailyVelocity),
        };
        if (isOwner) {
          entry.capital_tied_up_cost = round2(p.quantity * (Number(p.purchase_price) || 0));
        }
        slowMovers.push(entry);
      }
    }
  }

  reorderPlan.sort((a, b) => a.stock_runway_days - b.stock_runway_days);
  slowMovers.sort((a, b) => (b.capital_tied_up_cost ?? b.quantity) - (a.capital_tied_up_cost ?? a.quantity));

  // --- ABC Revenue/Profit Classification (Owner only) ---
  let abcRanking = [];
  let topProducts = [];
  let paymentBreakdown = [];
  let dailyTrend = [];

  if (isOwner && hasSalesHistory) {
    const sortedProducts = Array.from(productSalesMap.values())
      .map((s) => {
        const profit = round2(s.revenue - s.cost);
        const marginPct = s.revenue > 0 ? round2((profit / s.revenue) * 100) : 0;
        return {
          product_code: s.product_code,
          product_name: s.product_name,
          category: s.category,
          units_sold: round2(s.units_sold),
          daily_velocity: round2(s.units_sold / Math.max(1, observationDays)),
          revenue: round2(s.revenue),
          profit,
          margin_pct: marginPct,
        };
      })
      .sort((a, b) => b.revenue - a.revenue);

    let cumulative = 0;
    const revDenom = totalRevenue > 0 ? totalRevenue : 1;
    abcRanking = sortedProducts.map((item) => {
      cumulative += item.revenue;
      const cumShare = (cumulative / revDenom) * 100;
      const abcClass = cumShare <= 80 ? 'A' : cumShare <= 95 ? 'B' : 'C';
      return {
        ...item,
        revenue_share_pct: round2((item.revenue / revDenom) * 100),
        abc_class: abcClass,
      };
    });

    topProducts = abcRanking.slice(0, topN);
    paymentBreakdown = Array.from(paymentMap.values()).map((pm) => ({
      payment_method: pm.payment_method,
      bills_count: pm.bills_count,
      total: round2(pm.total),
      share_pct: round2((pm.total / revDenom) * 100),
    }));
    dailyTrend = Array.from(dailyMap.values())
      .sort((a, b) => a.day.localeCompare(b.day))
      .map((d) => ({
        day: d.day,
        bills_count: d.bills_count,
        revenue: round2(d.revenue),
        profit: round2(d.revenue - d.cost),
      }));
  }

  // --- Prioritized Business Recommendations ---
  const recommendations = [];
  if (expiredItems.length > 0) {
    const expiredRisk = round2(
      expiredItems.reduce((s, p) => s + (p.value_at_risk_cost ?? 0), 0)
    );
    recommendations.push({
      priority: 'critical',
      area: 'expiry',
      title: `Remove ${expiredItems.length} expired product batch(es) from shelves immediately`,
      detail: isOwner
        ? `Estimated expired stock cost is ${currency}${expiredRisk.toFixed(2)}. Write off damaged stock and verify supplier return eligibility.`
        : `Flag ${expiredItems.length} expired item(s) for removal and log write-offs in Expiry Management.`,
      affected_skus: expiredItems.map((p) => p.product_code),
    });
  }

  if (outOfStockItems.length > 0) {
    recommendations.push({
      priority: 'critical',
      area: 'inventory',
      title: `Replenish ${outOfStockItems.length} out-of-stock item(s)`,
      detail: `Items at zero stock cause direct lost sales: ${outOfStockItems.slice(0, 5).map((p) => p.name).join(', ')}.`,
      affected_skus: outOfStockItems.map((p) => p.product_code),
    });
  }

  const urgentClearance = expiringSoonItems.filter((p) => p.days_left <= 5);
  if (urgentClearance.length > 0) {
    const riskVal = round2(urgentClearance.reduce((s, p) => s + (p.value_at_risk_cost ?? 0), 0));
    recommendations.push({
      priority: 'high',
      area: 'clearance',
      title: `Run flash clearance on ${urgentClearance.length} item(s) expiring within 5 days`,
      detail: isOwner
        ? `Up to ${currency}${riskVal.toFixed(2)} in stock cost can be recovered using 25%–40% markdowns before expiry.`
        : `Move ${urgentClearance.length} urgent near-expiry item(s) to front display for clearance.`,
      affected_skus: urgentClearance.map((p) => p.product_code),
    });
  }

  if (reorderPlan.length > 0) {
    const estCost = round2(reorderPlan.reduce((s, r) => s + (r.estimated_reorder_cost ?? 0), 0));
    recommendations.push({
      priority: reorderPlan.some((r) => r.urgency === 'critical') ? 'high' : 'medium',
      area: 'procurement',
      title: `Order replenishment for ${reorderPlan.length} fast-moving SKU(s)`,
      detail: isOwner
        ? `Covers ${forecastDays} days + ${safetyDays}-day safety buffer. Estimated purchase budget: ${currency}${estCost.toFixed(2)}.`
        : `Prepare restock list for ${reorderPlan.length} item(s) approaching stockout within ${forecastDays} days.`,
      affected_skus: reorderPlan.map((r) => r.product_code),
    });
  }

  if (slowMovers.length > 0) {
    recommendations.push({
      priority: 'low',
      area: 'merchandising',
      title: `Review ${slowMovers.length} slow-moving product(s)`,
      detail: isOwner
        ? `Reduce next order quantities or bundle slow movers with Class A staples to free working capital.`
        : `Check shelf placement and freshness for ${slowMovers.length} slow-moving item(s).`,
      affected_skus: slowMovers.slice(0, 5).map((s) => s.product_code),
    });
  }

  const expiredValueAtRisk = round2(expiredItems.reduce((s, i) => s + (i.value_at_risk_cost ?? 0), 0));
  const upcomingValueAtRisk = round2(expiringSoonItems.reduce((s, i) => s + (i.value_at_risk_cost ?? 0), 0));

  const result = {
    meta: {
      skill: 'zynqo-retail-intelligence',
      version: '1.0.0',
      role,
      as_of_date: asOf,
      expiry_window_days: expiryDays,
      forecast_coverage_days: forecastDays,
      safety_buffer_days: safetyDays,
      currency,
      sales_history_available: hasSalesHistory,
      observation_days: observationDays,
    },
    inventory_summary: {
      total_skus: products.length,
      total_units: round2(totalUnits),
      out_of_stock_count: outOfStockItems.length,
      low_stock_count: lowStockItems.length,
      expired_count: expiredItems.length,
      expiring_soon_count: expiringSoonItems.length,
      ...(isOwner
        ? {
            inventory_cost_value: round2(inventoryCostValue),
            inventory_retail_value: round2(inventoryRetailValue),
            potential_gross_margin_value: round2(inventoryRetailValue - inventoryCostValue),
          }
        : {}),
    },
    expiry_intelligence: {
      ...(isOwner
        ? {
            expired_value_at_risk_cost: expiredValueAtRisk,
            expiring_soon_value_at_risk_cost: upcomingValueAtRisk,
            total_value_at_risk_cost: round2(expiredValueAtRisk + upcomingValueAtRisk),
          }
        : {}),
      expired_items: expiredItems.slice(0, topN),
      expiring_soon_items: expiringSoonItems.slice(0, topN),
    },
    stock_alerts: {
      out_of_stock_items: outOfStockItems.slice(0, topN),
      low_stock_items: lowStockItems.slice(0, topN),
    },
    demand_forecast: {
      available: hasSalesHistory,
      note: hasSalesHistory
        ? `Based on trailing ${observationDays}-day average daily sales velocity from ${bills.length} bill(s).`
        : 'No bills file provided; demand velocity and reorder quantities are unavailable.',
      reorder_plan: reorderPlan.slice(0, topN),
      slow_movers: slowMovers.slice(0, topN),
    },
    recommendations,
  };

  if (isOwner) {
    result.sales_summary = {
      available: hasSalesHistory,
      total_bills: bills.length,
      total_revenue: round2(totalRevenue),
      total_cost: round2(totalCost),
      total_discount: round2(totalDiscount),
      gross_profit: totalProfit,
      profit_margin_pct: profitMarginPct,
      avg_bill_value: bills.length > 0 ? round2(totalRevenue / bills.length) : 0,
      payment_breakdown: paymentBreakdown,
      daily_trend: dailyTrend,
      top_products: topProducts,
    };
  } else {
    result.access_notice =
      'Employee mode active: purchase prices, inventory cost values, revenue totals, and profit margins are hidden.';
  }

  return result;
}
