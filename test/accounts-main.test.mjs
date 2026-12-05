import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {accounts} from '../accounts.mjs';

test('main site OAuth callback, avatar, followees and contents pagination',async()=>{
 const memory=mkdtempSync(path.join(tmpdir(),'xiaoliu-oauth-'));
 const origin='https://example.test';
 const calls=[];
 const remote=async(url,options)=>{
  calls.push({url,options});
  if(url.endsWith('/access_token'))return Response.json({access_token:'user-token',expires_in:600});
  if(url.endsWith('/user'))return Response.json({uid:'123456',fullname:'测试知友',avatar_url:'https://pic1.zhimg.com/avatar.jpg'});
  assert.equal(options.headers['X-OAuth-Token'],'user-token');
  assert.equal(options.headers.Authorization,'Bearer test-access');
  return Response.json({Code:0,Data:{Items:url.includes('followees')?
   [{Fullname:'小伙伴',AvatarUrl:'https://pic1.zhimg.com/friend.jpg',Url:'https://www.zhihu.com/people/friend'}]:
   [{Title:'一次创作',Summary:'摘要',Url:'https://www.zhihu.com/question/1/answer/2'}],
   Paging:{IsEnd:new URL(url).searchParams.get('Offset')==='9007199254740993',NextOffset:'9007199254740993'}}});
 };
 const route=accounts({ZHIHU_OAUTH_APP_ID:'1167',ZHIHU_OAUTH_APP_KEY:'test-key',
  ZHIHU_OAUTH_REDIRECT_URI:origin+'/auth/callback',ZHIHU_ACCESS_SECRET:'test-access',MEMORY_DIR:memory},remote);
 const server=http.createServer((req,res)=>{req.headers.host='example.test';return route(req,res,new URL(req.url,origin))});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 try{
  const prepare=await fetch(base+'/auth/prepare',{headers:{host:'example.test'}});
  assert.equal(prepare.status,200);
  const config=await prepare.json();
  const authorize=new URL('https://openapi.zhihu.com/authorize');
  authorize.search=new URLSearchParams({app_id:config.appId,redirect_uri:config.redirectUri,response_type:'code',state:config.state});
  const state=authorize.searchParams.get('state');
  assert.equal(authorize.hostname,'openapi.zhihu.com');
  assert.equal(authorize.searchParams.get('app_id'),'1167');
  assert.equal(authorize.searchParams.get('redirect_uri'),origin+'/auth/callback');
  const loginCookie=prepare.headers.get('set-cookie').split(';')[0];
  const callback=await fetch(base+'/auth/callback?authorization_code=sample&state='+state,{
   headers:{cookie:loginCookie},redirect:'manual'});
  assert.equal(callback.status,303);
  const sessionCookie=callback.headers.get('set-cookie').split(';')[0];
  const account=await(await fetch(base+'/api/account',{headers:{cookie:sessionCookie}})).json();
  assert.equal(account.user.name,'测试知友');
  assert.equal(account.user.avatar,'https://pic1.zhimg.com/avatar.jpg');
  const headers={cookie:sessionCookie,'x-account':account.user.binding};
  const followees=await(await fetch(base+'/api/user/followees',{headers})).json();
  assert.equal(followees.items[0].name,'小伙伴');
  assert.equal(followees.next,'9007199254740993');
  const contents=await(await fetch(base+'/api/user/contents?offset='+followees.next,{headers})).json();
  assert.equal(contents.items[0].title,'一次创作');
  assert.equal(new URL(calls.at(-1).url).searchParams.get('Offset'),'9007199254740993');
 }finally{
  await new Promise(resolve=>server.close(resolve));
 }
});
