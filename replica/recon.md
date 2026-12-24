# Recon map — Parcy AI → MainADU (Arizona)

Built with the Replica pack (`replica-recon`). This rebuilds **behaviour and flow**,
clean-room. No Parcy code, assets, copy, plans or branding are taken.

Date: 2026-12-24 · Author: Hermes (Hermes Agent)

## Step 1 — Scope

| | |
|---|---|
| Original app | **Parcy AI — California ADU Feasibility** (`apps.apple.com/app/id6819223679`) |
| Developer | Kasra Erfanian · Business · 64.6 MB · iPhone + iPad · EN · 4+ · free + in-app purchase · v1.2.4 (Dec 10) |
| Platforms | iOS/iPadOS. No Android, no web app found. |
| Slice to clone | **The core loop only:** type an address → does an ADU fit → what it costs → what it rents for → a plan you can place. Not the credit store, not the course. |
| Who it is for | Rich / Main Build & Design — Arizona infill, casitas and lot splits. |

**Change of geography is the whole point.** Parcy is California-only (state ADU law,
California rents, California plan library). Arizona is a different rule set, a different
rent market and a different split mechanism, so this is a behaviour clone, not a port.

## Step 2 — Sources

| source | what it gave | confidence |
|---|---|---|
| App Store listing (`id6819223679`) | pitch, category, size, version, IAP, privacy disclosure, "ready-made floor plans you can place right on your lot" | high — read directly |
| `parcyai.com/privacy` link on the listing | data collected: purchases, contact, user content, identifiers, usage | medium — link only, not fetched |
| "What's New" v1.2.4 | Starter and Pro plans, California ADU Playbook, branded property reports, **buy credits in the app** | high — quoted from the listing |
| The running app | never installed or logged into — no Parcy account, no screenshots taken | **not used** |
| Rich's own playbook (`Tucson ADU Playbook`, `adu-development`, `pace-lot-scout`) | the Arizona rules, cost bands and rent gates that replace Parcy's California content | high |

Honest limit: every Parcy screen below is **inferred from the public listing**, not observed.
The Arizona side is grounded in Rich's own verified data. Where the two differ, this map says so.

## Step 3 — Screen inventory

`ID | screen | how you get there | purpose | key components | states`

| ID | screen | how you get there | purpose | key components | states |
|---|---|---|---|---|---|
| S01 | Address entry / landing | app open | get one input: the address | address field, search button, sample addresses, plan/credit banner | empty, typing, not-found |
| S02 | Feasibility verdict | after S01 | the answer in one number | big verdict number, fit/no-fit badge, "your ADU can be X sf" | fits, tight, blocked, unknown |
| S03 | Parcel / property facts | from S02 | what the record says | lot size, zone, address, map view | loading, filled, no-record |
| S04 | Cost estimate | from S02 | what it may cost | cost range, $/sf, line items | estimate-only |
| S05 | Rent estimate | from S02 | what it may rent for | monthly rent, comps | estimate-only |
| S06 | Plan library ("Parcy plans") | tab or CTA | ready-made floor plans to place on the lot | plan cards, Starter/Pro badges, plan detail | locked (needs credits), owned |
| S07 | Plan placement on lot | from S06 | drag a plan onto the lot | lot outline, plan outline, drag/rotate | fits, collision |
| S08 | Playbook / guide content | tab | the education layer | article list, article view | free, paywalled |
| S09 | Branded property report | from S02 | the shareable output | report preview, branding field, share/export | generate, exported |
| S10 | Credits / purchase | from S06 or S08 | monetisation | credit packs, price, purchase button | needs sign-in, purchased |
| S11 | Account / settings | tab | identity and branding | sign-in, business name, logo | signed out, signed in |

## Step 4 — User flows

```
F01 Get a yes/no on a lot                       (the paid loop)
    S01 address -> S02 verdict -> S03 facts -> S04 cost -> S05 rent
    edge: address not found · lot outside the covered state · no parcel record
          · flood zone blocks it · house size unknown (Parcy-Canada: asks; Arizona: asks)

F02 Place a plan on the lot
    S02 -> S06 pick a plan -> S07 place -> back to S02
    edge: plan does not fit the buildable pad · needs credits first

F03 Produce a report to send to a client
    S02 -> S09 report -> add branding -> share/export
    edge: nothing to report from · missing local facts

F04 Buy credits
    S06/S08 -> S10 pack -> purchase -> S06 unlocked
    edge: sign-in required · purchase fails
```

Happy path for F01: **five taps**, one typed address. That is the number to beat.

## Step 5 — Components

AddressField · SearchButton · SampleChip · VerdictNumber · StatusBadge (fit/tight/blocked)
· FactTable (K/V rows) · MoneyCard · RentCard · RuleNoteList · BlockerList · PlanCard
(locked/owned) · LotCanvas (parcel outline + placed plan) · ReportPreview · CreditPackPicker
· SignInSheet · TabBar. States for each: default, loading, empty, error, locked.

## Step 6 — Inferred data model

```
Parcel        id (APN), address, lat, lon, lot_sf, lot_acres, zone, jurisdiction,
              owner_name, legal_desc, flood_zone
              evidence: S03 facts table; Arizona side verified against Pima County GIS
              confidence: high (Arizona), medium (Parcy's own field list)

Jurisdiction  id, name, state, adu_cap_sf, floor_sf, share_of_house, side_rear_ft,
              parking_req, owner_occupancy_req, min_lot_sf, middle_housing_lot_sf,
              middle_housing_units
              evidence: Tucson UDC 6.6.3.B, Ord. 12219, A.R.S. 9-461.18, HB 2928
              confidence: high

CostModel     jurisdiction_id, route (self|mid|retail), per_sf, soft_cost_basis
              evidence: Tucson ADU Playbook cost table
              confidence: high (bands), medium (any single lot)

RentEstimate  zip, bedrooms, hud_safmr_monthly, source, effective_date
              evidence: HUD FY2027 SAFMRs; Arizona side hard-coded per ZIP
              confidence: high for the HUD figure, medium for the unit mix

Plan          id, name, sf, bedrooms, designer, tier (starter|pro), licence_fee,
              file_ref
              evidence: Parcy "Parcy plans (Starter and Pro)"; City of Tucson model
              plan library for the Arizona equivalent
              confidence: high that the entity exists, low on Parcy's fields

Report        id, parcel_id, result_json, branding, created_at, share_url
              confidence: medium

Credit / Purchase  user_id, pack_id, credits, price, store_receipt
              confidence: high that it exists (IAP + "buy credits in the app")
```

## Step 7 — Feature matrix

See `features.csv`. Every clone column starts at `no`; `replica-build` ticks them off and
`replica-diff` scores the parity.

## Step 8 — What cannot (and should not) be cloned

| skip | reason |
|---|---|
| Parcy's plan library (the actual drawings) | licensed work by designers. Arizona uses the City of Tucson model plan library instead, bought from each designer. |
| Parcy's California ADU Playbook content | their copyrighted course text. Rich's own playbook already exists. |
| Parcy brand, name, logo, copy, screen design | not ours to take. This clone is MainADU, Main Build & Design's look. |
| California law and California rent data | wrong state. Arizona rules and Arizona rents replace it. |
| Parcy's user base, reviews, App Store ranking | not transferable. |
| The credit-purchase machinery (App Store IAP) | needs a paid Apple Developer account and revenue share. Phase 2, only if Rich sells this. |

## Step 9 — Size

| | |
|---|---|
| Screens | 11 in the original; **1 shipped** in MainADU v1 (S01 + S02 + S03 + S04 + S05 + rules + blockers on one scrolling screen) |
| Flows | 4 → **F01 built** |
| Entities | 7 |
| Hard parts | (1) jurisdiction accuracy — city vs unincorporated decides 1,000 vs 1,250 sf; (2) the rear-yard measurement, which needs building footprints; (3) rent comps at ZIP level |
| Size | **M** for the address→verdict→money loop (the loop is built). **L** for plans + report + accounts. |

Shipped in v1 and verified against live data on 2026-12-24: address 1101 W Lincoln St,
Tucson → parcel 120030200, 12,000 sf, R-1, City of Tucson, FEMA zone X, owned by MAIN LLC,
ADU 1,000 sf by right, split play 8 homes, three cost routes, HUD rent $860/$1,100, and the
blockers list.

## Next step

`/replica-architect` for the schema, routes and build order of the second slice
(S06 plans → S07 placement → S09 report).
