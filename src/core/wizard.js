/**
 * Setup wizard (docx §8.16, plan P3-21): the sequence and its bookkeeping. The parameter list is a
 * dummy until PID defines it (open point #27): 14 parameters over four steps, between the
 * mandatory password step and the summary.
 *
 *   - A step with a mandatory parameter cannot be skipped; the password step never.
 *   - Progress = finished steps / steps before the summary.
 *   - Status per parameter for the summary: changed (old → new), confirmed (left as it was, step
 *     confirmed with Next) or skipped (its step was skipped).
 */
export const WIZARD_STEPS = [
  { key: 'password', mandatory: true },
  { key: 'machine', params: [{ id: 600, mandatory: true }, { id: 500, mandatory: true }, { id: 700 }, { id: 701 }] },
  { key: 'display', params: [{ id: 601 }, { id: 612 }, { id: 613 }] },
  { key: 'network', params: [{ id: 105 }, { id: 108 }, { id: 110 }] },
  { key: 'labelling', params: [{ id: 117, mandatory: true }, { id: 142 }, { id: 118 }, { id: 122 }] },
  { key: 'summary' },
];

export const stepCount = () => WIZARD_STEPS.length - 1; // the summary is not a step to finish
export const isMandatory = (step) => !!step.mandatory || (step.params ?? []).some((p) => p.mandatory);
export const wizardParamIds = () => WIZARD_STEPS.flatMap((s) => (s.params ?? []).map((p) => p.id));

/** Percent of the sequence done: steps finished (done or skipped) before the summary. */
export function progress(status) {
  const n = WIZARD_STEPS.slice(0, -1).filter((s) => status[s.key]).length;
  return Math.round((n / stepCount()) * 100);
}

/** A fresh run: the values at the start, to tell "changed" from "confirmed" later. */
export function startRun(getParam, from) {
  return {
    from, // 'first' | 'service'
    step: 0,
    status: {}, // step key → 'done' | 'skipped'
    before: Object.fromEntries(wizardParamIds().map((id) => [id, getParam(id)])),
  };
}

/** Summary rows: per parameter step, each parameter with its status. */
export function summary(run, getParam) {
  return WIZARD_STEPS.filter((s) => s.params).map((s) => ({
    key: s.key,
    status: run.status[s.key] ?? 'open',
    params: s.params.map((p) => {
      const now = getParam(p.id);
      const changed = String(now) !== String(run.before[p.id]);
      return {
        id: p.id,
        mandatory: !!p.mandatory,
        before: run.before[p.id],
        now,
        status: run.status[s.key] === 'skipped' ? 'skipped' : changed ? 'changed' : run.status[s.key] === 'done' ? 'confirmed' : 'open',
      };
    }),
  }));
}

/** Can the run finish? Every mandatory step is done. */
export const canFinish = (run) => WIZARD_STEPS.filter((s) => isMandatory(s) && s.key !== 'summary').every((s) => run.status[s.key] === 'done');
