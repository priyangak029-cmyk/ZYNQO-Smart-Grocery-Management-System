import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

import { loadBills, loadProducts, parseCsv, writeSafeOutput } from '../scripts/lib/data_loader.mjs';
import { analyzeStore, validateStoreData } from '../scripts/lib/analytics.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SKILL_ROOT = path.resolve(__dirname, '..');

const SAMPLE_PRODUCTS_JSON = path.join(SKILL_ROOT, 'examples', 'sample-products.json');
const SAMPLE_PRODUCTS_CSV = path.join(SKILL_ROOT, 'examples', 'sample-products.csv');
const SAMPLE_BILLS_JSON = path.join(SKILL_ROOT, 'examples', 'sample-bills.json');

let passed = 0;
let failed = 0;

function runTest(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL: ${name}`);
    console.error(`  ${err instanceof Error ? err.stack || err.message : String(err)}`);
  }
}

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'zynqo-skill-test-'));
}

// 1. JSON & CSV product loading parity
runTest('Loads JSON and CSV sample products with identical records', () => {
  const fromJson = loadProducts(SAMPLE_PRODUCTS_JSON);
  const fromCsv = loadProducts(SAMPLE_PRODUCTS_CSV);
  assert.equal(fromJson.length, 14);
  assert.equal(fromCsv.length, 14);
  assert.deepEqual(fromCsv, fromJson);
});

// 2. Schema validation catches bad inputs
runTest('Validation flags duplicate SKU, invalid date, negative price, and negative qty', () => {
  const badProducts = [
    { product_code: 'DUP-1', name: 'Item A', purchase_price: 10, selling_price: 15, quantity: 5, expiry_date: '2027-01-01' },
    { product_code: 'DUP-1', name: 'Item B', purchase_price: -5, selling_price: 10, quantity: -2, expiry_date: '2026-02-30' },
  ];
  const res = validateStoreData(badProducts, []);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.includes('Duplicate product_code')));
  assert.ok(res.errors.some((e) => e.includes('invalid purchase_price')));
  assert.ok(res.errors.some((e) => e.includes('invalid quantity')));
  assert.ok(res.errors.some((e) => e.includes('invalid expiry_date')));
});

// 3. RFC-4180 CSV parser handles quotes and commas
runTest('parseCsv parses quoted fields and BOM safely', () => {
  const rows = parseCsv('\uFEFFproduct_code,name,notes\r\n"A1","Rice, ""Premium""","5kg bag"');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].product_code, 'A1');
  assert.equal(rows[0].name, 'Rice, "Premium"');
});

// 4. PII scrubbing on JSON and CSV bills
runTest('loadBills automatically scrubs phone/email/address fields', () => {
  const tmp = makeTempDir();
  try {
    const billsPath = path.join(tmp, 'pii-bills.json');
    fs.writeFileSync(
      billsPath,
      JSON.stringify([
        {
          bill_number: 'INV-PII-1',
          customer_phone: '000-000-0000',
          customer_email: 'example@invalid.test',
          customer_address: 'Sample Street',
          created_at: '2026-12-30',
          items: [{ product_code: 'PRD-RICE-01', quantity: 1, unit_price: 320 }],
        },
      ]),
      'utf8'
    );
    const { bills, redactedFields } = loadBills(billsPath);
    assert.equal(redactedFields, 3);
    assert.equal('customer_phone' in bills[0], false);
    assert.equal('customer_email' in bills[0], false);
    assert.equal('customer_address' in bills[0], false);

    const serialized = JSON.stringify(bills);
    assert.equal(serialized.includes('000-000-0000'), false);
    assert.equal(serialized.includes('example@invalid.test'), false);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// 5. Flat CSV bills grouping by bill_number
runTest('loadBills groups flat CSV line items by bill_number', () => {
  const tmp = makeTempDir();
  try {
    const csvPath = path.join(tmp, 'bills.csv');
    fs.writeFileSync(
      csvPath,
      [
        'bill_number,created_at,payment_method,discount,tax_amount,customer_phone,product_code,product_name,quantity,unit_price,purchase_price',
        'B1,2026-12-28,UPI,10,0,000-000-0001,PRD-RICE-01,Rice,2,320,260',
        'B1,2026-12-28,UPI,10,0,000-000-0001,PRD-SUGAR-01,Sugar,1,48,40',
      ].join('\n'),
      'utf8'
    );
    const { bills, redactedFields } = loadBills(csvPath);
    assert.equal(bills.length, 1);
    assert.equal(bills[0].items.length, 2);
    assert.equal(bills[0].subtotal, 688);
    assert.equal(bills[0].total_amount, 678);
    assert.equal(redactedFields, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// 6. Expiry risk and tiered clearance discounts
runTest('analyzeStore computes expiry tiers and clearance prices accurately', () => {
  const products = loadProducts(SAMPLE_PRODUCTS_JSON);
  const { bills } = loadBills(SAMPLE_BILLS_JSON);
  const result = analyzeStore(products, bills, {
    asOf: '2026-12-31',
    expiryDays: 15,
    forecastDays: 14,
    safetyDays: 3,
    role: 'owner',
  });

  assert.equal(result.inventory_summary.expired_count, 1);
  assert.equal(result.expiry_intelligence.expired_items[0].product_code, 'PRD-MILK-01');
  assert.equal(result.expiry_intelligence.expired_items[0].value_at_risk_cost, 156);

  const bySku = new Map(result.expiry_intelligence.expiring_soon_items.map((x) => [x.product_code, x]));
  assert.equal(bySku.get('PRD-BREAD-01').recommended_discount_pct, 40); // 1 day left
  assert.equal(bySku.get('PRD-BREAD-01').suggested_clearance_price, 27);
  assert.equal(bySku.get('PRD-CURD-01').recommended_discount_pct, 40); // 2 days left
  assert.equal(bySku.get('PRD-PANEER-01').recommended_discount_pct, 25); // 4 days left
  assert.equal(bySku.get('PRD-JUICE-01').recommended_discount_pct, 15); // 8 days left
  assert.equal(bySku.get('PRD-BISCUIT-01').recommended_discount_pct, 10); // 13 days left
  assert.equal(result.inventory_summary.expiring_soon_count, 5);
});

// 7. Demand forecast, reorder math, and slow movers
runTest('analyzeStore computes velocity, reorder quantities, and slow movers', () => {
  const products = loadProducts(SAMPLE_PRODUCTS_JSON);
  const { bills } = loadBills(SAMPLE_BILLS_JSON);
  const result = analyzeStore(products, bills, {
    asOf: '2026-12-31',
    forecastDays: 14,
    safetyDays: 3,
    role: 'owner',
  });

  assert.equal(result.meta.observation_days, 14);
  const eggPlan = result.demand_forecast.reorder_plan.find((r) => r.product_code === 'PRD-EGG-01');
  assert.ok(eggPlan, 'Out-of-stock fast mover PRD-EGG-01 must be in reorder plan');
  assert.equal(eggPlan.stock_runway_days, 0);
  assert.equal(eggPlan.urgency, 'critical');
  // Eggs sold: 4+5+4+5+6+4 = 28 over 14d => 2/day => ceil(2 * (14+3)) - 0 = 34
  assert.equal(eggPlan.recommended_reorder_qty, 34);

  const slowCodes = result.demand_forecast.slow_movers.map((s) => s.product_code);
  assert.ok(slowCodes.includes('PRD-JAM-01'));
  assert.ok(slowCodes.includes('PRD-PICKLE-01'));
});

// 8. RBAC: Employee mode strictly hides confidential financials
runTest('Employee role strips all purchase prices, cost values, revenue, and profit', () => {
  const products = loadProducts(SAMPLE_PRODUCTS_JSON);
  const { bills } = loadBills(SAMPLE_BILLS_JSON);
  const emp = analyzeStore(products, bills, { asOf: '2026-12-31', role: 'employee' });
  const json = JSON.stringify(emp);

  const forbiddenKeys = [
    'purchase_price',
    'inventory_cost_value',
    'inventory_retail_value',
    'potential_gross_margin_value',
    'value_at_risk_cost',
    'expired_value_at_risk_cost',
    'expiring_soon_value_at_risk_cost',
    'total_value_at_risk_cost',
    'estimated_reorder_cost',
    'capital_tied_up_cost',
    'sales_summary',
    'gross_profit',
    'total_revenue',
    'profit_margin_pct',
  ];
  for (const key of forbiddenKeys) {
    assert.equal(json.includes(`"${key}"`), false, `Employee output leaked key: ${key}`);
  }
  assert.ok(emp.access_notice.includes('Employee mode active'));
});

// 9. Graceful fallback without bills file
runTest('analyzeStore handles missing bills gracefully', () => {
  const products = loadProducts(SAMPLE_PRODUCTS_JSON);
  const result = analyzeStore(products, [], { asOf: '2026-12-31', role: 'owner' });
  assert.equal(result.demand_forecast.available, false);
  assert.equal(result.sales_summary.available, false);
  assert.equal(result.inventory_summary.total_skus, 14);
  assert.equal(result.expiry_intelligence.expired_items.length, 1);
});

// 10. Path traversal protection in writeSafeOutput
runTest('writeSafeOutput rejects parent-directory path traversal', () => {
  assert.throws(() => writeSafeOutput('../outside-test.txt', 'blocked'), /inside the current working directory/);
  assert.throws(() => writeSafeOutput('bad\0name.txt', 'blocked'), /Invalid output file path/);
});

// 11. CLI end-to-end checks (validate, analyze, English & Tamil reports)
runTest('CLI scripts execute cleanly for validate, analyze, EN report, and TA report', () => {
  const v = spawnSync(
    process.execPath,
    ['scripts/validate_data.mjs', '--products', 'examples/sample-products.json', '--bills', 'examples/sample-bills.json'],
    { cwd: SKILL_ROOT, encoding: 'utf8' }
  );
  assert.equal(v.status, 0, v.stderr);
  assert.equal(JSON.parse(v.stdout).valid, true);

  const a = spawnSync(
    process.execPath,
    ['scripts/analyze_store.mjs', '--products', 'examples/sample-products.json', '--bills', 'examples/sample-bills.json', '--as-of', '2026-12-31', '--role', 'employee'],
    { cwd: SKILL_ROOT, encoding: 'utf8' }
  );
  assert.equal(a.status, 0, a.stderr);
  assert.equal(JSON.parse(a.stdout).meta.role, 'employee');

  const aDefault = spawnSync(
    process.execPath,
    ['scripts/analyze_store.mjs', '--products', 'examples/sample-products.json', '--bills', 'examples/sample-bills.json', '--as-of', '2026-12-31'],
    { cwd: SKILL_ROOT, encoding: 'utf8' }
  );
  assert.equal(aDefault.status, 0, aDefault.stderr);
  const aDefaultParsed = JSON.parse(aDefault.stdout);
  assert.equal(aDefaultParsed.meta.safety_buffer_days, 3);
  assert.ok(aDefaultParsed.demand_forecast.reorder_plan.length > 0, 'Default CLI run must compute reorder_plan');

  const rEn = spawnSync(
    process.execPath,
    ['scripts/generate_report.mjs', '--products', 'examples/sample-products.json', '--bills', 'examples/sample-bills.json', '--as-of', '2026-12-31', '--lang', 'en'],
    { cwd: SKILL_ROOT, encoding: 'utf8' }
  );
  assert.equal(rEn.status, 0, rEn.stderr);
  assert.ok(rEn.stdout.includes('Retail Intelligence Report'));

  const rTa = spawnSync(
    process.execPath,
    ['scripts/generate_report.mjs', '--products', 'examples/sample-products.json', '--bills', 'examples/sample-bills.json', '--as-of', '2026-12-31', '--lang', 'ta'],
    { cwd: SKILL_ROOT, encoding: 'utf8' }
  );
  assert.equal(rTa.status, 0, rTa.stderr);
  assert.ok(rTa.stdout.includes('வணிக நுண்ணறிவு அறிக்கை'));
  assert.ok(rTa.stdout.includes('அவசரம்'));
});

console.log(`\nTest Summary: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
