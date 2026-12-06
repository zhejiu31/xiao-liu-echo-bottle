import {DatabaseSync} from 'node:sqlite'
import {randomUUID} from 'node:crypto'
import {mkdirSync} from 'node:fs'
const dir=process.env.MEMORY_DIR||'data';mkdirSync(dir,{recursive:true})
const db=new DatabaseSync(dir+'/tree.sqlite')
db.exec(`CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,mode INTEGER DEFAULT 0, unlocked INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS bottles(id TEXT PRIMARY KEY,owner TEXT,shared INTEGER);
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY,owner TEXT,chat TEXT,body TEXT,at TEXT DEFAULT CURRENT_TIMESTAMP);`)
db.exec('CREATE TABLE IF NOT EXISTS companion_events (id INTEGER PRIMARY KEY, owner TEXT NOT NULL, role TEXT NOT NULL, text TEXT NOT NULL); CREATE INDEX IF NOT EXISTS companion_by_owner ON companion_events(owner,id);')
const sql=q=>db.prepare(q)
const companionPending=new Set()
const recent=(id,limit)=>sql('SELECT role,text FROM companion_events WHERE owner=? ORDER BY id DESC LIMIT ?').all(id,limit).reverse()
export const visitorCookie=req=>req.headers['x-tree-profile']==='demo'?'treeid_demo':'treeid'
if(process.argv.includes('--feedback')){console.table(sql("SELECT id,at,body FROM messages WHERE chat='support'").all());process.exit()}
export async function social(req,res,path,body,reply){
 if(!['/companion','/stats','/bottle','/mode','/chats','/light','/chat/support/messages','/chat/demo/messages','/personal-record'].includes(path))return false
 function send(v,status=200){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(v));return true}
 const post=req.method==='POST'
 if(post?!req.headers['content-type']?.startsWith('application/json')||req.headers['sec-fetch-site']==='cross-site':req.method!=='GET')return send({},403)
 const cookie=visitorCookie(req)
 let id=req.headers.cookie?.match(new RegExp('(?:^|; *)'+cookie+'=([\\w-]+)'))?.[1]
 let u=id&&sql('SELECT * FROM users WHERE id=?').get(id)
 if(!u){if(post)return send({error:'请刷新账号'},401)
 id=randomUUID();sql('INSERT INTO users(id) VALUES(?)').run(id);u={}
 res.setHeader('Set-Cookie',cookie+'='+id+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000'+(process.env.COOKIE_SECURE?' ;Secure':''))}
 const v=post?await body(req):{}
 if(path==='/personal-record'){
  if(!post)return send({
   companion:recent(id,80),
   chats:sql('SELECT chat,body,at FROM messages WHERE owner=? ORDER BY id').all(id)
  })
  if(v.operation!=='clear')return send({error:'操作无效。'},400)
  if(companionPending.has(id))return send({error:'请等刘看山结束当前回复，再清空记录。'},409)
  db.exec('BEGIN')
  try{
   sql('DELETE FROM messages WHERE owner=?').run(id)
   sql('DELETE FROM companion_events WHERE owner=?').run(id)
   sql('UPDATE bottles SET owner=NULL, shared=0 WHERE owner=?').run(id)
   sql('UPDATE users SET mode=0, unlocked=0 WHERE id=?').run(id)
   db.exec('COMMIT');return send({ok:true})
  }catch(error){db.exec('ROLLBACK');throw error}
 }
 if(path==='/companion'){
  if(!post)return send({messages:recent(id,40)})
  if(typeof v.text!=='string'||!v.text.trim()||v.text.length>600)return send({error:'请输入 1 至 600 字'},400)
  if(companionPending.has(id))return send({error:'刘看山正在回复上一条消息。'},409)
  companionPending.add(id)
  try{
   const text=v.text.trim(),answer=await reply(text,recent(id,16))
   db.exec('BEGIN')
   try{
    const insert=sql('INSERT INTO companion_events(owner,role,text) VALUES (?,?,?)')
    insert.run(id,'user',text)
    insert.run(id,'assistant',answer.text)
    sql('DELETE FROM companion_events WHERE owner=? AND id NOT IN(SELECT id FROM companion_events WHERE owner=? ORDER BY id DESC LIMIT 80)').run(id,id)
    db.exec('COMMIT')
   }catch(error){db.exec('ROLLBACK');throw error}
   return send({messages:recent(id,40),motion:answer.motion})
  }catch{return send({error:'刘看山暂时没能回复。你写的话还在输入框，可以重试。'},502)}
  finally{companionPending.delete(id)}
 }
 if(path==='/stats')return send({total_bottles:sql('SELECT count(*) n FROM bottles').get().n,my_bottles:sql('SELECT count(*) n FROM bottles WHERE owner=?').get(id).n})
 if(path==='/mode'){if(post){u.mode=Number(v.enabled===true);sql('UPDATE users SET mode=? WHERE id=?').run(u.mode,id)}
 return send({enabled:!!u.mode,alias:id.slice(0,6),unlocked:!!u.unlocked,shared:sql('SELECT id FROM bottles WHERE owner=? AND shared=1').all(id).map(x=>x.id)})}
 if(path==='/bottle'&&post&&/^[a-f0-9-]{36}$/.test(v.id)&&typeof v.text==='string'&&v.text.trim().length>=2&&v.text.length<=500){
 sql('INSERT OR IGNORE INTO bottles VALUES(?,?,?)').run(v.id,id,u.mode||0)
 return sql('SELECT owner FROM bottles WHERE id=?').get(v.id).owner===id?send({ok:true}):send({},409)}
 if(path==='/light'&&post&&u.mode&&sql('SELECT id FROM bottles WHERE id=? AND owner=? AND shared=1').get(v.id,id)){sql('UPDATE users SET unlocked=1 WHERE id=?').run(id);return send({ok:true})}
 const chats=['support',...(u.mode&&u.unlocked?['demo']:[])]
 if(path==='/chats')return send(chats)
 const chat=path.split('/')[2]
 if(!chats.includes(chat))return send({error:'尚未解锁'},403)
 if(post){if(typeof v.text!=='string'||!v.text.trim()||v.text.length>500)return send({error:'请输入1至500字'},400)
 sql('INSERT INTO messages(owner,chat,body) VALUES(?,?,?)').run(id,chat,v.text)}
 return send(sql('SELECT body,at FROM messages WHERE owner=? AND chat=? ORDER BY id').all(id,chat))
}
