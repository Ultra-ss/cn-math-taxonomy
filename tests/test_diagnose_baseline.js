#!/usr/bin/env node
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const E = require('../diagnose/engine.js');
const ROOT = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(ROOT, 'diagnose/app.js'), 'utf8');

assert.deepStrictEqual(E.CONFIRM_CHOICES, [2, 3, 4]);
assert.strictEqual(E.clampConfirm(5), 4, '旧界面设置迁移为四题');
assert.strictEqual(E.clampConfirm('5'), 4, '旧 URL 参数迁移为四题');
assert.strictEqual(E.clampConfirm(4), 4);
assert.strictEqual(E.clampConfirm('invalid'), 3);

// 用当前两科题库真正作答：选择四题后不应三题就掌握，也不应索要不存在的第五题。
const topics = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/topics.json')));
const deps = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/dependencies.json')));
const questions = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/questions.json')));
const graph = E.buildGraph(topics, deps, questions);
for (const id of ['cns_p001', 'cnp_071']) {
  assert.strictEqual(graph.bank[id].length, 4);
  let session = E.createSession(graph, [id], { confirm: E.clampConfirm(5), seed: 'four-confirm' });
  const asked = new Set();
  for (let i = 0; i < 4; i++) {
    const item = E.nextItem(graph, session);
    assert.ok(item, '必须出满四题');
    assert.strictEqual(item.topicId, id);
    assert.ok(!asked.has(item.question.id), '不得重复题目凑确认数');
    asked.add(item.question.id);
    session = E.applyAnswer(graph, session, id, 'correct');
    assert.strictEqual(E.statusOf(session, id) === 'mastered', i === 3);
  }
  assert.strictEqual(E.nextItem(graph, session), null);
}

// 隔离执行 app 中的真实设置/恢复函数，检查旧 localStorage 和 URL 覆盖；不复制逻辑。
function section(start, end) {
  const a = source.indexOf(start);
  const b = source.indexOf(end, a);
  assert.ok(a >= 0 && b > a);
  return source.slice(a, b);
}
// 避免同机不同档案、学科、模式相互影响。相同题号再次出现时，最近一轮为准。
{
  const store = new Map();
  const history = { LS_SEEN: 'cnmDiagnose.seen.v1', subject: 'physics', sessionLevel: 'normal',
    sessionMeta: { progressChildId: null }, window: {}, D: {}, demo: false,
    lsGet: k => store.get(k), lsSet: (k,v) => store.set(k,v) };
  vm.runInNewContext(section('function seenList(', 'function newSeed()'), history);
  history.markSeen('cnp_001_q1');
  history.sessionMeta.progressChildId = 'student-1';
  assert.strictEqual(history.seenList('student-1').length, 0);
  for (const k of ['cnp_001_q1','cnp_001_q11','cnp_001_q1','cnp_001_q1']) history.markSeen(k);
  assert.deepStrictEqual(Array.from(history.seenList('student-1')), ['cnp_001_q11','cnp_001_q1']);
  assert.deepStrictEqual(Array.from(history.seenList(null)), ['cnp_001_q1']);
  assert.strictEqual(history.seenList('student-2').length, 0);
  history.sessionLevel = 'pro';
  assert.strictEqual(history.seenList('student-1').length, 0);
  history.markSeen('cnp_001_q101');
  history.subject = 'science';
  assert.strictEqual(history.seenList('student-1').length, 0);
}
const entries = new Map([['settings', JSON.stringify({ confirm: 5 })]]);
const ctx = {
  E, LS_SETTINGS: 'settings', LIMIT_MIN: 8, LIMIT_MAX: 30, SCREEN_MIN: 20, SCREEN_MAX: 60,
  confirmParam: null,
  localStorage: {
    getItem(k) { return entries.has(k) ? entries.get(k) : null; },
    setItem(k, v) { entries.set(k, v); }
  }
};
vm.createContext(ctx);
vm.runInContext(section('function lsGet(k)', 'function lsDel(k)') + section('function getSettings()', 'function seenList('), ctx);
assert.strictEqual(ctx.getSettings().confirm, 4);
assert.strictEqual(JSON.parse(entries.get('settings')).confirm, 5, '读取不应写入，演示模式也不改设置');
ctx.confirmParam = E.clampConfirm('5');
assert.strictEqual(ctx.getSettings().confirm, 4);
ctx.setSetting('confirm', 2);
assert.strictEqual(ctx.getSettings().confirm, 2, '界面改动应取代 URL 初始值');
assert.strictEqual(ctx.confirmParam, null);
assert.strictEqual(JSON.parse(entries.get('settings')).confirm, 2);
ctx.D = { graph }; ctx.window = {}; ctx.session = null; ctx.sessionMeta = null;
ctx.syncProgress = function () {};
ctx.URL = URL; ctx.URLSearchParams = URLSearchParams;
ctx.location = { pathname: '/diagnose/', origin: 'https://physicalmap.pages.dev' };
ctx.subject = 'physics'; ctx.returnToParam = null;
vm.runInContext(section('function explorePath()', 'function selectSessionOwner()'), ctx);
vm.runInContext(section('function restoreSession(saved)', 'function restart()'), ctx);
assert.strictEqual(ctx.restoreSession({ targets: ['cnp_071'], answers: [], confirm: 5, label: '欧姆定律' }), true);
assert.strictEqual(ctx.session.confirm, 4);
assert.ok(ctx.sessionMeta.returnTo.includes('volume=%E4%B9%9D%E5%85%A8#cnp_071'));
const savedReturn = '/explore/?subject=physics&volume=%E5%85%AB%E4%B8%8B#cnp_029';
const urlReturn = '/explore/?subject=physics&volume=%E5%85%AB%E4%B8%8A#cnp_001';
ctx.returnToParam = urlReturn;
assert.strictEqual(ctx.restoreSession({ targets: ['cnp_071'], answers: [], label: '欧姆定律', returnTo: savedReturn }), true);
assert.strictEqual(ctx.sessionMeta.returnTo, urlReturn, '显式 URL 来源优先于旧存档');
ctx.returnToParam = null;
assert.strictEqual(ctx.restoreSession({ targets: ['cnp_071'], answers: [], label: '欧姆定律', returnTo: savedReturn }), true);
assert.strictEqual(ctx.sessionMeta.returnTo, savedReturn, '无显式来源时恢复存档上下文');

// 个人中心的显式继续入口恢复原题目/归属；坏数据只提示，不能删掉或重放为新随机会话。
const previousSession=ctx.session,previousMeta=ctx.sessionMeta;
// 与页面 loadData 一致，只为当前学科建图。
const physicsTopics=topics.filter(topic=>E.subjectOf(topic)==='physics');
const physicsIds=new Set(physicsTopics.map(topic=>topic.id));
ctx.D.graph=E.buildGraph(physicsTopics,deps.filter(edge=>physicsIds.has(edge.topicId)&&physicsIds.has(edge.prerequisiteId)),questions.filter(q=>physicsIds.has(q.topicId)));
ctx.sessionKey = () => 'center-resume';
let resumedOwner, ownerChanges = 0;
ctx.selectSessionOwner = () => { resumedOwner = ctx.sessionMeta.progressChildId; ownerChanges++; };
assert.strictEqual(ctx.resumeStoredSession(), 'missing');
let run = E.createSession(graph, ['cnp_071'], {confirm:3,seed:'center-resume'});
const first = E.nextItem(graph, run);
run = E.applyAnswer(graph, run, first.topicId, 'correct');
const saved = {v:2,mode:run.mode,targets:run.targets,answers:run.answers,limit:run.limit,confirm:run.confirm,
  seed:run.seed,avoid:run.avoid,progressChildId:'child-a',label:'继续欧姆定律',savedAt:'2026-11-16T09:00:00.000Z',returnTo:savedReturn};
entries.set('center-resume',JSON.stringify(saved));
assert.strictEqual(ctx.resumeStoredSession(),'restored');
assert.strictEqual(resumedOwner,'child-a');assert.strictEqual(ownerChanges,1);
assert.strictEqual(ctx.session.answers.length,run.answers.length);
assert.strictEqual(E.nextItem(graph,ctx.session).question.id,E.nextItem(graph,run).question.id);
assert.strictEqual(ctx.sessionMeta.returnTo, '/explore/?subject=physics&volume=%E4%B9%9D%E5%85%A8#cnp_071', '返回继续聚焦本轮最近实际作答的知识点');
const correctReturn=ctx.sessionMeta.returnTo;
ctx.sessionMeta.returnTo='/explore/?subject=science&volume=%E4%B8%89%E4%B8%8B#cns_p086';
const coherentReturn=new URL(ctx.returnPath(),'https://physicalmap.pages.dev');
assert.strictEqual(coherentReturn.searchParams.get('subject'),'physics');
assert.strictEqual(coherentReturn.searchParams.get('volume'),'九全');
assert.strictEqual(coherentReturn.hash,'#cnp_071');
ctx.sessionMeta.returnTo=correctReturn;
for(const patch of [{v:9},{seed:{}},{confirm:'3'},{progressChildId:{}},{progressChildId:'__proto__'},
  {limit:'16'},{targets:['cns_p001']},{answers:[{id:'cnp_071',qid:'cns_p001_q1',result:'correct'}]}]){
  const raw=JSON.stringify({...saved,...patch});entries.set('center-resume',raw);
  assert.strictEqual(ctx.resumeStoredSession(),'invalid',JSON.stringify(patch));
  assert.strictEqual(entries.get('center-resume'),raw,'无法恢复时保留存档');
  assert.strictEqual(ctx.session,null);assert.strictEqual(ctx.sessionMeta,null);assert.strictEqual(ownerChanges,1);
}
ctx.D.graph=graph;ctx.session=previousSession;ctx.sessionMeta=previousMeta;

// 解析已可见、还未按“下一题”时就刷新，不能冲掉该知识点已出错的事实。
{
  const id='cnp_008', run = E.createSession(graph,[id],{confirm:4,seed:'a',verifyAnswers:true});
  const first=E.nextItem(graph,run);
  assert.equal(first.question.type,'choice');
  const feedback = {
    E, D:{graph}, window:{}, demo:null, session:run, sessionMeta:{label:id,progressChildId:null},
    ui:{answer:first.question.answer==='A'?'B':'A'}, sessionKey:()=>'round', returnToParam:null,
    returnPath:()=>'/explore/',safeReturnTo:()=>'',confirmParam:2,
    lsSet(key,value){assert.equal(key,'round');thisDraft=JSON.parse(JSON.stringify(value));},
    renderQuestion(){},render(){},syncProgress(){},resetUi(){},rememberStudyLocation(){}
  };
  let thisDraft;
  vm.createContext(feedback);
  vm.runInContext(section('function save(', 'function startSession(') +
    section('function rememberMiss(id)', 'function answerText(') +
    section('function restoreSession(saved)', 'function resumeStoredSession()') +
    section('function rebuild(answers, limit)', '/* ------------------------------------------------------------ 演示模式 */'),feedback);
  feedback.judgeAndGo(first);
  assert.equal(feedback.ui.verdict.verdict,'wrong');
  assert.deepStrictEqual(thisDraft.practiceOnly,[id]);
  assert.equal(thisDraft.answers.length,0);
  assert.equal(feedback.restoreSession(thisDraft),true);
  assert.equal(feedback.session.confirm,4,'恢复存档不能用 URL 降低题量');
  let clean=run;
  for(let i=0;i<4;i++) {
    const q=E.nextItem(graph,clean).question;
    clean=E.applyAnswer(graph,clean,id,'correct',{text:q.answer,prompt:q.prompt});
  }
  assert.equal(E.statusOf(clean,id),'mastered','重新开启的独立检测可正常通过');
  feedback.rebuild(clean.answers);
  assert.equal(E.statusOf(feedback.session,id),'shaky','本轮看到解析后重答只算练习');
  feedback.rebuild([]);
  feedback.rebuild(clean.answers);
  assert.equal(E.statusOf(feedback.session,id),'shaky','即使撤销至零题也保留标记');
  feedback.D.practice=true;
  assert.equal(feedback.restoreSession(thisDraft),false,'题库缺失不把正式存档应用到单道兼容样题');
}

// 新默认学科和按册入口直接进入教材模式，八上 / 八下不能合并。
const routeContext = {
  URLSearchParams, E, D: { graph, aliases: {} }, subject: 'physics',
  location: { search: '', hash: '', pathname: '/diagnose/' },
  history: { replaceState() {} }
};
vm.createContext(routeContext);
vm.runInContext(section('function detectSubject()', 'function applySubjectChrome()') +
  section('function resolveTargets(params)', 'async function init()'), routeContext);
assert.strictEqual(routeContext.detectSubject(), 'physics');
routeContext.location.search = '?subject=removed';
assert.strictEqual(routeContext.detectSubject(), 'physics');
routeContext.location.search = '?target=cns_p001';
assert.strictEqual(routeContext.detectSubject(), 'science');
routeContext.location.search = '?subject=science';
assert.strictEqual(routeContext.detectSubject(), 'science');
for (const [volume, count, first] of [['八上', 28, 'cnp_001'], ['八下', 24, 'cnp_029'], ['必修一', 27, 'cnp_h001']]) {
  const resolved = routeContext.resolveTargets(new URLSearchParams({ volume }));
  assert.strictEqual(resolved.mode, 'textbook');
  assert.strictEqual(resolved.volume, volume);
  assert.strictEqual(resolved.ids.length, count);
  assert.strictEqual(resolved.ids[0], first);
}
assert.strictEqual(routeContext.resolveTargets(new URLSearchParams({ grade: '八年级' })).mode, 'screen');
assert.throws(() => routeContext.resolveTargets(new URLSearchParams({ grade: '八年级', order: 'book' })), /不合并上下册/);

// 真实进度同步入口排除演示和旧归属未知存档，已绑定会话保持原孩子。
const syncCalls = [];
const syncContext = {
  demo: null, session: ctx.session, sessionMeta: {}, subject: 'physics',
  recordKey() { return 'physics|seed|cnp_071'; },
  window: { CnmProgress: { recordSession(payload) { syncCalls.push(payload); } } }
};
vm.createContext(syncContext);
vm.runInContext(section('function syncProgress(', 'function save('), syncContext);
syncContext.syncProgress();
assert.strictEqual(syncCalls.length, 0, '旧归属未知不能自动写给当前孩子');
syncContext.sessionMeta.progressChildId = null;
syncContext.syncProgress();
assert.strictEqual(syncCalls[0].childId, null, '显式访客可以保存');
syncContext.sessionMeta.progressChildId = 'child-a';
syncContext.syncProgress();
assert.strictEqual(syncCalls[1].childId, 'child-a');
syncContext.demo = {};
syncContext.syncProgress();
assert.strictEqual(syncCalls.length, 2, '演示绝不写学习进度');

// 首次通关反馈只能由本标签页真实答题后返回图谱触发，恢复、手动更正与撤销不补播。
{
  const key = 'cnmGraphReward.v1', origin = 'https://physicalmap.pages.dev';
  function start(owner = null, modern = true) {
    const events = {}, local = new Map(), tab = new Map();
    function on(name, fn) { events[name] = fn; }
    const state = {
      E, URL, subject:'physics', location:{origin, pathname:'/diagnose/'},
      D:{graph}, demo:null, sessionMeta:{progressChildId:owner}, CC:{current:()=>owner && {id:owner}},
      session:E.createSession(graph,['cnp_053','cnp_054','cnp_055'],{mode:'textbook',confirm:2,limit:6,seed:'a',verifyAnswers:true}),
      window:{addEventListener:on,navigation:modern ? {addEventListener:on} : null},
      document:{addEventListener:on,referrer:origin+'/explore/'},
      localStorage:{getItem:k=>local.get(k) || null,setItem:(k,v)=>local.set(k,v)},
      sessionStorage:{setItem:(k,v)=>tab.set(k,v),removeItem:k=>tab.delete(k)},
      recordKey:()=>'round', saveDraft(){},render(){},resetUi(){},rememberStudyLocation(){},collectWrong(){},markSeen(){}
    };
    vm.createContext(state);
    vm.runInContext(fs.readFileSync(path.join(ROOT,'assets/progress.js'),'utf8'),state);
    vm.runInContext(section('function explorePath()', 'function returnPath()') +
      section('function rememberAward(', 'function saveDraft()') +
      section('function commit(result)', '/* ------------------------------------------------------------ 演示模式 */'),state);
    state.watchGraphReturn();
    events.pageshow();
    function answer(count,correct=true) {
      for (let i=0;i<count;i++) {
        const q=E.nextItem(graph,state.session).question;
        state.ui={phase:'auto',verdict:{verdict:correct?'correct':'wrong'},answer:correct?q.answer:'故意答错'};
        state.commit('correct');
      }
    }
    function leave(path) {
      if (path && modern) events.navigate({destination:{url:origin+path}});
      if (path && !modern) events.click({target:{closest:()=>({href:origin+path})}});
      events.pagehide();
      return tab.has(key) ? JSON.parse(tab.get(key)) : null;
    }
    return {state,answer,leave,events,tab};
  }
  const a=start();
  a.answer(6);
  assert.equal(a.tab.size,0,'作答期间不提前写入动画消息');
  const event=a.leave('/explore/?subject=physics#cnp_055');
  assert.ok(Number.isFinite(event.at));
  assert.deepStrictEqual({...event,at:0},{childId:null,subject:'physics',level:'normal',
    ids:['cnp_053','cnp_054','cnp_055'],total:3,moons:1,at:0});
  a.events.pageshow();
  assert.equal(a.leave('/explore/'),null,'BFCache 恢复不重复交接');
  const fallback=start('student',false);
  fallback.answer(2);
  assert.equal(fallback.leave('/explore/index.html').childId,'student');
  const back=start(null,false);
  back.answer(2);
  assert.deepStrictEqual(back.leave().ids,['cnp_053'],'旧浏览器后退到来源图谱');
  const undo=start();
  undo.answer(2);
  undo.state.rebuild(undo.state.session.answers.slice(0,-1));
  assert.equal(undo.leave('/explore/'),null);
  const manual=start();
  manual.answer(2,false);
  assert.equal(manual.leave('/explore/'),null);
  const changed=start('alice');
  changed.answer(2);
  changed.state.CC.current=()=>({id:'bob'});
  assert.equal(changed.leave('/explore/'),null);
  for (const path of ['/diagnose/','/children/','/']) {
    const other=start();
    other.answer(2);
    assert.equal(other.leave(path),null);
  }
}

// 空值过滤 helper 不会把可选内容渲染成 "null"；仅结果更多信息保留只读归属。
const appendCode = section('function append(el, c)', 'function figureEl(svg)');
const appended = [];
const domContext = {
  displayText(value) { return String(value); },
  document: { createTextNode(text) { return { nodeType: 3, text }; } }
};
vm.createContext(domContext);
vm.runInContext(appendCode, domContext);
const node = { nodeType: 1 };
domContext.append({ append(child) { appended.push(child); } }, [null, false, node]);
assert.deepStrictEqual(appended, [node]);
assert.ok(!source.includes("append(page, childBar('start'))"), '检测开始页不展示添加或切换账号卡片');
assert.ok(!source.includes("append(page, childBar('question'))"), '答题期间不展示档案条');
assert.ok(source.includes("append(morePanel, childBar('result'))"));
assert.ok(!source.includes("page.append(childBar('result'))"));
assert.ok(!source.includes('function childSelect('), '账号切换仅在个人中心完成');
assert.ok(!source.includes('btn-new-child-session'), '结果归属区不提供更换账号的新建检测控件');
assert.ok(!source.includes("href: '#child-bar'"), '挑战入口不再跳向已删除的开始页档案条');

// 结果归属必须读取本轮绑定账号，而不是当前已在个人中心切换的账号。
const ownerNodes=[];
const ownerContext={
  demo:null, subject:'physics', sessionMeta:{progressChildId:'child-a'},
  CC:{get(id){return id==='child-a'?{id,name:'原账号甲',grade:'八年级'}:null;},
    current(){throw new Error('只读归属不能读取或切换当前账号');},setCurrent(){throw new Error('归属提示不可切换账号');}},
  h(tag,props,...kids){const node={tag,props:props||{},kids};ownerNodes.push(node);return node;},encodeURIComponent
};
vm.createContext(ownerContext);
vm.runInContext(section('function childLabel(c)', 'function recordKey()'),ownerContext);
assert.equal(ownerContext.childBar('start'),null);
assert.equal(ownerContext.childBar('question'),null);
const ownerBar=ownerContext.childBar('result');
assert.ok(JSON.stringify(ownerBar).includes('原账号甲'));
assert.ok(!ownerNodes.some(node=>node.tag==='select'||node.tag==='button'));
assert.ok(ownerNodes.some(node=>node.tag==='a'&&node.props.text==='本地个人中心'&&node.props.href==='../children/?from=diagnose&subject=physics'));
assert.ok(ownerNodes.some(node=>node.tag==='a'&&node.props.href==='../children/history.html?child=child-a'));
ownerContext.sessionMeta={progressChildId:null};assert.ok(JSON.stringify(ownerContext.childBar('result')).includes('本机访客'));
ownerContext.sessionMeta={};assert.ok(JSON.stringify(ownerContext.childBar('result')).includes('旧记录（未绑定账号）'));

// “我要试试”的重测意图只消费一次，刷新仍可以恢复刚开始的新进度。
const retryChanges = [];
const retryContext = {
  location: { pathname: '/diagnose/', hash: '#question' },
  history: { replaceState(_state, _title, url) { retryChanges.push(url); } }
};
vm.createContext(retryContext);
vm.runInContext(section('function consumeRetry(params)', 'async function init()'), retryContext);
const retryParams = new URLSearchParams({ target: 'cnp_001', retry: '1', returnTo: '/explore/?volume=八上#cnp_001' });
assert.strictEqual(retryContext.consumeRetry(retryParams), true);
assert.strictEqual(retryParams.has('retry'), false);
const refreshed = new URL(retryChanges[0], 'https://physicalmap.pages.dev');
assert.strictEqual(refreshed.searchParams.get('target'), 'cnp_001');
assert.strictEqual(refreshed.searchParams.get('returnTo'), '/explore/?volume=八上#cnp_001');
assert.strictEqual(refreshed.hash, '#question');
assert.strictEqual(retryContext.consumeRetry(refreshed.searchParams), false);
assert.strictEqual(retryChanges.length, 1);
console.log('test_diagnose_baseline: ok');
