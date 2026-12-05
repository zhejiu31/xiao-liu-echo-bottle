'use client'
import {useState,useEffect,useRef} from 'react'
async function api(path,binding,method='GET'){
 const r=await fetch('/api/'+path,{method,cache:'no-store',headers:binding?{'X-Reader':binding}:{},signal:AbortSignal.timeout(22000)})
 const data=await r.json()
 if(r.status===401)location.replace('/me?error=expired')
 if(!r.ok)throw Error(data.error||'请求未完成')
 return data
}
function Avatar({user}){return <span className="avatar">{user.name?.slice(0,1)||'知'}{user.avatar&&<img alt="" src={user.avatar} onError={e=>e.target.hidden=true}/>}</span>}
function External({url,children}){return url?<a href={url} target="_blank" rel="noreferrer">{children}</a>:children}
function Hot(){
 const [data,set]=useState(),[error,err]=useState(''),[busy,wait]=useState(true)
 async function refresh(){wait(true);err('');try{set(await api('hot'))}catch(e){err(e.message)}finally{wait(false)}}
 useEffect(()=>{refresh()},[])
 return <><section className="intro"><div><small>社区动态　/　热门问题</small><h1>知乎热榜</h1><p>{data?new Date(data.time).toLocaleString('zh-CN')+' 更新 · '+data.items.length+' 条':'按知乎热榜顺序呈现'}</p></div><button onClick={refresh} disabled={busy}>{busy?'读取中…':'↻ 刷新榜单'}</button></section>
 {error&&<p role="alert">{error}</p>}{data&&!data.items.length&&<p>暂时没有榜单内容。</p>}
 <ol>{data?.items.map((i,n)=><li key={n}><b>{String(n+1).padStart(2,'0')}</b><div><h2><External url={i.url}>{i.title}</External></h2><p className="excerpt">{i.summary}</p></div>{i.image&&<img className="thumb" alt="" loading="lazy" src={i.image} onError={e=>e.target.hidden=true}/>}</li>)}</ol></>
}
const kinds={answer:'回答',article:'文章',pin:'想法',question:'提问',zvideo:'视频'}
function List({kind,binding}){
 const [items,set]=useState([]),[next,page]=useState('0'),[error,err]=useState(''),[busy,wait]=useState(false),lock=useRef(false)
 async function more(){
  if(lock.current||next===null)return
  lock.current=true;wait(true);err('')
  try{let d=await api(kind+'?offset='+next,binding);set(old=>[...old,...d.items.filter(x=>!x.url||!old.some(y=>y.url===x.url))]);page(d.next)}
  catch(e){err(e.message)}finally{lock.current=false;wait(false)}
 }
 useEffect(()=>{more()},[])
 return <section><ul>{items.map((i,n)=><li key={n}>{kind==='followees'&&<Avatar user={i}/>}<div><h2><External url={i.url}>{i.name||i.title}</External></h2><p className="excerpt">{i.headline||i.summary}</p><small>{kind==='followees'?(i.followers!=null?i.followers+' 位关注者':''):[kinds[i.kind],i.likes!=null&&i.likes+' 赞同',i.comments!=null&&i.comments+' 评论'].filter(Boolean).join(' · ')}</small></div></li>)}</ul>
 <div className="end">{error&&<p role="alert">{error}</p>}{next===null?(items.length?'已显示全部':'暂无公开记录'):<button disabled={busy} onClick={more}>{busy?'加载中…':error?'重试':'加载更多'}</button>}</div></section>
}
function Profile({me}){
 const [kind,select]=useState('followees'),[opened,open]=useState(false),[err,error]=useState('')
 const u=me.profile
 if(!u)return <section className="empty"><h1>个人主页</h1><p>通过知乎授权后，查看你关注的人和公开创作。</p>{me.ready?<a className="primary" href="/api/login">使用知乎登录</a>:<p>知乎登录尚未开通，请先配置应用密钥与 HTTPS 回调地址。</p>}</section>
 return <><section className="profile"><Avatar user={u}/><div><h1>{u.name}</h1><strong>{u.headline}</strong><p>{u.description}</p></div><button onClick={async()=>{try{await api('logout',me.binding,'POST');location.replace('/')}catch(e){error(e.message)}}}>退出登录</button></section>{err&&<p role="alert">{err}</p>}
 <nav>{['followees','contents'].map((k,n)=><button key={k} aria-pressed={k===kind} onClick={()=>{select(k);if(n)open(true)}}>{n?'我的创作':'关注的人'}</button>)}</nav>
 <div hidden={kind!=='followees'}><List kind="followees" binding={me.binding}/></div>{opened&&<div hidden={kind!=='contents'}><List kind="contents" binding={me.binding}/></div>}</>
}
const errors={config:'请先完成知乎授权配置。',state:'授权已取消或登录请求校验失败。请确认知乎回传 state。',oauth:'知乎授权未完成，请重试。',expired:'登录已失效或账号已切换。'}
export default function Reader({personal=false}){
 const [me,set]=useState(),[msg,error]=useState('')
 useEffect(()=>{
  error(errors[new URLSearchParams(location.search).get('error')]||'')
  let version=0
  async function refresh(){let n=++version;try{let v=await api('me');if(n===version)set(v)}catch{if(n===version){set(null);error('无法读取登录状态，请刷新页面。')}}}
  refresh();window.addEventListener('focus',refresh);window.addEventListener('pageshow',refresh)
  const timer=setInterval(refresh,60000)
  return ()=>{version++;clearInterval(timer);window.removeEventListener('focus',refresh);window.removeEventListener('pageshow',refresh)}
 },[])
 return <><header><div><a className="brand" href="/">小刘回声漂流瓶</a><a href="/">知乎热榜</a><a className="account" href={me?.profile||!me?.ready?'/me':'/api/login'}>{me?.profile?<><Avatar user={me.profile}/><strong>{me.profile.name}</strong></>:me?'知乎登录':'个人主页'}</a></div></header>
 <main>{msg&&<p role="alert">{msg}</p>}{personal?(me?<Profile key={me.binding||'guest'} me={me}/>:me===undefined&&<p>正在读取账号…</p>):<Hot/>}</main><footer>数据来自知乎开放平台 · 热榜缓存一分钟</footer></>
}
