/**
 * MainADU — Arizona ADU / casita feasibility.
 *
 * Type an Arizona address and get back: real parcel facts from the county, the ADU
 * size the code allows, what it costs three ways, what it rents for, and whether the
 * dirt can carry the bigger play (a lot split into middle housing).
 *
 * Clone target: Parcy AI (California ADU feasibility, App Store id6819223679).
 * This rebuilds the BEHAVIOUR for Arizona — no Parcy code, assets, copy or design.
 *
 * Live data (all free, no API key):
 *   - US Census geocoder      address -> matched address + ZIP
 *   - Pima County LandRecords street  -> lot size, zone, jurisdiction, owner
 *   - FEMA NFHL               lat/lon -> flood zone
 *
 * Every judgment call (cost, rent, return) is computed from VISIBLE assumptions on
 * screen and labelled ESTIMATE. Nothing here is a survey, an appraisal or legal advice.
 *
 * Rules source: Tucson UDC 6.6.3.B (Ord. 12131) + Ord. 12219 middle housing,
 * A.R.S. 9-461.18, HB 2928 (57th Leg. 1R ch.217), Pima County ADU handout rev. 2026-09-10.
 */
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';

// ---------------------------------------------------------------- constants

const PARCEL_URL =
  'https://gisdata.pima.gov/arcgis1/rest/services/GISOpenData/LandRecords/MapServer/12/query';
const GEOCODE_URL = 'https://nominatim.openstreetmap.org/search';
const FEMA_URL =
  'https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/28/query';

const RULES = {
  cityCap: 1000, // City of Tucson ADU cap, UDC 6.6.3.B
  countyCap: 1250, // unincorporated Pima County (HB 2928 + county handout)
  floorSize: 650, // any lot may always build 650 sf
  shareOfHouse: 0.75, // 75% of the principal dwelling, capped above
  cityMinLotR1: 7000, // R-1 single-family minimum lot
  middleHousingLot: 6000, // Ord. 12219: 4 units on a 6,000 sf lot
  middleHousingUnits: 4, // per 6,000 sf lot
};

/** Build-cost bands from the Tucson ADU playbook. ESTIMATES, not bids. */
const COST_ROUTES = [
  { key: 'self', label: 'Self-build', perSf: 150, note: 'your crew, all-in' },
  { key: 'mid', label: 'Mid market', perSf: 180, note: 'negotiated, one GC' },
  { key: 'retail', label: 'Retail', perSf: 215, note: 'walk-in price' },
];

/** Visible finance assumptions — every one of them shows on screen.
 *  30% opex is the playbook's own ratio: it is what reproduces the
 *  cash-on-cash figures in Tucson ADU Playbook (650 sf, $1,150 rent, $115k → 11%). */
const FIN = { ltv: 0.8, rate: 0.065, termYears: 30, opex: 0.3 };

/** HUD FY2027 Small Area FMRs, effective 2026-10-01. ESTIMATES by ZIP. */
const RENT_BY_ZIP: Record<string, { one: number | null; two: number | null }> = {
  '85714': { one: 860, two: 1100 },
  '85710': { one: 1110, two: 1430 },
  '85748': { one: 1370, two: 1760 },
  '85719': { one: 1070, two: null },
};
const RENT_FALLBACK = { one: 1000, two: 1250 };

// ------------------------------------------------------------------- types

type Parcel = {
  address: string;
  parcelId: string;
  lotSf: number | null;
  lotAcres: number | null;
  zone: string;
  juris: string;
  owner: string;
  legal: string;
  lat: number | null;
  lon: number | null;
};

type Report = {
  matchedAddress: string;
  zip: string;
  isCounty: boolean;
  jurisNote: string;
  parcel: Parcel | null;
  floodZone: string | null;
  floodIsHigh: boolean;
  houseSf: number;
  capByRule: number;
  maxAduSf: number;
  verdict: 'FIT' | 'TIGHT' | 'STOP' | 'UNKNOWN';
  verdictWhy: string;
  split: { available: boolean; why: string; units: number };
  rents: { one: number | null; two: number | null };
  localRent: boolean;
  usedRent: number;
  money: {
    key: string;
    label: string;
    perSf: number;
    note: string;
    cost: number;
    coc: number;
    cashFlow: number;
  }[];
  gateRent: number;
  ruleNotes: string[];
  blockers: string[];
};

// ------------------------------------------------------------------ helpers

const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
const num = (n: number) => Math.round(n).toLocaleString('en-US');
const pct = (n: number) => (n * 100).toFixed(1) + '%';

/** Local date stamp — never toISOString, which reads tomorrow's date after 5pm in AZ. */
function localDate(d = new Date()) {
  const p = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

async function getJson(url: string, ms = 20000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

function monthlyPayment(loan: number, rate: number, years: number) {
  if (loan <= 0) return 0;
  const r = rate / 12;
  const n = years * 12;
  return (loan * r) / (1 - Math.pow(1 + r, -n));
}

/** Cash-on-cash from an all-in cost and a rent, using the visible assumptions. */
function underwrite(cost: number, rentMonthly: number) {
  const loan = cost * FIN.ltv;
  const equity = cost - loan;
  const noi = rentMonthly * 12 * (1 - FIN.opex);
  const debt = monthlyPayment(loan, FIN.rate, FIN.termYears) * 12;
  const cashFlow = noi - debt;
  return { cashFlow, coc: equity > 0 ? cashFlow / equity : 0 };
}

/** Rent needed to break even on cash flow at a given all-in cost. */
function breakevenRent(cost: number) {
  const debt = monthlyPayment(cost * FIN.ltv, FIN.rate, FIN.termYears) * 12;
  return debt / (1 - FIN.opex) / 12;
}

// -------------------------------------------------------------- data pulls

async function geocode(address: string) {
  // Nominatim, not the US Census geocoder: Census sends no CORS header, so every
  // browser build of this app dies on "Failed to fetch". Nominatim allows any origin.
  const url =
    `${GEOCODE_URL}?q=${encodeURIComponent(address)}` +
    `&format=json&limit=1&addressdetails=1&countrycodes=us`;
  const j = await getJson(url);
  const m = Array.isArray(j) ? j[0] : null;
  if (!m) return null;
  return {
    matched: String(m.display_name ?? ''),
    zip: String(m.address?.postcode ?? ''),
    lat: Number(m.lat),
    lon: Number(m.lon),
  };
}

/** "1101 W Lincoln St, Tucson AZ" -> "1101 W LINCOLN" (what ADDRESS_OL looks like). */
function streetKey(address: string) {
  const first = address.split(',')[0].trim().toUpperCase();
  return first.split(/\s+/).slice(0, 3).join(' ');
}

async function fetchParcel(address: string): Promise<Parcel | null> {
  const key = streetKey(address).replace(/'/g, "''");
  const url =
    `${PARCEL_URL}?where=${encodeURIComponent(
      `UPPER(ADDRESS_OL) LIKE '%${key}%'`,
    )}&outFields=*&returnGeometry=false&f=json`;
  const j = await getJson(url);
  const f = j?.features?.[0];
  if (!f) return null;
  const a = f.attributes;
  const land = typeof a.LANDMEAS === 'number' ? a.LANDMEAS : null;
  let lotSf: number | null = null;
  let lotAcres: number | null = null;
  if (land != null) {
    if (a.LANDUNIT === 'A') {
      lotAcres = land;
      lotSf = land * 43560;
    } else {
      lotSf = land;
      lotAcres = land / 43560;
    }
  }
  return {
    address: String(a.ADDRESS_OL ?? ''),
    parcelId: String(a.PARCEL ?? ''),
    lotSf,
    lotAcres,
    zone: String(a.CURZONE_OL ?? '').trim(),
    juris: String(a.JURIS_OL ?? '').trim(),
    owner: String(a.MAIL1 ?? '').trim(),
    legal: [a.LEGAL1, a.LEGAL2].filter(Boolean).join(' ').trim(),
    lat: typeof a.LAT === 'number' ? a.LAT : null,
    lon: typeof a.LON === 'number' ? a.LON : null,
  };
}

async function fetchFlood(lat: number, lon: number) {
  const url =
    `${FEMA_URL}?geometry=${lon},${lat}&geometryType=esriGeometryPoint` +
    `&inSR=4326&outFields=FLD_ZONE,SFHA_TF&returnGeometry=false&f=json`;
  try {
    const j = await getJson(url);
    const z = j?.features?.[0]?.attributes;
    if (!z) return null;
    return { zone: String(z.FLD_ZONE), high: String(z.SFHA_TF).toUpperCase() === 'T' };
  } catch {
    return null;
  }
}

// ------------------------------------------------------------- the engine

function buildReport(
  geo: { matched: string; zip: string },
  parcel: Parcel | null,
  flood: { zone: string; high: boolean } | null,
  houseSf: number,
): Report {
  // JURIS_OL is the postal place, not the legal boundary. Only an explicit
  // "UNINCORPORATED" is trusted; everything else is treated as city with a caveat.
  const juris = parcel?.juris ?? '';
  const explicitCounty = /UNINCORP|^PIMA COUNTY/i.test(juris);
  const isCounty = explicitCounty;
  const jurisNote = explicitCounty
    ? 'Record reads unincorporated — county rule set.'
    : 'Record reads the city. JURIS_OL is a mailing place, not a legal boundary, so confirm the city limits before quoting either rule set.';

  const capByRule = isCounty ? RULES.countyCap : RULES.cityCap;
  const shareCap = Math.round((houseSf * RULES.shareOfHouse) / 10) * 10;
  const rawMax = Math.min(capByRule, shareCap);
  const maxAduSf = Math.max(RULES.floorSize, rawMax);

  const lotSf = parcel?.lotSf ?? 0;
  const zone = parcel?.zone ?? '';

  const ruleNotes: string[] = [
    `Jurisdiction: ${isCounty ? 'unincorporated Pima County' : 'City of Tucson'} — size cap ${num(
      capByRule,
    )} sf.`,
    `75% of the ${num(houseSf)} sf house = ${num(shareCap)} sf, and the jurisdiction cap is ${num(
      capByRule,
    )} sf, so the unit is ${num(rawMax)} sf. Every lot may build at least ${num(
      RULES.floorSize,
    )} sf, so this lot's number is ${num(maxAduSf)} sf.`,
    'Side and rear yard 5 ft. No parking required. No owner-occupancy required.',
    'The ADU cannot sit between the house and the front street line, and it counts toward the 70% lot coverage limit.',
  ];
  if (isCounty) {
    ruleNotes.push(
      'County adds a transportation impact fee, Inclusive Home Design (visitability), and allows NO new driveway — existing driveway only.',
    );
  } else {
    ruleNotes.push('City path is one bundled permit with a 10-business-day Fast Lane goal.');
  }

  let verdict: Report['verdict'] = 'FIT';
  let verdictWhy = `Room by right for a ${num(maxAduSf)} sf detached unit.`;
  const blockers: string[] = [];

  if (flood?.high) {
    verdict = 'STOP';
    verdictWhy = `FEMA flood zone ${flood.zone} — flood rules outrank the ADU statute. An elevation certificate and an insurance number come before any design.`;
  } else if (!parcel) {
    verdict = 'UNKNOWN';
    verdictWhy =
      'No Pima County parcel record came back for that street. Measure the lot by hand, and check which county it is really in.';
  } else if (lotSf < RULES.cityMinLotR1) {
    verdict = 'TIGHT';
    verdictWhy = `Lot is ${num(
      lotSf,
    )} sf, under the ${num(RULES.cityMinLotR1)} sf R-1 minimum. An existing house on a lot this small may already be legally non-conforming, which turns every unit into an argument.`;
  }

  // ---- the bigger play: can this dirt hold more than a casita?
  const split = { available: false, why: '', units: 0 };
  const needsTwo = RULES.middleHousingLot * 2;
  if (!parcel) {
    split.why = 'No parcel data, so no split test.';
  } else if (isCounty) {
    split.why =
      'No middle-housing entitlement in unincorporated Pima County. A split there buys two single-family lots, and GR-1 already needs 36,000 sf to exist as one parcel.';
  } else if (!/^R-1/i.test(zone)) {
    split.why = `Zone ${zone || 'unknown'} — middle housing is an R-1 play. Confirm the zone at the counter.`;
  } else if (lotSf >= needsTwo) {
    split.available = true;
    split.units = Math.floor(lotSf / RULES.middleHousingLot) * RULES.middleHousingUnits;
    split.why = `${num(lotSf)} sf is at least twice the ${num(
      RULES.middleHousingLot,
    )} sf middle-housing lot, so this dirt may carry ${split.units} homes instead of one casita — IF every existing building sits clear of the new lot lines.`;
  } else {
    split.why = `${num(lotSf)} sf is short of the ${num(
      needsTwo,
    )} sf a two-lot split needs. No split.`;
  }

  // ---- money
  const rents = RENT_BY_ZIP[geo.zip] ?? RENT_FALLBACK;
  const localRent = Boolean(RENT_BY_ZIP[geo.zip]);
  const usedRent = maxAduSf >= 800 && rents.two ? rents.two : rents.one ?? RENT_FALLBACK.one;

  const money2 = COST_ROUTES.map((r) => {
    const cost = r.perSf * maxAduSf;
    const u = underwrite(cost, usedRent);
    return {
      key: r.key,
      label: r.label,
      perSf: r.perSf,
      note: r.note,
      cost,
      coc: u.coc,
      cashFlow: u.cashFlow,
    };
  });

  blockers.push(
    'Rear-yard depth — measure it. A detached unit needs roughly 40 ft clear behind the house.',
    'Utility capacity — a second kitchen and bath may need a service upgrade ($25k+).',
    'Lot coverage — house plus casita cannot pass 70% in R-1.',
    'Wash and flood setbacks, utility easements, HOA or plat restrictions, and overlay design review are not in this data.',
    'Nothing is spent, filed or sent off this screen. Everything that decides money gets confirmed at the counter in writing.',
  );

  return {
    matchedAddress: parcel?.address || geo.matched,
    zip: geo.zip,
    isCounty,
    jurisNote,
    parcel,
    floodZone: flood?.zone ?? null,
    floodIsHigh: Boolean(flood?.high),
    houseSf,
    capByRule,
    maxAduSf,
    verdict,
    verdictWhy,
    split,
    rents,
    localRent,
    usedRent,
    money: money2,
    gateRent: breakevenRent(money2[0].cost),
    ruleNotes,
    blockers,
  };
}

// -------------------------------------------------------------------- style

const C = {
  ink: '#0E1116',
  ink2: '#1B2027',
  gold: '#F2B632',
  paper: '#F5F3EE',
  card: '#FFFFFF',
  line: '#DDD8CE',
  muted: '#6B6559',
  good: '#1F7A4C',
  warn: '#B57218',
  bad: '#B23A2E',
};

// ---------------------------------------------------------------------- app

export default function App() {
  const [addr, setAddr] = useState('');
  const [house, setHouse] = useState('1600');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [err, setErr] = useState('');
  const [rep, setRep] = useState<Report | null>(null);

  const samples = ['1101 W Lincoln St, Tucson AZ', '3226 E District St, Tucson AZ'];

  async function check() {
    const a = addr.trim();
    if (a.length < 6) {
      setErr('Type a full street address, like 1101 W Lincoln St, Tucson AZ.');
      return;
    }
    setBusy(true);
    setErr('');
    setRep(null);
    const houseSf = Math.max(200, parseInt(house, 10) || 1600);
    try {
      setStatus('Pulling the parcel from Pima County…');
      const parcel = await fetchParcel(a).catch(() => null);
      setStatus('Finding the address…');
      const geo = await geocode(a).catch(() => null);
      if (!parcel && !geo) {
        throw new Error(
          'That address was not found, and no Pima County parcel matched. Check the spelling, or the lot may be in another county.',
        );
      }
      const lat = geo?.lat ?? parcel?.lat ?? null;
      const lon = geo?.lon ?? parcel?.lon ?? null;
      setStatus('Checking the FEMA flood map…');
      const flood = lat != null && lon != null ? await fetchFlood(lat, lon) : null;
      setStatus('');
      setRep(
        buildReport(
          { matched: geo?.matched ?? parcel?.address ?? '', zip: geo?.zip ?? '' },
          parcel,
          flood,
          houseSf,
        ),
      );
    } catch (e: any) {
      setErr(String(e?.message ?? e));
      setStatus('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={s.root}>
      <StatusBar style="light" />
      <View style={s.header}>
        <Text style={s.brand}>MainADU</Text>
        <Text style={s.tag}>
          Arizona ADU feasibility · estimates, not survey or legal advice
        </Text>
      </View>

      <ScrollView contentContainerStyle={s.body}>
        {/* ---------------- input */}
        <View style={s.card}>
          <Text style={s.h2}>1 · The address</Text>
          <TextInput
            style={s.input}
            placeholder="1101 W Lincoln St, Tucson AZ 85714"
            placeholderTextColor="#9A9488"
            value={addr}
            onChangeText={setAddr}
            autoCapitalize="characters"
            autoCorrect={false}
            onSubmitEditing={check}
            returnKeyType="go"
          />
          <View style={s.chips}>
            {samples.map((x) => (
              <Pressable key={x} style={s.chip} onPress={() => setAddr(x)}>
                <Text style={s.chipT}>{x.split(',')[0]}</Text>
              </Pressable>
            ))}
          </View>

          <Text style={s.h2}>2 · Main house size (sq ft)</Text>
          <TextInput
            style={s.input}
            value={house}
            onChangeText={setHouse}
            keyboardType="number-pad"
          />
          <Text style={s.help}>
            The unit is capped at 75% of this, so it has to be right. It is the one number the
            county does not hand over the wire.
          </Text>

          <Pressable style={[s.btn, busy && s.btnOff]} onPress={check} disabled={busy}>
            {busy ? <ActivityIndicator color={C.ink} /> : <Text style={s.btnT}>Check this lot</Text>}
          </Pressable>
          {!!status && <Text style={s.help}>{status}</Text>}
          {!!err && <Text style={s.err}>{err}</Text>}
        </View>

        {rep && (
          <>
            {/* ---------------- verdict */}
            <View style={s.verdict}>
              <Text style={s.vLabel}>Max ADU by right</Text>
              <Text style={s.vBig}>{num(rep.maxAduSf)} sf</Text>
              <View
                style={[
                  s.pill,
                  {
                    backgroundColor:
                      rep.verdict === 'FIT'
                        ? C.good
                        : rep.verdict === 'TIGHT'
                        ? C.warn
                        : C.bad,
                  },
                ]}
              >
                <Text style={s.pillT}>{rep.verdict}</Text>
              </View>
              <Text style={s.vWhy}>{rep.verdictWhy}</Text>
              <Text style={s.vMeta}>
                {rep.matchedAddress} · {rep.zip} · {rep.parcel?.zone || 'zone ?'} ·{' '}
                {rep.isCounty ? 'unincorporated Pima County' : 'City of Tucson'}
              </Text>
            </View>

            {/* ---------------- parcel */}
            <View style={s.card}>
              <Text style={s.h2}>What the record says</Text>
              {rep.parcel ? (
                <>
                  <Row
                    k="Lot"
                    v={`${num(rep.parcel.lotSf ?? 0)} sf (${(rep.parcel.lotAcres ?? 0).toFixed(
                      3,
                    )} ac)`}
                  />
                  <Row k="Parcel" v={rep.parcel.parcelId} />
                  <Row k="Zone" v={rep.parcel.zone || '—'} />
                  <Row k="Jurisdiction" v={rep.parcel.juris || '—'} />
                  <Row k="Owner of record" v={rep.parcel.owner || '—'} />
                  <Row
                    k="Flood zone"
                    v={
                      rep.floodZone
                        ? `${rep.floodZone}${rep.floodIsHigh ? ' — high hazard' : ' — minimal'}`
                        : 'no answer from FEMA'
                    }
                  />
                  <Row k="Legal" v={rep.parcel.legal || '—'} />
                  <Text style={s.fine}>{rep.jurisNote}</Text>
                </>
              ) : (
                <Text style={s.help}>
                  No Pima County parcel record came back. This tool reads Pima County land records
                  only. Maricopa, Pinal and the other counties keep separate records and separate
                  ADU rules.
                </Text>
              )}
            </View>

            {/* ---------------- the bigger play */}
            <View style={s.card}>
              <Text style={s.h2}>The bigger play: split the lot</Text>
              <Text style={s.splitHead}>
                {rep.split.available
                  ? `Up to ${rep.split.units} homes instead of 1 casita`
                  : 'Not available on this lot'}
              </Text>
              <Text style={s.help}>{rep.split.why}</Text>
            </View>

            {/* ---------------- money */}
            <View style={s.card}>
              <Text style={s.h2}>What it costs, three ways</Text>
              <Text style={s.help}>
                ESTIMATE. Build cost × the {num(rep.maxAduSf)} sf the code allows. Your own cost is
                the whole margin — at retail these units pay almost nothing.
              </Text>
              {rep.money.map((m) => (
                <View key={m.key} style={s.moneyRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.moneyLabel}>{m.label}</Text>
                    <Text style={s.moneySub}>
                      ${m.perSf}/sf · {m.note}
                    </Text>
                  </View>
                  <View style={s.moneyNum}>
                    <Text style={s.moneyCost}>{money(m.cost)}</Text>
                    <Text
                      style={[
                        s.moneyCoc,
                        { color: m.coc > 0.08 ? C.good : m.coc > 0.02 ? C.warn : C.bad },
                      ]}
                    >
                      {pct(m.coc)} cash-on-cash
                    </Text>
                  </View>
                </View>
              ))}
              <Text style={s.fine}>
                Cash-on-cash assumes {pct(FIN.ltv)} loan at {(FIN.rate * 100).toFixed(1)}% over{' '}
                {FIN.termYears} years, and {pct(FIN.opex)} of rent going to taxes, insurance,
                vacancy and repairs. Rent is the ZIP figure below.
              </Text>
              <Text style={s.fine}>
                Rent needed to break even at the self-build cost:{' '}
                <Text style={s.bold}>{money(rep.gateRent)}/mo</Text>.
              </Text>
            </View>

            {/* ---------------- rent */}
            <View style={s.card}>
              <Text style={s.h2}>What it rents for · ZIP {rep.zip}</Text>
              <Row k="1 bedroom" v={rep.rents.one ? `${money(rep.rents.one)}/mo` : 'no figure'} />
              <Row k="2 bedroom" v={rep.rents.two ? `${money(rep.rents.two)}/mo` : 'no figure'} />
              <Text style={s.fine}>
                {rep.localRent
                  ? 'HUD Small Area Fair Market Rent for this ZIP (FY2027, effective 2026-10-01). ESTIMATE.'
                  : 'No HUD figure loaded for this ZIP — showing a default. Get real comps before quoting a rent.'}
              </Text>
              <Text style={s.fine}>This run underwrites at {money(rep.usedRent)}/mo.</Text>
            </View>

            {/* ---------------- rules */}
            <View style={s.card}>
              <Text style={s.h2}>Why that number</Text>
              {rep.ruleNotes.map((r) => (
                <Text key={r} style={s.bullet}>
                  • {r}
                </Text>
              ))}
            </View>

            {/* ---------------- blockers */}
            <View style={s.card}>
              <Text style={s.h2}>Still has to be checked</Text>
              {rep.blockers.map((b) => (
                <Text key={b} style={s.bullet}>
                  • {b}
                </Text>
              ))}
            </View>

            <Text style={s.stamp}>
              MainADU · {localDate()} · parcel from Pima County GIS, flood from FEMA NFHL, rent from
              HUD SAFMR. Estimates only.
            </Text>
          </>
        )}
      </ScrollView>
    </View>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <View style={s.row}>
      <Text style={s.rowK}>{k}</Text>
      <Text style={s.rowV}>{v}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.paper },
  header: { backgroundColor: C.ink, paddingTop: 56, paddingBottom: 16, paddingHorizontal: 18 },
  brand: { color: C.gold, fontSize: 24, fontWeight: '800', letterSpacing: 0.5 },
  tag: { color: '#B9B3A6', fontSize: 12, marginTop: 2 },

  body: { padding: 14, paddingBottom: 60, gap: 12 },
  card: {
    backgroundColor: C.card,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: C.line,
  },
  h2: { fontSize: 15, fontWeight: '800', color: C.ink, marginBottom: 8, marginTop: 4 },
  input: {
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 16,
    color: C.ink,
    backgroundColor: '#FBFAF7',
    marginBottom: 8,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6 },
  chip: {
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  chipT: { fontSize: 12, color: C.muted },
  help: { fontSize: 12.5, color: C.muted, lineHeight: 18, marginTop: 6 },
  err: { fontSize: 13, color: C.bad, marginTop: 8, lineHeight: 18 },
  btn: {
    backgroundColor: C.gold,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 12,
  },
  btnOff: { opacity: 0.6 },
  btnT: { color: C.ink, fontSize: 16, fontWeight: '800' },

  verdict: { backgroundColor: C.ink, borderRadius: 14, padding: 18 },
  vLabel: { color: '#B9B3A6', fontSize: 12, letterSpacing: 1, textTransform: 'uppercase' },
  vBig: { color: C.gold, fontSize: 44, fontWeight: '900', marginTop: 2 },
  pill: {
    alignSelf: 'flex-start',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 4,
    marginTop: 8,
  },
  pillT: { color: '#fff', fontSize: 12, fontWeight: '800', letterSpacing: 1 },
  vWhy: { color: '#E8E4DA', fontSize: 13.5, lineHeight: 20, marginTop: 10 },
  vMeta: { color: '#A8A296', fontSize: 11.5, marginTop: 10 },

  row: {
    flexDirection: 'row',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F0EDE7',
  },
  rowK: { width: 120, fontSize: 13, color: C.muted },
  rowV: { flex: 1, fontSize: 13, color: C.ink, fontWeight: '600' },

  splitHead: { fontSize: 16, fontWeight: '800', color: C.ink, marginBottom: 2 },

  moneyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F0EDE7',
  },
  moneyLabel: { fontSize: 14, fontWeight: '700', color: C.ink },
  moneySub: { fontSize: 12, color: C.muted, marginTop: 1 },
  moneyNum: { alignItems: 'flex-end' },
  moneyCost: { fontSize: 16, fontWeight: '800', color: C.ink },
  moneyCoc: { fontSize: 12, marginTop: 1, fontWeight: '700' },

  fine: { fontSize: 11.5, color: C.muted, lineHeight: 17, marginTop: 10 },
  bold: { fontWeight: '800', color: C.ink },
  bullet: { fontSize: 12.5, color: C.ink2, lineHeight: 19, marginBottom: 6 },
  stamp: { fontSize: 11, color: '#9A9488', lineHeight: 16, paddingHorizontal: 4, marginTop: 4 },
});
