# Security, Privacy & Marketplace Compliance

The ZYNQO Retail Intelligence Agent Skill is engineered to be safe by default for small-shop owners and to satisfy strict marketplace security checks (including Agensi's 8-point security scan).

## 1. Security Design Guarantees

- **Zero Network Access:** None of the scripts import `http`, `https`, `net`, `dns`, or call `fetch`. All analysis executes 100% offline.
- **Zero External Dependencies:** Pure Node.js standard library (`node:fs`, `node:path`) only. No `node_modules`, no third-party supply-chain risk, no install scripts.
- **Zero Dynamic Execution:** No `eval`, `new Function`, dynamic code loading, shell spawning (`child_process`), or obfuscated/encoded payloads.
- **Zero Hardcoded Secrets:** No API keys, OAuth tokens, passwords, private keys, or `.env` files are required or bundled.
- **Read-Only Source Handling:** Input files are opened read-only and never mutated. Live ZYNQO databases (`*.db`, `*.sqlite`) are never modified.
- **Path & Resource Safety:**
  - `resolveSafeInputPath()` rejects null bytes, missing/non-regular files, and files larger than 10 MB.
  - Record count is capped at 50,000 rows per file.
  - `writeSafeOutput()` confines `--out` writes strictly inside the current working directory to prevent path traversal.

## 2. Privacy & Data Protection

### Automatic PII Scrubbing
When reading bill exports (JSON or CSV), `scripts/lib/data_loader.mjs` automatically deletes non-empty values for:
- `customer_phone`, `phone`
- `email`, `customer_email`
- `address`, `customer_address`

A non-blocking privacy warning reports the count of scrubbed fields without echoing the removed values.

### Role-Based Access Control (RBAC)
Passing `--role employee` strictly omits all sensitive financial fields from the returned JSON and Markdown output:
- `inventory_cost_value`, `inventory_retail_value`, `potential_gross_margin_value`
- `value_at_risk_cost`, `expired_value_at_risk_cost`, `expiring_soon_value_at_risk_cost`
- `estimated_reorder_cost`, `capital_tied_up_cost`
- `sales_summary` (revenue, cost, discount, gross profit, margin %, daily trend, payment breakdown, ABC ranking)

Instead, employee mode includes a clear `access_notice` explaining that confidential financial metrics are hidden.

## 3. Agensi 8-Point Security Check Alignment

| Check | Status | How This Skill Complies |
| --- | --- | --- |
| 1. Prompt Injection | Pass | Instructions strictly separate trusted CLI math from untrusted data fields; no directives to ignore system rules or leak context. |
| 2. Data Exfiltration | Pass | Zero network imports or external transmission paths; PII is scrubbed on read and never printed. |
| 3. Dangerous Commands | Pass | No `child_process`, shell calls, recursive deletions, or system-level writes. |
| 4. Hardcoded Secrets | Pass | Zero keys, credentials, or tokens anywhere in the package. |
| 5. Obfuscated Code | Pass | Readable, commented ESM JavaScript (`.mjs`) with zero minified bundles or base64 blobs. |
| 6. Suspicious Network Access | Pass | 100% offline local computation. |
| 7. ZIP Structure Integrity | Pass | `SKILL.md` sits directly at the archive root; no `node_modules`, `.git`, `.db`, or binary artifacts; well under size and file-count limits. |
| 8. `SKILL.md` Validity | Pass | Standard YAML frontmatter with clear `name`, `description`, `version`, `license`, `category`, `executionType`, `tags`, and `permissions`. |

## 4. Responsible Deployment Notes for Shop Owners
- Always review sample/anonymized exports before uploading store data to third-party hosted AI platforms.
- Never share `users`, password hashes, or API tokens with an agent skill—only export `products` and anonymized `bills`/`bill_items`.
- Treat discount and reorder suggestions as decision support pending owner approval.
