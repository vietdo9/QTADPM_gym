import {createHash,randomBytes,randomUUID,scrypt,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {transaction} from './db.mjs';
import {HttpError} from './http.mjs';
import {initializeState,readState} from './workouts.mjs';

const derive = promisify(scrypt);
const digest = token=>createHash('sha256').update(token).digest();
const lifetime = 14*24*60*60*1000;
const userPattern = /^[a-z0-9_]{3,30}$/;
const normalize = name => typeof name==='string' ? name.trim().toLowerCase() : '';
export const validPassword = password => typeof password==='string' && [...password].length>=8 && [...password].length<=128;
export const safeAccount = ({id,username,name,role})=>({id,username,name,role});
const unauthenticated = ()=>new HttpError(401,'Thông tin đăng nhập hoặc phiên truy cập không hợp lệ.');

export function accountFields(input,requiresPassword) {
  const username = normalize(input?.username);
  const name = typeof input?.name==='string' ? input.name.trim() : '';
  const password = input?.password ?? '';
  if (!userPattern.test(username) || name.length<1 || name.length>60) {
    throw new HttpError(400,'Nhập tên hiển thị và tên đăng nhập 3–30 ký tự gồm chữ không dấu, số hoặc dấu gạch dưới.');
  }
  if ((requiresPassword||password!=='')&&!validPassword(password)) throw new HttpError(400,'Mật khẩu cần 8–128 ký tự.');
  return {username,name,password};
}

export async function passwordHash(password) {
  const salt = randomBytes(16).toString('hex');
  return salt+':'+(await derive(password,salt,32)).toString('hex');
}
async function checkPassword(password,value) {
  const [salt,encoded] = typeof value==='string' ? value.split(':') : [];
  const valid = /^[a-f0-9]{32}$/.test(salt??'') && /^[a-f0-9]{64}$/.test(encoded??'');
  const actual = await derive(password,valid?salt:'dummy-auth-salt',32);
  const expected = Buffer.from(valid?encoded:'0'.repeat(64),'hex');
  return timingSafeEqual(actual,expected) && valid;
}

export async function insertAccount(db,fields,role) {
  const id = randomUUID();
  try {
    await db.execute('INSERT INTO rb_accounts (id,username,display_name,password_hash,role) VALUES (?,?,?,?,?)',
      [id,fields.username,fields.name,fields.hash,role]);
  } catch(error) {
    if (error.code==='ER_DUP_ENTRY') throw new HttpError(409,'Tên đăng nhập đã tồn tại.');
    throw error;
  }
  if (role==='member') await initializeState(db,id);
  return {id,username:fields.username,name:fields.name,role};
}

async function issue(db,account) {
  const token = randomBytes(32).toString('base64url');
  const expires = Date.now()+lifetime;
  await db.execute('DELETE FROM rb_tokens WHERE account_id=? AND expiry<=?',[account.id,Date.now()]);
  await db.execute('INSERT INTO rb_tokens (digest,account_id,expiry) VALUES (?,?,?)',[digest(token),account.id,expires]);
  return {token,account:safeAccount(account),...(account.role==='member'?{state:await readState(db,account.id)}:{})};
}

export async function register(pool,input) {
  const fields = accountFields(input,true);
  if (input.confirm!==fields.password) throw new HttpError(400,'Mật khẩu xác nhận chưa khớp.');
  const hash = await passwordHash(fields.password);
  return transaction(pool,async db=>issue(db,await insertAccount(db,{...fields,hash},'member')));
}

export async function login(pool,input) {
  const username = normalize(input?.username);
  if (!userPattern.test(username)||!validPassword(input?.password)) throw unauthenticated();
  const [[row]] = await pool.execute('SELECT id,password_hash AS hash FROM rb_accounts WHERE username=?',[username]);
  if (!await checkPassword(input.password,row?.hash)) throw unauthenticated();
  return transaction(pool,async db=>{
    const [[current]] = await db.execute(`SELECT id,username,display_name AS name,role,password_hash AS hash
      FROM rb_accounts WHERE id=? FOR UPDATE`,[row.id]);
    if (!current || current.hash!==row.hash) throw unauthenticated();
    return issue(db,current);
  });
}

export async function identity(pool,token) {
  if (typeof token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(token)) throw unauthenticated();
  const [[account]] = await pool.execute(`SELECT a.id,a.username,a.display_name AS name,a.role
    FROM rb_accounts a JOIN rb_tokens t ON a.id=t.account_id WHERE t.digest=? AND t.expiry>?`,[digest(token),Date.now()]);
  if (!account) throw unauthenticated();
  return account;
}

export async function logout(pool,token) {
  await pool.execute('DELETE FROM rb_tokens WHERE digest=?',[digest(token)]);
}

export async function changePassword(pool,account,input) {
  if (!validPassword(input?.current)||!validPassword(input?.password)||input.password!==input.confirm) {
    throw new HttpError(400,'Kiểm tra mật khẩu mới và phần xác nhận.');
  }
  const [[current]] = await pool.execute('SELECT password_hash AS hash FROM rb_accounts WHERE id=?',[account.id]);
  if (!await checkPassword(input.current,current?.hash)) throw new HttpError(400,'Mật khẩu hiện tại chưa đúng.');
  const hash = await passwordHash(input.password);
  await transaction(pool,async db=>{
    const [result] = await db.execute('UPDATE rb_accounts SET password_hash=? WHERE id=? AND password_hash=?',[hash,account.id,current.hash]);
    if (result.affectedRows!==1) throw unauthenticated();
    await db.execute('DELETE FROM rb_tokens WHERE account_id=?',[account.id]);
  });
}

export async function ensureAdministrator(pool,data) {
  await mkdir(data,{recursive:true});
  await transaction(pool,async db=>{
    await db.execute('SELECT id FROM rb_mutex WHERE id=1 FOR UPDATE');
    const [[existing]] = await db.execute("SELECT id FROM rb_accounts WHERE role='admin' LIMIT 1");
    if (existing) return;
    const file = join(data,'admin-login.txt');
    try {
      await writeFile(file,'Tên đăng nhập: admin\nMật khẩu: '+randomBytes(21).toString('base64url')+'\n',
        {flag:'wx',mode:0o600});
    } catch(error) { if (error.code!=='EEXIST') throw error; }
    const password = /^Mật khẩu: (\S+)$/m.exec(await readFile(file,'utf8'))?.[1];
    if (!validPassword(password)) throw Error('Thông tin khởi tạo admin không hợp lệ.');
    await insertAccount(db,{username:'admin',name:'Quản trị viên',hash:await passwordHash(password)},'admin');
  });
}
