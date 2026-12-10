import {initialState} from '../web/model.mjs';

// The app stores authoritative user state in MySQL; this module centralizes its async contract.
export async function readState(database, accountId) {
  const {readState: read} = await import('./workouts.mjs');
  return read(database, accountId);
}

export async function writeState(database, accountId, value) {
  const {syncState} = await import('./workouts.mjs');
  return syncState(database, accountId, value);
}

export async function withStateTransaction(database, mutator) {
  const [{transaction}, stateApi] = await Promise.all([import('./db.mjs'), import('./workouts.mjs')]);
  return transaction(database, async connection => mutator(connection, stateApi));
}

export {initialState};
