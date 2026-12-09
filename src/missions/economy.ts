/**
 * Money: cash from fares, and Uncle's loan from Kandasamy the moneylender, repaid a little every
 * day. Pure logic (no DOM / three.js) so scripts/check.ts can test it.
 */
export const LOAN_TOTAL = 5000;
export const DAILY_DUE = 500;
/** Missed days in a row before Kandasamy takes the auto. */
export const SEIZE_AFTER = 3;
/** His fee for the trouble, on top of the overdue amount, to get the auto back. */
export const SEIZE_PENALTY = 500;

export class Economy {
  cash = 0;
  loan = LOAN_TOTAL;
  rides = 0;
  earnedToday = 0;
  paidToday = 0;
  /** Days in a row the daily amount wasn't paid. */
  missedDays = 0;
  /** Kandasamy has taken the auto (too many missed days). */
  seized = false;
  /** Money in the bank: safe from pickpockets, and fines come out of it before the kadan grows. */
  savings = 0;
  private day: number | null = null;

  earn(amount: number) {
    this.cash += amount;
    this.earnedToday += amount;
    this.rides++;
  }

  /** Buy something: cash first, the rest from the bank. False (nothing paid) if both together fall short. */
  spend(amount: number) {
    if (this.cash + this.savings < amount) return false;
    const fromCash = Math.min(this.cash, amount);
    this.cash -= fromCash;
    this.savings -= amount - fromCash;
    return true;
  }

  /**
   * The last part of the kadan that can't be paid in cash: the story's last ride settles it
   * (set by the game each frame; 0 = all of it can be paid). No daily due on it either.
   */
  hold = 0;
  /** False once the RC book is yours (Chapter 2 on): no daily due shown or collected (set by the game each frame). */
  collect = true;

  /** Pay towards the loan; limited by cash and what's owed (above `hold`). Returns the amount actually paid. */
  pay(amount: number) {
    const paid = Math.max(0, Math.min(amount, this.cash, this.loan - this.hold));
    this.cash -= paid;
    this.loan -= paid;
    this.paidToday += paid;
    return paid;
  }

  /**
   * A fine or bill: paid from cash as far as it goes; whatever's left is added to the loan
   * (Kandasamy covers it, at his price). Returns what was paid now and what went on the loan.
   */
  charge(amount: number) {
    const fromCash = Math.max(0, Math.min(amount, this.cash));
    this.cash -= fromCash;
    const fromBank = Math.max(0, Math.min(amount - fromCash, this.savings));
    this.savings -= fromBank;
    const paid = fromCash + fromBank;
    const owed = amount - paid;
    this.loan += owed;
    return { paid, owed };
  }

  /** Put cash in the bank (all of it by default). Returns the amount moved. */
  deposit(amount = this.cash) {
    const n = Math.max(0, Math.min(amount, this.cash));
    this.cash -= n;
    this.savings += n;
    return n;
  }

  withdraw(amount: number) {
    const n = Math.max(0, Math.min(amount, this.savings));
    this.savings -= n;
    this.cash += n;
    return n;
  }

  /** Knocked out on the street: someone lifts a share of the cash in your pocket (not the bank). */
  pickpocket(share: number) {
    const n = Math.floor(this.cash * share);
    this.cash -= n;
    return n;
  }

  /** The overdue amount (never more than is still owed) that redeeming takes off the loan. */
  private get overdue() {
    // Above `hold`: redeeming must never pay off the part only the last ride settles.
    return Math.min(this.missedDays * DAILY_DUE, Math.max(0, this.loan - this.hold));
  }

  /** To get a seized auto back: the overdue days plus his penalty. */
  get redeemCost() {
    return this.overdue + SEIZE_PENALTY;
  }

  /**
   * Pay to get the auto back: the overdue part goes off the loan, the penalty doesn't. Paid from
   * cash, then the bank; if that falls short he adds the rest to the kadan (without the auto
   * you can't earn, so refusing would leave you stuck for good). False if it isn't seized.
   */
  redeem() {
    if (!this.seized) return false;
    const cost = this.redeemCost;
    this.loan -= this.overdue;
    this.charge(cost);
    this.paidToday = DAILY_DUE; // today's counts as settled
    this.missedDays = 0;
    this.seized = false;
    return true;
  }

  /** Plain data for the save file. */
  snapshot() {
    const { cash, loan, rides, earnedToday, paidToday, missedDays, day, seized, savings } = this;
    return { cash, loan, rides, earnedToday, paidToday, missedDays, day, seized, savings };
  }

  restore(s: ReturnType<Economy['snapshot']>) {
    Object.assign(this, s);
  }

  /** Still owed for today. */
  get dueToday() {
    if (!this.collect) return 0;
    const owed = this.loan - this.hold;
    return owed > 0 ? Math.max(0, Math.min(DAILY_DUE, owed) - this.paidToday) : 0;
  }

  get paidOff() {
    return this.loan <= 0;
  }

  /**
   * Call with the current (IST) day number. On a new day, settles yesterday: returns
   * 'missed' if the daily amount wasn't paid, 'ok' if it was, null if the day hasn't changed.
   * collect = false once the RC book is yours (Chapter 2 on): any kadan left (fines you couldn't
   * cover) is a plain debt with no daily due and no seizure.
   */
  tickDay(day: number, collect = this.collect): 'missed' | 'ok' | null {
    if (this.day === null) this.day = day;
    if (day === this.day) return null;
    // While he has the auto there's nothing to earn with: the overdue stops growing.
    this.collect = collect;
    const missed = collect && !this.seized && this.dueToday > 0;
    this.missedDays = !collect ? 0 : this.seized ? this.missedDays : missed ? this.missedDays + 1 : 0;
    if (this.missedDays >= SEIZE_AFTER && this.loan > 0) this.seized = true;
    this.day = day;
    this.earnedToday = 0;
    this.paidToday = 0;
    return missed ? 'missed' : 'ok';
  }
}
