/** What a stage's agency is to be paid: the decided amount plus every extra. Null when nothing is entered. */
export function stageTotal(stage) {
  const extras = stage.extraAmounts || [];
  const base = stage.agencyAmount;
  if ((base === null || base === undefined || base === '') && extras.length === 0) return null;
  return extras.reduce((sum, extra) => sum + Number(extra.amount), Number(base) || 0);
}

/** The server's rules for repeating a stage and adding money, for the standalone mock mode. */
export function applyStageChange(stage, details) {
  const { repeat, addAmount, removeExtraId, ...fields } = details;
  const next = { ...stage, ...fields };
  const today = new Date().toISOString().slice(0, 10);
  if (repeat) {
    next.repeats = [...(stage.repeats || []), { date: today, agencyName: stage.agencyName }];
    next.status = 'in progress';
  }
  if (removeExtraId) {
    next.extraAmounts = (next.extraAmounts || []).filter((extra) => extra.id !== removeExtraId);
  }
  if (addAmount) {
    const noTotalYet = next.agencyAmount === null || next.agencyAmount === undefined || next.agencyAmount === '';
    if (noTotalYet && !repeat && !(stage.repeats || []).length) {
      next.agencyAmount = Number(addAmount);
    } else {
      next.extraAmounts = [...(next.extraAmounts || []), { id: `x${Date.now()}`, amount: Number(addAmount), date: today }];
    }
  }
  next.totalAmount = stageTotal(next);
  return next;
}
