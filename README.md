# MainADU — Arizona ADU feasibility

Type an Arizona address, get back a real answer: does a casita fit, how big, what it
costs, what it rents for, and whether the lot can carry the bigger play.

This is a **clean-room rebuild of the behaviour** of Parcy AI (California ADU feasibility,
`apps.apple.com/app/id6819223679`), re-derived for Arizona. No Parcy code, assets, copy,
plans or branding are used. Recon map: `replica/recon.md`.

## What it actually does

One screen. Address in, report out.

1. **Live parcel lookup** — Pima County GIS land records: lot square feet, APN, zone,
   jurisdiction, owner of record, legal description.
2. **Flood check** — FEMA NFHL point query at the parcel's own coordinates.
3. **The ADU number** — the jurisdiction cap (City of Tucson **1,000 sf**,
   unincorporated Pima County **1,250 sf**) against 75% of the house, with the
   **650 sf floor** any lot may always build.
4. **Split test** — 4 homes per 6,000 sf lot under Tucson Ord. 12219, so a 12,000 sf
   R-1 lot shows up as **8 homes instead of one casita**.
5. **Money** — three build routes (self-build $150/sf, mid $180, retail $215) and
   cash-on-cash at 80% LTV, 6.5%, 30 years, 30% opex — every assumption printed on screen.
6. **Rent** — HUD Small Area Fair Market Rent by ZIP (FY2027), plus the rent needed to
   break even at the self-build cost.
7. **The blockers** — rear-yard depth, utility capacity, 70% lot coverage, wash setbacks,
   easements, HOA, overlay review. What the desk cannot see.

## Rules behind the numbers

Tucson UDC 6.6.3.B (Ord. 12131), Ord. 12219 middle housing, A.R.S. 9-461.18,
HB 2928 (57th Leg. 1R ch. 217), Pima County ADU handout rev. 2026-09-10, and the
`Tucson ADU Playbook`.

## Run it

```bash
cd "/d/New Desktop/Desktop/All Coding Projects/MainADU"

npx @expo/agent-cli dev --web     # browser
npx @expo/agent-cli dev           # QR code for Expo Go on a phone
npx @expo/agent-cli dev --android # Android emulator
npx @expo/agent-cli typecheck     # verified: no type errors
npx expo export --platform web    # static build -> dist/
```

**iOS Simulator needs the Mac.** On Windows use a phone with Expo Go, the Android
emulator, or the web build.

## Verified, not claimed (2026-12-24)

Ran **1101 W Lincoln St, Tucson AZ** through the live web build and read the rendered page:

- Parcel **120030200**, **12,000 sf**, zone **R-1**, jurisdiction TUCSON,
  owner **MAIN LLC**, flood **Zone X**, legal *LAMAR CITY ACRES E62' LOT 3 & W18' LOT 2 BLK 2*
- Verdict **FIT — 1,000 sf by right**
- Split play **8 homes**
- Self-build **$150,000** → **0.5%** cash-on-cash at $1,100 rent
- Rent needed to break even **$1,084/mo**
- No `NaN` anywhere on the page

## Two things to know

- **The web build cannot use the US Census geocoder.** It sends no CORS header, so every
  browser request dies with `Failed to fetch`. This app uses Nominatim instead, and falls
  back to the coordinates carried in the county parcel record.
- **`JURIS_OL` is a mailing place, not a legal boundary.** Unincorporated parcels can read
  "TUCSON". The app says so on screen rather than guessing.

## Data honesty

Estimates only. Not a survey, an appraisal, or legal advice. Cost and rent are bands and
ZIP averages, not bids or comps. Every number that decides money gets confirmed at the
counter in writing.

## Next slice

`/replica-architect` — plan library and lot placement (S06/S07), the branded report (S09).
