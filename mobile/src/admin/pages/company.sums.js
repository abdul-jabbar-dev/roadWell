// What the company pages (branches, team, settings, billing) work out without the phone. Tested in test/admin-company.test.js.

/** A word with places to fill: fill('{n} buses', { n: 3 }). A place without a value stays empty. */
export const fill = (text, values = {}) => String(text ?? '').replace(/\{(\w+)\}/g, (_, k) => (values[k] == null ? '' : String(values[k])));

/** The short code of a new branch, made from its name, like the web: 'UTT-03'. Never one that is taken. */
export function codeOf(name, branches = []) {
  const word = String(name ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);
  let n = branches.length + 1, code;
  do code = `${word || 'BR'}-${String(n++).padStart(2, '0')}`; while (branches.some((b) => b.code === code));
  return code;
}
/** What the server takes as a branch code: 2 to 12 letters, digits or -. */
export const goodCode = (code) => /^[A-Z0-9-]{2,12}$/.test(String(code ?? '').trim().toUpperCase());

const LATE_SEC = 120; // the web's limit (web/src/TripCard.jsx)
export const isLate = (b) => !!b.online && !b.link && !b.paused && !b.waiting && b.delaySec > LATE_SEC;
/**
 * How a branch is now, from its live vehicles: [tone, word key, count]. The same order as the web: paused, broken, late,
 * all on time, waiting for the driver, no trip.
 */
export function branchState(branch, buses = []) {
  if (branch?.status === 'paused') return ['done', 'coStPaused', 0];
  const mine = buses.filter((x) => x.branchId === branch?.id);
  const broken = mine.filter((x) => x.status === 'broken').length;
  if (broken) return ['bad', 'coStBroken', broken];
  const late = mine.filter((x) => x.trip && isLate(x)).length;
  if (late) return ['warn', 'coStLate', late];
  if (mine.some((x) => x.trip && x.online && !x.waiting)) return ['ok', 'coStOnTime', 0];
  if (mine.some((x) => x.trip)) return ['warn', 'coStWaiting', 0];
  return ['done', 'coStNoTrip', 0];
}
/** The counts of a branch: from the live vehicles when there are any, else from the answer of the server. */
export function branchCounts(branch, buses = []) {
  const mine = buses.filter((x) => x.branchId === branch?.id);
  if (!mine.length) return { buses: branch?.buses ?? 0, onRoad: branch?.onRoad ?? 0 };
  return { buses: mine.filter((x) => !x.guest).length, onRoad: mine.filter((x) => x.trip).length };
}

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PHONE = /^\+?[\d -]{6,20}$/;
/** The first fault of a new team member, as a word key, or ''. */
export function personFault({ name, email, password, phone }) {
  if (String(name ?? '').trim().length < 2) return 'coNameShort';
  if (!EMAIL.test(String(email ?? '').trim())) return 'coBadEmail';
  if (String(password ?? '').length < 8) return 'coPassShort';
  if (phone && !PHONE.test(String(phone).trim())) return 'badPhone';
  return '';
}
/** The body of PUT /admin/users/:id/access, and of `access` in POST /admin/users. A company admin has no branches. */
export function accessOf(level, ids, trackAll) {
  const scoped = level !== 'company';
  return { level, branch_ids: scoped ? [...new Set(ids ?? [])] : [], track_all: scoped && !!trackAll, vendor_id: null };
}
/** A team member is shown in a branch when they work there; a company admin works in all. `branch`: an id, or null for all. */
export const inBranch = (p, branch) => branch == null || p.level === 'company' || (p.branchIds ?? []).includes(branch);

/** The levels that can be given here, with the key of their name and of what they may do. */
export const LEVELS = [['company', 'lvCompany', ['coAbCompany']], ['branch', 'lvBranch', ['coAbBranch1', 'coAbBranch2', 'coAbBranch3', 'coAbBranch4']], ['dispatcher', 'lvDispatcher', ['coAbDisp1', 'coAbDisp2', 'coAbDisp3']]];

/** Who may do what: the same matrix as web/src/roles.js, as word keys. Columns: company, branch, dispatcher, vendor, driver, rider. */
export const ROLES = ['lvCompany', 'lvBranch', 'lvDispatcher', 'lvVendor', 'coRoleDriver', 'coRoleRider'];
const Y = 'coMayYes', N = 'coMayNo', OB = 'coMayOwnBranch', V = 'coMayView';
export const MATRIX = [
  ['coPmBranch', Y, N, N, N, N, N],
  ['coPmBilling', Y, N, N, N, N, N],
  ['coPmTeam', Y, N, N, N, N, N],
  ['coPmSettings', Y, OB, N, N, N, N],
  ['coPmRoutes', Y, OB, V, N, V, V],
  ['coPmBuses', Y, OB, N, N, N, N],
  ['coPmPeople', Y, OB, N, 'coMayOwnDrivers', N, N],
  ['coPmLetIn', Y, OB, OB, N, N, N],
  ['coPmTrips', Y, OB, OB, N, 'coMayOwnTrip', N],
  ['coPmTypes', Y, V, V, N, N, N],
  ['coPmParcels', Y, OB, OB, N, 'coMayHandsOver', N],
  ['coPmSeats', Y, OB, OB, N, 'coMayOwnTrip', 'coMayOwnSeat'],
  ['coPmNotice', Y, OB, OB, N, N, N],
  ['coPmBreakdown', Y, OB, N, N, 'coMayOwnBus', N],
  ['coPmHistory', Y, OB, OB, 'coMayOwnTrips', 'coMayOwnTrips', N],
  ['coPmFollow', Y, 'coMayIfAllowed', 'coMayIfAllowed', N, N, N],
  ['coPmSchedules', Y, OB, OB, N, N, N],
  ['coPmHolidays', Y, OB, N, N, N, N],
  ['coPmFuel', Y, OB, N, N, 'coMayOwnBus', N],
  ['coPmCosts', Y, OB, N, N, N, N],
  ['coPmVendors', Y, V, N, 'coMayOwnBill', N, N],
];

/** The rules of trips, as the server keeps them (server/src/rules.js): [key, levels, unit word key or null]. */
export const RULES = [
  ['route', ['off', 'warn', 'stop'], null],
  ['branch', ['off', 'warn', 'stop'], null],
  ['vehicle_paper', ['off', 'warn', 'stop'], null],
  ['driver_paper', ['off', 'warn', 'stop'], null],
  ['service', ['off', 'warn', 'stop'], null],
  ['rest', ['off', 'warn', 'stop'], 'coUnitMin'],
  ['overlap', ['off', 'warn', 'stop'], 'coUnitMin'],
  ['hours', ['off', 'warn', 'stop'], 'coUnitHours'],
  ['parcel_branch', ['off', 'stop'], null],
  ['speed', ['off', 'warn'], 'coUnitKmh'],
];
/** A number for a rule: a whole number from 1 to 1440, else null. */
export function ruleValue(text, toNumber = Number) {
  const n = toNumber(text);
  return Number.isInteger(n) && n >= 1 && n <= 1440 ? n : null;
}

/** 'HH:MM' with two digits, as the server wants a time; null when it is none. `minutes`: minutes after midnight. */
export const hhmm = (minutes) => (minutes == null ? null : `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`);
/** A new shift of duty, checked like the server does: the first fault as a word key, or ''. */
export function shiftFault(shift, shifts = []) {
  if (!String(shift.name ?? '').trim()) return 'required';
  if (!shift.from || !shift.to) return 'badTime';
  if (shift.from === shift.to) return 'coShiftSame';
  if (shifts.some((s) => s.name.toLowerCase() === shift.name.trim().toLowerCase())) return 'coShiftTwice';
  if (shifts.length >= 10) return 'coShiftMany';
  return '';
}
/** The usual check-out for the server: { kind: 'time', at }, { kind: 'hours', hours } or null (the office writes it). */
export function checkoutOf(kind, at, hours) {
  if (kind === 'time') return at ? { kind, at } : undefined;
  if (kind === 'hours') return Number.isFinite(hours) && hours >= 1 && hours <= 16 ? { kind, hours } : undefined;
  return null;
}

/** One sentence about the plan, or null while there is nothing to say: [word key, the day it is about]. Like web/src/money.js. */
export function reminderOf(b) {
  if (!b) return null;
  if (b.state === 'expired') return ['coBillStopped', b.until - 1];
  if (b.state === 'grace') return ['coBillGrace', b.until - 1, b.cutoff - 1];
  if (b.daysLeft <= (b.remindDays ?? 2)) return [b.state === 'trial' ? 'coBillTrialEnds' : 'coBillPlanEnds', b.until - 1];
  return null;
}
/** What to ask the server the price of, or null while a number is missing. It works out every sum; the phone only shows it. */
export function wishOf(kind, days, buses) {
  const whole = (v) => /^[0-9]{1,4}$/.test(String(v).trim()) && Number(v) > 0;
  if (!whole(buses) || (kind === 'daily' && !whole(days))) return null;
  return kind === 'add' ? `kind=add&buses=${Number(buses)}` : `plan=${kind}&buses=${Number(buses)}${kind === 'daily' ? `&days=${Number(days)}` : ''}`;
}
export const PLAN_WORD = { daily: 'coPlDaily', monthly: 'coPlMonthly', enterprise: 'coPlBig', add: 'coPlAdd' };
/** Why the server gives no price: its code, in the words of the app. */
export const NO_PRICE = { days: 'coNoDays', too_many_buses: 'coNoBuses', too_few_buses: 'coTooFew', branches: 'coOneBranch', no_plan: 'coNoRunning', not_begun: 'coNoRunning' };
export const BILL_LINE = { buses: 'coLnBuses', more: 'coLnBuses', offer: 'coLnOffer' };
export const BILL_STATE = { trial: ['plan', 'coBsTrial'], paid: ['ok', 'coBsPaid'], grace: ['warn', 'coBsDue'], expired: ['bad', 'coBsStopped'] };
export const METHOD = { bkash: 'bKash', nagad: 'Nagad', bank: 'coPayBank', cash: 'coPayCash', free: 'coPayFree' };
