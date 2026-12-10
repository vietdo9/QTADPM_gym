import {accountFields,insertAccount,passwordHash} from './accounts.mjs';
import {transaction} from './db.mjs';
import {HttpError} from './http.mjs';
import {initializeState} from './workouts.mjs';

export async function listAccounts(pool) {
  const [accounts] = await pool.execute(`SELECT a.id,a.username,a.display_name AS name,a.role,
    (SELECT COUNT(*) FROM rb_training t WHERE t.account_id=a.id) AS workouts
    FROM rb_accounts a ORDER BY a.display_name,a.username`);
  return {accounts};
}

async function manage(pool,actor,action) {
  return transaction(pool,async db=>{
    await db.execute('SELECT id FROM rb_mutex WHERE id=1 FOR UPDATE');
    const [[current]] = await db.execute('SELECT role FROM rb_accounts WHERE id=? FOR UPDATE',[actor.id]);
    if (current?.role!=='admin') throw new HttpError(403,'Cần quyền quản trị.');
    return action(db);
  });
}

function roleOf(input) {
  if (!['admin','member'].includes(input?.role)) throw new HttpError(400,'Chọn vai trò hợp lệ.');
  return input.role;
}

export async function addAccount(pool,actor,input) {
  const fields = accountFields(input,true);
  const role = roleOf(input);
  const hash = await passwordHash(fields.password);
  return manage(pool,actor,db=>insertAccount(db,{...fields,hash},role));
}

export async function editAccount(pool,actor,id,input) {
  const fields = accountFields(input,false);
  const role = roleOf(input);
  const hash = fields.password ? await passwordHash(fields.password) : null;
  return manage(pool,actor,async db=>{
    if (id===actor.id&&role!=='admin') throw new HttpError(409,'Bạn đang dùng quyền quản trị trên tài khoản này.');
    const [[previous]] = await db.execute('SELECT role FROM rb_accounts WHERE id=? FOR UPDATE',[id]);
    if (!previous) throw new HttpError(404,'Không tìm thấy tài khoản.');
    try {
      await db.execute(`UPDATE rb_accounts SET username=?,display_name=?,role=?,password_hash=COALESCE(?,password_hash)
        WHERE id=?`,[fields.username,fields.name,role,hash,id]);
    } catch(error) {
      if (error.code==='ER_DUP_ENTRY') throw new HttpError(409,'Tên đăng nhập đã tồn tại.');
      throw error;
    }
    if (role==='member') await initializeState(db,id);
    if (hash || previous.role!==role) await db.execute('DELETE FROM rb_tokens WHERE account_id=?',[id]);
    return {saved:true};
  });
}

export async function removeAccount(pool,actor,id,confirmation) {
  return manage(pool,actor,async db=>{
    if (id===actor.id) throw new HttpError(409,'Bạn đang đăng nhập bằng tài khoản này.');
    const [[target]] = await db.execute('SELECT username FROM rb_accounts WHERE id=? FOR UPDATE',[id]);
    if (!target) throw new HttpError(404,'Không tìm thấy tài khoản.');
    if (confirmation!==target.username) throw new HttpError(400,'Tên đăng nhập xác nhận chưa khớp.');
    await db.execute('DELETE FROM rb_accounts WHERE id=?',[id]);
    return {deleted:true};
  });
}
