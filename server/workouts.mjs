import {initialState, validDay, validPlan, validProfile, validWorkout} from '../web/model.mjs';
import {transaction} from './db.mjs';
import {HttpError} from './http.mjs';

export async function initializeState(database, id) {
  const {profile, plan} = initialState();
  await database.execute('INSERT IGNORE INTO rb_preferences (account_id,profile,plan) VALUES (?,?,?)',
    [id, JSON.stringify(profile), JSON.stringify(plan)]);
}

const parseJson = value => typeof value === 'string' ? JSON.parse(value) : value;

export async function history(database, id, from = '0000-01-01', to = '9999-12-31') {
  const [rows] = await database.execute(`SELECT workout_id AS id,workout_day AS date,completed_at AS at,title,difficulty,items
    FROM rb_training WHERE account_id=? AND workout_day BETWEEN ? AND ? ORDER BY workout_day DESC,completed_at DESC`, [id, from, to]);
  return rows.map(row => ({...row, items: parseJson(row.items)}));
}

export async function readState(database, id) {
  const [[row]] = await database.execute('SELECT profile,plan,revision FROM rb_preferences WHERE account_id=?', [id]);
  if (!row) throw new HttpError(404, 'Hồ sơ tập chưa được tạo.');
  return {profile: parseJson(row.profile), plan: parseJson(row.plan), revision: Number(row.revision), history: await history(database, id)};
}

function validSync(state) {
  return state && validProfile(state.profile) && validPlan(state.plan) && Number.isSafeInteger(state.revision) &&
    state.revision >= 0 && Array.isArray(state.history) && state.history.length <= 3000 && state.history.every(validWorkout);
}

export async function syncState(pool, id, state) {
  if (!validSync(state)) throw new HttpError(400, 'Giáo án hoặc nhật ký tập chưa đúng định dạng.');
  return transaction(pool, async database => {
    const [[account]] = await database.execute('SELECT role FROM rb_accounts WHERE id=? FOR UPDATE', [id]);
    if (account?.role !== 'member') throw new HttpError(403, 'Nhật ký tập thuộc tài khoản thành viên.');
    await database.execute(`UPDATE rb_preferences SET profile=?,plan=?,revision=? WHERE account_id=? AND revision<?`,
      [JSON.stringify(state.profile), JSON.stringify(state.plan), state.revision, id, state.revision]);
    const incoming = [...new Map(state.history.map(workout => [workout.id, workout])).values()];
    for (let start = 0; start < incoming.length; start += 100) {
      const chunk = incoming.slice(start, start + 100);
      const placeholders = chunk.map(() => '(?,?,?,?,?,?,?)').join(',');
      await database.execute(`INSERT INTO rb_training (account_id,workout_id,workout_day,completed_at,title,difficulty,items)
        VALUES ${placeholders} ON DUPLICATE KEY UPDATE workout_id=rb_training.workout_id`,
      chunk.flatMap(entry => [id, entry.id, entry.date, new Date(entry.at).toISOString(), entry.title, entry.difficulty, JSON.stringify(entry.items)]));
    }
    return readState(database, id);
  });
}

export async function auditHistory(pool, id, range) {
  if (range !== undefined && (!range || typeof range !== 'object' || Array.isArray(range))) {
    throw new HttpError(400, 'Khoảng ngày tập chưa hợp lệ.');
  }
  const {from = '', to = ''} = range || {};
  if ((from !== '' && !validDay(from)) || (to !== '' && !validDay(to)) || (from && to && from > to)) {
    throw new HttpError(400, 'Khoảng ngày tập chưa hợp lệ.');
  }
  const [[account]] = await pool.execute('SELECT id,username,display_name AS name FROM rb_accounts WHERE id=?', [id]);
  if (!account) throw new HttpError(404, 'Không tìm thấy tài khoản.');
  return {account, sessions: await history(pool, id, from || undefined, to || undefined)};
}
