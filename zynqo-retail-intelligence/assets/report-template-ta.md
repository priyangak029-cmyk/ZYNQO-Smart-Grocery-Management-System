# {{STORE_NAME}} — வணிக நுண்ணறிவு அறிக்கை

**தேதி:** {{AS_OF_DATE}} | **பங்கு:** {{ROLE_LABEL_TA}} | **காலாவதி சாளரம்:** {{EXPIRY_WINDOW_DAYS}} நாட்கள்

## 1. சுருக்கமான மேலோட்டம்

- **மொத்த பொருள் வகைகள் (SKUs):** {{TOTAL_SKUS}} ({{TOTAL_UNITS}} அலகுகள்)
- **காலாவதியான பொருட்கள்:** {{EXPIRED_COUNT}}
- **விரைவில் காலாவதியாகும் பொருட்கள் ({{EXPIRY_WINDOW_DAYS}} நாட்கள்):** {{EXPIRING_SOON_COUNT}}
- **குறைந்த / காலியான சரக்கு:** {{LOW_STOCK_COUNT}} குறைவு / {{OUT_OF_STOCK_COUNT}} காலி
- **மொத்த விற்பனை ({{OBSERVATION_DAYS}} நாட்கள்):** {{TOTAL_REVENUE}} ({{TOTAL_BILLS}} பில்கள்) *(உரிமையாளர் மட்டுமே)*
- **மொத்த லாபம்:** {{GROSS_PROFIT}} ({{PROFIT_MARGIN_PCT}}% விகிதம்) *(உரிமையாளர் மட்டுமே)*

## 2. முக்கிய செயல் திட்டம்

- **[முன்னுரிமை]** {{ACTION_TITLE_TA}} — {{ACTION_DETAIL_TA}}

## 3. காலாவதி & தள்ளுபடி திட்டம்

### உடனே அகற்ற வேண்டியவை (காலாவதி)
- **{{PRODUCT_NAME}}** ({{SKU}}) — {{QTY}} {{UNIT}} · காலாவதி: {{EXPIRY_DATE}}

### விரைவில் காலாவதி (பரிந்துரைக்கப்பட்ட தள்ளுபடி)
- **{{PRODUCT_NAME}}** ({{SKU}}) — {{DAYS_LEFT}} நாட்கள் மீதி · **{{DISCOUNT_PCT}}% தள்ளுபடி** → {{CLEARANCE_PRICE}}

## 4. மறுஆர்டர் (Reorder) பரிந்துரைகள்

- **{{PRODUCT_NAME}}** ({{SKU}}): கையிருப்பு {{QTY}} {{UNIT}} · மீதி {{RUNWAY_DAYS}} நாட்கள் · பரிந்துரைக்கப்படும் ஆர்டர்: **{{REORDER_QTY}} {{UNIT}}**

---
*ZYNQO Retail Intelligence Agent Skill மூலம் ஆஃப்லைனில் உருவாக்கப்பட்டது. வாடிக்கையாளர் தனிப்பட்ட தகவல்கள் சேர்க்கப்படவில்லை.*
