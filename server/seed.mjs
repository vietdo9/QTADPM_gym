import {randomBytes, randomUUID} from 'node:crypto';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {openDatabase, transaction} from './db.mjs';
import {ensureAdministrator, insertAccount, passwordHash} from './accounts.mjs';
import {syncState} from './workouts.mjs';
import {defaultPlan, defaults, weekDays} from '../web/model.mjs';

async function ensureDemoPassword(path) {
  const candidate = randomBytes(24).toString('base64url');
  try {
    await writeFile(path, 'Tên đăng nhập: minhan\nMật khẩu: '+candidate+'\n', {flag:'wx', mode:0o600});
    return candidate;
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const saved = /^Mật khẩu: (\S+)$/m.exec(await readFile(path, 'utf8'))?.[1];
    if (typeof saved !== 'string' || saved.length < 8 || saved.length > 128) throw Error('Tệp thông tin tài khoản mẫu không hợp lệ.');
    return saved;
  }
}

async function seed() {
  const pool = await openDatabase(), dataDir = join(process.cwd(), 'data');
  try {
    await ensureAdministrator(pool, dataDir);
    await mkdir(dataDir, {recursive:true});
    const credentialFile = join(dataDir, 'demo-login.txt');
    let created = false, accountId;
    await transaction(pool, async db => {
      await db.execute('SELECT id FROM rb_mutex WHERE id=1 FOR UPDATE');
      const [[found]] = await db.execute('SELECT id FROM rb_accounts WHERE username=?', ['minhan']);
      if (found) { accountId = found.id; return; }
      const password = await ensureDemoPassword(credentialFile);
      accountId = (await insertAccount(db, {username:'minhan',name:'Minh An',hash:await passwordHash(password)}, 'member')).id;
      created = true;
    });
    if (!created) {
      console.log('Tài khoản demo minhan đã có. Không thay đổi tài khoản hoặc lịch sử hiện có.');
    } else {
      const profile = {...defaults,gear:'dumbbell',level:'Đã tập đều',goal:'Tăng sức mạnh'};
      const plan = defaultPlan(profile), history = [], now = new Date();
      for (let back=0; back<4 && history.length<8; back++) {
        const past = new Date(now); past.setDate(now.getDate()-7*back);
        for (const session of [...plan].reverse()) {
          const date = weekDays(past)[session.day].key, at = new Date(date+'T18:30:00+07:00');
          if (at>now || history.length===8) continue;
          history.push({id:randomUUID(),date,at:at.toISOString(),title:session.title,difficulty:back===1?'Khó':'Vừa',
            items:session.exercises.map(item=>({exercise:item.exercise,sets:Array.from({length:item.sets},(_,index)=>({reps:item.reps+(index===0?2:0),kg:({squat:6,row:8,press:5,rdl:10}[item.exercise]||0)}))}))});
        }
      }
      const state = await syncState(pool,accountId,{profile,plan,history,revision:Date.now()});
      console.log(`Created local demo member minhan with ${state.history.length} sample workouts. Read the ignored file data/demo-login.txt to sign in.`);
    }
  } finally {
    await pool.end();
  }
}

await seed();
