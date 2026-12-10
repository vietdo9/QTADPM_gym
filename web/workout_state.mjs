export const REST_PRESETS = Object.freeze([30, 45, 60, 90, 120]);
export const MAX_SETS_PER_EXERCISE = 10;

export function canAddSet(sets) {
  return Array.isArray(sets) && sets.length < MAX_SETS_PER_EXERCISE;
}

export function canRemoveSet(sets) {
  return Array.isArray(sets) && sets.length > 1;
}

export function lastSetRequiresConfirmation(sets) {
  return canRemoveSet(sets) && sets.at(-1).done === true;
}

export function normalizeSetCount(value) {
  const count = Number(value);
  return Number.isInteger(count) ? Math.max(1, Math.min(MAX_SETS_PER_EXERCISE, count)) : 1;
}

export function normalizeSet(set, fallbackReps = 1) {
  const fallback = validSetInput('reps', fallbackReps) ? fallbackReps : 1;
  return {
    reps: validSetInput('reps', set?.reps) ? set.reps : fallback,
    kg: validSetInput('kg', set?.kg) ? set.kg : 0,
    done: set?.done === true
  };
}

export function validSetInput(kind, value) {
  if (!Number.isFinite(value)) return false;
  if (kind === 'reps') return Number.isInteger(value) && value >= 1 && value <= 200;
  if (kind === 'kg') return value >= 0 && value <= 500 && Number.isInteger(value * 4);
  return false;
}

export function attachSquatCount(draft, count) {
  if (!draft || !Array.isArray(draft.items) || !Number.isInteger(count) || count < 1) return false;
  const slot = draft.items.find(item => item.exercise === 'squat')?.sets?.find(set => !set.done);
  if (!slot) return false;
  slot.done = true;
  slot.reps = Math.min(200, count);
  return true;
}

export function normalizeRestDuration(value) {
  const duration = Number(value);
  return REST_PRESETS.includes(duration) ? duration : 60;
}

export function restDeadline(duration, now = Date.now()) {
  return now + normalizeRestDuration(duration) * 1000;
}

export function restoreRestTimer(draft) {
  if (!draft || typeof draft !== 'object') return draft;
  draft.rest = normalizeRestDuration(draft.rest);
  draft.restUntil = Number.isFinite(draft.restUntil) && draft.restUntil > 0 ? draft.restUntil : 0;
  return draft;
}

export function secondsRemaining(deadline, now = Date.now()) {
  if (!Number.isFinite(deadline) || deadline <= 0) return 0;
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

export function formatRestClock(seconds) {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}
