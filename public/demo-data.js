export const demoName='测试模拟账号1';
export const demoId='DEMO-001';
export const demoStorage='xiaoliu-demo-001';

export const places={
 深圳:[22.54,114.06],广州:[23.13,113.26],成都:[30.57,104.07],杭州:[30.27,120.15],
 大连:[38.91,121.61],新加坡:[1.35,103.82],温哥华:[49.28,-123.12],奥克兰:[-36.85,174.76],
};
const examples=[
 ['换城市后的周日','搬到新城市一个月，周日总觉得没着落。想找点不用费太多力气、也能慢慢熟悉这里的小事。','深圳',['难过','治愈'],
  [['广州',['新城市','散步']],['大连',['新城市','散步']],['新加坡',['新城市','日常']],['杭州',['新城市','日常']]]],
 ['面试后的空白期','面试结束好几天还没有消息。我知道急也没用，但我总忍不住刷新邮箱。','杭州',['迷茫','提问'],
  [['成都',['等待','找工作']],['新加坡',['等待','找工作']],['温哥华',['散步','找工作']]]],
 ['周末的小好事','休息了一个下午，傍晚买到很甜的橘子，突然觉得日子没有想象中那么着急。','成都',['开心'],
  [['奥克兰',['散步','日常']],['杭州',['日常','休息']]]],
];
function daysAgo(days){
 const date=new Date();date.setDate(date.getDate()-days);date.setHours(18,15,0,0);return date.getTime();
}
export function seededBottle(index,overrides={}){
 const [title,text,city,selectedTags,rows]=examples[index];
 const id=overrides.id||'example-bottle-'+(index+1),createdAt=overrides.createdAt||daysAgo(index*2);
 const {echoes:answers=[],...result}=verifiedResults[index]||{};
 const echoes=answers.map((answer,i)=>({...answer,city:rows[i%rows.length][0],keywords:rows[i%rows.length][1]}));
 return {...result,id,title,text,city,selectedTags,createdAt,status:echoes.length>=4?'lit':echoes.length?'partial':'scheduled',cursor:echoes.length,
  echoes,anonymous:index!==0,example:true,sampleLikes:[15,23,10][index],...overrides};
}
export function seedDemo(){
 const bottles=examples.map((_,index)=>seededBottle(index));
 return {
  verifiedSources:1,bottles,collections:bottles.flatMap(bottle=>bottle.echoes.slice(0,1)),
  catches:[{id:'demo-home',text:'刚来陌生城市，总想念家里的一顿晚饭。',caughtAt:daysAgo(1)}],
  deliveries:[{id:'demo-home',text:'出门在外也可以给自己做一顿熟悉的晚饭。'}],
  events:[{key:'example-growth',delta:135,createdAt:daysAgo(1)}],
  cards:[{id:'demo-card',question:bottles[0].text,postedAt:bottles[0].createdAt,createdAt:daysAgo(0),echoes:bottles[0].echoes,fixture:true}],
  profile:{
   followees:[['溪边的阿禾','记录搬家以后的日常'],['慢慢写字的阿北','分享学习和求职笔记'],['岛上的小满','收集周末的小好事'],['夏天的路灯','在别人的城市散步']],
   contents:[['换城市后，我开始认识自己的街道','新生活是从一条熟悉的路开始的。'],['等回复时把日子过成自己的','试着给邮箱和休息都定个时间。'],['留一格给今天的小好事','一颗橘子也值得写下来。'],['周日去哪儿走走','走到看见一片水的地方。']],
  },
 };
}

export function restoreDemoSources(state){
 if(state.verifiedSources===1)return false;
 const replacements=new Map();
 for(const bottle of state.bottles){
  const index=examples.findIndex(([,text],i)=>bottle.id==='example-bottle-'+(i+1)&&bottle.text===text);
  if(!bottle.echoes?.some(e=>e.fixture&&!e.url))continue;
  if(index<0){
   bottle.echoes=bottle.echoes.filter(e=>e.url);
   if(!bottle.echoes.length)bottle.status='scheduled';
   delete bottle.fixture;
   continue;
  }
  const restored=seededBottle(index,{createdAt:bottle.createdAt});
  const {echoes,speech,queries,sample,reviewed,status,cursor}=restored;
  const removed=bottle.echoes.filter(e=>e.fixture&&!e.url);
  removed.forEach((echo,i)=>replacements.set(echo.id,echoes[i]));
  Object.assign(bottle,{echoes,speech,queries,sample,reviewed,status,cursor,example:true});
  delete bottle.fixture;
 }
 state.collections=(state.collections||[]).map(e=>replacements.has(e.id)?replacements.get(e.id):e).filter(Boolean);
 if(state.cards&&replacements.size){
  const first=state.bottles.find(b=>b.id==='example-bottle-1');
  const exampleCard=state.cards.find(card=>card.id==='demo-card');
  if(first?.echoes.length&&exampleCard)exampleCard.echoes=first.echoes;
 }
 for(const delivery of state.deliveries||[]){
  if(replacements.has(delivery.echo?.id))delivery.echo=replacements.get(delivery.echo.id);
 }
 state.verifiedSources=1;
 return true;
}

// Saved results from the normal Zhihu retrieval pipeline for the three example prompts.
const verifiedResults=[
 {
  "echoes": [
   {
    "id": "https://www.zhihu.com/question/2106723921903079925/answer/2107214180491195741",
    "url": "https://www.zhihu.com/question/2106723921903079925/answer/2107214180491195741",
    "title": "搬到陌生地方后,平凡日子会怎样让人重新安心? - 知乎",
    "text": "搬到陌生地方，安心是一点点来的。可以先把住处收拾舒服，固定路线买菜散步，慢慢记住街角的小店，从简单寒暄攒下细碎善意。",
    "attitude": "宽慰安抚",
    "evidence": "搬到陌生地方，安心不是一下子来的。\n先把住处收拾舒服，固定路线买菜散步，慢慢记住街角的小店。",
    "heat": "少于百赞",
    "votes": 0,
    "note": "回应了想找不费力又能熟悉城市的小事：固定散步路线、记住街角小店，都是日常能做的轻量选择。",
    "outcome": "",
    "sourceType": "zhihu_live",
    "fetchedAt": "2026-12-06T10:22:35.301Z"
   },
   {
    "id": "https://www.zhihu.com/question/2011535408199119273/answer/2012512632985371659",
    "url": "https://www.zhihu.com/question/2011535408199119273/answer/2012512632985371659",
    "title": "有什么方法深度观察城市? - 知乎",
    "text": "探索新城市可以从自己舒服的边界开始，不必一次走远。喜欢步行就先逛周边社区，习惯后再慢慢把活动半径往外延。",
    "attitude": "理性拆解",
    "evidence": "在完全适应新生活、找到新的朋友圈之前，如果想要一个人探索新城市，有哪些地方可以去呢？",
    "heat": "少于百赞",
    "votes": 1,
    "note": "回应了不费太多力气的限制，建议从住处周边起步、量力向外延展，不用逼自己一次熟悉全城。",
    "outcome": "",
    "sourceType": "zhihu_live",
    "fetchedAt": "2026-12-06T10:22:35.301Z"
   },
   {
    "id": "https://www.zhihu.com/question/1928813127912383869/answer/1944832366339162168",
    "url": "https://www.zhihu.com/question/1928813127912383869/answer/1944832366339162168",
    "title": "在陌生城市里,除了买房子落地生根,还有什么途径能增加自己的归属感? - 知乎",
    "text": "楼下的花店可以成为第一个落脚处，买盆绿萝添点生气，和老板娘聊几句，路过顺手帮摆花盆，慢慢在陌生街角种出熟悉的温度。",
    "attitude": "共鸣认同",
    "evidence": "后来才发现，不用攥着房产证，也能在城里找到踏实的归属感。",
    "heat": "少于百赞",
    "votes": 0,
    "note": "提供了一个低门槛、可重复的小据点做法，正对上想在日常小事里慢慢熟悉、找回着落感的需要。",
    "outcome": "",
    "sourceType": "zhihu_live",
    "fetchedAt": "2026-12-06T10:22:35.301Z"
   },
   {
    "id": "https://www.zhihu.com/question/611228810/answer/3112551112",
    "url": "https://www.zhihu.com/question/611228810/answer/3112551112",
    "title": "一个人来到陌生的城市,怎样才能缓解孤独感? - 知乎",
    "text": "下班和周末可以去周边走走，规划今晚走这片、明晚走那片，最多一个月就熟悉周边环境，对路熟了出行不茫措，孤独感也能少一些。",
    "attitude": "理性拆解",
    "evidence": "独自一个人到陌生的城市基本上都是会有孤独感的。\n所以第一要义是你要找到一份可以满足你物质生活的工作。",
    "heat": "少于百赞",
    "votes": 1,
    "note": "回应了想慢慢熟悉城市的诉求，用分区散步的轻量方式让陌生感逐步降低。",
    "outcome": "",
    "sourceType": "zhihu_live",
    "fetchedAt": "2026-12-06T10:22:35.301Z"
   }
  ],
  "speech": "新城市的周日没着落，先从身边小事慢慢熟悉起来。",
  "queries": [
   "搬到新城市一个月，周日总觉得没着落。想找点不用费太多力气、也能慢慢熟悉这里的小事。",
   "搬到新城市一个月周日空虚没着落怎么适应",
   "刚换城市周末一个人不费力熟悉周边的方法",
   "新城市生活适应期周末轻度活动有哪些",
   "搬到陌生城市怎么慢慢建立归属感",
   "周日总感觉空落落 新环境 相似经历"
  ],
  "sample": 37,
  "reviewed": 12,
  "warning": ""
 },
 {
  "echoes": [
   {
    "id": "https://www.zhihu.com/question/2064667606011864248/answer/2064826380232266426",
    "url": "https://www.zhihu.com/question/2064667606011864248/answer/2064826380232266426",
    "title": "学生面试后没收到回复,是主动询问还是等待? - 知乎",
    "text": "建议按约定时效安静等待，超期后再礼貌询问，不要盲目死等，也不要面试结束隔天就催促HR。",
    "attitude": "理性拆解",
    "evidence": "优先按约定时效安静等待，超期后礼貌主动询问，不要盲目死等，也不要面试结束隔天就催促 HR。",
    "heat": "少于百赞",
    "votes": 2,
    "note": "回应了“要不要主动询问”的时机问题，给出先等约定期限再跟进的做法。",
    "outcome": "",
    "sourceType": "zhihu_live",
    "fetchedAt": "2026-12-06T10:23:32.300Z"
   },
   {
    "id": "https://www.zhihu.com/question/23181846/answer/2024104734643037945",
    "url": "https://www.zhihu.com/question/23181846/answer/2024104734643037945",
    "title": "面试后是否应该主动询问结果? - 知乎",
    "text": "过了约定的反馈时间还没收到回复，一定要主动联系HR询问，话术只需说明面试时间、约定反馈时间并请对方确认。",
    "attitude": "理性拆解",
    "evidence": "正规公司一般都会在约定的期限内按照流程进行回复。\n如果，已经过了约定的时间还没有收到回复，那一定要主动联系HR进行询问。",
    "heat": "少于百赞",
    "votes": 0,
    "note": "回应了是否该主动问，明确超期后可以主动跟进，并给出简洁的询问方式。",
    "outcome": "",
    "sourceType": "zhihu_live",
    "fetchedAt": "2026-12-06T10:23:32.300Z"
   },
   {
    "id": "https://www.zhihu.com/question/2050186295926957049/answer/2050317039856792487",
    "url": "https://www.zhihu.com/question/2050186295926957049/answer/2050317039856792487",
    "title": "面试后没有收到反馈,该不该主动询问,以及如何得体询问? - 知乎",
    "text": "长期无反馈大概率意味着匹配度不足，但并非绝对；可按需选择性询问，不必过度纠结，也不用因此否定自己。",
    "attitude": "宽慰安抚",
    "evidence": "我的人生经验告诉我：长期无反馈，大概率意味着匹配度不足，但并非绝对，可按需选择性询问，不必过度纠结。",
    "heat": "少于百赞",
    "votes": 3,
    "note": "回应了等待中的焦虑心态，指出主动问与不纠结之间的取舍。",
    "outcome": "",
    "sourceType": "zhihu_live",
    "fetchedAt": "2026-12-06T10:23:32.300Z"
   },
   {
    "id": "https://www.zhihu.com/question/668860789/answer/22997271544",
    "url": "https://www.zhihu.com/question/668860789/answer/22997271544",
    "title": "面试结束后,是否应主动询问结果?如何礼貌跟进? - 知乎",
    "text": "面试结束一周后仍无反馈，可能是默认不通过，也可能有其他候选人在流程中暂未出结果，应主动沟通了解进度，不要傻等。",
    "attitude": "理性拆解",
    "evidence": "（1）面试结束当天18点前、次日上午9-12点；\n面试结束会在2-3天内进行评估和录用审批，在面试结束后尽快追问，HR会判断你的求职意向比较强烈，会尽快推动录用流程，更快给你答复。",
    "heat": "少于百赞",
    "votes": 3,
    "note": "回应了等待时可以做什么，强调主动了解进度而非被动干等。",
    "outcome": "",
    "sourceType": "zhihu_live",
    "fetchedAt": "2026-12-06T10:23:32.300Z"
   },
   {
    "id": "https://www.zhihu.com/question/2010673763809780600/answer/2011022393615856302",
    "url": "https://www.zhihu.com/question/2010673763809780600/answer/2011022393615856302",
    "title": "面试后,没收到通知我该主动联系吗? - 知乎",
    "text": "若面试互动一般，不必追问，有好消息HR会更主动联系合适候选人，安心做该做的事，继续找其他机会。",
    "attitude": "反向提醒",
    "evidence": "\n如果不是以上的情况，还是不要问了。有好消息HR会比你更积极地联系你，他/她生怕好容易找到的合适的候选人跑掉了。",
    "heat": "少于百赞",
    "votes": 0,
    "note": "回应了等待期的安排，把精力放回继续求职而非反复追问。",
    "outcome": "",
    "sourceType": "zhihu_live",
    "fetchedAt": "2026-12-06T10:23:32.300Z"
   }
  ],
  "speech": "等通知的这几天，先稳住自己的节奏。",
  "queries": [
   "面试后迟迟没收到通知，要不要主动询问 HR，等待时可以做什么？",
   "面试结束后一直没有通知 要不要主动联系HR询问",
   "面试后等通知期间 可以做哪些事不干等",
   "面试结果迟迟未出 主动询问HR会扣分吗"
  ],
  "sample": 22,
  "reviewed": 12,
  "warning": ""
 },
 {
  "echoes": [
   {
    "id": "https://www.zhihu.com/question/40162372/answer/1944465730377592983",
    "url": "https://www.zhihu.com/question/40162372/answer/1944465730377592983",
    "title": "有没有哪个瞬间美好的让你终生难忘? - 知乎",
    "text": "六岁傍晚，当水手的父亲回家，带回一颗“世界上最大的橘子”，我抱着它坐到床上，满心盘算怎么剥、怎么吃。",
    "attitude": "回望释然",
    "evidence": "我六岁的时候，有天傍晚，职业是水手的爸爸下船回家，说给我带了特殊的礼物：一颗世界上最大的橘子。",
    "heat": "中赞",
    "votes": 542,
    "note": "用一个小而甜的傍晚片段，呼应原话里休息后吃到甜橘子的满足感。",
    "outcome": "",
    "sourceType": "zhihu_live",
    "fetchedAt": "2026-12-06T10:22:24.358Z"
   },
   {
    "id": "https://www.zhihu.com/question/27418122/answer/2107930437138043857",
    "url": "https://www.zhihu.com/question/27418122/answer/2107930437138043857",
    "title": "怎么样才是真正的休息? - 知乎",
    "text": "周日午后阳光温煦，走在小巷里脚步不自觉慢下来，空气里有蜜一样的芬芳，是让人从心底快乐的味道。",
    "attitude": "共鸣认同",
    "evidence": "周日的午后，阳光温煦地打在脸上，穿行在街道巷里，仿佛走进了棉花糖的空气里，散发着如蜜般甜的芬芳，让人的步伐就不自觉地慢了下来，狠狠嗅了嗅，那是一种令人从心底快乐的味道-闲暇\n",
    "heat": "少于百赞",
    "votes": 1,
    "note": "直接回应“日子没那么着急”的感受：脚步和心都可以慢下来。",
    "outcome": "",
    "sourceType": "zhihu_live",
    "fetchedAt": "2026-12-06T10:22:24.358Z"
   },
   {
    "id": "https://www.zhihu.com/question/400559511/answer/2095586622205072986",
    "url": "https://www.zhihu.com/question/400559511/answer/2095586622205072986",
    "title": "快节奏的生活怎么才能慢下来,并且还能有高效率? - 知乎",
    "text": "很多人压缩睡眠、删减爱好，把全部精力投进追赶成功的路，以为越快抵达人生越圆满，结果身心俱疲、满目荒芜。",
    "attitude": "反向提醒",
    "evidence": "我们压缩睡眠、删减爱好、忽略陪伴，把所有时间和精力，都投入到追逐“成功”的路上。",
    "heat": "少于百赞",
    "votes": 1,
    "note": "从反面说明“日子没那么着急”并非懈怠，而是不盲追。",
    "outcome": "",
    "sourceType": "zhihu_live",
    "fetchedAt": "2026-12-06T10:22:24.358Z"
   }
  ],
  "speech": "休息后的甜橘子，让着急的日子松了下来。",
  "queries": [
   "休息一下午后觉得生活节奏可以慢下来的感受",
   "买到很甜的橘子傍晚心情变好的日常经历",
   "日子没那么着急了怎么让自己放慢脚步",
   "忙累了休息半天后重新感受生活的办法",
   "节奏太快想慢下来生活的人都是怎么选的"
  ],
  "sample": 16,
  "reviewed": 5,
  "warning": "部分检索或整理未完成，可以稍后补搜。"
 }
];
