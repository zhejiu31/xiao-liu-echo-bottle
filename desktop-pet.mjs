import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { visitorCookie } from './social.mjs';

const ownerPattern = /^[a-f\d-]{36}$/i;
const actions = new Set(['chat', 'throw', 'salvage', 'demo']);

export function desktopPet(root, chat) {
  const executable = path.join(root, 'desktop-pet', 'bin', 'XiaoLiuPet.exe');
  let chatOwner, child, nativeToken, owner, mood = 0;
  const pending = new Map();
  const reply = (res, status, data) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(data));
  };
  const validMood = value => Number.isInteger(value) && value >= 0 && value < 5;

  return async (req, res, route, readBody) => {
    if (route !== '/api/desktop-pet') return false;
    const fail = (status, error) => { reply(res, status, { error }); return true; };
    if (req.method !== 'POST' || !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) ||
        !/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host || '')) {
      return fail(403, '桌宠只在这台 Windows 电脑的本地网站上可用。');
    }
    const origin = 'http://' + req.headers.host;
    const native = Boolean(nativeToken && req.headers.authorization === 'Bearer ' + nativeToken);
    if (!native && req.headers.origin !== origin) return fail(403, '请从本地网站使用桌宠。');
    const data = await readBody(req);
    if (!data || typeof data !== 'object') return fail(400, '请求格式有误。');
    const { op, key, id } = data;
    for (const [ticket, item] of pending) {
      if (item.until < Date.now()) pending.delete(ticket);
    }

    let result = { running: Boolean(child), mood };
    if (native) {
      if (op === 'conversation') {
        if (!chatOwner) return fail(401, '请重新从主页打开桌宠。');
        const request = {method:data.text === undefined ? 'GET' : 'POST',
          headers:{cookie:'treeid='+chatOwner,'content-type':'application/json'}};
        return chat(request,res,async()=>data);
      } else if (op === 'action') {
        const text = typeof data.text === 'string' ? data.text.trim() : '';
        if (!actions.has(data.action) || (data.action === 'throw' && (text.length < 2 || text.length > 500))) {
          return fail(400, '请写下 2 到 500 个字。');
        }
        if (pending.size >= 8) return fail(429, '还有邀请等着在网页里打开，请稍后再试。');
        const ticket = randomUUID();
        pending.set(ticket, { id: ticket, action: data.action, text, until: Date.now() + 5 * 60_000 });
        result = { id: ticket, url: origin + '/#/desktop/' + ticket };
      } else if (op === 'status') {
        result = { ...result, delivered: !pending.has(id) };
      } else if (op === 'mood' && validMood(data.mood)) {
        result = { ...result, mood: mood = data.mood };
      } else return fail(400, '桌宠指令无效。');
    } else if (!ownerPattern.test(key || '')) return fail(400, '请重新打开网页后再试。');
    else if (op === 'start') {
      if (process.platform !== 'win32' || !existsSync(executable)) {
        return fail(503, '这台电脑还没有编译好小刘桌宠。');
      }
      if (child && owner !== key) return fail(409, '小刘正在陪另一个浏览器或账号，请先关闭那个桌宠。');
      if (!child) {
        mood = validMood(data.mood) ? data.mood : 0;
        owner = key;
        chatOwner = req.headers.cookie?.match(new RegExp('(?:^|; *)'+visitorCookie(req)+'=([\\w-]+)'))?.[1];
        nativeToken = randomUUID();
        const env = Object.fromEntries(
          ['SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'USERPROFILE', 'LOCALAPPDATA', 'PATH']
            .filter(name => process.env[name]).map(name => [name, process.env[name]]));
        env.XIAOLIU_PET_TOKEN = nativeToken;
        const processHandle = spawn(executable, [origin, path.join(root, 'public')], {
          env, stdio: 'ignore', detached: true
        });
        child = processHandle;
        const release = () => {
          if (child !== processHandle) return;
          child = nativeToken = owner = undefined;
          pending.clear();
        };
        processHandle.once('exit', release);
        try {
          await new Promise((resolve, reject) => {
            processHandle.once('spawn', resolve);
            processHandle.once('error', reject);
          });
          processHandle.unref();
        } catch {
          release();
          return fail(500, '没能打开小刘桌宠。请稍后再试。');
        }
      }
      result = { running: true, mood };
    } else if (key !== owner) {
      if (id) return fail(403, '请在打开小刘的浏览器和账号里完成这次操作。');
      result = { running: false };
    } else if (op === 'return') {
      const pet = child;
      await new Promise((resolve,reject)=>{
        pet.once('exit',resolve);
        if(!pet.kill())reject(Error('桌宠暂时没能退出'));
      });
      result = {running:false,mood};
    } else if (op === 'poll') {
      const item = id ? pending.get(id) : pending.values().next().value;
      result = { ...result, item };
    } else if (op === 'ack') {
      pending.delete(id);
    } else if (op === 'mood' && validMood(data.mood)) {
      result = { ...result, mood: mood = data.mood };
    } else return fail(400, '网页指令无效。');

    reply(res, 200, result);
    return true;
  };
}
