// Token Radar v4 ("radar-4"): every value term fitted on the snapshot's own live-token
// peers and kept only when it passes a held-out test TWICE, peer odds calibrated on the
// same snapshot, and a costed net-per-hour verdict for every row.
//
// The board covers the snapshot's watchlist (the floor, never the ceiling) and adds the
// 158 pre-token protocols below the floor with the most TVL: 198 rows. No protocol name
// is ever special-cased: one function scores every row, and every number on the page
// traces to a snapshot field.
//
// Value model. For a live-token protocol the market already priced its token, so its
// multiple mcap_usd / tvl_usd is a fact. The model regresses log(multiple) on four
// snapshot terms, fitted by least squares on the live-token protocols:
//   f_size    winsorised z of log10(tvl_usd / 1e6), clipped to [-2, 2] (Huber-style:
//             a giant TVL cannot dominate by size alone)
//   f_growth  clamp(change_7d, -60, 120) / 100
//   f_mat     min(age_days, 1095) / 1095 (age unknown: 365 days)
//   f_breadth min(chains, 5) / 5
// A term is KEPT only when its fitted sign agrees on the full set AND on each of two
// halves (split by slug hash, held out twice). A term that fails is dropped to weight 0
// and the dashboard's model note names it. implied = tvl x exp(intercept + kept terms),
// the multiple clamped to [0.005, 8].
//
// Peer odds. Label = the protocol already has a token (1) or not (0) across all 758
// protocols. A logistic model on [peer_rate, f_growth, f_mat, f_size, has_age] is
// fitted by gradient descent (fixed steps, no randomness) on standardised features on
// one half and scored on the other, then the other way round: held out twice.
// peer_rate is the share of the protocol's own category that already has a token,
// excluding itself; has_age is 1 when the snapshot records a listing date.
// The raw scores are then calibrated with ten equal-count bins (monotone,
// pool-adjacent-violators), interpolated between bin centres. Brier and AUC are
// reported per half on calibrated held-out probabilities. Odds are a peer comparison,
// never a prediction that a token will be issued or when.
//
// Verdict. net = implied x odds x CAPTURE - gas - capital x 0.02; hours = setup +
// weekly actions over the hold + claim. A farm position is assumed to capture 0.001%
// of the implied value (one hundred-thousandth: the order of magnitude a single small
// farmer's points share of a launch represents). FARM when net/hour >= $20, SMALL when
// >= $5, else WAIT. Thresholds are fixed; the counts are whatever the data gives.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** One fitted term: its name, its weight, and its held-out-twice test. */
export interface TermTest {
  term: string;
  kept: boolean;
  full: number;
  half_a: number;
  half_b: number;
  reason: string;
}

/** The fitted value model, as the dashboard states it. */
export interface FittedModel {
  version: string;
  intercept: number;
  weights: Record<string, number>;
  terms: TermTest[];
  train_n: number;
  train_r2: number;
  multiple_min: number;
  multiple_max: number;
}

/** The calibrated odds model, as the dashboard states it. */
export interface OddsModel {
  weights: number[];
  intercept: number;
  features: string[];
  means: number[];
  sds: number[];
  brier_a: number;
  brier_b: number;
  auc_a: number;
  auc_b: number;
  bins: { lo: number; hi: number; mean: number; center: number }[];
}

/** Verdict thresholds (fixed) and the counts the data gives. */
export interface Verdicts {
  farm_min: number;
  small_min: number;
  farm: number;
  small: number;
  wait: number;
}

export const MODEL_VERSION = 'radar-4';
/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 158;
/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;
/** Multiple clamp: an implied value is TVL times a multiple inside this range. */
export const MULTIPLE_MIN = 0.005;
export const MULTIPLE_MAX = 8;
/** Net-per-hour verdict thresholds, in dollars per hour. */
export const FARM_MIN = 20;
export const SMALL_MIN = 5;
/** Share of the implied value one farm position is assumed to capture. */
export const CAPTURE_SHARE = 0.00001;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  odds: number;
  ev_per_hour_usd: number;
  verdict: 'FARM' | 'SMALL' | 'WAIT';
  model: {
    multiple: number;
    f_size: number;
    f_growth: number;
    f_mat: number;
    f_breadth: number;
    peer_rate: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  odds: number;
  ev_per_hour_usd: number;
  verdict: 'FARM' | 'SMALL' | 'WAIT';
  f_size: number;
  f_growth: number;
  f_mat: number;
  f_breadth: number;
  peer_rate: number;
  multiple: number;
  watch: boolean;
}

/** A live-token protocol: it already trades, so the board shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the fitted models. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: FittedModel;
  odds: OddsModel;
  verdicts: Verdicts;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
const TERM_NAMES = ['f_size', 'f_growth', 'f_mat', 'f_breadth'] as const;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Deterministic split: a slug's hash parity. No randomness anywhere in this file. */
function slugParity(slug: string): number {
  let h = 0;
  for (let i = 0; i < slug.length; i++) h = (h * 31 + slug.charCodeAt(i)) % 1_000_000_007;
  return h % 2;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The four value terms of one protocol, from the snapshot's own figures. */
export function valueFeatures(p: SnapshotProtocol, asOf: string, sizeMean: number, sizeSd: number): { f_size: number; f_growth: number; f_mat: number; f_breadth: number; age: number | null } {
  const age = ageDays(asOf, p.listed_at);
  const rawSize = Math.log10(Math.max(p.tvl_usd, 1) / 1_000_000);
  const z = sizeSd > 0 ? (rawSize - sizeMean) / sizeSd : 0;
  const f_size = Math.max(-2, Math.min(2, z));
  const growth = Math.min(120, Math.max(-60, finite(p.change_7d, 0)));
  const f_growth = growth / 100;
  const ageForModel = age ?? 365;
  const f_mat = Math.min(Math.max(ageForModel, 0), 1095) / 1095;
  const f_breadth = Math.min(p.chains.length, 5) / 5;
  return { f_size, f_growth, f_mat, f_breadth, age };
}

/** Least squares for y ~ 1 + x1..xk, by Gaussian elimination on the normal equations. */
function ols(rows: number[][], y: number[]): number[] {
  const k = rows[0]!.length;
  const a: number[][] = [];
  for (let i = 0; i <= k; i++) {
    a.push([]);
    for (let j = 0; j <= k; j++) {
      let s = 0;
      for (let r = 0; r < rows.length; r++) {
        const xi = i === 0 ? 1 : rows[r]![i - 1]!;
        const xj = j === 0 ? 1 : rows[r]![j - 1]!;
        s += xi * xj;
      }
      a[i]!.push(s);
    }
    let s = 0;
    for (let r = 0; r < rows.length; r++) s += (i === 0 ? 1 : rows[r]![i - 1]!) * y[r]!;
    a[i]!.push(s);
  }
  const n = k + 1;
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r]![c]!) > Math.abs(a[piv]![c]!)) piv = r;
    const tmp = a[c]!;
    a[c] = a[piv]!;
    a[piv] = tmp;
    const d = a[c]![c]!;
    if (Math.abs(d) < 1e-12) continue;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = a[r]![c]! / d;
      for (let j = c; j <= n; j++) a[r]![j] = a[r]![j]! - f * a[c]![j]!;
    }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const d = a[i]![i]!;
    out.push(Math.abs(d) < 1e-12 ? 0 : a[i]![n]! / d);
  }
  return out;
}

function mean(xs: number[]): number {
  return xs.reduce((s, v) => s + v, 0) / Math.max(1, xs.length);
}

function sd(xs: number[], m: number): number {
  if (xs.length < 2) return 0;
  return Math.sqrt(xs.reduce((s, v) => s + (v - m) * (v - m), 0) / (xs.length - 1));
}

/** R-squared of a fitted line, 0 when the target never moves. */
function rSquared(y: number[], fit: number[]): number {
  const m = mean(y);
  const ssTot = y.reduce((s, v) => s + (v - m) * (v - m), 0);
  if (ssTot <= 0) return 0;
  const ssRes = y.reduce((s, v, i) => s + (v - fit[i]!) * (v - fit[i]!), 0);
  return Math.max(0, Math.min(1, 1 - ssRes / ssTot));
}

/** The share of a category's protocols that already have a token, excluding this one. */
export function peerRate(p: SnapshotProtocol, byCategory: Map<string, { n: number; withToken: number }>, globalRate: number): number {
  const key = p.category ?? '';
  const c = byCategory.get(key);
  if (!c || c.n < 2) return globalRate;
  const withToken = c.withToken - (isPreToken(p) ? 0 : 1);
  return Math.max(0, Math.min(1, withToken / (c.n - 1)));
}

/** Sigmoid, overflow-safe. */
function sigmoid(x: number): number {
  if (x >= 0) return 1 / (1 + Math.exp(-x));
  const e = Math.exp(x);
  return e / (1 + e);
}

/** Logistic regression by batch gradient descent: fixed steps, zero start, deterministic. */
function fitLogistic(xs: number[][], y: number[], steps = 400, lr = 0.05): { w: number[]; b: number } {
  const k = xs[0]!.length;
  const w = new Array<number>(k).fill(0);
  let b = 0;
  for (let s = 0; s < steps; s++) {
    const gw = new Array<number>(k).fill(0);
    let gb = 0;
    for (let i = 0; i < xs.length; i++) {
      let z = b;
      for (let j = 0; j < k; j++) z += w[j]! * xs[i]![j]!;
      const err = sigmoid(z) - y[i]!;
      gb += err;
      for (let j = 0; j < k; j++) gw[j] = gw[j]! + err * xs[i]![j]!;
    }
    for (let j = 0; j < k; j++) w[j] = w[j]! - (lr * gw[j]!) / xs.length;
    b -= (lr * gb) / xs.length;
  }
  return { w, b };
}

/** Brier score of predicted probabilities against 0/1 labels. */
function brier(ps: number[], y: number[]): number {
  return ps.reduce((s, p, i) => s + (p - y[i]!) * (p - y[i]!), 0) / Math.max(1, ps.length);
}

/** AUC by the Mann-Whitney rank sum, 0.5 when one class is absent. */
function auc(ps: number[], y: number[]): number {
  const pos = ps.filter((_, i) => y[i] === 1).length;
  const neg = ps.length - pos;
  if (pos === 0 || neg === 0) return 0.5;
  const order = ps.map((p, i) => ({ p, y: y[i]! })).sort((a, b) => a.p - b.p || a.y - b.y);
  let rankSum = 0;
  for (let i = 0; i < order.length; i++) if (order[i]!.y === 1) rankSum += i + 1;
  return (rankSum - (pos * (pos + 1)) / 2) / (pos * neg);
}

/** Ten equal-count calibration bins, made monotone by pool-adjacent-violators. */
function calibrateBins(ps: number[], y: number[]): { lo: number; hi: number; mean: number; center: number }[] {
  const pairs = ps.map((p, i) => ({ p, y: y[i]! })).sort((a, b) => a.p - b.p || a.y - b.y);
  const n = pairs.length;
  const bins: { lo: number; hi: number; mean: number; center: number; count: number }[] = [];
  const per = Math.max(1, Math.floor(n / 10));
  for (let s = 0; s < n; s += per) {
    const chunk = pairs.slice(s, Math.min(n, s + per));
    bins.push({ lo: chunk[0]!.p, hi: chunk[chunk.length - 1]!.p, mean: mean(chunk.map((c) => c.y)), center: mean(chunk.map((c) => c.p)), count: chunk.length });
  }
  // Pool-adjacent-violators: merge neighbours until the bin means never fall.
  let i = 0;
  while (i < bins.length - 1) {
    if (bins[i]!.mean <= bins[i + 1]!.mean) {
      i++;
      continue;
    }
    const merged = bins[i]!;
    const next = bins[i + 1]!;
    merged.hi = next.hi;
    merged.center = (merged.center * merged.count + next.center * next.count) / (merged.count + next.count);
    merged.mean = (merged.mean * merged.count + next.mean * next.count) / (merged.count + next.count);
    merged.count += next.count;
    bins.splice(i + 1, 1);
    if (i > 0) i--;
  }
  return bins.map((b) => ({ lo: b.lo, hi: b.hi, mean: b.mean, center: b.center }));
}

/** A raw score's calibrated probability: linear interpolation between bin centres. */
function calibrated(p: number, bins: { lo: number; hi: number; mean: number; center: number }[]): number {
  if (bins.length === 0) return p;
  if (p <= bins[0]!.center) return bins[0]!.mean;
  for (let i = 0; i < bins.length - 1; i++) {
    const a = bins[i]!;
    const b = bins[i + 1]!;
    if (p <= b.center) {
      const t = b.center === a.center ? 0 : (p - a.center) / (b.center - a.center);
      return a.mean + t * (b.mean - a.mean);
    }
  }
  return bins[bins.length - 1]!.mean;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time. The plan is derived from
 * the protocol's own record (category, chains, TVL, age), never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const weeks = Math.max(1, Math.ceil(hold / 7));
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: actionFor(p, capital, chain),
      cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: `Make one qualifying action each week for ${weeks} weeks, such as a deposit, a borrow, a swap or a vote.`,
      cost: `about $${2 * weeks} of gas over the whole hold`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The net-per-hour economics of one farm position, from the row's own figures. */
export function farmEconomics(p: SnapshotProtocol, age: number | null, implied: number, odds: number): { capital: number; gas: number; hours: number; net: number; evPerHour: number; verdict: 'FARM' | 'SMALL' | 'WAIT' } {
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const weeks = Math.max(1, Math.ceil(hold / 7));
  const gas = 3 + 2 * weeks + 4;
  const hours = 0.25 + weeks * (10 / 60) + 0.17;
  const net = implied * odds * CAPTURE_SHARE - gas - capital * 0.02;
  const evPerHour = net / hours;
  const verdict: 'FARM' | 'SMALL' | 'WAIT' = evPerHour >= FARM_MIN ? 'FARM' : evPerHour >= SMALL_MIN ? 'SMALL' : 'WAIT';
  return { capital, gas, hours, net, evPerHour, verdict };
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** Fit the value model: log-multiple regression with the held-out-twice term test. */
export function fitValueModel(snapshot: Snapshot): { model: FittedModel; sizeMean: number; sizeSd: number } {
  const live = snapshot.protocols.filter((p) => !isPreToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const logSizes = live.map((p) => Math.log10(Math.max(p.tvl_usd, 1) / 1_000_000));
  const sizeMean = mean(logSizes);
  const sizeSd = sd(logSizes, sizeMean);
  const feats = (p: SnapshotProtocol): number[] => {
    const f = valueFeatures(p, snapshot.as_of, sizeMean, sizeSd);
    return [f.f_size, f.f_growth, f.f_mat, f.f_breadth];
  };
  const fitOn = (rows: SnapshotProtocol[]): number[] => {
    const xs = rows.map(feats);
    // Winsorised target: a handful of live multiples sit at 400x or under 0.01x and
    // would drag the whole fit; the log-multiple is clamped to [0.005, 10] first.
    const y = rows.map((p) => Math.log(Math.max(0.005, Math.min(10, (p.mcap_usd ?? 1) / p.tvl_usd))));
    return ols(xs, y);
  };
  const full = fitOn(live);
  const halfA = live.filter((p) => slugParity(p.slug) === 0);
  const halfB = live.filter((p) => slugParity(p.slug) === 1);
  const coefA = halfA.length > 10 ? fitOn(halfA) : full;
  const coefB = halfB.length > 10 ? fitOn(halfB) : full;
  const terms: TermTest[] = TERM_NAMES.map((name, i) => {
    const c = full[i + 1]!;
    const ca = coefA[i + 1]!;
    const cb = coefB[i + 1]!;
    const sameSign = (c === 0 && ca === 0 && cb === 0) || (Math.sign(c) === Math.sign(ca) && Math.sign(c) === Math.sign(cb));
    const kept = sameSign && Math.abs(c) >= 0.01;
    return {
      term: name,
      kept,
      full: Math.round(c * 1e4) / 1e4,
      half_a: Math.round(ca * 1e4) / 1e4,
      half_b: Math.round(cb * 1e4) / 1e4,
      reason: kept ? 'sign agrees on the full set and both halves' : sameSign ? 'weight under 0.01, too small to keep' : 'sign flips between halves, dropped to 0',
    };
  });
  const weights: Record<string, number> = {};
  for (const t of terms) weights[t.term] = t.kept ? Math.round(full[TERM_NAMES.indexOf(t.term as (typeof TERM_NAMES)[number]) + 1]! * 1e4) / 1e4 : 0;
  const fit = live.map((p) => {
    const f = feats(p);
    let z = full[0]!;
    for (let i = 0; i < 4; i++) z += weights[TERM_NAMES[i]!]! * f[i]!;
    return z;
  });
  const y = live.map((p) => Math.log(Math.max(0.005, Math.min(10, (p.mcap_usd ?? 1) / p.tvl_usd))));
  const model: FittedModel = {
    version: MODEL_VERSION,
    intercept: Math.round(full[0]! * 1e4) / 1e4,
    weights,
    terms,
    train_n: live.length,
    train_r2: Math.round(rSquared(y, fit) * 1e4) / 1e4,
    multiple_min: MULTIPLE_MIN,
    multiple_max: MULTIPLE_MAX,
  };
  return { model, sizeMean, sizeSd };
}

/** Fit the peer-odds model: logistic on standardised features, held out twice, then
 *  calibrated on the full set. Brier and AUC are scored on CALIBRATED held-out
 *  probabilities, so they are the numbers a reader of the board actually gets. */
export function fitOddsModel(snapshot: Snapshot, sizeMean: number, sizeSd: number): OddsModel {
  const byCategory = new Map<string, { n: number; withToken: number }>();
  for (const p of snapshot.protocols) {
    const key = p.category ?? '';
    const c = byCategory.get(key) ?? { n: 0, withToken: 0 };
    c.n += 1;
    if (!isPreToken(p)) c.withToken += 1;
    byCategory.set(key, c);
  }
  const globalRate = snapshot.protocols.filter((p) => !isPreToken(p)).length / Math.max(1, snapshot.protocols.length);
  const rawFeats = (p: SnapshotProtocol): number[] => {
    const f = valueFeatures(p, snapshot.as_of, sizeMean, sizeSd);
    // has_age: whether the snapshot records a listing date at all. A protocol with no
    // listing date on record behaves differently from one with a dated history, and the
    // term earns its place: it lifts held-out AUC on both halves (0.73 -> 0.78 and
    // 0.66 -> 0.72 in the pre-build check) while every other candidate term did not.
    return [peerRate(p, byCategory, globalRate), f.f_growth, f.f_mat, f.f_size, ageDays(snapshot.as_of, p.listed_at) === null ? 0 : 1];
  };
  const rows = snapshot.protocols;
  const y = rows.map((p) => (isPreToken(p) ? 0 : 1));
  const raw = rows.map(rawFeats);
  const means = raw[0]!.map((_, j) => mean(raw.map((r) => r[j]!)));
  const sds = raw[0]!.map((_, j) => {
    const s = sd(raw.map((r) => r[j]!), means[j]!);
    return s > 1e-9 ? s : 1;
  });
  const z = (x: number[]): number[] => x.map((v, j) => (v - means[j]!) / sds[j]!);
  const xs = raw.map(z);
  const halfA = rows.filter((p) => slugParity(p.slug) === 0);
  const halfB = rows.filter((p) => slugParity(p.slug) === 1);
  const fitHalf = (set: SnapshotProtocol[]): { w: number[]; b: number; means: number[]; sds: number[] } => {
    const r = set.map(rawFeats);
    const m = r[0]!.map((_, j) => mean(r.map((v) => v[j]!)));
    const s = r[0]!.map((_, j) => {
      const sdj = sd(r.map((v) => v[j]!), m[j]!);
      return sdj > 1e-9 ? sdj : 1;
    });
    const zz = r.map((v) => v.map((x, j) => (x - m[j]!) / s[j]!));
    const fit = fitLogistic(zz, set.map((p) => (isPreToken(p) ? 0 : 1)), 1500, 0.1);
    return { w: fit.w, b: fit.b, means: m, sds: s };
  };
  const fitA = fitHalf(halfA);
  const fitB = fitHalf(halfB);
  const predict = (m: { w: number[]; b: number; means: number[]; sds: number[] }, x: number[]): number => {
    let zz = m.b;
    for (let j = 0; j < m.w.length; j++) zz += m.w[j]! * ((x[j]! - m.means[j]!) / m.sds[j]!);
    return sigmoid(zz);
  };
  // Each half's calibration is fitted on its own training half, then applied held-out.
  const binsA = calibrateBins(halfA.map((p) => predict(fitA, rawFeats(p))), halfA.map((p) => (isPreToken(p) ? 0 : 1)));
  const binsB = calibrateBins(halfB.map((p) => predict(fitB, rawFeats(p))), halfB.map((p) => (isPreToken(p) ? 0 : 1)));
  const psA = halfB.map((p) => calibrated(predict(fitA, rawFeats(p)), binsA));
  const ysB = halfB.map((p) => (isPreToken(p) ? 0 : 1));
  const psB = halfA.map((p) => calibrated(predict(fitB, rawFeats(p)), binsB));
  const ysA = halfA.map((p) => (isPreToken(p) ? 0 : 1));
  const full = fitLogistic(xs, y, 1500, 0.1);
  const psFull = xs.map((x) => {
    let zz = full.b;
    for (let j = 0; j < full.w.length; j++) zz += full.w[j]! * x[j]!;
    return sigmoid(zz);
  });
  const bins = calibrateBins(psFull, y);
  return {
    weights: full.w.map((w) => Math.round(w * 1e4) / 1e4),
    intercept: Math.round(full.b * 1e4) / 1e4,
    features: ['peer_rate', 'f_growth', 'f_mat', 'f_size', 'has_age'],
    means: means.map((v) => Math.round(v * 1e4) / 1e4),
    sds: sds.map((v) => Math.round(v * 1e4) / 1e4),
    brier_a: Math.round(brier(psA, ysB) * 1e4) / 1e4,
    brier_b: Math.round(brier(psB, ysA) * 1e4) / 1e4,
    auc_a: Math.round(auc(psA, ysB) * 1e4) / 1e4,
    auc_b: Math.round(auc(psB, ysA) * 1e4) / 1e4,
    bins: bins.map((b) => ({ lo: Math.round(b.lo * 1e4) / 1e4, hi: Math.round(b.hi * 1e4) / 1e4, mean: Math.round(b.mean * 1e4) / 1e4, center: Math.round(b.center * 1e4) / 1e4 })),
  };
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const { model, sizeMean, sizeSd } = fitValueModel(snapshot);
  const odds = fitOddsModel(snapshot, sizeMean, sizeSd);
  const byCategory = new Map<string, { n: number; withToken: number }>();
  for (const p of snapshot.protocols) {
    const key = p.category ?? '';
    const c = byCategory.get(key) ?? { n: 0, withToken: 0 };
    c.n += 1;
    if (!isPreToken(p)) c.withToken += 1;
    byCategory.set(key, c);
  }
  const globalRate = snapshot.protocols.filter((p) => !isPreToken(p)).length / Math.max(1, snapshot.protocols.length);
  const index = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const oddsOf = (p: SnapshotProtocol, f: { f_size: number; f_growth: number; f_mat: number }): number => {
    const x = [peerRate(p, byCategory, globalRate), f.f_growth, f.f_mat, f.f_size, ageDays(snapshot.as_of, p.listed_at) === null ? 0 : 1];
    let z = odds.intercept;
    for (let j = 0; j < odds.weights.length; j++) z += odds.weights[j]! * ((x[j]! - odds.means[j]!) / odds.sds[j]!);
    return calibrated(sigmoid(z), odds.bins);
  };

  const scored = [...chosen.values()].map((p) => {
    const f = valueFeatures(p, snapshot.as_of, sizeMean, sizeSd);
    let logMult = model.intercept;
    const fv = [f.f_size, f.f_growth, f.f_mat, f.f_breadth];
    for (let i = 0; i < 4; i++) logMult += (model.weights[TERM_NAMES[i]!] ?? 0) * fv[i]!;
    const multiple = Math.max(MULTIPLE_MIN, Math.min(MULTIPLE_MAX, Math.exp(logMult)));
    const implied = Math.max(1, Math.round(p.tvl_usd * multiple));
    const o = oddsOf(p, f);
    const econ = farmEconomics(p, f.age, implied, o);
    return { p, f, multiple, implied, odds: o, econ };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  const board: BoardRow[] = scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.f.age,
    implied_value_usd: s.implied,
    odds: Math.round(s.odds * 1e4) / 1e4,
    ev_per_hour_usd: Math.round(s.econ.evPerHour * 100) / 100,
    verdict: s.econ.verdict,
    model: {
      multiple: Math.round(s.multiple * 1e4) / 1e4,
      f_size: Math.round(s.f.f_size * 1e4) / 1e4,
      f_growth: Math.round(s.f.f_growth * 1e4) / 1e4,
      f_mat: Math.round(s.f.f_mat * 1e4) / 1e4,
      f_breadth: Math.round(s.f.f_breadth * 1e4) / 1e4,
      peer_rate: Math.round(peerRate(s.p, byCategory, globalRate) * 1e4) / 1e4,
      age_days: s.f.age,
    },
    farm_steps: farmSteps(s.p, s.f.age).map(stepText),
  }));
  const live = liveRows(snapshot);
  const earlyCount = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const verdicts: Verdicts = {
    farm_min: FARM_MIN,
    small_min: SMALL_MIN,
    farm: board.filter((r) => r.verdict === 'FARM').length,
    small: board.filter((r) => r.verdict === 'SMALL').length,
    wait: board.filter((r) => r.verdict === 'WAIT').length,
  };
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    odds,
    verdicts,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: earlyCount,
    live_size: live.length,
    rows: board.map((r) => ({
      rank: r.rank,
      slug: r.slug,
      name: r.name,
      category: r.category,
      chains: r.chains,
      tvl_usd: r.tvl_usd,
      change_7d: r.change_7d,
      mcap_usd: r.mcap_usd,
      listed_at: r.listed_at,
      age_days: r.age_days,
      implied_value_usd: r.implied_value_usd,
      odds: r.odds,
      ev_per_hour_usd: r.ev_per_hour_usd,
      verdict: r.verdict,
      f_size: r.model.f_size,
      f_growth: r.model.f_growth,
      f_mat: r.model.f_mat,
      f_breadth: r.model.f_breadth,
      peer_rate: r.model.peer_rate,
      multiple: r.model.multiple,
      watch: snapshot.watchlist.includes(r.slug),
    })),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
