import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { bottlePool } from '../bottle-pool.mjs';

test('scheduled bottles stay sealed, anonymous owners remain private, and relays stop at five', () => {
  const db = new DatabaseSync(':memory:');
  try {
    const pool = bottlePool(() => db);
    const author = {uid:'1',name:'投瓶人'};
    const visitor = {uid:'2',name:'捞瓶人'};
    const id = randomUUID();
    assert.equal(pool('post',author,{id,text:'等我慢慢靠岸。',anonymous:true,selectedTags:['想家'],releaseAt:Date.now()+60_000})[0],200);
    assert.equal(pool('detail',author,{id})[0],404);
    assert.deepEqual(pool('catch',visitor,{mode:'random'})[1],{item:null,remaining:20});
    db.prepare('UPDATE pool_bottles SET release=? WHERE id=?').run(Date.now()-1,id);
    assert.equal(pool('notices',author)[1].items[0].kind,'release');
    assert.equal(pool('detail',visitor,{id})[0],404);
    assert.deepEqual(pool('catch',visitor,{mode:'emotion',tags:['开心']})[1],{item:null,remaining:20});
    const hit=pool('catch',visitor,{mode:'emotion',tags:['想家']})[1];
    assert.equal(hit.remaining,19);
    assert.equal(hit.item.author,'匿名知友');
    assert.equal('owner' in hit.item,false);
    assert.equal(pool('catch',author,{mode:'random'})[1].item,null);
    for(let n=2;n<=7;n++){
      const person={uid:String(n),name:'接力者'};
      if(n>2)assert.equal(pool('catch',person,{mode:'random'})[1].item.id,id);
      assert.equal(pool('reply',person,{id,text:'我也经历过。',relay:true})[0],n<=6?200:409);
    }
    assert.equal(pool('detail',author,{id})[1].replies.length,5);
    const received=pool('received',author)[1].items;
    assert.equal(received.length,5);
    assert.ok(received.every(item=>item.channel==='pool'&&item.bottleId===id&&item.author==='匿名知友'&&!('owner' in item)));
    assert.deepEqual(pool('received',visitor)[1].items,[]);
    assert.equal(pool('notices',visitor)[1].items[0].kind,'relay');
    assert.equal(pool('clear',visitor)[0],200);
    assert.equal(pool('history',visitor)[1].items.length,0);
    assert.equal(pool('detail',visitor,{id})[0],404);
    assert.equal(pool('status',visitor)[1].remaining,19);
    assert.equal(pool('delete',visitor,{id})[0],200);
    assert.equal(pool('detail',author,{id})[0],200);
    assert.equal(pool('delete',author,{id})[0],200);
    assert.equal(pool('history',visitor)[1].items.length,0);
  } finally { db.close(); }
});

test('the public wall only shows deliberately published bottles and counts each person once', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec('CREATE TABLE memory(uid TEXT PRIMARY KEY, data TEXT)');
    const pool = bottlePool(() => db), author={uid:'1',name:'知友'}, visitor={uid:'2',name:'访客'};
    const id=randomUUID(),url='https://www.zhihu.com/question/100/answer/200';
    db.prepare('INSERT INTO memory VALUES (?,?)').run(author.uid,JSON.stringify({bottles:[{
      id, text:'这只瓶子由我决定是否公开。', anonymous:true, createdAt:Date.now(), echoes:[{url,text:'一片回声',evidence:'此处是知乎原文节选。'}],
    }]}));
    assert.equal(pool('wall',null,{id})[0],404);
    assert.equal(pool('publish',visitor,{id})[0],400);
    assert.equal(pool('publish',author,{id})[0],200);
    assert.equal(pool('wall',null,{id})[1].item.author,'匿名知友');
    const snapshot=db.prepare('SELECT content FROM wall_posts WHERE id=?').get(id);
    assert.equal(JSON.parse(snapshot.content).echoes[0].evidence,'此处是知乎原文节选。');
    const legacy=JSON.parse(snapshot.content);
    delete legacy.echoes[0].evidence;
    db.prepare('UPDATE wall_posts SET content=? WHERE id=?').run(JSON.stringify(legacy),id);
    const source=pool('wall',null,{id})[1].item.echoes[0];
    assert.equal(source.url,url);
    assert.equal(source.evidence,'此处是知乎原文节选。');
    assert.equal(pool('wall-like',visitor,{id,liked:true})[1].likes,1);
    assert.equal(pool('wall-like',visitor,{id,liked:true})[1].likes,1);
    assert.equal(pool('wall',visitor,{id})[1].item.liked,true);
    assert.equal(pool('wall-mark',visitor,{id,active:true})[1].active,true);
    assert.equal(pool('bookmarks',visitor)[1].items[0].id,id);
    assert.equal(pool('wall-mark',visitor,{id,source:url,active:true})[1].count,1);
    assert.equal(pool('wall',null,{id})[1].item.echoes[0].likes,1);
    assert.equal(pool('wall-reply',visitor,{id,text:'愿你也能慢下来。'})[0],200);
    assert.equal(pool('received',author)[1].items[0].channel,'wall');
    assert.equal(pool('received',author)[1].items[0].text,'愿你也能慢下来。');
    assert.deepEqual(pool('received',visitor)[1].items,[]);
    assert.equal(pool('wall',null,{id})[1].item.replies[0].author,'匿名知友');
    assert.equal(pool('wall',null,{id})[1].item.count,2);
    assert.equal(pool('wall',null,{sort:'likes'})[1].items[0].id,id);
    assert.equal(pool('withdraw',visitor,{id})[0],200);
    assert.equal(pool('wall',null,{id})[0],200);
    assert.equal(pool('delete',author,{id})[0],200);
    assert.equal(pool('wall',null,{id})[0],404);
  } finally { db.close(); }
});
