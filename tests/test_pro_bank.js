#!/usr/bin/env node
/* 用真正的独立题库逐点答题与回放，防止专家题缺题、混用普通题或错误判题。 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const E = require('../diagnose/engine.js');
const Pro = require('../diagnose/pro-challenge.js');
const read = name => JSON.parse(fs.readFileSync(path.join(__dirname, '../data', name), 'utf8'));
const topics = read('topics.json'), base = read('questions.json'), bank = read('questions-pro.json');
const junior = topics.filter(Pro.isJunior), graph = E.buildGraph(junior, [], bank);
assert.ok(Pro.validateBank(junior, base, bank), '原初中专家题库必须满足运行时校验');
const used = new Set();
for (const topic of junior) {
  let run = E.createSession(graph, [topic.id], {mode:'target', confirm:4, seed:'pro-bank-coverage'});
  for (let i=0; i<4; i++) {
    const item = E.nextItem(graph, run);
    assert.ok(item, topic.id+' 第 '+(i+1)+' 题缺失');
    const q = item.question;
    assert.equal(q.topicId, topic.id, '不跳到其他知识点');
    assert.ok(Number(q.id.split('_q')[1])>=101, '只用专家题号');
    assert.equal(E.judgeQuestion(q, q.answer).verdict, 'correct', q.id+' 参考答案应可直接自动判对');
    assert.ok(!used.has(q.id), q.id+' 不重复出题'); used.add(q.id);
    run = E.applyAnswer(graph, run, topic.id, 'correct', {pin:true,qid:q.id,text:q.answer});
  }
  assert.equal(E.nextItem(graph, run), null);
  assert.equal(E.statusOf(run, topic.id), 'mastered');
  assert.deepEqual(Object.keys(run.status), [topic.id], '专家通过不推断其他点');
  assert.ok(run.answers.every(answer=>bank.some(q=>q.id===answer.qid && q.topicId===topic.id)), '记录保留真实专家题号');
  const replayed = E.replay(graph, [topic.id], run.answers, {mode:'target',confirm:4,seed:run.seed});
  assert.equal(E.statusOf(replayed, topic.id), 'mastered', '专家题号应支持刷新回放');
  assert.deepEqual(replayed.answers.map(answer=>answer.qid), run.answers.map(answer=>answer.qid));
  let failed = E.createSession(graph, [topic.id], {mode:'target',confirm:4,seed:'pro-bank-failure'});
  failed = E.applyAnswer(graph, failed, topic.id, 'wrong');
  failed = E.applyAnswer(graph, failed, topic.id, 'wrong');
  assert.equal(E.statusOf(failed, topic.id), 'weak', '连续错题不应通过');
  assert.equal(E.nextItem(graph, failed), null, '专家失败不调用普通关联点题库');
}
assert.equal(used.size, bank.length, '全部专家题在每点四题检测中均可实际使用');
console.log('test_pro_bank: '+junior.length+' topics, '+used.size+' actual questions: judging, pass, failure and replay passed');

// 编译后的实际按点题包必须覆盖小学、初中、高中；缺失文件直接失败，不绕过新增题库。
const crypto = require('crypto');
const manifest = read('pro-manifest.json');
const supported = topics.filter(Pro.isSupported), ordinaryIds = new Set(base.map(q=>q.id));
assert.equal(manifest.v, 1); assert.equal(manifest.level, 'pro');
assert.equal(manifest.topics, supported.length); assert.equal(supported.length, 538);
assert.equal(manifest.minimumPerTopic, 3);
assert.deepEqual(Object.keys(manifest.chunks).sort(), supported.map(t=>t.id).sort());
let total = 0, bytes = 0, smallest = Infinity;
const allIds = new Set();
for (const topic of supported) {
  const entry = manifest.chunks[topic.id], expectedPath = 'pro/'+topic.id+'.json';
  assert.equal(entry.file, expectedPath);
  const raw = fs.readFileSync(path.join(__dirname, '../data', expectedPath));
  assert.equal(raw.length, entry.bytes); assert.ok(raw.length <= 32768, '每次题包限制在32KiB内');
  assert.equal(crypto.createHash('sha256').update(raw).digest('hex'), entry.sha256);
  const questions = JSON.parse(raw), need = Pro.isJunior(topic) ? 4 : 3;
  assert.equal(entry.questions, questions.length);
  assert.ok(Pro.validateBank([topic], null, questions), topic.id+' 实际题包未通过严格校验');
  assert.ok(questions.length >= need, topic.id+' 缺专家题');
  const graph = E.buildGraph([topic], [], questions);
  assert.deepEqual(Object.keys(graph.bank), [topic.id], '当前挑战不能生成其他点的普通fallback题');
  for (const q of questions) {
    assert.ok(!ordinaryIds.has(q.id), q.id+' 与普通题隔离');
    assert.ok(!allIds.has(q.id), q.id+' 跨题包ID唯一'); allIds.add(q.id);
    assert.equal(E.judgeQuestion(q, q.answer).verdict, 'correct', q.id+' 参考答案可自动判对');
    if (q.type==='choice') {
      const distractor=q.choices.find(choice=>choice.key!==q.answer);
      assert.equal(E.judgeQuestion(q,distractor.key).verdict,'wrong',q.id+' 干扰选项不能判对');
    }
  }
  let run=E.createSession(graph,[topic.id],{mode:'target',confirm:4,seed:'all-stage-pro-pass',verifyAnswers:true});
  while(E.nextItem(graph,run)) {
    const item=E.nextItem(graph,run);
    assert.equal(item.topicId,topic.id); assert.ok(questions.some(q=>q.id===item.question.id));
    run=E.applyAnswer(graph,run,topic.id,'correct',{pin:true,qid:item.question.id,text:item.question.answer});
    assert.ok(run.answers.length<=4,'不可借普通题补足专家题数');
  }
  assert.equal(run.answers.length,Math.min(4,questions.length));
  assert.equal(E.statusOf(run,topic.id),'mastered');
  assert.deepEqual(Object.keys(run.status),[topic.id]);
  assert.ok(Pro.validAnswers(graph,{targets:[topic.id],answers:run.answers}));
  const replay=E.replay(graph,[topic.id],run.answers,{mode:'target',confirm:4,seed:run.seed,verifyAnswers:true});
  assert.equal(E.statusOf(replay,topic.id),'mastered');
  assert.deepEqual(replay.answers.map(a=>a.qid),run.answers.map(a=>a.qid));
  let failed=E.createSession(graph,[topic.id],{mode:'target',confirm:4,seed:'all-stage-pro-fail'});
  failed=E.applyAnswer(graph,failed,topic.id,'wrong'); failed=E.applyAnswer(graph,failed,topic.id,'wrong');
  assert.equal(E.statusOf(failed,topic.id),'weak'); assert.equal(E.nextItem(graph,failed),null);
  total+=questions.length; bytes+=raw.length; smallest=Math.min(smallest,questions.length);
}
assert.equal(total, manifest.questions); assert.equal(bytes, manifest.bytes); assert.ok(smallest>=3);
assert.equal(total, allIds.size);
console.log('test_pro_bank: '+supported.length+' compiled topic chunks, '+total+' actual expert questions: coverage, isolation, judging, 3/4-question pass, failure and replay passed');

// 真题和重测题必须整套轮换。这里使用分科文本及实际专家分片，覆盖不同题量与全池耗尽。
const Retakes = require('../diagnose/retakes.js');
const Progress = require('../assets/progress.js');
const forms = new Map();
for (const subject of ['science','physics']) {
  const text = fs.readFileSync(path.join(__dirname,'../data/retakes',subject+'.txt'),'utf8');
  const rows = Retakes.parse(text,subject);
  assert.deepStrictEqual([...rows.keys()].sort(),supported.filter(t=>t.subject===subject).map(t=>t.id).sort());
  forms.set(subject,rows);
}
const parallelPrompts = new Set(), questionIds = new Set([...ordinaryIds,...allIds]);
const choiceText = q => q.choices.find(c=>c.key===q.answer).text;
function verifyParallelSet(original, next, row, pro) {
  assert.equal(next.length,original.length);
  next.forEach((q,i)=>{
    assert.ok(!questionIds.has(q.id),q.id+' 重测题号必须独立'); questionIds.add(q.id);
    assert.ok(!parallelPrompts.has(q.prompt),q.id+' 重测题干不能重复'); parallelPrompts.add(q.prompt);
    assert.ok(!original.some(old=>old.prompt.trim()===q.prompt.trim()),q.id+' 不能复用原题干');
    assert.equal(q.difficulty,original[i].difficulty);
    assert.equal(q.topicId,original[i].topicId);
    assert.equal(new Set(q.choices.map(c=>c.text)).size,4);
    assert.deepStrictEqual(q.choices.map(c=>c.key),['A','B','C','D']);
    const other = (i+1)%4;
    assert.ok(q.prompt.includes(row.stem) && q.prompt.includes(row.cases[i]));
    if (pro) assert.ok(q.prompt.includes(row.cases[other]));
    const expected = pro ? row.results[i]+'；'+row.results[other] : row.results[i];
    assert.equal(choiceText(q),expected,q.id+' 选项洗牌后答案仍须对应所问情境');
    for (const c of q.choices) {
      assert.equal(E.judgeQuestion(q,c.key).verdict,c.text===expected?'correct':'wrong',q.id);
    }
    if (pro) {
      // 两个条件都要判断，不能单靠前一项（或后一项）排除所有干扰。
      assert.equal(q.choices.filter(c=>c.text.startsWith(row.results[i]+'；')).length,2);
      assert.equal(q.choices.filter(c=>c.text.endsWith('；'+row.results[other])).length,2);
    }
  });
}
// 先用已知物理量和生活常识核对选项文字，防止题表的答案与条件同时错位。
for (const [id, answers] of [
  ['cns_p001',['松树','活绿豆','绢花','小草图']],
  ['cnp_003',['7 m/s','15 m/s','1.2 m/s','8 m/s']],
  ['cnp_h004',['2 m/s²','−1 m/s²','3 m/s²','−4 m/s²']]
]) {
  const subject = id.startsWith('cns_')?'science':'physics';
  assert.deepStrictEqual(forms.get(subject).get(id).results,answers);
}

function exerciseForm(g, id, opts, failAt) {
  let s = E.createSession(g,[id],opts);
  const need = Math.min(opts.confirm,g.bank[id].length);
  while (E.nextItem(g,s)) {
    const q = E.nextItem(g,s).question;
    const miss = s.answers.length >= failAt;
    const text = !miss ? q.answer : q.type==='choice' ? q.choices.find(c=>c.key!==q.answer).key : '-987654321';
    s = E.applyAnswer(g,s,id,miss?'wrong':'correct',{text});
    assert.ok(s.answers.length<=g.bank[id].length);
  }
  assert.equal(new Set(s.answers.map(a=>a.qid)).size,s.answers.length);
  if (failAt===Infinity) {
    assert.equal(s.answers.length,need,'重测不得降低通关题数');
    assert.equal(E.statusOf(s,id),'mastered');
  } else {
    assert.notEqual(E.statusOf(s,id),'mastered');
    assert.ok(s.practiceOnly.includes(id));
  }
  return s;
}

let storage = null;
global.localStorage = {getItem:()=>storage, setItem:(_,value)=>{storage=value;}};
let roundTrips = 0;
const ordinary = E.buildGraph(supported,[],base).bank;
for (const topic of supported) {
  const {id,subject} = topic, rows = forms.get(subject);
  for (const pro of [false,true]) {
    const source = pro ? read('pro/'+id+'.json') : ordinary[id];
    const initial = E.buildGraph([topic],[],source);
    const originalIds = initial.bank[id].map(q=>q.id);
    const plan = (history,statuses={})=>Retakes.plan([id],pro,statuses,history);
    assert.deepStrictEqual(plan([]),[]);
    assert.deepStrictEqual(plan([],{[id]:{status:'weak'}}),[id],'旧版失败进度来自原卷');
    assert.deepStrictEqual(plan([id+(pro?'_q1':'_q101')]),[],'不串用其他难度的记录');
    for (const seed of ['fixed','换题-289']) {
      const alternates = plan(originalIds);
      assert.deepStrictEqual(alternates,[id]);
      const fresh = ()=>({...initial,bank:Retakes.bank(initial.bank,rows,alternates,pro,seed)});
      const next = fresh(), items = next.bank[id];
      if (seed==='fixed') verifyParallelSet(initial.bank[id],items,rows.get(id),pro);
      if (pro) assert.ok(Pro.validateBank([topic],null,items),id);
      assert.deepStrictEqual(fresh().bank[id],items,'同种子刷新保留题目和答案位置');
      const alternateIds = items.map(q=>q.id);
      assert.deepStrictEqual(plan(originalIds.concat(alternateIds)),[]);
      assert.deepStrictEqual(plan(alternateIds.concat(originalIds)),[id]);
      assert.deepStrictEqual(initial.bank[id].map(q=>q.id),originalIds,'切卷不能修改原题库');
      const exhausted = originalIds.concat(alternateIds);
      for (const confirm of [2,3,4]) {
        const opts = {mode:'target',verifyAnswers:true,seed,confirm,avoid:exhausted};
        const need = Math.min(confirm,source.length);
        const first = exerciseForm(initial,id,opts,need-1);
        const retry = exerciseForm(next,id,opts,Infinity);
        const failed = exerciseForm(next,id,opts,need-1);
        const back = exerciseForm(initial,id,opts,Infinity);
        for (const [prior,after,expected] of [[first,retry,[id]],[failed,back,[]]]) {
          const attempted = prior.answers.map(a=>a.qid);
          assert.deepStrictEqual(plan(attempted),expected);
          assert.ok(after.answers.every(a=>!attempted.includes(a.qid)),id+' 相邻两轮不得重复题号');
        }
        const restored = fresh();
        for (const s of [retry,failed]) {
          if (pro) assert.ok(Pro.validAnswers(restored,s));
          const replay = E.replay(restored,[id],s.answers,opts);
          assert.deepStrictEqual(replay.answers,s.answers);
          assert.deepStrictEqual(replay.status,s.status);
          const partial = E.replay(restored,[id],s.answers.slice(0,1),opts);
          assert.equal(E.nextItem(restored,partial).question.id,s.answers[1].qid);
        }
        // 即使将错误选项人工标为正确，重放仍须核对原始输入，不得给星。
        const changed = retry.answers.map(a=>({...a}));
        const q = items.find(q=>q.id===changed[0].qid);
        changed[0].text = q.choices.find(c=>c.key!==q.answer).key;
        const corrected = E.replay(restored,[id],changed,opts);
        assert.notEqual(E.statusOf(corrected,id),'mastered');
        storage = null;
        const record = (key,session,level=pro?'pro':'normal')=>{
          assert.ok(Progress.recordSession({key,session,level,subject,childId:null}));
        };
        if (pro) record('普通',exerciseForm(E.buildGraph([topic],[],ordinary[id]),id,opts,Infinity),'normal');
        record('错题',failed);
        assert.deepStrictEqual(plan([],Progress.statuses(null,subject,pro?'pro':'normal')),[],
          id+' 只恢复进度备份、没有本机题号历史时，平行卷失败后也应回到原卷');
        record('改判',corrected);
        assert.equal(Progress.achievements(null).total,Number(pro),id+' 错题不能给星');
        record('通过',retry);
        assert.equal(Progress.achievements(null).total,Number(pro)+1,id+' 首次正确通过才给星');
        roundTrips++;
      }
    }
  }
}
delete global.localStorage;
assert.equal(parallelPrompts.size,base.length+total);
console.log('test_pro_bank: '+parallelPrompts.size+' parallel questions, '+roundTrips+' retry configurations passed');
