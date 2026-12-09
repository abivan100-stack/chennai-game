/**
 * Anna Travels (Chapter 3): autos you own that hired drivers run for you. Each game day every
 * auto with a driver earns a day's takings; the driver keeps DRIVER_SHARE and you get the rest
 * (into the bank). Drivers have a trait that trades income for trouble: no-shows, police fines,
 * breakdowns. Once the fleet grows, Ganesh (Kandasamy's nephew, the rival fleet) makes trouble.
 * Pure logic: `rand` can be passed in so scripts/check.ts can test it.
 */

export type Trait = 'honest' | 'fast' | 'lazy';
/** What a fleet unit is: autos from Chapter 3; cabs and delivery vans from Chapter 4. */
export type UnitKind = 'auto' | 'cab' | 'van';
/** Price, takings multiplier (a cab / van earns more than an auto), name and icon per unit kind. */
export const UNITS: Record<UnitKind, { price: number; mult: number; name: string; icon: string }> = {
  auto: { price: 8000, mult: 1, name: 'Auto', icon: '🛺' },
  cab: { price: 25000, mult: 2.2, name: 'Cab', icon: '🚕' },
  van: { price: 30000, mult: 2.8, name: 'Delivery van', icon: '🚐' },
};
/** The Guindy warehouse lease (Chapter 4): the base the delivery vans run from. */
export const WAREHOUSE_PRICE = 15000;
/** The Tidel staff bus contract (story mission 'staffbus'): paid every day. */
export const BUS_CONTRACT = 3000;

export interface Driver {
  id: string;
  name: string;
  trait: Trait;
  blurb: string;
}

export const FLEET_AUTO_PRICE = UNITS.auto.price;
export const DRIVER_SHARE = 0.5;
/** A day's takings per trait, and the chance of each kind of trouble. */
export const TRAITS: Record<Trait, { takings: number; noShow: number; fine: number; breakdown: number; label: string }> = {
  honest: { takings: 1800, noShow: 0.05, fine: 0.02, breakdown: 0.05, label: 'Honest: steady, careful' },
  fast: { takings: 2500, noShow: 0.05, fine: 0.2, breakdown: 0.12, label: 'Fast: earns more, collects fines + dents' },
  lazy: { takings: 1100, noShow: 0.25, fine: 0.05, breakdown: 0.05, label: 'Lazy: cheap to keep, often missing' },
};
export const FINE = 300;
export const REPAIR = 800;
/** Ganesh starts making trouble once you run this many autos; chance per day. */
export const RIVAL_FROM = 2;
export const RIVAL_CHANCE = 0.12;
export const RIVAL_COST = 500;
/** The Tidel staff contract (story mission 'tidel') lifts every driver's takings. */
export const CONTRACT_BONUS = 1.2;

export const DRIVERS: Driver[] = [
  { id: 'murugan', name: 'Murugan', trait: 'honest', blurb: '20 years on Mylapore roads. Never misses a day.' },
  { id: 'selvam', name: 'Selvam', trait: 'fast', blurb: 'Knows every shortcut. Also every traffic police.' },
  { id: 'babu', name: 'Babu', trait: 'lazy', blurb: 'Nice fellow. Sleeps till 10.' },
  { id: 'jaya', name: 'Jayalakshmi', trait: 'honest', blurb: 'The first woman auto driver at the stand. Regulars love her.' },
  { id: 'rocky', name: 'Rocky Raja', trait: 'fast', blurb: 'Drives like a film chase. Passengers tip, police fine.' },
  { id: 'kumar', name: 'Kumar', trait: 'lazy', blurb: 'Says he is on the way. He is not on the way.' },
  { id: 'fathima', name: 'Fathima', trait: 'honest', blurb: 'Ex-call-taxi driver. Knows every Tidel shift by heart.' },
  { id: 'arul', name: 'Arul', trait: 'fast', blurb: 'Learnt driving on lorries. Nothing scares him, including red lights.' },
  { id: 'david', name: 'David', trait: 'honest', blurb: 'Drove the hotel vans for 10 years. Never a scratch.' },
  { id: 'sundar', name: 'Sundar', trait: 'lazy', blurb: 'Cheerful, chatty, and always on a tea break.' },
];

export interface FleetAuto {
  driver: string | null;
  /** Missing in older saves: an auto. */
  kind?: UnitKind;
}

export interface DayReport {
  income: number; // to you, after the drivers' share and costs (can be negative)
  lines: string[];
}

const driver = (id: string) => DRIVERS.find((d) => d.id === id)!;
const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

export class Fleet {
  autos: FleetAuto[] = [];
  /** Everything the fleet has paid you so far. */
  earned = 0;
  /** Last game day settled (each day is settled once). */
  private seen: number | null = null;
  /** Won the Tidel contract: takings x CONTRACT_BONUS. */
  contract = false;
  /** Ganesh warned off by the police (story mission 'complaint'): no more slashed tyres. */
  peace = false;
  /** Leased the Guindy warehouse (Chapter 4). */
  warehouse = false;
  /** Won the Tidel staff bus contract (Chapter 4). */
  busContract = false;

  get hired() {
    return this.autos.filter((a) => a.driver).map((a) => a.driver!);
  }

  /** Drivers you could still hire. */
  get candidates() {
    return DRIVERS.filter((d) => !this.hired.includes(d.id));
  }

  buy(kind: UnitKind = 'auto') {
    this.autos.push({ driver: null, kind });
  }

  /** How many units of a kind you run. */
  count(kind: UnitKind) {
    return this.autos.filter((a) => (a.kind ?? 'auto') === kind).length;
  }

  hire(i: number, id: string) {
    if (!this.autos[i] || this.hired.includes(id) || !DRIVERS.some((d) => d.id === id)) return false;
    this.autos[i].driver = id;
    return true;
  }

  fire(i: number) {
    if (this.autos[i]) this.autos[i].driver = null;
  }

  /** Start counting days from `day` (call once the business opens). */
  open(day: number) {
    if (this.seen === null) this.seen = day;
  }

  /** New game day: settle every day since the last one. Null if nothing to settle. */
  tick(day: number, rand: () => number = Math.random): DayReport | null {
    if (this.seen === null || day <= this.seen) return null;
    const out: DayReport = { income: 0, lines: [] };
    for (let d = this.seen + 1; d <= day; d++) {
      const r = this.settle(rand);
      out.income += r.income;
      out.lines.push(...r.lines);
    }
    this.seen = day;
    this.earned += Math.max(0, out.income);
    return out;
  }

  private settle(rand: () => number): DayReport {
    const r: DayReport = { income: 0, lines: [] };
    if (this.busContract) {
      r.income += BUS_CONTRACT;
      r.lines.push(`🚌 Tidel staff bus contract: ${rupees(BUS_CONTRACT)}.`);
    }
    const rival = !this.peace && this.autos.length >= RIVAL_FROM && rand() < RIVAL_CHANCE;
    const target = this.autos.findIndex((a) => a.driver); // the first one on the road (an idle one can't be hit)
    this.autos.forEach((a, i) => {
      if (!a.driver) return;
      const dr = driver(a.driver);
      const t = TRAITS[dr.trait];
      const unit = UNITS[a.kind ?? 'auto'];
      if (rival && i === target) {
        r.income -= RIVAL_COST;
        r.lines.push(`🔪 Ganesh's men slashed the tyres on ${dr.name}'s auto. No takings today, ${rupees(RIVAL_COST)} for new tyres.`);
        return;
      }
      if (rand() < t.noShow) {
        r.lines.push(`😴 ${dr.name} didn't turn up today.`);
        return;
      }
      let net = t.takings * unit.mult * (this.contract ? CONTRACT_BONUS : 1) * (0.8 + rand() * 0.4) * (1 - DRIVER_SHARE);
      let note = '';
      if (rand() < t.fine) {
        net -= FINE;
        note += ` Police fine ${rupees(FINE)}.`;
      }
      if (rand() < t.breakdown) {
        net -= REPAIR;
        note += ` Breakdown, repair ${rupees(REPAIR)}.`;
      }
      r.income += net;
      r.lines.push(`${unit.icon} ${dr.name}: ${rupees(net)} to you.${note}`);
    });
    r.income = Math.round(r.income);
    return r;
  }

  snapshot() {
    return { autos: this.autos.map((a) => ({ ...a })), earned: this.earned, seen: this.seen, contract: this.contract, peace: this.peace, warehouse: this.warehouse, busContract: this.busContract };
  }

  restore(s: { autos: FleetAuto[]; earned: number; seen: number | null; contract?: boolean; peace?: boolean; warehouse?: boolean; busContract?: boolean }) {
    this.autos = s.autos.map((a) => ({ driver: a.driver && DRIVERS.some((d) => d.id === a.driver) ? a.driver : null, kind: a.kind ?? 'auto' }));
    this.earned = s.earned;
    this.seen = s.seen;
    this.contract = !!s.contract;
    this.peace = !!s.peace;
    this.warehouse = !!s.warehouse;
    this.busContract = !!s.busContract;
  }
}
