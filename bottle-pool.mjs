const uuid = /^[a-f\d-]{36}$/i;
const day = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date());
const allTags = new Set(['开心','难过','迷茫','治愈','吐槽','许愿','分享','提问','焦虑','委屈','孤独','内耗','想家','其他','平静','期待','温暖']);
const tagsFrom = tags => [...new Set(Array.isArray(tags) ? tags.filter(tag => allTags.has(tag)) : [])];
const sourceExcerpt = echo => typeof echo?.evidence==='string'?echo.evidence.trim().slice(0,1200):'';
const previousTags = {难过:['委屈','孤独','想家'],迷茫:['焦虑','内耗'],吐槽:['委屈'],治愈:['孤独','想家'],分享:['其他'],提问:['迷茫']};

export function bottlePool(database) {
  let initialized = false;
  function db() {
    const connection = database();
    if (!initialized) {
      connection.exec(`
        CREATE TABLE IF NOT EXISTS pool_bottles (
          id TEXT PRIMARY KEY, owner TEXT NOT NULL, text TEXT NOT NULL, tags TEXT NOT NULL,
          nickname TEXT, created INTEGER NOT NULL, release INTEGER NOT NULL, scheduled INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS pool_catches (
          owner TEXT NOT NULL, day TEXT NOT NULL, bottle TEXT NOT NULL, at INTEGER NOT NULL,
          PRIMARY KEY(owner, day, bottle)
        );
        CREATE TABLE IF NOT EXISTS pool_replies (
          bottle TEXT NOT NULL, owner TEXT NOT NULL, text TEXT NOT NULL, relay INTEGER NOT NULL, at INTEGER NOT NULL,
          PRIMARY KEY(bottle, owner)
        );
        CREATE TABLE IF NOT EXISTS pool_bookmarks (
          bottle TEXT NOT NULL, owner TEXT NOT NULL, PRIMARY KEY(bottle, owner)
        );
        CREATE TABLE IF NOT EXISTS pool_reports (
          bottle TEXT NOT NULL, owner TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(bottle, owner)
        );
        CREATE TABLE IF NOT EXISTS wall_posts (
          id TEXT PRIMARY KEY, owner TEXT NOT NULL, content TEXT NOT NULL, published INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS wall_likes (
          id TEXT NOT NULL, owner TEXT NOT NULL, PRIMARY KEY(id, owner)
        );
        CREATE TABLE IF NOT EXISTS wall_replies (
          post TEXT NOT NULL, owner TEXT NOT NULL, text TEXT NOT NULL, author TEXT, at INTEGER NOT NULL,
          PRIMARY KEY(post, owner)
        );
        CREATE TABLE IF NOT EXISTS wall_marks (
          post TEXT NOT NULL, owner TEXT NOT NULL, source TEXT NOT NULL, PRIMARY KEY(post, owner, source)
        );
        CREATE INDEX IF NOT EXISTS pool_catches_bottle ON pool_catches(bottle, owner);
      `);
      if(!connection.prepare('PRAGMA table_info(pool_replies)').all().some(column=>column.name==='author')){
        connection.exec('ALTER TABLE pool_replies ADD COLUMN author TEXT');
      }
      initialized = true;
    }
    return connection;
  }
  return function handle(action, person, payload = {}) {
    const owner = person?.uid || '';
    const now = Date.now();
    const sql = query => db().prepare(query);
    const ok = data => [200, data];
    const fail = (code, error) => [code, { error }];
    const project = row => ({
      id: row.id, text: row.text, tags: JSON.parse(row.tags),
      author: row.nickname || '匿名知友', createdAt: row.created, releaseAt: row.release,
      saved: Boolean(sql('SELECT 1 FROM pool_bookmarks WHERE owner=? AND bottle=?').get(owner, row.id)),
    });
    const earned = key => sql(`SELECT 1 FROM pool_catches c WHERE c.owner=? AND c.bottle=? AND c.at>0
      AND NOT EXISTS(SELECT 1 FROM pool_reports r WHERE r.owner=c.owner AND r.bottle=c.bottle)`).get(owner, key);
    const currentDay = day();
    const used = () => sql('SELECT count(*) AS n FROM pool_catches WHERE owner=? AND day=?').get(owner, currentDay).n;
    const remove = key => {
      for (const name of ['pool_replies','pool_bookmarks','pool_reports']) {
        sql(`DELETE FROM ${name} WHERE bottle=?`).run(key);
      }
      sql('DELETE FROM pool_bottles WHERE id=?').run(key);
    };
    const removeWall = key => {
      sql('DELETE FROM wall_likes WHERE id=?').run(key);
      sql('DELETE FROM wall_replies WHERE post=?').run(key);
      sql('DELETE FROM wall_marks WHERE post=?').run(key);
      sql('DELETE FROM wall_posts WHERE id=?').run(key);
    };
    const transaction = operation => {
      db().exec('BEGIN IMMEDIATE');
      try { const output = operation(); db().exec('COMMIT'); return output; }
      catch (error) { db().exec('ROLLBACK'); throw error; }
    };

    if (action === 'wall') {
      const fields = `SELECT p.*, (SELECT count(*) FROM wall_likes l WHERE l.id=p.id) AS likes,
        EXISTS(SELECT 1 FROM wall_likes l WHERE l.id=p.id AND l.owner=?) AS liked FROM wall_posts p`;
      const featured = new Set(String(process.env.WALL_FEATURED_IDS||'').split(',').map(id=>id.trim()).filter(id=>uuid.test(id)));
      const projectWall = row => {
        const {text,postedAt,echoes,author,tags} = JSON.parse(row.content);
        const replies=sql("SELECT text,at,coalesce(author,'匿名知友') AS author FROM wall_replies WHERE post=? ORDER BY at").all(row.id);
        const entry={id:row.id,text,postedAt,author,tags:tags||[],likes:row.likes,liked:Boolean(row.liked),count:echoes.length+replies.length,
          publishedAt:row.published,featured:featured.has(row.id)};
        if(!payload.id)return {...entry,text:text.slice(0,94)};
        const saved=Boolean(sql("SELECT 1 FROM wall_marks WHERE post=? AND owner=? AND source=''").get(row.id,owner));
        let storedEchoes=[];
        if(echoes.some(e=>!Object.hasOwn(e,'evidence'))){
          const memory=sql('SELECT data FROM memory WHERE uid=?').get(row.owner);
          storedEchoes=memory?JSON.parse(memory.data).bottles?.find(b=>b.id===row.id)?.echoes||[]:[];
        }
        const items=echoes.map(e=>{
          const {likes,liked}=sql('SELECT count(*) AS likes,count(CASE WHEN owner=? THEN 1 END) AS liked FROM wall_marks WHERE post=? AND source=?').get(owner,row.id,e.url);
          const evidence=e.evidence??sourceExcerpt(storedEchoes.find(source=>source.url===e.url));
          return {...e,evidence,likes,liked:Boolean(liked)};
        });
        return {...entry,echoes:items,replies,saved,own:row.owner===owner};
      };
      if (payload.id) {
        const row=sql(fields+' WHERE p.id=?').get(owner,payload.id);
        return row ? ok({item:projectWall(row)}) : fail(404,'这只瓶子还没公开，或已被收回。');
      }
      const sort=payload.sort==='likes'?'likes DESC, published DESC':'published DESC';
      const selected=[...featured];
      if(payload.sort==='edit'&&!selected.length)return ok({items:[]});
      const where=payload.sort==='edit'?' WHERE p.id IN (SELECT value FROM json_each(?))':'';
      const args=where?[owner,JSON.stringify(selected)]:[owner];
      return ok({items:sql(fields+where+' ORDER BY '+sort+' LIMIT 60').all(...args).map(projectWall)});
    }
    if (action === 'status') return ok({ remaining: Math.max(0, 20 - used()) });
    if (action === 'insights'){
      const {litBy}=sql(`SELECT count(DISTINCT l.owner) AS litBy FROM wall_likes l
        JOIN wall_posts p ON p.id=l.id WHERE p.owner=? AND l.owner<>?`).get(owner,owner);
      const {received}=sql(`SELECT count(*) AS received FROM pool_replies r
        JOIN pool_bottles p ON p.id=r.bottle WHERE p.owner=?`).get(owner);
      return ok({litBy,received});
    }
    if(action==='resonance'){
      const {people}=sql('SELECT count(*) AS people FROM (SELECT owner FROM pool_replies UNION SELECT owner FROM wall_replies)').get();
      return ok({people});
    }
    if(action==='received'){
      const items=sql(`SELECT 'pool' AS channel, r.rowid AS entryId, p.id AS bottleId, r.text,
          coalesce(r.author,'匿名知友') AS author, r.at, r.relay
        FROM pool_bottles p JOIN pool_replies r ON r.bottle=p.id
        WHERE p.owner=? AND p.release<=? AND r.owner<>p.owner
        UNION ALL
        SELECT 'wall', r.rowid, p.id, r.text, coalesce(r.author,'匿名知友'), r.at, 0
        FROM wall_posts p JOIN wall_replies r ON r.post=p.id
        WHERE p.owner=? AND r.owner<>p.owner
        ORDER BY at DESC, channel, entryId`).all(owner,now,owner);
      return ok({items});
    }
    if(action==='bookmarks'){
      const shared=sql("SELECT p.id,p.content FROM wall_posts p JOIN wall_marks m ON m.post=p.id WHERE m.owner=? AND m.source=''").all(owner)
        .map(row=>({id:row.id,text:JSON.parse(row.content).text.slice(0,55),kind:'wall'}));
      const caught=sql('SELECT p.* FROM pool_bottles p JOIN pool_bookmarks b ON b.bottle=p.id WHERE b.owner=? AND p.release<=?').all(owner,now)
        .map(row=>({...project(row),kind:'catch'}));
      return ok({items:[...shared,...caught]});
    }
    if (action === 'export'){
      const select=(table,columns)=>sql(`SELECT ${columns} FROM ${table} WHERE owner=?`).all(owner);
      return ok({
        sharedBottles:select('pool_bottles','id,text,tags,nickname,created,release'),
        replies:select('pool_replies','bottle,text,relay,at'),
        bookmarks:select('pool_bookmarks','bottle'),
        reports:select('pool_reports','bottle,at'),
        published:select('wall_posts','id,published'),
        likes:select('wall_likes','id'),
        wallReplies:select('wall_replies','post,text,author,at'),
        wallMarks:select('wall_marks','post,source'),
      });
    }
    if (action === 'history') {
      const rows = sql(`SELECT p.*, MAX(c.at) AS caught
        FROM pool_catches c JOIN pool_bottles p ON p.id=c.bottle
        WHERE c.owner=? AND c.at>0 AND p.release<=?
        AND NOT EXISTS(SELECT 1 FROM pool_reports r WHERE r.owner=c.owner AND r.bottle=p.id)
        GROUP BY p.id ORDER BY caught DESC`).all(owner, now);
      return ok({ items: rows.map(row => ({ ...project(row), caughtAt: row.caught })) });
    }
    if (action === 'notices') {
      const releases = sql('SELECT id,release AS at FROM pool_bottles WHERE owner=? AND scheduled=1 AND release<=? ORDER BY release DESC LIMIT 25').all(owner, now);
      const relays = sql(`SELECT p.id, MAX(r.at) AS at FROM pool_bottles p JOIN pool_replies r ON r.bottle=p.id AND r.relay=1
        GROUP BY p.id HAVING count(*)=5 AND (p.owner=? OR SUM(r.owner=?)>0) ORDER BY at DESC LIMIT 25`).all(owner, owner);
      return ok({ items: [...releases.map(r=>({...r,kind:'release'})), ...relays.map(r=>({...r,kind:'relay'}))].sort((a,b)=>b.at-a.at) });
    }
    if (action === 'post') {
      const { id, anonymous, releaseAt } = payload;
      const text = typeof payload.text === 'string' ? payload.text.trim() : '';
      const future = releaseAt == null ? now : releaseAt;
      if (typeof id !== 'string' || !uuid.test(id) || text.length < 2 || text.length > 500 ||
          typeof anonymous !== 'boolean' || !Number.isSafeInteger(future)) return fail(400, '瓶子资料不完整。');
      const existing = sql('SELECT owner FROM pool_bottles WHERE id=?').get(id);
      if (existing) return existing.owner === owner ? ok({ok:true}) : fail(409, '瓶子编号已存在。');
      if (releaseAt != null && future <= now) return fail(400, '请选择未来的解封时间。');
      sql('INSERT INTO pool_bottles VALUES (?,?,?,?,?,?,?,?)').run(id, owner, text,
        JSON.stringify(tagsFrom(payload.selectedTags)), anonymous ? null : person.name, now, future, Number(releaseAt != null));
      return ok({ ok:true });
    }
    if (action === 'clear') return transaction(() => {
      for (const {id} of sql('SELECT id FROM pool_bottles WHERE owner=?').all(owner)) remove(id);
      for (const {id} of sql('SELECT id FROM wall_posts WHERE owner=?').all(owner)) removeWall(id);
      sql('DELETE FROM wall_likes WHERE owner=?').run(owner);
      sql('DELETE FROM wall_marks WHERE owner=?').run(owner);
      sql('DELETE FROM wall_replies WHERE owner=?').run(owner);
      for (const name of ['pool_replies','pool_bookmarks','pool_reports']) sql(`DELETE FROM ${name} WHERE owner=?`).run(owner);
      sql('DELETE FROM pool_catches WHERE owner=? AND day<>?').run(owner,currentDay);
      sql('UPDATE pool_catches SET at=0 WHERE owner=? AND day=?').run(owner,currentDay);
      return ok({ok:true});
    });
    if (action === 'catch') return transaction(() => {
      const remaining = 20 - used();
      if (remaining <= 0) return fail(429, '今天已经捞过 20 次，明天再来溪边坐坐吧。');
      const emotion = payload.mode === 'emotion';
      const wanted = tagsFrom(payload.tags).flatMap(tag=>[tag,...(previousTags[tag]||[])]);
      if (emotion && !wanted.length) return fail(400, '请先选择一个情绪标签。');
      const row = sql(`WITH eligible AS (
        SELECT p.*, (SELECT count(*) FROM json_each(p.tags) AS tag
          WHERE tag.value IN (SELECT value FROM json_each(?))) AS relevance
        FROM pool_bottles p WHERE p.owner<>? AND p.release<=?
        AND NOT EXISTS(SELECT 1 FROM pool_catches c WHERE c.owner=? AND c.day=? AND c.bottle=p.id)
        AND NOT EXISTS(SELECT 1 FROM pool_reports r WHERE r.owner=? AND r.bottle=p.id)
      ) SELECT * FROM eligible WHERE ?=0 OR relevance>0 ORDER BY relevance DESC, random() LIMIT 1`)
        .get(JSON.stringify(emotion?wanted:[]),owner,now,owner,currentDay,owner,Number(emotion));
      if (!row) return ok({ item:null, remaining });
      sql('INSERT INTO pool_catches VALUES (?,?,?,?)').run(owner, currentDay, row.id, now);
      return ok({ item:project(row), remaining:remaining-1 });
    });
    const id = payload.id;
    if (typeof id !== 'string' || !uuid.test(id)) return fail(400, '瓶子编号无效。');
    if (action === 'publish') return transaction(() => {
      const current=sql('SELECT owner FROM wall_posts WHERE id=?').get(id);
      if(current&&current.owner!==owner)return fail(409,'这只瓶子已存在。');
      if(current)return ok({ok:true});
      const row=sql('SELECT data FROM memory WHERE uid=?').get(owner);
      const saved=row&&JSON.parse(row.data).bottles.find(b=>b.id===id);
      if(!saved||saved.demo||saved.releaseAt>now||!saved.echoes?.length)return fail(400,'等瓶子带回回声后，再公开分享。');
      const echoes=saved.echoes.slice(0,6).filter(e=>/^https:\/\/www\.zhihu\.com\/question\/\d+\/answer\/\d+\/?$/.test(e?.url))
        .map(e=>({text:String(e.text||'').slice(0,1200),title:String(e.title||'知乎回答').slice(0,160),url:e.url,heat:e.heat,evidence:sourceExcerpt(e)}));
      if(!echoes.length)return fail(400,'瓶子还没有可分享的回声。');
      const content={text:String(saved.text).slice(0,500),postedAt:Number(saved.createdAt)||now,author:saved.anonymous===false?person.name:'匿名知友',echoes,tags:tagsFrom(saved.selectedTags)};
      sql('INSERT INTO wall_posts VALUES (?,?,?,?)').run(id,owner,JSON.stringify(content),now);
      return ok({ok:true});
    });
    if(action==='withdraw')return transaction(()=>{
      if(sql('SELECT owner FROM wall_posts WHERE id=?').get(id)?.owner===owner)removeWall(id);
      return ok({ok:true});
    });
    if(action==='wall-like')return transaction(()=>{
      if(!sql('SELECT id FROM wall_posts WHERE id=?').get(id))return fail(404,'这只瓶子已被收回。');
      if(payload.liked===true)sql('INSERT OR IGNORE INTO wall_likes VALUES (?,?)').run(id,owner);
      else sql('DELETE FROM wall_likes WHERE id=? AND owner=?').run(id,owner);
      return ok({likes:sql('SELECT count(*) AS n FROM wall_likes WHERE id=?').get(id).n,liked:payload.liked===true});
    });
    if(action==='wall-mark'||action==='wall-reply')return transaction(()=>{
      const post=sql('SELECT content FROM wall_posts WHERE id=?').get(id);
      if(!post)return fail(404,'这只瓶子已被收回。');
      if(action==='wall-reply'){
        const text=typeof payload.text==='string'?payload.text.trim():'';
        if(text.length<2||text.length>500)return fail(400,'请输入 2 至 500 字。');
        if(sql('SELECT 1 FROM wall_replies WHERE post=? AND owner=?').get(id,owner))return fail(409,'你已为这只瓶子写过回声。');
        sql('INSERT INTO wall_replies VALUES (?,?,?,?,?)').run(id,owner,text,payload.anonymous===false?person.name:null,now);
        return ok({ok:true});
      }
      const source=typeof payload.source==='string'?payload.source:'';
      if(source&&!JSON.parse(post.content).echoes.some(e=>e.url===source))return fail(404,'回声不存在。');
      if(payload.active===true)sql('INSERT OR IGNORE INTO wall_marks VALUES (?,?,?)').run(id,owner,source);
      else sql('DELETE FROM wall_marks WHERE post=? AND owner=? AND source=?').run(id,owner,source);
      const {n}=sql('SELECT count(*) AS n FROM wall_marks WHERE post=? AND source=?').get(id,source);
      return ok({active:payload.active===true,count:n});
    });
    const bottle = sql('SELECT * FROM pool_bottles WHERE id=?').get(id);
    if (action === 'delete') {
      transaction(()=>{
        if(bottle?.owner===owner)remove(id);
        if(sql('SELECT owner FROM wall_posts WHERE id=?').get(id)?.owner===owner)removeWall(id);
      });
      return ok({ok:true});
    }
    if (!bottle || bottle.release>now || (bottle.owner!==owner&&!earned(id))) return fail(404, '这只瓶子暂不可查看。');
    if (action === 'detail') {
      const replies = sql("SELECT text,relay,at,coalesce(author,'匿名知友') AS author,owner=? AS mine FROM pool_replies WHERE bottle=? ORDER BY at").all(owner,id);
      return ok({ item:project(bottle), replies });
    }
    if (bottle.owner === owner) return fail(403, '这只瓶子是你投出的。');
    if (action === 'save') {
      if(payload.saved===true)sql('INSERT OR IGNORE INTO pool_bookmarks VALUES (?,?)').run(id,owner);
      else sql('DELETE FROM pool_bookmarks WHERE bottle=? AND owner=?').run(id,owner);
      return ok({ok:true});
    }
    if (action === 'report') {
      transaction(()=>{
        sql('INSERT OR IGNORE INTO pool_reports VALUES (?,?,?)').run(id,owner,now);
        sql('DELETE FROM pool_bookmarks WHERE bottle=? AND owner=?').run(id,owner);
      });
      return ok({ok:true});
    }
    if (action === 'reply') return transaction(()=>{
      const text = typeof payload.text === 'string' ? payload.text.trim() : '';
      if (text.length<2||text.length>500) return fail(400,'请输入 2 至 500 字。');
      const previous = sql('SELECT relay FROM pool_replies WHERE bottle=? AND owner=?').get(id,owner);
      if (previous) return fail(409,'你已回应过这只瓶子。');
      const relay = Number(payload.relay===true);
      if(relay&&sql('SELECT count(*) AS n FROM pool_replies WHERE bottle=? AND relay=1').get(id).n>=5)
        return fail(409,'这只瓶子的接力已经完成，仍可以送出普通回声。');
      sql('INSERT INTO pool_replies(bottle,owner,text,relay,at,author) VALUES (?,?,?,?,?,?)')
        .run(id,owner,text,relay,now,payload.anonymous===false?person.name:null);
      return ok({ok:true});
    });
    return fail(404, '操作不存在。');
  };
}
