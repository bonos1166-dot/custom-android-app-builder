// Monthly settlement. Pure: every number is derived from the inputs, in minutes, and every step is listed.
import type { JustifiedMode, UnusedLeaveMode } from "../types";

export type SettlementInput = {
  /** null: the manager has not set this employee's obligation for the month. */
  obligationMin: number | null;
  /** Real recorded presence (closed sessions only). */
  actualMin: number;
  lateMin: number;
  earlyMin: number;
  justifiedMin: number;
  /** Real hours of unjustified absence, recorded once. */
  unjustifiedMin: number;
  leaveUsedDays: number;
  leaveQuotaDays: number;
  /** Value of one day, for leave. */
  dailyMin: number;
  /** null: the manager has not decided yet. */
  overtimeApprovedMin: number | null;
  hourlyRate: number | null;
  policy: {
    usedLeavePaid: boolean;
    justifiedMode: JustifiedMode;
    unusedLeaveMode: UnusedLeaveMode;
    penaltyOnLateEarly: boolean;
    overtimeRequiresApproval: boolean;
    overtimeMultiplier: number;
    financeEnabled: boolean;
  };
};

export type SettlementStep = { label: string; minutes: number; sign: "+" | "−" | "=" };

export type SettlementResult = {
  obligationSet: boolean;
  obligationMin: number;
  effectiveObligationMin: number;
  actualMin: number;
  lateMin: number;
  earlyMin: number;
  justifiedMin: number;
  unjustifiedMin: number;
  /** Extra penalty, equal to the unjustified hours: together they are the doubled effect. */
  penaltyMin: number;
  totalNegativeMin: number;
  leaveUsedDays: number;
  leaveUnusedDays: number;
  leaveUsedMin: number;
  leaveUnusedMin: number;
  /** Paid equivalents added to presence (approved leave, paid justified absence). */
  creditMin: number;
  adjustedMin: number;
  shortfallMin: number;
  overtimeInitialMin: number;
  overtimeApprovedMin: number;
  overtimePending: boolean;
  regularPayableMin: number;
  unusedLeavePayableMin: number;
  payableMin: number;
  amount: { regular: number; unusedLeave: number; overtime: number; total: number } | null;
  steps: SettlementStep[];
};

/** Pay for recorded presence alone: hours actually worked times the hourly rate. */
export function wageFor(minutes: number, hourlyRate: number): number {
  return (minutes / 60) * hourlyRate;
}

export function computeSettlement(i: SettlementInput): SettlementResult {
  const p = i.policy;
  const obligationSet = i.obligationMin != null;
  const obligationMin = i.obligationMin ?? 0;

  const unjustifiedMin = i.unjustifiedMin + (p.penaltyOnLateEarly ? i.lateMin + i.earlyMin : 0);
  // The absence itself is already missing from the recorded presence, so only the equal extra penalty is deducted.
  const penaltyMin = unjustifiedMin;

  const leaveUsedDays = Math.min(i.leaveUsedDays, i.leaveQuotaDays);
  const leaveUnusedDays = Math.max(0, i.leaveQuotaDays - leaveUsedDays);
  const leaveUsedMin = leaveUsedDays * i.dailyMin;
  const leaveUnusedMin = leaveUnusedDays * i.dailyMin;

  const leaveCredit = p.usedLeavePaid ? leaveUsedMin : 0;
  const justifiedCredit = p.justifiedMode === "paid" ? i.justifiedMin : 0;
  const creditMin = leaveCredit + justifiedCredit;

  const effectiveObligationMin = Math.max(0, obligationMin - (p.justifiedMode === "reduceObligation" ? i.justifiedMin : 0));
  const adjustedMin = Math.max(0, i.actualMin + creditMin - penaltyMin);

  const towardObligation = adjustedMin + (p.unusedLeaveMode === "creditObligation" ? leaveUnusedMin : 0);
  const shortfallMin = obligationSet ? Math.max(0, effectiveObligationMin - towardObligation) : 0;
  const overtimeInitialMin = obligationSet ? Math.max(0, adjustedMin - effectiveObligationMin) : 0;
  const decided = i.overtimeApprovedMin != null;
  const overtimeApprovedMin = p.overtimeRequiresApproval ? Math.min(i.overtimeApprovedMin ?? 0, overtimeInitialMin) : overtimeInitialMin;
  const overtimePending = p.overtimeRequiresApproval && !decided && overtimeInitialMin > 0;

  const regularPayableMin = obligationSet ? Math.min(towardObligation, effectiveObligationMin) : adjustedMin;
  const unusedLeavePayableMin = p.unusedLeaveMode === "addPayable" ? leaveUnusedMin : 0;
  const payableMin = regularPayableMin + unusedLeavePayableMin;

  let amount: SettlementResult["amount"] = null;
  if (p.financeEnabled && i.hourlyRate != null) {
    const perMin = i.hourlyRate / 60;
    const regular = regularPayableMin * perMin;
    const unusedLeave = unusedLeavePayableMin * perMin;
    const overtime = overtimeApprovedMin * perMin * p.overtimeMultiplier;
    amount = { regular, unusedLeave, overtime, total: regular + unusedLeave + overtime };
  }

  const steps: SettlementStep[] = [{ label: "حضور واقعی ثبت‌شده", minutes: i.actualMin, sign: "+" }];
  if (leaveCredit) steps.push({ label: "مرخصی استحقاقی استفاده‌شده (با حقوق)", minutes: leaveCredit, sign: "+" });
  if (justifiedCredit) steps.push({ label: "غیبت موجه (قابل پرداخت)", minutes: justifiedCredit, sign: "+" });
  if (penaltyMin) steps.push({ label: "جریمه اضافی غیبت غیرموجه", minutes: penaltyMin, sign: "−" });
  steps.push({ label: "کارکرد تعدیل‌شده", minutes: adjustedMin, sign: "=" });

  return {
    obligationSet,
    obligationMin,
    effectiveObligationMin,
    actualMin: i.actualMin,
    lateMin: i.lateMin,
    earlyMin: i.earlyMin,
    justifiedMin: i.justifiedMin,
    unjustifiedMin,
    penaltyMin,
    totalNegativeMin: unjustifiedMin + penaltyMin,
    leaveUsedDays,
    leaveUnusedDays,
    leaveUsedMin,
    leaveUnusedMin,
    creditMin,
    adjustedMin,
    shortfallMin,
    overtimeInitialMin,
    overtimeApprovedMin,
    overtimePending,
    regularPayableMin,
    unusedLeavePayableMin,
    payableMin,
    amount,
    steps,
  };
}
