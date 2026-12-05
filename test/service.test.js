import test from 'node:test'
import assert from 'node:assert/strict'
import {createService} from '../lib/api.js'
test('OAuth, account isolation, lossless pagination and logout',async()=>{
 const origin='https://reader.test'
 const service=createService({ZHIHU_ACCESS_SECRET:'test-access',ZHIHU_OAUTH_APP_KEY:'test-key',ZHIHU_OAUTH_REDIRECT_URI:origin+'/api/callback'},async(path,opts)=>{
  if(path.endsWith('/access_token'))return Response.json({access_token:opts.body.get('code'),expires_in:600})
  if(path.endsWith('/user'))return new Response('{"uid":969570047710216201,"fullname":"test","email":"private"}')
  assert.equal(opts.headers.Authorization,'Bearer test-access')
  assert.equal(opts.headers['X-OAuth-Token'],'alice')
  const q=new URL(path).searchParams,first=q.get('Offset')==='0'
  if(!first)assert.equal(q.get('Offset'),'9007199254740993')
  if(path.includes('/contents'))assert.equal(q.get('ContentType'),'all')
  return Response.json({Code:0,Data:{Items:[{Title:'文章',Fullname:'知友',UrlToken:'friend'}],Paging:{IsEnd:!first,NextOffset:'9007199254740993'}}})
 })
 const call=(path,h={},method='GET')=>service(new Request(origin+'/api/'+path,{headers:{host:'reader.test',origin,...h},method}))
 const cookie=r=>r.headers.getSetCookie()[0].split(';')[0]
 async function login(code){
  let r=await call('login'),flow={cookie:cookie(r)},state=new URL(r.headers.get('location')).searchParams.get('state')
  assert.equal((await call('callback?code=x',flow)).headers.get('location'),'/me?error=state')
  r=await call('callback?code='+code+'&state='+state,flow)
  let h={cookie:cookie(r)},me=await(await call('me',h)).json()
  assert.equal(me.profile.email,undefined);h['x-reader']=me.binding;return h
 }
 const a=await login('alice'),b=await login('bob')
 for(const kind of ['contents','followees']){
  assert.equal((await call(kind)).status,401)
  assert.equal((await call(kind,{...b,'x-reader':a['x-reader']})).status,401)
  let {next}=await(await call(kind,a)).json()
  assert.equal(next,'9007199254740993')
  assert.equal((await(await call(kind+'?offset='+next,a)).json()).next,null)
 }
 assert.equal((await call('logout',a,'POST')).status,200)
 assert.equal((await call('contents',a)).status,401)
})