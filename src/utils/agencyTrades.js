/** Words that mean the same kind of work, however the stage or the trade is written. */
const WORK_KINDS = [
  ['clean'],
  ['ceiling'],
  ['carpent', 'woodwork'],
  ['tile', 'tiling'],
  ['plumb'],
  ['electric'],
  ['glass'],
  ['finish', 'wallpaper', 'curtain'],
  ['fabricat'],
  ['civil', 'masonry'],
  ['artist'],
  ['paint'],
];

const kindsOf = (text) =>
  WORK_KINDS.flatMap((words, index) => (words.some((word) => text.includes(word)) ? [index] : []));

const clean = (text) => String(text || '').toLowerCase().trim();

/** Every trade of an agency, the main one first. */
export function agencyTrades(agency) {
  return [...new Set([agency?.trade, ...(agency?.additionalTrades || [])].filter(Boolean))];
}

/**
 * What an agency does: its trades, the stages ticked on its form, and skills that name a kind of work
 * ("Painting", "Ceiling work"). Longer skills such as "PU Finishing" describe a detail, not a stage.
 */
function workOf(agency) {
  const skills = (agency.skills || []).filter(
    (skill) => clean(skill).replace(/\bworks?\b/g, '').trim().split(/\s+/).length === 1
  );
  return [...agencyTrades(agency), ...(agency.stages || []).map((stage) => stage.stageName), ...skills]
    .map(clean)
    .filter(Boolean);
}

export function agencyDoesStage(agency, stageName) {
  const stage = clean(stageName);
  const kinds = kindsOf(stage);
  return workOf(agency).some((work) =>
    kinds.length > 0
      ? kindsOf(work).some((kind) => kinds.includes(kind))
      : work.length > 2 && (stage.includes(work) || work.includes(stage))
  );
}

/** The agencies to offer for a stage. The one already chosen stays in the list; no stage name means all of them. */
export function agenciesForStage(agencies, stageName, selectedId) {
  if (!clean(stageName)) return agencies;
  return agencies.filter((a) => String(a.id) === String(selectedId) || agencyDoesStage(a, stageName));
}
