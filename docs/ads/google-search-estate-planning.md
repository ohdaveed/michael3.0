# Google Search Ad Kit: Estate Planning

Draft Google Search Responsive Search Ads (RSAs), keyword lists, match types, negative keywords, and ad assets for **Michael Lehr, Attorney at Law** (`lehr-law.com`).

> **Pending attorney review:** Michael Lehr (CA State Bar #235888) must review and approve all ad copy before launch under California Rules of Professional Conduct (Rules 7.1 through 7.5) and Business and Professions Code §§ 6157 through 6159.2.

## Verified Source Facts

All copy is grounded in the site's single-source-of-truth files (`PRODUCT.md`, `public/js/pricing.js`, `public/js/consultation.js`, `public/js/reply-time.js`, `public/attorney-advertising.html`, and `.claude/skills/lehr-law-copy-qa/SKILL.md`):

- **Attorney & credentials:** Michael Lehr, Attorney at Law, State Bar of California #235888, Member in Good Standing, over 20 years practicing estate planning and probate law.
- **Service area:** Office at One Sansome Street, Suite 1400 A1063, San Francisco, CA 94104. Serves six Bay Area counties (San Francisco, Alameda, Contra Costa, Marin, San Mateo, Santa Clara).
- **Consultation offer:** Complimentary 45-minute initial consultation by phone, Zoom, or Microsoft Teams (remote only; request-based via `contact.html#message`, no instant self-booking; Michael replies within two business days).
- **Hours:** Tuesday through Sunday, 10 AM to 7 PM.
- **Starting flat fees:** Complete Living Trust Package from $2,950 (individual) / $3,950 (couple), including one recorded California deed transfer and unlimited draft revisions; standalone Will $795+, Financial Power of Attorney $395+, Advance Health Care Directive $250+, Trust Amendment $595+.
- **Compliance guardrails:** No client testimonials, ratings, guaranteed legal outcomes, remote online notarization claims, or unqualified timelines.

## Companion Import Files

- RSA copy CSV: [google-search-estate-planning-rsas.csv](./google-search-estate-planning-rsas.csv)
- Keyword & negative keyword CSV: [google-search-estate-planning-keywords.csv](./google-search-estate-planning-keywords.csv)

## Campaign Setup Recommendations

- **Campaign type:** Google Search only (disable Display Network expansion; test Search Partners off at launch).
- **Location targeting:** Target the six Bay Area counties (`San Francisco County`, `Alameda County`, `Contra Costa County`, `Marin County`, `San Mateo County`, `Santa Clara County`) using **Presence: People in or regularly in your targeted locations** (not "Presence or interest").
- **Match type strategy:** Start with **Exact** and **Phrase** match only (no Broad Match at launch) to avoid high-CPC leakage onto probate litigation, DIY templates, or out-of-state queries.
- **Conversion tracking:** Import the GA4 `generate_lead` event triggered on `https://www.lehr-law.com/thank-you.html?lead=jotform` as the primary conversion action.
- **Pinning:** Leave headlines unpinned during initial learning so Google can test combinations. If brand prominence is required, pin `Michael Lehr, Attorney at Law` to Position 2 or 3 rather than Position 1.

---

## Ad Group 1: Core Estate Planning

- **Final URL:** `https://www.lehr-law.com/estate-planning.html`
- **Display paths:** `Estate-Planning` (15) / `San-Francisco` (13)

### Headlines (30 char max)

| #   | Angle            | Headline                      | Chars |
| --- | ---------------- | ----------------------------- | ----- |
| 1   | Keyword / local  | SF Estate Planning Attorney   | 27    |
| 2   | Keyword / local  | Bay Area Estate Planning      | 24    |
| 3   | Keyword / local  | California Wills & Trusts     | 25    |
| 4   | Keyword / local  | San Francisco Estate Plans    | 26    |
| 5   | Attorney / brand | Michael Lehr, Attorney at Law | 29    |
| 6   | Direct attorney  | Work Directly With Michael    | 26    |
| 7   | Experience       | 20+ Years in Estate Planning  | 28    |
| 8   | Pricing          | Flat-Fee Estate Plans         | 21    |
| 9   | Pricing          | Trust Packages From $2,950    | 26    |
| 10  | Pricing          | Standalone Wills From $795    | 26    |
| 11  | Funding          | One Deed Transfer Included    | 26    |
| 12  | Convenience      | Phone or Video Consultations  | 28    |
| 13  | Timeline         | Typical Plan: 3 to 5 Weeks    | 26    |
| 14  | CTA              | Request a Free 45-Min Consult | 29    |
| 15  | CTA              | Request Your Consultation     | 25    |

### Descriptions (90 char max)

1. `Work directly with San Francisco attorney Michael Lehr. Flat-fee trusts from $2,950.` (84)
2. `Complete plans include trust, will, powers of attorney, and one recorded deed transfer.` (87)
3. `Serving San Francisco and Bay Area counties by phone, Zoom, or Teams. CA Bar #235888.` (85)
4. `Request a complimentary 45-minute consultation. Michael replies within two business days.` (89)

### Keywords

- **Exact:** `[estate planning attorney san francisco]`, `[estate planning lawyer san francisco]`, `[san francisco estate planning attorney]`, `[bay area estate planning attorney]`, `[estate planning attorney near me]`, `[california estate planning attorney]`, `[flat fee estate planning san francisco]`, `[estate plan lawyer san francisco]`
- **Phrase:** `"estate planning attorney san francisco"`, `"estate planning lawyer san francisco"`, `"estate planning attorney bay area"`, `"wills and trusts attorney san francisco"`, `"flat fee estate planning california"`
- **Ad-group cross-negatives (Phrase):** `"living trust"`, `"revocable trust"`, `"trust amendment"`, `"power of attorney"`, `"health care directive"`, `"virtual"`, `"remote"`, `"online"`, `"michael lehr"`, `"lehr law"`

---

## Ad Group 2: Living Trusts

- **Final URL:** `https://www.lehr-law.com/living-trusts.html`
- **Display paths:** `Living-Trusts` (13) / `Bay-Area` (8)

### Headlines (30 char max)

| #   | Angle           | Headline                       | Chars |
| --- | --------------- | ------------------------------ | ----- |
| 1   | Keyword / local | SF Living Trust Attorney       | 24    |
| 2   | Keyword / local | Bay Area Living Trusts         | 22    |
| 3   | Keyword / local | California Revocable Trusts    | 27    |
| 4   | Keyword / local | San Francisco Trust Lawyer     | 26    |
| 5   | Benefit         | Help Avoid California Probate  | 29    |
| 6   | Completeness    | Trust, Will & POA Included     | 26    |
| 7   | Differentiator  | Trust Drafting & Funding       | 24    |
| 8   | Funding         | Includes One Recorded Deed     | 26    |
| 9   | Direct attorney | Work Directly With Michael     | 26    |
| 10  | Experience      | 20+ Years CA Estate Practice   | 28    |
| 11  | Pricing         | Living Trusts From $2,950      | 25    |
| 12  | Pricing         | Couples Trusts From $3,950     | 26    |
| 13  | Pricing         | Flat Fees, Unlimited Revisions | 30    |
| 14  | CTA             | Request a Free 45-Min Consult  | 29    |
| 15  | CTA             | Start Your California Trust    | 27    |

### Descriptions (90 char max)

1. `A trust only works if it is funded. Package from $2,950 includes one recorded deed.` (83)
2. `Revocable living trust, pour-over will, and powers of attorney for Bay Area homeowners.` (87)
3. `Direct representation from Michael Lehr (CA Bar #235888), with over 20 years in practice.` (89)
4. `Start with a free 45-minute phone or video consult. Plans typically take 3 to 5 weeks.` (86)

### Keywords

- **Exact:** `[living trust attorney san francisco]`, `[living trust lawyer san francisco]`, `[revocable living trust attorney san francisco]`, `[california living trust attorney]`, `[bay area living trust attorney]`, `[living trust cost california]`, `[living trust flat fee california]`, `[trust attorney san francisco]`
- **Phrase:** `"living trust attorney san francisco"`, `"living trust lawyer san francisco"`, `"revocable living trust california"`, `"living trust attorney bay area"`, `"set up a living trust california"`
- **Ad-group cross-negatives (Phrase):** `"trust amendment"`, `"amend a trust"`, `"trust administration"`, `"trustee"`, `"virtual"`, `"remote"`, `"michael lehr"`, `"lehr law"`

---

## Ad Group 3: Wills, Directives & Amendments

- **Final URL:** `https://www.lehr-law.com/services.html#wills-powers-of-attorney`
- **Display paths:** `Wills-And-POA` (13) / `Flat-Fee` (8)

### Headlines (30 char max)

| #   | Angle            | Headline                       | Chars |
| --- | ---------------- | ------------------------------ | ----- |
| 1   | Keyword          | California Will Attorney       | 24    |
| 2   | Keyword          | SF Wills & Directives Lawyer   | 28    |
| 3   | Keyword          | Power of Attorney Lawyer SF    | 27    |
| 4   | Keyword          | Health Care Directive Lawyer   | 28    |
| 5   | Keyword          | California Trust Amendments    | 27    |
| 6   | Pricing          | Standalone Wills From $795     | 26    |
| 7   | Pricing          | Power of Attorney From $395    | 27    |
| 8   | Pricing          | Health Directives From $250    | 27    |
| 9   | Pricing          | Trust Amendments From $595     | 26    |
| 10  | Pricing          | Clear Written Flat Fees        | 23    |
| 11  | Attorney / brand | Michael Lehr, Attorney at Law  | 29    |
| 12  | Direct attorney  | Work Directly With Michael     | 26    |
| 13  | Experience       | 20+ Years CA Estate Practice   | 28    |
| 14  | CTA              | Request a Free 45-Min Consult  | 29    |
| 15  | CTA              | Ask About Standalone Documents | 30    |

### Descriptions (90 char max)

1. `Need a will, power of attorney, or health directive? Flat-fee documents start at $250.` (86)
2. `Work directly with San Francisco attorney Michael Lehr. Wills from $795, POAs from $395.` (88)
3. `Update an older California trust from $595 or plan for incapacity with clear flat fees.` (87)
4. `Start with a complimentary 45-minute phone or video consult. Replies in 2 business days.` (88)

### Keywords

- **Exact:** `[will attorney san francisco]`, `[will lawyer san francisco]`, `[power of attorney lawyer san francisco]`, `[advance health care directive lawyer california]`, `[california trust amendment attorney]`, `[update living trust california]`, `[amend living trust san francisco]`
- **Phrase:** `"will attorney san francisco"`, `"power of attorney lawyer"`, `"advance health care directive attorney"`, `"trust amendment attorney california"`, `"update a living trust california"`
- **Ad-group cross-negatives (Phrase):** `"living will template"`, `"free will"`, `"contest"`, `"probate"`, `"michael lehr"`, `"lehr law"`

---

## Ad Group 4: Bay Area Remote Estate Planning

- **Final URL:** `https://www.lehr-law.com/bay-area-virtual.html`
- **Display paths:** `Bay-Area` (8) / `Remote-Planning` (15)

### Headlines (30 char max)

| #   | Angle            | Headline                      | Chars |
| --- | ---------------- | ----------------------------- | ----- |
| 1   | Keyword / remote | Virtual Bay Area Estate Plans | 29    |
| 2   | Keyword / remote | Remote CA Estate Attorney     | 25    |
| 3   | Keyword          | Bay Area Estate Planning      | 24    |
| 4   | Keyword / remote | Phone & Video Estate Lawyer   | 27    |
| 5   | Geography        | Serving 6 Bay Area Counties   | 27    |
| 6   | Geography        | East Bay, Marin & Peninsula   | 27    |
| 7   | Geography        | San Francisco to San Jose     | 25    |
| 8   | Convenience      | No Downtown Commute Needed    | 26    |
| 9   | Convenience      | Evening & Weekend Hours       | 23    |
| 10  | Convenience      | Meet by Phone, Zoom, or Teams | 29    |
| 11  | Direct attorney  | Work Directly With Michael    | 26    |
| 12  | Pricing          | Living Trusts From $2,950     | 25    |
| 13  | Funding          | Deeds Recorded in 6 Counties  | 28    |
| 14  | CTA              | Request a Free 45-Min Consult | 29    |
| 15  | CTA              | Start Your Plan From Home     | 25    |

### Descriptions (90 char max)

1. `Plan your California trust by phone, Zoom, or Teams across six Bay Area counties.` (81)
2. `No San Francisco commute needed. Consults, design, and draft reviews happen remotely.` (85)
3. `Michael Lehr (CA Bar #235888) offers Tue-Sun hours, 10 AM to 7 PM. Trusts from $2,950.` (86)
4. `Trust packages include one recorded deed transfer. Request a free 45-minute consult.` (84)

> **Legal accuracy note:** Copy scopes remote work to planning, consults, design, and draft reviews. Formal wet-ink signing and California notarization follow state execution rules.

### Keywords

- **Exact (30):**
  - Core remote: `[virtual estate planning attorney california]`, `[remote estate planning attorney bay area]`
  - East Bay (Alameda & Contra Costa): `[estate planning attorney oakland]`, `[living trust attorney oakland]`, `[estate planning attorney berkeley]`, `[living trust attorney berkeley]`, `[estate planning attorney walnut creek]`, `[living trust attorney walnut creek]`, `[estate planning attorney fremont]`, `[living trust attorney fremont]`
  - North Bay (Marin): `[estate planning attorney marin]`, `[living trust attorney marin]`, `[estate planning attorney san rafael]`, `[living trust attorney san rafael]`, `[estate planning attorney mill valley]`, `[living trust attorney mill valley]`
  - Peninsula & South Bay (San Mateo & Santa Clara): `[estate planning attorney san mateo]`, `[living trust attorney san mateo]`, `[estate planning attorney burlingame]`, `[living trust attorney burlingame]`, `[estate planning attorney redwood city]`, `[living trust attorney redwood city]`, `[estate planning attorney menlo park]`, `[living trust attorney menlo park]`, `[estate planning attorney palo alto]`, `[estate planning attorney mountain view]`, `[living trust attorney mountain view]`, `[estate planning attorney sunnyvale]`, `[living trust attorney sunnyvale]`, `[living trust attorney san jose]`
- **Phrase (5):** `"virtual estate planning attorney"`, `"remote estate planning lawyer"`, `"estate planning attorney east bay"`, `"estate planning attorney peninsula"`, `"living trust attorney bay area"`
- **Ad-group cross-negatives (Phrase):** `"san francisco"` (keeps San Francisco-specific queries routing to Ad Groups 1 and 2), `"michael lehr"`, `"lehr law"`

---

## Ad Group 5: Branded

> **Structure note:** Place this ad group in a separate Branded Search campaign with its own small daily cap so low-cost brand clicks do not mask non-brand cost per lead.

- **Final URL:** `https://www.lehr-law.com/`
- **Display paths:** `Michael-Lehr` (12) / `San-Francisco` (13)

### Headlines (30 char max)

| #   | Angle           | Headline                      | Chars |
| --- | --------------- | ----------------------------- | ----- |
| 1   | Brand           | Michael Lehr, Attorney at Law | 29    |
| 2   | Brand           | Lehr Law San Francisco        | 22    |
| 3   | Brand           | Michael Lehr Estate Planning  | 28    |
| 4   | Official site   | Official Site: lehr-law.com   | 27    |
| 5   | Credentials     | CA State Bar #235888          | 20    |
| 6   | Direct attorney | Work Directly With Michael    | 26    |
| 7   | Experience      | 20+ Years CA Estate Practice  | 28    |
| 8   | Pricing         | Living Trusts From $2,950     | 25    |
| 9   | Pricing         | Couples Trusts From $3,950    | 26    |
| 10  | Pricing         | Standalone Wills From $795    | 26    |
| 11  | Funding         | One Deed Transfer Included    | 26    |
| 12  | Location        | One Sansome St, San Francisco | 29    |
| 13  | Hours           | Tue-Sun, 10 AM to 7 PM        | 22    |
| 14  | CTA             | Request a Free 45-Min Consult | 29    |
| 15  | CTA             | Contact Michael Lehr Today    | 26    |

### Descriptions (90 char max)

1. `Official site of Michael Lehr, Attorney at Law (CA Bar #235888) in San Francisco.` (81)
2. `Flat-fee California estate planning: living trusts from $2,950 with one recorded deed.` (86)
3. `Work directly with Michael by phone, Zoom, or Teams across six Bay Area counties.` (81)
4. `Request a complimentary 45-minute consultation. Michael replies within two business days.` (89)

### Keywords

- **Exact (6):** `[michael lehr]`, `[michael lehr attorney]`, `[michael lehr lawyer]`, `[michael lehr estate planning]`, `[lehr law]`, `[lehr law san francisco]`
- **Phrase (3):** `"michael lehr attorney"`, `"michael lehr estate planning"`, `"lehr law"`

---

## Shared Ad Assets

### Sitelinks (25 char title / 35 char description lines)

| Sitelink                     | Line 1                                   | Line 2                                   | Final URL                                        |
| ---------------------------- | ---------------------------------------- | ---------------------------------------- | ------------------------------------------------ |
| Living Trusts (13)           | Revocable trusts from $2,950 (28)        | Includes one recorded deed transfer (35) | `https://www.lehr-law.com/living-trusts.html`    |
| Flat-Fee Pricing (16)        | Clear starting fees for every plan (34)  | Trusts, wills, POAs, and directives (35) | `https://www.lehr-law.com/#pricing`              |
| How the Process Works (21)   | From consult to signed, funded plan (35) | Most plans take 3 to 5 weeks (28)        | `https://www.lehr-law.com/process.html`          |
| Bay Area Remote Service (23) | Meet by phone, Zoom, or Teams (29)       | Serving six Bay Area counties (29)       | `https://www.lehr-law.com/bay-area-virtual.html` |

Optional compliance sitelink (confirm with Michael): `Attorney Advertising` (20) -> `https://www.lehr-law.com/attorney-advertising.html`

### Callouts (25 char max)

- `Free 45-Min Consult` (19)
- `Direct With Michael Lehr` (24)
- `CA State Bar #235888` (20)
- `Recorded Deed Included` (22)
- `Unlimited Draft Revisions` (25)
- `Phone, Zoom, or Teams` (21)

---

## Campaign-Level Negative Keywords

- **DIY, free & templates:** `free`, `template`, `templates`, `diy`, `pdf`, `form`, `forms`, `sample`, `printable`, `software`, `legalzoom`, `trust and will`, `nolo`, `rocket lawyer`, `suze orman`
- **Out-of-scope legal matters:** `probate litigation`, `contest`, `contesting`, `dispute`, `lawsuit`, `sue`, `elder abuse`, `conservatorship`, `guardianship court`, `medi-cal`, `medicaid`, `bankruptcy`, `divorce`, `family law`, `criminal`, `immigration`, `personal injury`, `real estate agent`
- **Jobs, study & pro bono:** `jobs`, `job`, `career`, `salary`, `paralegal`, `internship`, `law school`, `bar exam`, `course`, `certification`, `pro bono`, `legal aid`, `free lawyer`, `low income`, `public defender`
- **Out-of-area locations:** `los angeles`, `san diego`, `sacramento`, `orange county`, `texas`, `florida`, `new york`, `illinois`, `arizona`, `nevada`, `washington`, `oregon`

---

## Budget & Bidding Starter Guide

### Campaign Split

Run two campaigns instead of one:

1. **Non-Brand Estate Planning** (Ad Groups 1 through 4): holds ~95% of spend so conversion rate and cost per lead reflect true cold-search demand.
2. **Branded Search** (Ad Group 5): holds ~5% of spend with its own low daily cap so cheap brand clicks never inflate non-brand metrics. Non-brand ad groups carry `"michael lehr"` and `"lehr law"` as phrase negatives to route brand queries here.

### Initial Budget Allocation (Indicative Split)

| Ad Group                        | Target Share | Role                                                    |
| ------------------------------- | ------------ | ------------------------------------------------------- |
| Core Estate Planning            | 35%          | Primary high-intent San Francisco and California demand |
| Living Trusts                   | 35%          | Highest-value package ($2,950 / $3,950)                 |
| Bay Area Remote Estate Planning | 15%          | East Bay, Marin, Peninsula, and South Bay cities        |
| Wills, Directives & Amendments  | 10%          | Lower-ticket entry points ($250 to $795+)               |
| Branded (separate campaign)     | 5%           | Brand name protection                                   |

### Bidding Progression

1. **Launch phase (first 2 to 4 weeks, until 25 to 30 verified `generate_lead` conversions):** Use **Maximize Clicks** with a manual **Maximum CPC bid limit** set from Google Keyword Planner's top-of-page low/median estimates for San Francisco estate planning. This caps per-click volatility before automated conversion bidding has enough signal.
2. **Optimization phase (once `generate_lead` fires consistently):** Switch the Non-Brand campaign to **Maximize Conversions** (no Target CPA at first). Add a Target CPA only after 30+ conversions in a 30-day window.
3. **Branded campaign bidding:** Use **Manual CPC** or **Target Impression Share** (Absolute top of page, low max CPC cap) so brand clicks stay inexpensive.

### Early-Launch Review Cadence

- **Week 1 (twice weekly):** Audit the Search Terms report and add negative keywords for any DIY, probate-litigation, or out-of-state leakage.
- **Weekly thereafter:** Check search terms, ad group spend share, and `generate_lead` conversion attribution.
- **Creative iteration:** Wait for at least 1,000 impressions per ad before replacing low-rated RSA headlines or descriptions.
