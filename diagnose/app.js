/* 检测小工具界面。核心逻辑全部在 engine.js，这里只负责数据加载、渲染与本地存储。 */
(function () {
  'use strict';
  const E = window.DiagEngine;
  const LS_SESSION = 'cnmDiagnose.session.v2';
  const LS_SESSION_EN = 'cneDiagnose.session.v2';
  const LS_SESSION_PHY = 'cnpDiagnose.session.v2';
  const LS_SESSION_ZH = 'cncDiagnose.session.v2';
  const LS_SESSION_SCI = 'cnsDiagnose.session.v1';
  const LS_SESSION_MOR = 'cndDiagnose.session.v1';
  const LS_SESSION_HIS = 'cnhDiagnose.session.v1';
  const LS_SESSION_GEO = 'cngDiagnose.session.v1';
  const LS_SESSION_BIO = 'cnbDiagnose.session.v1';
  const LS_SESSION_CHEM = 'cnkDiagnose.session.v1';
  const LS_SETTINGS = 'cnmDiagnose.settings.v2';
  const LS_SEEN = 'cnmDiagnose.seen.v1';
  const LIMIT_MIN = 8, LIMIT_MAX = 30;
  const SCREEN_MIN = 20, SCREEN_MAX = 60;
  const GRADES = '一二三四五六七八九'.split('');
  const VOLUMES = [
    ['一上', '一年级上册'], ['一下', '一年级下册'], ['二上', '二年级上册'], ['二下', '二年级下册'],
    ['三上', '三年级上册'], ['三下', '三年级下册'], ['四上', '四年级上册'], ['四下', '四年级下册'],
    ['五上', '五年级上册'], ['五下', '五年级下册'], ['六上', '六年级上册'], ['六下', '六年级下册'],
    ['七上', '七年级上册'], ['七下', '七年级下册'], ['八上', '八年级上册'], ['八下', '八年级下册'],
    ['九上', '九年级上册'], ['九下', '九年级下册'], ['九全', '九年级全一册'],
    ['必修一', '必修一 · 必修第一册'], ['必修二', '必修二 · 必修第二册'], ['必修三', '必修三 · 必修第三册'],
    ['高一', '高一 · 必修第一册'], ['高二', '高二 · 必修第二册'],
    ['选必一', '选必一 · 选择性必修第一册'], ['选必二', '选必二 · 选择性必修第二册'],
    ['选必三', '选必三 · 选择性必修第三册'], ['选必四', '选必四 · 选择性必修第四册']
  ];
  const RESULT_LABEL = { correct: '对', wrong: '错', skip: '不会' };
  const STATUS_LABEL = { mastered: '已掌握', shaky: '不稳', weak: '薄弱', unknown: '未测' };
  const DIFF_LABEL = { basic: '基础', standard: '提高', challenge: '拓展', advanced: '拓展' };
  const TYPE_LABEL = { numeric: '数值题', choice: '选择题', short: '短答题', self: '开放题', legacy: '检测题' };

  const root = document.getElementById('root');
  let D = null;            // 数据：{topics, deps, stdById, graph, tree}
  let session = null;      // 引擎会话
  let sessionMeta = null;  // {label, chapterKey?}
  let demo = null;         // 演示模式：{oracle}
  let ui = { key: null, phase: 'ask', answer: '', verdict: null };
  let subject = 'physics';
  let sessionLevel = 'normal'; // 专家挑战的题库与普通检测隔离。
  let bookSel = '';
  let challengeScope = 'book';
  let chapterSel = '';
  let startQuery = '';
  let startStage = '';
  let chapterOpen = false;
  const SETTINGS_DESKTOP_QUERY = '(min-width: 901px)';
  let settingsOpen = window.matchMedia(SETTINGS_DESKTOP_QUERY).matches;
  let challengePreviewOpen = settingsOpen;
  let gradeSel = '一';     // 开始页「按年级整体检测」：年级
  let volSel = '';         // '' 整年级 / '上' / '下'
  let seedParam = null;    // URL 参数 seed：固定选题的随机种子
  let confirmParam = null; // URL 参数 confirm：本次确认题数，不在演示模式写入本机设置
  let returnToParam = null; // null 表示没有显式返回参数；空字符串表示显式参数无效
  let resultPanelState = { analysis: false, log: false, more: false };
  let pathCy = null;
  let pathStyleContext = null;
  let pathToken = 0;
  let pathTipLock = false;
  let pathExpanded = false;
  const PATH_FOLD_AT = 40;
  let shareBlobUrl = null;
  let shareToken = 0;

  /* ------------------------------------------------------------ 小工具 */
  function displayText(value) {
    return typeof value === 'string' ? value.replace(/\u8bca\u65ad/g, '检测') : value;
  }
  function h(tag, attrs) {
    const el = document.createElement(tag);
    const a = attrs || {};
    Object.keys(a).forEach(function (k) {
      const v = a[k];
      if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = displayText(v);
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'open' || k === 'disabled' || k === 'selected' || k === 'value') el[k] = v === true ? true : v;
      else el.setAttribute(k, v === true ? '' : v);
    });
    for (let i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }
  function append(el, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { append(el, x); }); return; }
    el.append(c.nodeType ? c : document.createTextNode(displayText(String(c))));
  }
  function figureEl(svg) {
    if (typeof svg !== 'string' || svg.indexOf('<svg') !== 0) return null;
    if (/<\s*script|foreignObject|<\s*image\b|https?:\/\//i.test(svg.replace('xmlns="http://www.w3.org/2000/svg"', ''))) return null;
    const wrap = h('div', { class: 'q-figure' });
    wrap.innerHTML = svg;
    const node = wrap.querySelector('svg');
    if (!node) return null;
    node.setAttribute('role', 'img');
    node.setAttribute('aria-hidden', 'true');
    node.setAttribute('focusable', 'false');
    return wrap;
  }
  function sessionKey() {
    if (subject === 'english') return LS_SESSION_EN;
    if (subject === 'physics') return LS_SESSION_PHY;
    if (subject === 'chinese') return LS_SESSION_ZH;
    if (subject === 'science') return LS_SESSION_SCI;
    if (subject === 'morality') return LS_SESSION_MOR;
    if (subject === 'history') return LS_SESSION_HIS;
    if (subject === 'geography') return LS_SESSION_GEO;
    if (subject === 'biology') return LS_SESSION_BIO;
    if (subject === 'chemistry') return LS_SESSION_CHEM;
    return LS_SESSION;
  }
  function explorePath() {
    const base = /^(.*\/)diagnose(?:\/(?:index\.html)?)?$/.exec(location.pathname);
    return (base ? base[1] : '/') + 'explore/';
  }
  function safeReturnTo(value) {
    if (typeof value !== 'string' || !value || value.length > 4096 ||
        value.charAt(0) !== '/' || value.charAt(1) === '/' || /[\s\\\x00-\x1f\x7f]/.test(value)) return '';
    try {
      const url = new URL(value, location.origin);
      const path = explorePath();
      if (url.origin !== location.origin || (url.pathname !== path && url.pathname !== path + 'index.html')) return '';
      return url.pathname + url.search + url.hash;
    } catch (e) { return ''; }
  }
  function returnPath() {
    const explicit = safeReturnTo(sessionMeta && sessionMeta.returnTo);
    const last = session && session.answers && session.answers[session.answers.length - 1];
    const active = sessionMeta && sessionMeta.currentTopicId || last && last.id;
    const id = active || session && session.targets && session.targets[0];
    const topic = id && D && D.graph.byId[id];
    const volume = topic ? E.parseChapter(topic.chapter).volume : session && session.volume || '';
    if (explicit) {
      if (!active || !topic) return explicit;
      const url = new URL(explicit, location.origin);
      url.searchParams.set('subject', subject);
      url.hash = encodeURIComponent(id);
      const books = (url.searchParams.get('volumes') || url.searchParams.get('volume') || '').split(',').filter(Boolean);
      if (books.length && books.indexOf(volume) < 0) {
        url.searchParams.delete('volumes'); url.searchParams.set('volume', volume);
      }
      return url.pathname + url.search + url.hash;
    }
    const params = new URLSearchParams({ subject: subject });
    if (volume) params.set('volume', volume);
    return explorePath() + '?' + params.toString() + (id ? '#' + encodeURIComponent(id) : '');
  }
  function rememberStudyLocation(id) {
    if (demo || !session || !sessionMeta || sessionMeta.progressChildId === undefined ||
        !window.CnmLastLocation || !window.CnmLastLocation.rememberLearning || !D.graph.byId[id]) return;
    sessionMeta.currentTopicId = id;
    const url = new URL(returnPath(), location.origin), params = url.searchParams;
    const record = { subject:subject, topicId:id, volume:params.get('volume') || '',
      view:params.get('view') === 'local' ? 'local' : 'book',
      depth:params.get('depth') === 'all' ? 'all' : [1,2,3].indexOf(Number(params.get('depth'))) >= 0 ? Number(params.get('depth')) : 2 };
    if (params.get('volumes')) record.volumes = params.get('volumes').split(',');
    window.CnmLastLocation.rememberLearning(record, sessionMeta.progressChildId);
  }
  function selectSessionOwner() {
    if (sessionMeta && sessionMeta.progressChildId !== undefined) CC.setCurrent(sessionMeta.progressChildId);
  }
  function detectSubject() {
    const params = new URLSearchParams(location.search);
    const explicit = params.get('subject');
    if (explicit === 'physics' || explicit === 'science') return explicit;
    const target = params.get('target') || '';
    let hashId = (location.hash || '').replace(/^#/, '');
    try { hashId = decodeURIComponent(hashId); } catch (e) { /* 保持原样 */ }
    if (/(^|,)\s*cns_/.test(target) || /^cns_/.test(hashId)) {
      params.set('subject', 'science');
      history.replaceState(null, '', location.pathname + '?' + params.toString() + location.hash);
      return 'science';
    }
    return 'physics';
  }
  function applySubjectChrome() {
    document.body.classList.toggle('subject-english', subject === 'english');
    document.body.classList.toggle('subject-physics', subject === 'physics');
    document.body.classList.toggle('subject-chinese', subject === 'chinese');
    document.body.classList.toggle('subject-science', subject === 'science');
    document.body.classList.toggle('subject-morality', subject === 'morality');
    document.body.classList.toggle('subject-history', subject === 'history');
    document.body.classList.toggle('subject-geography', subject === 'geography');
    document.body.classList.toggle('subject-biology', subject === 'biology');
    document.body.classList.toggle('subject-chemistry', subject === 'chemistry');
    if (window.CnmLastLocation) window.CnmLastLocation.syncNavigation(subject);
    document.querySelectorAll('.subject-link').forEach(function (link) {
      const on = link.getAttribute('data-subject') === subject;
      link.classList.toggle('on', on);
      if (on) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    });
    if (subject === 'english') {
      document.title = '检测设置 · 英语';
      var juniorOk = '三四五六七八九'.indexOf(gradeSel) >= 0;
      var seniorOk = gradeSel.indexOf('必修') === 0 || gradeSel.indexOf('选必') === 0;
      if (!juniorOk && !seniorOk) gradeSel = '四';
    }
    if (subject === 'physics') {
      document.title = '检测设置 · 物理';
      if (gradeSel !== '八' && gradeSel !== '九' && !/^(必修[一二三]|选必[一二三])$/.test(gradeSel)) gradeSel = '八';
      if (gradeSel === '九') volSel = '全';
    }
    if (subject === 'science') {
      document.title = '检测设置 · 小学科学';
      if ('一二三四五六'.indexOf(gradeSel) < 0) gradeSel = '一';
      if (volSel === '全') volSel = '';
    }
    if (subject === 'morality') {
      document.title = '检测设置 · 道德与法治';
      if ('一二三四五六七八九'.indexOf(gradeSel) < 0) gradeSel = '一';
      if (volSel === '全') volSel = '';
    }
    if (subject === 'history') {
      document.title = '检测设置 · 初中历史';
      if ('七八九'.indexOf(gradeSel) < 0) gradeSel = '七';
      if (volSel === '全') volSel = '';
    }
    if (subject === 'geography') {
      document.title = '检测设置 · 初中地理';
      if ('七八'.indexOf(gradeSel) < 0) gradeSel = '七';
      if (volSel === '全') volSel = '';
    }
    if (subject === 'biology') {
      document.title = '检测设置 · 初中生物';
      if ('七八'.indexOf(gradeSel) < 0) gradeSel = '七';
      if (volSel === '全') volSel = '';
    }
    if (subject === 'chemistry') {
      document.title = '检测设置 · 化学';
      if (gradeSel !== '九' && !/^(必修[一二]|选必[一二三]|选择性必修第[一二三]册)$/.test(gradeSel)) gradeSel = '九';
      if (volSel === '全') volSel = '';
    }
    if (subject === 'chinese') {
      document.title = '检测设置 · 语文';
      if ('一二三四五六七八九'.indexOf(gradeSel) < 0) gradeSel = '一';
      // 全站初始值是七年级。语文原先从一年级进入，这里仍改回一年级；点选七年级之后不会再进这段。
      else if (gradeSel === '七') gradeSel = '一';
      if (volSel === '全') volSel = '';
    }
  }
  function lsGet(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 隐私模式等 */ } }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }
  function nameOf(id) { const t = D.graph.byId[id]; return t ? t.name : id; }
  function getSettings() {
    const st = lsGet(LS_SETTINGS) || {};
    let limit = parseInt(st.limit, 10);
    if (!(limit >= LIMIT_MIN && limit <= LIMIT_MAX)) limit = E.DEFAULT_LIMIT;
    let screenLimit = parseInt(st.screenLimit, 10);
    if (!(screenLimit >= SCREEN_MIN && screenLimit <= SCREEN_MAX)) screenLimit = E.SCREEN_LIMIT;
    const confirm = E.clampConfirm(confirmParam == null ? st.confirm : confirmParam);
    return { limit: limit, screenLimit: screenLimit, confirm: confirm };
  }
  function setSetting(k, v) {
    const o = getSettings();
    if (k === 'confirm') confirmParam = null;
    o[k] = v;
    lsSet(LS_SETTINGS, o);
  }
  function seenList(owner) {
    const v = lsGet(seenKey(owner));
    if (!Array.isArray(v)) return [];
    return v.filter(id => typeof id === 'string' && (!window.StemCompat || !window.StemCompat.isRetiredQid(id)));
  }
  function seenKey(owner) {
    return LS_SEEN + '.' + (owner == null ? 'guest' : 'account.' + owner) + '.' + subject + '.' + sessionLevel;
  }
  function markSeen(qid) {
    if (!qid || demo || D.practice || !sessionMeta || sessionMeta.progressChildId === undefined) return;
    if (window.StemCompat && window.StemCompat.isRetiredQid(qid)) return;
    const owner = sessionMeta.progressChildId, previous = seenList(owner);
    if (previous[previous.length - 1] === qid) return;
    lsSet(seenKey(owner), previous.filter(id => id !== qid).concat(qid));
  }
  function newSeed() { return seedParam != null ? seedParam : Math.random().toString(36).slice(2, 10); }
  function resetUi() { ui = { key: null, phase: 'ask', answer: '', verdict: null, picked: null }; }
  function clearRoot() { while (root.firstChild) root.removeChild(root.firstChild); }
  function teardownPath() {
    pathToken++;
    pathTipLock = false;
    if (pathCy) { pathCy.destroy(); pathCy = null; window.__pathCy = null; }
  }
  function show(node, keepScroll) {
    teardownPath(); closeShare(); clearRoot(); root.append(node);
    document.body.classList.toggle('testing-active', node.classList.contains('testing-page'));
    if (!keepScroll) window.scrollTo(0, 0);
  }
  function cssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function theme() {
    return {
      primary: cssVar('--node-primary'), primaryBg: cssVar('--node-primary-bg'),
      junior: cssVar('--node-junior'), juniorBg: cssVar('--node-junior-bg'),
      senior: cssVar('--node-senior'), seniorBg: cssVar('--node-senior-bg'),
      currentBg: cssVar('--node-current-bg'), currentBorder: cssVar('--node-current-border'),
      text: cssVar('--node-text'), edge: cssVar('--edge'), edgeSoft: cssVar('--edge-soft'),
      bad: cssVar('--diagram-bad'), badBg: cssVar('--diagram-bad-bg')
    };
  }
  function labelLimit() { return window.matchMedia('(max-width: 700px)').matches ? 8 : 10; }
  function clipLabel(name) {
    const chars = Array.from(name || '');
    const limit = labelLimit();
    if (chars.length <= limit) return name || '';
    return chars.slice(0, limit - 1).join('') + '…';
  }

  /* ------------------------------------------------------------ 数据 */
  async function loadData() {
    if (sessionLevel === 'pro') {
      const params = new URLSearchParams(location.search);
      const saved = params.get('resume') === '1' ? lsGet(sessionKey()) : null;
      const explicit = params.get('target');
      const hasOwner = saved && Object.prototype.hasOwnProperty.call(saved, 'progressChildId');
      const cur = CC.current();
      let owner = cur ? cur.id : null;
      const target = explicit ? explicit.trim() : saved && saved.level === 'pro' && Array.isArray(saved.targets) && saved.targets.length === 1 ? saved.targets[0] : '';
      const path = window.CnmProChallenge.topicURL(target, subject);
      if (!path || params.has('chapter') || params.get('order') === 'book' ||
          (!explicit && (!hasOwner || saved.subject !== undefined && saved.subject !== subject))) {
        throw new Error('请从当前账号已通过普通检测的知识点进入专家挑战。');
      }
      if (!explicit) {
        // 个人中心的“继续”属于存档账号，切换过页面账号也不借用新账号的普通通过记录。
        owner = saved.progressChildId;
        if (owner !== null && (typeof owner !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(owner) ||
            ['__proto__', 'constructor', 'prototype'].indexOf(owner) >= 0 || !CC.get(owner))) {
          throw new Error('这份专家检测没有对应的账号，请到本地个人中心查看。');
        }
      }
      const passed = window.CnmProgress && window.CnmProgress.statuses(owner, subject);
      if (!passed || !passed[target] || passed[target].status !== 'mastered') {
        throw new Error('请先通过这个知识点的普通检测，再挑战专家水平。');
      }
      // 只读取本次知识点：不下载普通总题库、专家总题库、其他知识点题包或先修关系。
      // 图谱页通常已缓存 topics.json；两个请求并行，首次进入也只增加几KB题目。
      const payload = await Promise.all([
        fetch('../data/topics.json').then(function (response) {
          if (!response.ok) throw new Error('知识点信息暂时无法加载，请稍后重试。');
          return response.json();
        }),
        fetch(path).then(function (response) {
          if (!response.ok) throw new Error('专家题库暂时无法加载，请稍后重试。');
          return response.json();
        }).catch(function () { throw new Error('专家题库暂时无法加载，请稍后重试。'); })
      ]);
      const topics = Array.isArray(payload[0]) ? payload[0].filter(function (topic) {
        return topic && topic.id === target && topic.subject === subject && window.CnmProChallenge.isSupported(topic);
      }) : [];
      if (topics.length !== 1 || !window.CnmProChallenge.validateBank(topics, null, payload[1])) {
        throw new Error('专家题库校验未通过，请稍后重试。');
      }
      const graph = E.buildGraph(topics, [], payload[1]);
      D = { topics: topics, deps: [], stdById: {}, graph: graph, tree: buildTree(topics), aliases: {}, level: 'pro' };
      return;
    }
    const urls = ['../data/topics.json', '../data/dependencies.json', '../data/cn-curriculum-standards.json', '../data/id-aliases.json'];
    const questionRequest = fetch('../data/questions.json').then(function (response) {
      return response.ok ? response.json() : null;
    }).catch(function () { return null; });
    const rs = await Promise.all(urls.map(function (u) { return fetch(u); }));
    rs.forEach(function (r, i) { if (!r.ok) throw new Error(urls[i] + ' → HTTP ' + r.status); });
    const js = await Promise.all(rs.map(function (r) { return r.json(); }));
    // 普通检测保持既有加载与兼容回退；不读取任何专家题包。
    let questions = await questionRequest;
    let topics = js[0].filter(function (t) { return E.subjectOf(t) === subject; });
    const allow = {};
    topics.forEach(function (t) { allow[t.id] = true; });
    const deps = js[1].filter(function (d) { return allow[d.topicId] && allow[d.prerequisiteId]; });
    if (questions) questions = questions.filter(function (q) { return allow[q.topicId]; });
    const stdById = {};
    js[2].items.forEach(function (x) { stdById[x.id] = x; });
    const graph = E.buildGraph(topics, deps, questions);
    D = { topics: topics, deps: deps, stdById: stdById, graph: graph, tree: buildTree(topics), aliases: (js[3] && js[3].aliases) || {}, level: sessionLevel };
    // 题库离线时仍能使用原有的单道样题，但不能冲掉正式检测存档或结算奖励。
    D.practice = !graph.hasBank;
  }

  function buildTree(topics) {
    const vols = {};
    topics.forEach(function (t) {
      if (t.external) return;
      const c = E.parseChapter(t.chapter);
      const v = vols[c.volume] || (vols[c.volume] = { chapters: [], byKey: {} });
      const nameParts = [c.chapterNo, c.chapterName].filter(Boolean);
      const key = nameParts.join(' ');
      let ch = v.byKey[key];
      if (!ch) {
        ch = v.byKey[key] = { volume: c.volume, key: c.volume + ' ' + c.chapterNo, label: nameParts.join(' '), topics: [] };
        v.chapters.push(ch);
      }
      ch.topics.push({ t: t, section: c.section });
    });
    return vols;
  }

  /* ------------------------------------------------------------ 孩子档案 */
  const CC = window.CnmChildren;
  function childLabel(c) { return c.name + (c.grade ? '（' + c.grade + '）' : ''); }
  function childrenHref(path) { return '../children/' + (path || ''); }
  function fromQuery() { return '?from=diagnose' + (subject !== 'math' ? '&subject=' + subject : ''); }
  function childBar(mode) {
    if (demo || mode !== 'result' || sessionMeta.practice) return null;
    const ownerId = sessionMeta && sessionMeta.progressChildId;
    const owner = ownerId ? CC.get(ownerId) : null;
    const label = ownerId === undefined ? '旧记录（未绑定账号）' : owner ? childLabel(owner) : ownerId ? '原账号档案' : '本机访客';
    return h('div', { class: 'banner child-bar no-print', id: 'child-bar' },
      h('b', null, '本轮记录归属：' + label),
      h('p', { class: 'muted small', style: 'margin:6px 0' }, ownerId === undefined
        ? '这份旧记录未绑定账号，结果不会自动写入任何账号。账号管理请在本地个人中心完成。'
        : '本轮记录固定归属于以上账号。账号切换和新增请在本地个人中心完成。'),
      h('div', { class: 'row' },
        h('a', { class: 'btn', href: childrenHref(fromQuery()), text: '本地个人中心' }),
        owner ? h('a', { class: 'btn', href: childrenHref('history.html?child=' + encodeURIComponent(owner.id)), text: '本轮账号的历史' }) : null));
  }
  function recordKey() { return (sessionMeta && sessionMeta.level === 'pro' ? 'pro|' : '') + [subject, session.seed, session.targets.join(',')].join('|'); }
  function saveToChild(sum) {
    const cur = sessionMeta && sessionMeta.progressChildId ? CC.get(sessionMeta.progressChildId) : null;
    if (demo || !cur || !sum.asked) return;
    const rec = {
      key: recordKey(), subject: subject, label: sessionMeta.label, mode: sum.mode, asked: sum.asked,
      targets: sum.mode === 'screen' || sum.targets.length > 6 ? null : sum.targets,
      counts: { weak: sum.weak.length, shaky: sum.shaky.length, mastered: sum.mastered.length, untested: sum.untested.length },
      weak: sum.weak, roots: sum.roots.map(function (r) { return r.id; }), shaky: sum.shaky, mastered: sum.mastered
    };
    if (sessionMeta.level === 'pro') rec.level = 'pro';
    if (window.StemCompat) {
      const topic = window.StemCompat.TOPIC;
      const lists = [rec.weak, rec.shaky, rec.mastered, rec.roots, rec.targets || []];
      if (lists.some(function (ids) { return ids.indexOf(topic) >= 0; })) rec.stemRev = window.StemCompat.stamp();
      if ((sessionMeta.excluded || []).some(function (a) { return a.id === topic; })) {
        rec.needsRetest = [topic];
      }
    }
    CC.saveRecord(cur.id, rec);
  }
  function wrongbookLink() {
    if (!window.CnmWrong) return null;
    const ownerId = sessionMeta && sessionMeta.progressChildId;
    return h('a', { class: 'btn', id: 'btn-wrongbook', href: '../wrongbook/',
      onclick: function () { if (ownerId !== undefined) CC.setCurrent(ownerId); },
      text: '错题本（' + window.CnmWrong.count(ownerId || 'guest') + '）' });
  }
  function noteBlind(sum) {
    if (demo || D.practice || !sum || !sum.asked || !window.CnmBlind || (sessionMeta && sessionMeta.level === 'pro')) return;
    window.CnmBlind.noteResult({
      subject: subject, key: recordKey(), label: sessionMeta.label, demo: demo,
      weak: sum.weak, shaky: sum.shaky, mastered: sum.mastered,
      roots: sum.roots.map(function (r) { return r.id; }),
      answers: session.answers
    });
  }
  function diagnoseHrefFor(ids) {
    if (window.CnmBlind) return window.CnmBlind.diagnoseHref(ids, subject, './');
    const list = (Array.isArray(ids) ? ids : [ids]).filter(Boolean);
    let q = 'target=' + list.map(encodeURIComponent).join(',');
    if (subject !== 'math') q = 'subject=' + subject + '&' + q;
    return './?' + q;
  }
  function blindResultCard(sum) {
    if (D.practice || sessionMeta && sessionMeta.level === 'pro') return null;
    if (!(sum.weak || []).length && !(sum.shaky || []).length) return null;
    const hist = '../children/?subject=' + subject + '#weak-points';
    return h('div', { class: 'card no-print', id: 'blind-result' },
      h('h2', { text: '我的薄弱知识点' }),
      h('p', { class: 'muted small' }, '本轮薄弱和不稳的知识点已记录，可在本地个人中心查看和再测。'),
      h('a', { class: 'btn btn-primary', id: 'btn-my-weak-points', href: hist, onclick: selectSessionOwner, text: '查看我的薄弱知识点' }));
  }

  /* ------------------------------------------------------------ 会话 */
  // 奖励暂留在本轮内存中，不随存档、备份或恢复复制。只在返回图谱时交接一次。
  function rememberAward(award) {
    const stars = sessionMeta.newStars || (sessionMeta.newStars = []);
    award.ids.forEach(function (id, index) {
      stars.push({ id: id, total: award.total - award.ids.length + index + 1 });
    });
  }

  function watchGraphReturn() {
    const key = 'cnmGraphReward.v1';
    let destination = '';
    // 优先使用实际导航目标（包括浏览器后退），旧版 Safari 回退到链接与同站来源页。
    if (window.navigation && window.navigation.addEventListener) {
      window.navigation.addEventListener('navigate', function (event) {
        if (!event.destination.sameDocument) destination = event.destination.url;
      });
    } else {
      document.addEventListener('click', function (event) {
        if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const link = event.target.closest && event.target.closest('a[href]');
        if (link && (!link.target || link.target === '_self')) destination = link.href;
      });
    }
    window.addEventListener('pageshow', function () {
      destination = '';
      try { sessionStorage.removeItem(key); } catch (e) { /* 隐私模式 */ }
    });
    window.addEventListener('pagehide', function () {
      if (!session || !sessionMeta || !sessionMeta.newStars || !sessionMeta.newStars.length) return;
      const stars = sessionMeta.newStars;
      sessionMeta.newStars = []; // 从 BFCache 再次离开同一页也不补播。
      try {
        const to = new URL(destination || document.referrer);
        if (to.origin !== location.origin || !safeReturnTo(to.pathname + to.search + to.hash)) return;
        const owner = CC.current();
        if (sessionMeta.progressChildId !== (owner ? owner.id : null)) return;
        sessionStorage.setItem(key, JSON.stringify({
          childId: sessionMeta.progressChildId, subject: subject, level: sessionMeta.level || 'normal',
          ids: stars.map(function (star) { return star.id; }), at: Date.now(),
          total: stars[stars.length - 1].total,
          moons: stars.filter(function (star) { return star.total % 3 === 0; }).length
        }));
      } catch (e) { /* 无来源页或存储不可用时，图谱仍按永久进度显示标记。 */ }
    });
  }

  function syncProgress(onEarned) {
    if (demo || !session || !sessionMeta || sessionMeta.progressChildId === undefined || !window.CnmProgress) return;
    window.CnmProgress.recordSession({
      childId: sessionMeta.progressChildId, subject: subject, key: recordKey(), session: session,
      level: sessionMeta.level === 'pro' ? 'pro' : 'normal', onEarned: onEarned
    });
  }
  function save(onEarned) {
    if (demo || D.practice || !session) return;
    const lastAnswer = session.answers[session.answers.length - 1];
    if (lastAnswer) rememberStudyLocation(lastAnswer.id);
    saveDraft();
    syncProgress(onEarned);
    if (sessionMeta.newStars) {
      // 撤销、改判后不再是直接通过，本轮不再播放此点的破封动画。
      sessionMeta.newStars = sessionMeta.newStars.filter(function (star) {
        const status = session.status[star.id];
        return status && status.src === 'direct' && status.s === 'mastered';
      });
    }
  }
  function saveDraft() {
    if (demo || D.practice || !session) return;
    lsSet(sessionKey(), {
      v: 2, mode: session.mode, targets: session.targets, limit: session.limit, confirm: session.confirm,
      order: session.orderKind || undefined, volume: session.volume || undefined,
      level: sessionMeta.level === 'pro' ? 'pro' : undefined,
      progressChildId: sessionMeta.progressChildId,
      returnTo: safeReturnTo(sessionMeta.returnTo) || undefined,
      label: sessionMeta.label, answers: session.answers,
      practiceOnly: session.practiceOnly.length ? session.practiceOnly : undefined,
      excluded: sessionMeta.excluded || [],
      alternate: sessionMeta.alternate && sessionMeta.alternate.length ? sessionMeta.alternate : undefined,
      seed: session.seed, avoid: session.avoid, savedAt: new Date().toISOString()
    });
  }

  // 仅换卷或恢复平行题进度时加载。网络失败保留原记录，不能静默退回刚做过的原题。
  function loadAlternate(again) {
    if (D.loadingAlternate) return;
    D.loadingAlternate = true;
    show(h('p', { class: 'loading', role: 'status', text: '正在准备新题…' }));
    fetch('../data/retakes/' + subject + '.txt').then(function (response) {
      if (!response.ok) throw new Error('题组加载失败');
      return response.text();
    }).then(function (text) {
      const rows = window.CnmRetakes.parse(text, subject);
      if (D.topics.some(t => !t.external && !rows.has(t.id))) throw new Error('题组不完整');
      D.forms.rows = rows;
    }).then(function () {
      D.loadingAlternate = false;
      again();
    }, function () {
      D.loadingAlternate = false;
      show(h('div', { class: 'card' },
        h('h2', { text: '新题暂时没有加载成功' }),
        h('p', null, '已保留原来的检测记录，请联网后重试。'),
        h('button', { class: 'primary', onclick: () => loadAlternate(again) }, '重新加载'),
        h('a', { class: 'btn', href: returnToParam || returnPath() }, '返回知识图谱')));
    });
  }

  function startSession(targets, label, limit, mode, volume) {
    const cur = CC.current();
    if (sessionLevel === 'pro') {
      const passed = window.CnmProgress && window.CnmProgress.statuses(cur ? cur.id : null, subject);
      if (mode && mode !== 'target' || !window.CnmProChallenge.eligible(D.graph.byId, targets, passed)) {
        showProError('请先通过这个知识点的普通检测，再挑战专家水平。');
        return;
      }
      label = '专家挑战 · ' + targets.map(nameOf).join('、');
    }
    pathExpanded = false;
    resultPanelState = { analysis: false, log: false, more: false };
    const screen = mode === 'screen' || mode === 'textbook';
    const st = getSettings();
    const owner = cur ? cur.id : null;
    const seen = seenList(owner);
    const next = E.createSession(D.graph, targets, {
      verifyAnswers: true,
      mode: mode, volume: volume, limit: limit || (screen ? st.screenLimit : st.limit), confirm: st.confirm, seed: newSeed(), avoid: seen
    });
    let alternate = [];
    if (D.forms) {
      const rows = window.CnmProgress.statuses(owner, subject, sessionLevel);
      alternate = window.CnmRetakes.plan(next.order, sessionLevel === 'pro', rows, seen);
      if (alternate.length && !D.forms.rows) {
        loadAlternate(() => startSession(targets, label, limit, mode, volume));
        return;
      }
      D.graph.bank = window.CnmRetakes.bank(D.forms.base, D.forms.rows, alternate, sessionLevel === 'pro', next.seed);
    }
    session = next;
    sessionMeta = { label: label, excluded: [], alternate: alternate, progressChildId: owner, returnTo: returnToParam || '', level: sessionLevel === 'pro' ? 'pro' : undefined };
    if (D.practice) { sessionMeta.practice = true; delete sessionMeta.progressChildId; }
    sessionMeta.returnTo = returnPath();
    resetUi();
    save();
    render();
  }

  function restoreSession(saved) {
    try {
      if (D.practice) return false;
      if ((saved.level === 'pro') !== (D.level === 'pro')) return false;
      if (saved.level !== undefined && saved.level !== 'normal' && saved.level !== 'pro') return false;
      const alternate = saved.alternate || [];
      if (!Array.isArray(alternate) || (alternate.length && (!D.forms || new Set(alternate).size !== alternate.length))) return false;
      if (D.forms) {
        D.graph.bank = window.CnmRetakes.bank(D.forms.base, D.forms.rows, alternate, saved.level === 'pro', saved.seed);
      }
      if (saved.level === 'pro') {
        if (!Object.prototype.hasOwnProperty.call(saved, 'progressChildId') || saved.mode && saved.mode !== 'target' ||
            saved.subject !== undefined && saved.subject !== subject || saved.progressChildId !== null &&
            (typeof saved.progressChildId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(saved.progressChildId) ||
              ['__proto__', 'constructor', 'prototype'].indexOf(saved.progressChildId) >= 0 || !CC.get(saved.progressChildId))) return false;
        const passed = window.CnmProgress && window.CnmProgress.statuses(saved.progressChildId, subject);
        if (!window.CnmProChallenge.eligible(D.graph.byId, saved.targets, passed) ||
            !window.CnmProChallenge.validAnswers(D.graph, saved)) return false;
      }
      const parts = window.StemCompat
        ? window.StemCompat.restoreParts(saved)
        : { answers: saved.answers, excluded: [], avoid: saved.avoid || [] };
      session = E.replay(D.graph, saved.targets, parts.answers, {
        verifyAnswers: true, practiceOnly: saved.practiceOnly,
        mode: saved.mode, order: saved.order, volume: saved.volume, limit: saved.limit,
        // 刷新或续答不能把一轮已开始的四题检测改成两题通过。
        confirm: E.clampConfirm(saved.confirm == null ? confirmParam : saved.confirm),
        seed: saved.seed, avoid: parts.avoid
      });
      sessionMeta = {
        label: saved.label || saved.targets.map(nameOf).join('、'),
        excluded: parts.excluded || [], alternate: alternate,
        progressChildId: Object.prototype.hasOwnProperty.call(saved, 'progressChildId') ? saved.progressChildId : undefined,
        returnTo: returnToParam == null ? safeReturnTo(saved.returnTo) : returnToParam
      };
      if (saved.level === 'pro') sessionMeta.level = 'pro';
      sessionMeta.returnTo = returnPath();
      syncProgress();
      return true;
    } catch (e) { return false; }
  }

  function resumeStoredSession() {
    const saved = lsGet(sessionKey());
    if (!saved) return 'missing';
    const own = function (key) { return Object.prototype.hasOwnProperty.call(saved, key); };
    const answerShape = function (answer) {
      const prefix = subject === 'science' ? /^cns_[A-Za-z0-9]+$/ : /^cnp_[A-Za-z0-9]+$/;
      return answer && !Array.isArray(answer) && typeof answer === 'object' && typeof answer.id === 'string' && prefix.test(answer.id) &&
        ['correct', 'wrong', 'skip'].indexOf(answer.result) >= 0 &&
        (answer.qid == null || (typeof answer.qid === 'string' && new RegExp('^' + answer.id + '_q[1-9][0-9]*$').test(answer.qid))) &&
        (answer.text === undefined || (typeof answer.text === 'string' && answer.text.length <= 4000)) &&
        (answer.prompt === undefined || (typeof answer.prompt === 'string' && answer.prompt.length <= 4000));
    };
    const valid = saved.v === 2 && Array.isArray(saved.targets) && saved.targets.length > 0 &&
      saved.targets.every(function (id) { return typeof id === 'string' && D.graph.byId[id] && !D.graph.byId[id].external; }) &&
      Array.isArray(saved.answers) && saved.answers.every(answerShape) &&
      typeof saved.seed === 'string' && saved.seed.length <= 256 &&
      Number.isSafeInteger(saved.confirm) && saved.confirm >= 1 && saved.confirm <= 10 &&
      (!own('progressChildId') || saved.progressChildId === null || (typeof saved.progressChildId === 'string' &&
        /^[A-Za-z0-9_-]{1,128}$/.test(saved.progressChildId) && ['__proto__', 'constructor', 'prototype'].indexOf(saved.progressChildId) < 0)) &&
      Number.isSafeInteger(saved.limit) && saved.limit > 0 && saved.limit <= 1000 &&
      (saved.mode === undefined || ['target', 'screen', 'textbook'].indexOf(saved.mode) >= 0);
    if (!valid || !restoreSession(saved)) {
      session = null; sessionMeta = null;
      return 'invalid';
    }
    selectSessionOwner();
    return 'restored';
  }

  function restart() {
    if (sessionMeta && sessionMeta.level === 'pro') {
      lsDel(sessionKey());
      location.assign(location.pathname + '?subject=' + subject);
      return;
    }
    pathExpanded = false;
    resultPanelState = { analysis: false, log: false, more: false };
    session = null; demo = null;
    returnToParam = null;
    if (!D.practice) lsDel(sessionKey());
    history.replaceState(null, '', location.pathname + (subject !== 'math' ? '?subject=' + subject : ''));
    render();
  }

  /* 错题本收集：只在真实用户点了「下一题 / 对 / 不对 / 不会」后进来（commit 的所有调用点都是按钮）。
   * 演示模式的模拟学生走 runDemo -> E.applyAnswer，不经过这里；这里再用 demo 标志兜底。 */
  function collectWrong(item, result) {
    if (demo || result === 'correct' || !window.CnmWrong || sessionMeta.progressChildId === undefined) return;
    const q = item.question;
    if (!q || !q.id) return;
    const skipped = result === 'skip';
    window.CnmWrong.record({
      childId: sessionMeta.progressChildId || 'guest',
      qid: q.id,
      topicId: item.topicId,
      topic: nameOf(item.topicId),
      subject: subject,
      prompt: q.prompt,
      choices: q.type === 'choice' && q.choices ? q.choices.map(function (c) { return { key: c.key, text: c.text || '' }; }) : null,
      answer: answerText(q),
      explanation: q.explanation || '',
      chosen: skipped ? '' : (q.type === 'choice' ? answerOfKey(q, ui.answer) : String(ui.answer || '').trim()),
      kind: skipped ? 'skip' : 'wrong'
    });
  }

  function commit(result) {
    const item = E.nextItem(D.graph, session);
    const verified = result === 'correct' && ui.phase === 'auto' && ui.verdict.verdict === 'correct';
    collectWrong(item, result);
    session = E.applyAnswer(D.graph, session, item.topicId, result, { text: ui.answer, prompt: item.question.prompt });
    markSeen(item.question.id);
    resetUi();
    save(verified ? rememberAward : undefined);
    render();
  }

  function rebuild(answers, limit) {
    session = E.replay(D.graph, session.targets, answers, {
      verifyAnswers: session.verifyAnswers, practiceOnly: session.practiceOnly,
      mode: session.mode, order: session.orderKind, volume: session.volume,
      limit: limit == null ? session.limit : limit, confirm: session.confirm,
      seed: session.seed, avoid: session.avoid
    });
    resetUi();
    save();
    render();
  }

  /* ------------------------------------------------------------ 演示模式 */
  // 演示用的“学生”：目标不会（错、错 -> 薄弱）；它的第一个可测先修也不会；再往前（或另一个先修）答错一次、第二题答对 -> 不稳；其余都会
  function makeOracle(targets, mode) {
    const G = D.graph;
    if (mode === 'screen') {
      // 整体筛查：按知识点序号，约 1/6 不会、1/6 不稳，其余都会（与 scripts/demo_grade.js 相同）
      return function (id, attempt) {
        const i = G.index[id];
        if (i % 6 === 0) return 'wrong';
        if (i % 6 === 3) return attempt === 1 ? 'wrong' : 'correct';
        return 'correct';
      };
    }
    const t0 = E.createSession(G, targets).stack[0];
    const testablePre = function (id) { return G.prereqs[id].filter(function (x) { return E.isTestable(G, x.id); }).map(function (x) { return x.id; }); };
    const weak = new Set([t0]);
    const shaky = new Set();
    const p = testablePre(t0);
    if (p.length) {
      const q = testablePre(p[0]);
      if (q.length) { weak.add(p[0]); shaky.add(q[0]); }
      else if (p.length > 1) { weak.add(p[0]); shaky.add(p[1]); }
      else shaky.add(p[0]);
    }
    return function (id, attempt) {
      if (weak.has(id)) return 'wrong';
      if (shaky.has(id)) return attempt === 1 ? 'wrong' : 'correct';
      return 'correct';
    };
  }

  function runDemo(steps) {
    let n = 0;
    while (n < steps) {
      const item = E.nextItem(D.graph, session);
      if (!item) break;
      session = E.applyAnswer(D.graph, session, item.topicId, demo.oracle(item.topicId, item.attempt));
      n++;
    }
  }

  /* ------------------------------------------------------------ 渲染入口 */
  function render() {
    if (!session) return renderStart();
    const item = E.nextItem(D.graph, session);
    if (item) renderQuestion(item); else renderResult();
  }

  /* ------------------------------------------------------------ 开始页 */
  function stageButton(value, label) {
    return h('button', {
      type: 'button',
      id: 'start-stage-' + (value || 'all'),
      class: 'stage-tab' + (startStage === value ? ' on' : ''),
      role: 'tab',
      'aria-selected': startStage === value ? 'true' : 'false',
      onclick: function () { startStage = value; renderStart(null, true); }
    }, label);
  }

  function renderStart(errMsg, keepScroll) {
    const previousSettings = document.getElementById('testing-settings');
    if (previousSettings) settingsOpen = previousSettings.open;
    const previousPreview = document.getElementById('challenge-preview');
    if (previousPreview) challengePreviewOpen = previousPreview.open;
    const focusedId = keepScroll && document.activeElement && document.activeElement.id;
    const page = h('div', { class: 'testing-start' });
    const challengeColumn = h('div', { class: 'testing-challenge-column' }, gradeCard());
    const toolsColumn = h('div', { class: 'testing-tools-column' },
      h('h2', { class: 'testing-tools-heading', text: '检测选项' }));
    page.append(challengeColumn);
    if (errMsg) challengeColumn.append(h('p', { class: 'err', text: errMsg }));

    const st = getSettings();
    const limitInput = h('input', { type: 'number', min: LIMIT_MIN, max: LIMIT_MAX, step: 1, value: String(st.limit), id: 'limit-input', 'aria-label': '题量上限' });
    limitInput.addEventListener('change', function () {
      let v = parseInt(limitInput.value, 10);
      if (!(v >= LIMIT_MIN)) v = LIMIT_MIN;
      if (v > LIMIT_MAX) v = LIMIT_MAX;
      limitInput.value = String(v);
      setSetting('limit', v);
    });
    const confirmSelect = h('select', { id: 'confirm-select', 'aria-label': '每知识点确认题数' },
      E.CONFIRM_CHOICES.map(function (n) {
        return h('option', { value: String(n), selected: st.confirm === n }, String(n) + ' 题');
      }));
    confirmSelect.addEventListener('change', function () {
      const v = E.clampConfirm(confirmSelect.value);
      setSetting('confirm', v);
      renderStart(null, true);
    });
    const screenLimitInput = h('input', {
      type: 'number', min: SCREEN_MIN, max: SCREEN_MAX, step: 1, value: String(st.screenLimit),
      id: 'screen-limit-input', 'aria-label': '每轮教材检测题量上限'
    });
    screenLimitInput.addEventListener('change', function () {
      const value = Math.max(SCREEN_MIN, Math.min(SCREEN_MAX, parseInt(screenLimitInput.value, 10) || E.SCREEN_LIMIT));
      screenLimitInput.value = String(value);
      setSetting('screenLimit', value);
    });
    const listBox = h('div', { id: 'target-list' });
    const browser = h('details', { class: 'chapter-browser', id: 'chapter-browser', open: chapterOpen || !!startQuery },
      h('summary', null, '按册、章浏览'),
      h('p', { class: 'muted small', text: '列表按年级、册、章折叠。想直接开始，用上面的搜索更快。' }),
      listBox);
    browser.addEventListener('toggle', function () { chapterOpen = browser.open; });
    const limitFields = h('div', { class: 'row testing-limit-fields' },
      h('label', null, '单点 / 整章题量上限（' + LIMIT_MIN + '–' + LIMIT_MAX + '）', limitInput),
      h('label', null, '一口气挑战每轮题量上限（' + SCREEN_MIN + '–' + SCREEN_MAX + '）', screenLimitInput),
      h('label', null, '每知识点确认题数', confirmSelect),
      h('span', { class: 'muted small' }, '挑战达到本轮题量上限后，可继续下一轮，从当前知识点接着完成所选范围。'));
    const confirmHelp = '每个知识点需 ' + st.confirm + ' 题首次作答全对才能通过，题库不足时按实际题数计算。答错或跳过后仍可练习，重新挑战可再争取通关。';
    const setup = h('details', { class: 'card testing-settings', id: 'testing-settings', open: settingsOpen },
      h('summary', { text: '每次检测题目数量修改' }),
      h('div', { class: 'testing-settings-body' },
      limitFields,
      h('p', { class: 'muted small' }, confirmHelp + '也可在下面搜索知识点单独检测。'),
      h('div', { class: 'stage-tabs', role: 'tablist', 'aria-label': '学段' },
        subject === 'physics' || subject === 'chemistry' ? [stageButton('', '全部'), stageButton('j', '初中'), stageButton('h', '高中')]
          : subject === 'history' || subject === 'geography' || subject === 'biology' ? [stageButton('', '全部'), stageButton('j', '初中')]
          : subject === 'chinese' || subject === 'morality' ? [stageButton('', '全部'), stageButton('p', '小学'), stageButton('j', '初中')]
          : subject === 'science' ? [stageButton('', '全部'), stageButton('p', '小学')]
          : [stageButton('', '全部'), stageButton('p', '小学'), stageButton('j', '初中'), stageButton('h', '高中')]),
      h('input', {
        type: 'search', class: 'search-lg', id: 'search',
        placeholder: subject === 'physics' ? '搜索知识点，例如：欧姆定律、浮力、牛顿第二定律、楞次定律' : subject === 'english' ? '搜索知识点，例如：现在进行时、虚拟语气、there is' : subject === 'chinese' ? '搜索知识点，例如：声母、静夜思、春、岳阳楼记' : subject === 'science' ? '搜索知识点，例如：溶解、电路、昼夜交替' : subject === 'morality' ? '搜索知识点，例如：升国旗、排队、宪法、节约用水' : subject === 'history' ? '搜索知识点，例如：鸦片战争、丝绸之路、五四运动' : subject === 'geography' ? '搜索知识点，例如：经纬网、季风气候、长江' : subject === 'biology' ? '搜索知识点，例如：细胞、光合作用、基因' : subject === 'chemistry' ? '搜索知识点，例如：氧气、质量守恒定律、物质的量、氧化还原' : '搜索知识点，例如：配方法、20 以内加法、一次函数',
        value: startQuery, autocomplete: 'off', 'aria-label': '搜索知识点',
        oninput: function (e) {
          startQuery = e.target.value;
          fillList(listBox);
          if (startQuery.trim()) { browser.open = true; chapterOpen = true; }
        }
      }),
      h('p', { class: 'muted small', id: 'match-count' })));
    setup.addEventListener('toggle', function () { if (setup.isConnected) settingsOpen = setup.open; });
    toolsColumn.append(setup);
    toolsColumn.append(h('div', { class: 'card testing-targets' }, browser));
    page.append(toolsColumn);
    page.append(h('p', { class: 'muted small testing-privacy-note' },
      '可以检测的知识点：' + D.topics.length + ' 个。进度和出过的题只保存在这台浏览器里。'));
    show(page, !!keepScroll);
    fillList(listBox);
    if (focusedId) {
      const focused = document.getElementById(focusedId);
      if (focused) focused.focus({ preventScroll: true });
    }
  }

  function seniorGrade(sel) {
    return sel === '高一' || sel === '高二' || String(sel).indexOf('选必') === 0 || String(sel).indexOf('必修') === 0;
  }
  function seniorRangeLabel(sel) { return String(sel).indexOf('选必') === 0 ? '整册' : '必修整册'; }
  function gradeScope() {
    if (seniorGrade(gradeSel)) return gradeSel;
    if (subject === 'physics' && gradeSel === '九') return '九全';
    if (subject === 'english' && gradeSel === '九') return volSel === '上' ? '九上' : (volSel === '全' ? '九全' : '九年级');
    return gradeSel + (volSel ? volSel : '年级');
  }

  function selectedChallenge() {
    if (challengeScope === 'chapter') {
      const chapter = ((D.tree[bookSel] || {}).chapters || []).find(function (ch) { return ch.key === chapterSel; });
      return chapter && chapter.topics.length ? {
        ids: chapter.topics.map(function (x) { return x.t.id; }), volume: chapter.volume,
        chapter: chapter.key, label: chapter.volume + ' ' + chapter.label + '（单元挑战）'
      } : null;
    }
    const book = E.gradeTargets(D.graph, bookSel, subject);
    return book ? { ids: book.ids, volume: bookSel, label: book.label + '（整册挑战）' } : null;
  }

  function startChallenge(chapter) {
    if (chapter) {
      bookSel = chapter.volume; chapterSel = chapter.key; challengeScope = 'chapter';
    }
    const choice = selectedChallenge();
    if (!choice || !choice.ids.length) { renderStart('这个范围没有可检测的知识点，请重新选择教材和单元。'); return; }
    const params = new URLSearchParams(location.search);
    ['target', 'chapter', 'grade', 'demo', 'step', 'resume', 'retry', 'level', 'seed', 'limit', 'confirm'].forEach(function (key) { params.delete(key); });
    params.set('subject', subject); params.set('volume', choice.volume); params.set('order', 'book');
    if (choice.chapter) params.set('chapter', choice.chapter);
    history.replaceState(null, '', location.pathname + '?' + params.toString());
    startSession(choice.ids, choice.label, null, 'textbook', choice.volume);
  }

  // 由保存的精确目标推导范围，不增加会话字段，旧备份仍可直接恢复。
  function textbookScopeLabel() {
    if (!session || session.mode !== 'textbook') return '';
    const targets = new Set(session.targets);
    const same = function (ids) { return ids.length === targets.size && ids.every(function (id) { return targets.has(id); }); };
    const book = session.volume && E.gradeTargets(D.graph, session.volume, subject);
    if (book && same(book.ids)) return '整册';
    const chapters = ((D.tree[session.volume] || {}).chapters || []);
    if (chapters.some(function (chapter) { return same(chapter.topics.map(function (x) { return x.t.id; })); })) return '单元';
    return '所选范围';
  }

  function challengePreview() {
    const choice = selectedChallenge();
    if (!choice) return null;
    const owner = CC.current();
    const states = window.CnmProgress ? window.CnmProgress.statuses(owner ? owner.id : null, subject) || {} : {};
    const ids = new Set(choice.ids);
    const chapters = ((D.tree[bookSel] || {}).chapters || []).map(function (chapter) {
      const items = chapter.topics.filter(function (row) { return ids.has(row.t.id); }).map(function (row) {
        const saved = states[row.t.id];
        const status = saved && saved.src !== 'inferred' && saved.source !== 'inferred' ? saved.status : 'unknown';
        return { id: row.t.id, name: row.t.name, status: status, passed: status === 'mastered' };
      });
      return { key: chapter.key, label: chapter.label, topics: items, total: items.length,
        completed: items.filter(function (item) { return item.passed; }).length };
    }).filter(function (chapter) { return chapter.total; });
    return { total: ids.size, completed: chapters.reduce(function (sum, chapter) { return sum + chapter.completed; }, 0), chapters: chapters };
  }

  function gradeCard() {
    const choices = VOLUMES.filter(function (v) { return !!D.tree[v[0]]; });
    if (!choices.some(function (v) { return v[0] === bookSel; })) bookSel = choices.length ? choices[0][0] : '';
    const select = h('select', { id: 'book-select', 'aria-label': '选择教材册次' },
      choices.map(function (v) { return h('option', { value: v[0], selected: v[0] === bookSel }, v[1]); }));
    const chapterSelect = h('select', { id: 'chapter-select', 'aria-label': '选择单元或章节' });
    const chapterField = h('div', { class: 'challenge-chapter-field', id: 'chapter-select-field', hidden: challengeScope !== 'chapter' },
      h('label', { for: 'chapter-select' }, '单元／章节'), chapterSelect);
    const info = h('p', { class: 'muted small', id: 'grade-info' });
    const start = h('button', { class: 'primary', id: 'btn-grade-start', onclick: function () { startChallenge(); } });
    const previewLabel = h('span', { class: 'challenge-preview-count' });
    const previewBody = h('div', { class: 'challenge-preview-body' });
    const preview = h('details', { class: 'challenge-preview', id: 'challenge-preview', open: challengePreviewOpen },
      h('summary', null, h('strong', null, '本次挑战预览'), previewLabel), previewBody);
    preview.addEventListener('toggle', function () { if (preview.isConnected) challengePreviewOpen = preview.open; });
    const updateInfo = function () {
      const choice = selectedChallenge();
      chapterField.hidden = challengeScope !== 'chapter';
      start.textContent = challengeScope === 'chapter' ? '开始单元挑战' : '开始整册挑战';
      start.disabled = !choice;
      info.textContent = choice ? (challengeScope === 'chapter' ? '本单元 ' : '本册 ') + choice.ids.length +
        ' 个知识点，按顺序检测，通过即打钩。' : '这个范围没有可检测的知识点。';
      const model = challengePreview();
      previewBody.replaceChildren();
      preview.hidden = !model;
      if (!model) return;
      previewLabel.textContent = (challengeScope === 'chapter' ? '本单元' : model.chapters.length + ' 个章节') + ' · ' + model.total + ' 个知识点';
      const stats = h('div', { class: 'challenge-preview-stats', id: 'challenge-preview-stats' });
      [['知识点', model.total], ['已通过', model.completed], ['待完成', model.total - model.completed]].forEach(function (item) {
        stats.append(h('div', null, h('strong', null, String(item[1])), h('span', null, item[0])));
      });
      const meter = h('progress', { class: 'challenge-preview-meter', max: model.total || 1, value: model.completed,
        'aria-label': '本范围已通过 ' + model.completed + ' 个，共 ' + model.total + ' 个知识点' });
      previewBody.append(stats, meter);
      const plan = h('ol', { class: 'challenge-preview-plan', id: 'challenge-preview-list' });
      model.chapters.forEach(function (chapter) {
        if (challengeScope === 'chapter') {
          chapter.topics.forEach(function (topic) {
            plan.append(h('li', { class: 'challenge-preview-topic' }, h('span', null, topic.name),
              h('span', { class: 'challenge-preview-state' + (topic.passed ? ' is-passed' : '') },
                topic.passed ? '✓ 已通过' : topic.status === 'weak' || topic.status === 'shaky' ? '待巩固' : '待检测')));
          });
          return;
        }
        const selectChapter = h('button', { type: 'button', class: 'challenge-preview-pick', 'data-preview-chapter': chapter.key,
          'aria-label': '选择' + chapter.label + '进行挑战', onclick: function () {
            challengeScope = 'chapter'; chapterSel = chapter.key; chapterSelect.value = chapter.key;
            scope.querySelectorAll('input').forEach(function (input) { input.checked = input.value === 'chapter'; });
            updateInfo(); start.focus({ preventScroll: true });
          } }, '挑战本章');
        plan.append(h('li', { class: 'challenge-preview-chapter' },
          h('div', { class: 'challenge-preview-chapter-info' }, h('strong', null, chapter.label),
            h('p', null, chapter.topics.slice(0, 2).map(function (topic) { return topic.name; }).join(' · ') +
              (chapter.total > 2 ? ' 等 ' + chapter.total + ' 个知识点' : ''))),
          h('div', { class: 'challenge-preview-chapter-actions' }, h('span', null, '已通过 ' + chapter.completed + '/' + chapter.total), selectChapter)));
      });
      previewBody.append(plan, h('p', { class: 'challenge-preview-note' },
        '知识点通过后会在图谱打勾。普通检测首次通过可获得 1⭐，重复通过不重复计分。'));
    };
    const fillChapters = function () {
      const chapters = ((D.tree[bookSel] || {}).chapters || []).filter(function (ch) { return ch.topics.length; });
      if (!chapters.some(function (ch) { return ch.key === chapterSel; })) chapterSel = chapters.length ? chapters[0].key : '';
      chapterSelect.replaceChildren();
      chapters.forEach(function (ch) {
        chapterSelect.append(h('option', { value: ch.key, selected: ch.key === chapterSel }, ch.label + '（' + ch.topics.length + ' 个知识点）'));
      });
      chapterSelect.disabled = !chapters.length;
    };
    select.addEventListener('change', function () { bookSel = select.value; fillChapters(); updateInfo(); });
    chapterSelect.addEventListener('change', function () { chapterSel = chapterSelect.value; updateInfo(); });
    const scope = h('fieldset', { class: 'challenge-scope', id: 'challenge-scope' }, h('legend', null, '选择挑战范围'));
    [['book', '整本教材'], ['chapter', '单元／章节']].forEach(function (choice) {
      const input = h('input', { type: 'radio', name: 'challenge-scope', id: 'scope-' + choice[0], value: choice[0] });
      input.checked = challengeScope === choice[0];
      input.addEventListener('change', function () { if (input.checked) { challengeScope = choice[0]; updateInfo(); } });
      scope.append(h('label', { for: 'scope-' + choice[0] }, input, h('span', null, choice[1])));
    });
    fillChapters();
    updateInfo();
    const owner = CC.current();
    return h('div', { class: 'card challenge-card', id: 'grade-card' },
      h('h1', { text: '开启一口气挑战' }),
      h('p', { class: 'muted challenge-intro' }, '可以挑战整本教材，也可以只挑战一个单元。'), scope,
      h('label', { for: 'book-select' }, '教材册次'), select, chapterField, info,
      h('p', { class: 'muted small challenge-owner' }, '记录归属：' + (owner ? childLabel(owner) : '本机访客') + '　', h('a', { href: childrenHref(fromQuery()), text: '本地个人中心' })),
      h('div', { class: 'row challenge-actions' }, start), preview);
  }

  function fillList(box) {
    while (box.firstChild) box.removeChild(box.firstChild);
    const q = startQuery.trim().toLowerCase();
    let shown = 0;
    function volumeStage(key) {
      if (key === '高一' || key === '高二' || key.indexOf('选必') === 0 || key.indexOf('必修') === 0) return 'h';
      if ('一二三四五六'.indexOf(key.charAt(0)) >= 0) return 'p';
      return 'j';
    }
    VOLUMES.forEach(function (vv) {
      if (startStage && volumeStage(vv[0]) !== startStage) return;
      const v = D.tree[vv[0]];
      if (!v) return;
      const chapters = [];
      v.chapters.forEach(function (ch) {
        const chHit = q && ch.label.toLowerCase().indexOf(q) >= 0;
        const rows = ch.topics.filter(function (x) {
          if (!q || chHit) return true;
          return (x.t.name + ' ' + x.t.description + ' ' + x.t.chapter).toLowerCase().indexOf(q) >= 0;
        });
        if (rows.length) chapters.push({ ch: ch, rows: rows });
      });
      if (!chapters.length) return;
      const count = chapters.reduce(function (n, c) { return n + c.rows.length; }, 0);
      shown += count;
      const openVol = subject === 'physics' ? '八上' : subject === 'english' ? '三上' : subject === 'chemistry' ? '九上' : subject === 'history' || subject === 'geography' || subject === 'biology' ? '七上' : '一上';
      const juniorOpen = subject === 'chemistry' ? '九上' : '七上';
      const seniorOpen = subject === 'english' || subject === 'physics' || subject === 'chemistry' ? '必修一' : '高一';
      const det = h('details', { class: 'vol', open: !!q || (startStage === 'j' ? vv[0] === juniorOpen : startStage === 'h' ? vv[0] === seniorOpen : vv[0] === openVol) },
        h('summary', null, vv[1] + '（' + count + ' 个知识点）'));
      chapters.forEach(function (c) {
        const ch = c.ch;
        det.append(h('div', { class: 'chap' },
          h('div', { class: 'chap-head' },
            h('span', { class: 't', text: ch.label }),
            h('button', {
              class: 'primary', title: '按教材顺序逐点挑战本单元全部 ' + ch.topics.length + ' 个知识点',
              onclick: function () { startChallenge(ch); }
            }, '挑战本单元')),
          c.rows.map(function (x) {
            return h('div', { class: 'topic-row', title: x.t.description },
              h('span', { class: 'nm', text: x.t.name }),
              h('span', { class: 'sec', text: x.section }),
              h('button', { onclick: function () { startSession([x.t.id], x.t.name); } }, '选为目标'));
          })));
      });
      box.append(det);
    });
    if (!shown) box.append(h('p', { class: 'muted', text: '没有匹配的知识点。' }));
    const mc = document.getElementById('match-count');
    if (mc) mc.textContent = (q ? '找到 ' : '册章列表里有 ') + shown + ' 个知识点';
    const browser = document.getElementById('chapter-browser');
    if (browser && q) browser.open = true;
  }

  /* ------------------------------------------------------------ 出题页 */
  function targetMinGrade() {
    let m = Infinity;
    (session.targets || []).forEach(function (tid) {
      const x = D.graph.byId[tid];
      if (x && typeof x.grade === 'number' && x.grade < m) m = x.grade;
    });
    return m;
  }
  function isPrereqKnowledge(id) {
    const t = D.graph.byId[id];
    if (!t || !session || (session.targets || []).indexOf(id) >= 0) return false;
    return typeof t.grade === 'number' && t.grade < targetMinGrade();
  }
  function reasonFor(item) {
    const id = item.topicId;
    const need = E.needConfirm(D.graph, session, id);
    const prev = session.attempts[id] || [];
    const hadFail = prev.some(function (a) { return a.result !== 'correct'; });
    const diff = item.question && item.question.difficulty;
    if (isPrereqKnowledge(id)) {
      return '这是前面年级的前置知识：因为本年级相关知识点还没过关，先回来检查它。';
    }
    if (hadFail) return '前面有题没答对，再出一道' + (diff === 'basic' ? '基础' : '同级或更容易') + '的题确认：这一题也错才算薄弱，答对则标为「不稳」。';
    if (item.attempt > 1) {
      if (diff === 'challenge' || diff === 'advanced') {
        return '上一题已答对，再出一道拓展题确认掌握（当前第 ' + item.attempt + ' 题，连续答对 ' + need + ' 题才算掌握）。';
      }
      return '同一知识点需连续答对 ' + need + ' 题才算掌握（当前第 ' + item.attempt + ' 题）。';
    }
    if (session.mode === 'textbook') return '按教材顺序检查第 ' + (session.order.indexOf(id) + 1) + ' / ' + session.order.length + ' 个知识点。每个点都实际作答，完成本点后继续下一点。';
    for (let i = session.answers.length - 1; i >= 0; i--) {
      const a = session.answers[i];
      if (a.result === 'correct') continue;
      const p = D.graph.prereqs[a.id].find(function (x) { return x.id === id; });
      if (p && E.statusOf(session, a.id) === 'weak') return '因为「' + nameOf(a.id) + '」确认后仍没通过，现在检查与它' + (p.strength === 'hard' ? '强关联' : '弱关联') + '的知识点。';
    }
    if (session.mode === 'screen') return '整体检测：先测本年级知识点（离章末近的先测）。先出提高题，答对再出拓展题确认；答错先补基础题。';
    if (session.targets.length > 1) return '这是所选章节的知识点（离章末最近的先测，连续答对会连带跳过它的先修）。';
    return session.targets.indexOf(id) >= 0 ? '这是你选择的目标知识点，先从它开始测（连续答对 ' + need + ' 题才算掌握）。' : '检查目标的先修知识点。';
  }

  // 反馈页已经可以看到解析。即使没有点“下一题”就刷新，也要保留本轮首次作答的资格判定。
  function rememberMiss(id) {
    if (!session.verifyAnswers || session.practiceOnly.includes(id)) return;
    if (D.forms) {
      const current = E.nextItem(D.graph, session);
      if (current && current.topicId === id) markSeen(current.question.id);
    }
    session = E.markPractice(session, id);
    saveDraft();
  }

  function judgeAndGo(item) {
    const q = item.question;
    const val = ui.answer.trim();
    if (!val) { const el = document.getElementById('ans'); if (el) el.focus(); return; }
    const r = E.judgeQuestion(q, val);
    if (q.type === 'numeric' && r.verdict === 'manual') {
      const input = document.getElementById('ans');
      input.setCustomValidity('请按题意填写数值，例如 0.5 或 1/2。多个数值用逗号隔开。');
      input.reportValidity();
      return;
    }
    if (r.verdict !== 'correct') rememberMiss(item.topicId);
    ui.verdict = r;
    ui.phase = r.verdict === 'manual' ? 'self' : 'auto';
    renderQuestion(item);
  }

  function answerText(q) {
    if (q.type === 'choice') {
      const c = (q.choices || []).find(function (x) { return x.key === q.answer; });
      return q.answer + (c ? '. ' + c.text : '');
    }
    return q.answer;
  }

  const ISSUE_NEW_URL = 'https://github.com/Ultra-ss/cn-math-taxonomy/issues/new';

  function reportUrl(q) {
    return ISSUE_NEW_URL + '?template=question-fix.yml&title=' + encodeURIComponent('[题目] ' + q.id) +
      '&question_id=' + encodeURIComponent(q.id);
  }

  function feedbackBlock(q) {
    return h('div', { class: 'feedback' },
      h('div', { class: 'refans' }, h('b', null, '参考答案：'), answerText(q)),
      q.explanation ? h('div', { class: 'explain', id: 'explain' }, h('b', null, '解析：'), q.explanation) : null,
      q.id ? h('div', { class: 'report-link no-print' },
        h('a', { id: 'report-q', href: reportUrl(q), target: '_blank', rel: 'noopener noreferrer' }, '这道题有错？报错')) : null);
  }

  function textbookLink(id) {
    if (!session || session.mode !== 'textbook' || !session.volume) return null;
    return h('a', {
      class: 'textbook-back no-print',
      onclick: function () { if (sessionMeta && sessionMeta.progressChildId !== undefined) CC.setCurrent(sessionMeta.progressChildId); },
      href: '../explore/?subject=' + encodeURIComponent(subject) + '&volume=' + encodeURIComponent(session.volume) +
        (id ? '#' + encodeURIComponent(id) : '')
    }, '返回本册知识图谱，查看 ✓ / × 学习标记');
  }

  function textbookProgress(id) {
    if (!session || session.mode !== 'textbook') return null;
    const completed = session.order.filter(function (key) { return !!session.status[key] && session.status[key].src === 'direct'; }).length;
    const passed = session.order.filter(function (key) { return session.status[key] && session.status[key].src === 'direct' && session.status[key].s === 'mastered'; }).length;
    return h('div', { class: 'textbook-progress', id: 'textbook-progress' },
      h('b', null, textbookScopeLabel() + '挑战 · 已检测 ' + completed + ' / ' + session.order.length + ' 个知识点 · 通过 ' + passed + ' 个'),
      h('p', { class: 'muted small' }, '每个知识点实际作答，掌握后显示 ✓，薄弱或不稳显示 ×。继续时接着本轮进度，不重头开始。'),
      textbookLink(id));
  }

  function questionProgress(item) {
    // limit 是本轮安全上限；按当前路线继续答对，才能估计实际会出的题数。
    // 引擎返回新会话，预览不保存答案、消耗题目或改动真实会话。
    let projected = Object.assign({}, session, { verifyAnswers: false });
    let steps = 0;
    const result = ui.phase === 'auto' && ui.verdict
      ? ui.verdict.verdict === 'correct' ? 'correct' : 'wrong'
      : ui.phase === 'skip' ? 'skip' : null;
    if (result) {
      projected = E.applyAnswer(D.graph, projected, item.topicId, result);
      steps++;
    }
    const completed = projected.answers.length;
    let next = E.nextItem(D.graph, projected);
    const exact = !next;
    while (next && steps < 60) {
      projected = E.applyAnswer(D.graph, projected, next.topicId, 'correct');
      steps++;
      next = E.nextItem(D.graph, projected);
    }
    // 旧存档可能超过界面 60 题的上限；此时明确展示上限，避免过度预演。
    const capped = !!next;
    const total = Math.max(1, capped ? session.limit : projected.answers.length);
    return { completed: completed, total: total, exact: exact, capped: capped,
      percent: Math.min(100, Math.round(completed / total * 100)) };
  }

  function renderQuestion(item) {
    resultPanelState = { analysis: false, log: false, more: false };
    const id = item.topicId;
    rememberStudyLocation(id);
    const q = item.question;
    const t = D.graph.byId[id];
    const promptLength = String(q.prompt || '').length;
    const longestChoice = (q.choices || []).reduce(function (max, choice) { return Math.max(max, String(choice.text || '').length); }, 0);
    const denseQuestion = q.type === 'choice' && (promptLength > 140 || (q.figure && promptLength + longestChoice > 110));
    const key = id + '#' + item.attempt;
    const isNewQuestion = ui.key !== key;
    if (isNewQuestion) ui = { key: key, phase: 'ask', answer: '', verdict: null, picked: null };
    const n = session.answers.length;
    const progress = questionProgress(item);
    const countLabel = (progress.capped ? '本轮最多 ' : progress.exact ? '共 ' : '预计共 ') + progress.total + ' 题';
    const tools = h('details', { class: 'question-tools' },
      h('summary', { 'aria-label': '更多答题操作' }, '更多'),
      h('div', { class: 'question-tools-content' },
        h('a', { id: 'btn-test-back', class: 'btn', href: returnPath(), onclick: selectSessionOwner }, '返回知识图谱'),
        n > 0 ? h('button', { id: 'btn-test-undo', onclick: function () { rebuild(session.answers.slice(0, -1)); } }, '撤销上一题') : null,
        h('button', { id: 'btn-test-restart', onclick: function () { if (confirm('确定放弃当前检测并回到开始页吗？')) restart(); } }, '重新开始')));
    const card = h('div', { class: 'card question-card' + (denseQuestion ? ' question-dense' : '') },
      h('div', { class: 'test-statusbar' },
        h('span', { class: 'test-step' }, (demo ? '演示 · ' : sessionMeta && sessionMeta.level === 'pro' ? '专家挑战 · ' : '') + '第 ' + (n + 1) + ' 题 · ' + countLabel),
        tools),
      h('div', { class: 'progress', role: 'progressbar', 'aria-label': '本轮答题进度',
        'aria-valuemin': 0, 'aria-valuemax': progress.total, 'aria-valuenow': progress.completed,
        'aria-valuetext': '已完成 ' + progress.completed + ' / ' + progress.total + ' 题' +
          (progress.capped ? '，总数为本轮题量上限' : progress.exact ? '' : '，预计题数会随作答调整') },
        h('i', { style: 'width:' + progress.percent + '%' })),
      h('h2', { class: 'q-title' }, t.name));
    const stem = h('div', { class: 'question-stem' },
      h('div', { class: 'q-text', id: 'q-text', text: q.prompt }));
    append(stem, figureEl(q.figure));
    const response = h('div', { class: 'question-response' });
    const actions = h('div', { class: 'row actions-sticky test-actions' });
    function explanation(open, extra) {
      return h('details', { class: 'question-explanation', id: 'question-explanation', open: !!open },
        h('summary', null, '查看答案与解析'), feedbackBlock(q), extra || null);
    }
    if (ui.phase === 'ask') {
      if (q.type === 'choice') {
        response.append(h('div', { class: 'choices' + (q.hideChoiceText ? ' fig-icons' : ''), id: 'choices' }, (q.choices || []).map(function (c) {
          const hideName = !!(q.hideChoiceText && c.figure);
          const kids = [h('b', { class: 'choice-key', text: hideName ? c.key : (c.key + '.') })];
          if (!hideName) kids.push(document.createTextNode(displayText(' ' + c.text)));
          const fig = c.figure ? figureEl(c.figure) : null;
          if (fig) kids.push(fig);
          return h('button', {
            class: 'choice' + (c.figure ? ' fig-choice' : '') + (ui.picked === c.key ? ' picked' : ''),
            id: 'choice-' + c.key, 'data-key': c.key,
            'aria-label': hideName ? ('选项 ' + c.key) : null,
            onclick: function (e) {
              ui.picked = c.key; ui.answer = c.key;
              const box = e.currentTarget.parentNode;
              Array.prototype.forEach.call(box.querySelectorAll('.choice'), function (b) { b.classList.toggle('picked', b.getAttribute('data-key') === c.key); });
            }
          }, kids);
        })));
      } else if (q.type === 'self') {
        response.append(h('textarea', {
          class: 'ans-input', id: 'ans', rows: 3, placeholder: '写下你的思路，再查看参考答案', value: ui.answer,
          oninput: function (e) { ui.answer = e.target.value; }
        }));
      } else {
        response.append(h('input', {
          type: 'text', class: 'ans-input', id: 'ans', autocomplete: 'off', placeholder: '在这里输入答案', value: ui.answer,
          'aria-label': '你的答案',
          oninput: function (e) { ui.answer = e.target.value; e.target.setCustomValidity(''); },
          onkeydown: function (e) { if (e.key === 'Enter' && !e.isComposing) judgeAndGo(item); }
        }));
      }
      append(actions, [
        q.type === 'self' ? null : h('button', { class: 'primary', id: 'btn-submit', onclick: function () { judgeAndGo(item); } }, '提交答案'),
        q.type === 'self' ? h('button', { id: 'btn-peek', class: 'primary', onclick: function () { rememberMiss(id); ui.phase = 'self'; ui.verdict = null; renderQuestion(item); } }, '查看答案并自评') : null,
        h('button', { id: 'btn-skip', onclick: function () { rememberMiss(id); ui.phase = 'skip'; renderQuestion(item); } }, '不会')]);
    } else if (ui.phase === 'auto') {
      const ok = ui.verdict.verdict === 'correct';
      response.append(
        h('p', { class: 'answer-echo' + (ok ? ' is-correct' : '') }, '你的答案：' + (q.type === 'choice' ? answerOfKey(q, ui.answer) : ui.answer)),
        h('div', { class: 'verdict ' + (ok ? 'ok' : 'no'), role: 'status' }, ok ? '回答正确' : '回答不正确',
          ok ? h('span', { class: 'answer-stars', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')) : null),
        explanation(false, h('div', { class: 'row question-corrections' },
          h('button', { id: 'btn-flip', onclick: function () { commit(ok ? 'wrong' : 'correct'); } }, '更正本题判定'),
          h('button', { id: 'btn-retry-answer', onclick: function () { ui.phase = 'ask'; renderQuestion(item); } }, '重新作答'))));
      actions.append(h('button', { class: 'primary', id: 'btn-next', onclick: function () { commit(ok ? 'correct' : 'wrong'); } }, '下一题'));
    } else if (ui.phase === 'skip') {
      response.append(h('div', { class: 'verdict no', role: 'status' }, '本题暂不会'), explanation(false));
      actions.append(h('button', { class: 'primary', id: 'btn-next', onclick: function () { commit('skip'); } }, '下一题'));
    } else {
      append(response, [
        ui.answer ? h('p', { class: 'answer-echo' }, '你的答案：' + ui.answer) : null,
        h('p', { class: 'muted' }, '请对照参考答案判断本题。'),
        explanation(true)]);
      actions.append(
        h('button', { class: 'good', id: 'btn-right', onclick: function () { commit('correct'); } }, '我做对了'),
        h('button', { class: 'bad', id: 'btn-wrong', onclick: function () { commit('wrong'); } }, '没有做对'),
        h('button', { id: 'btn-skip2', onclick: function () { commit('skip'); } }, '不会'));
    }
    if (D.practice || (ui.phase !== 'ask' && session.practiceOnly.includes(id))) {
      response.append(h('p', { class: 'muted small practice-note' }, D.practice
        ? '题库暂未加载，样题仅供练习，不影响学习记录。'
        : '本轮该知识点仅作练习，重新挑战时全部答对即可通过。'));
    }
    card.append(h('div', { class: 'question-content' }, stem, response), actions);
    const page = h('div', { class: 'testing-page' }, card);
    // 同一个进度条在答题/反馈间被替换，从上一帧的实际比例补间，避免每题从零开始。
    const previous = document.querySelector && document.querySelector('.question-card .progress > i');
    show(page, !isNewQuestion);
    const meter = card.querySelector('.progress > i');
    if (previous && meter && meter.animate && window.matchMedia('(prefers-reduced-motion: no-preference)').matches) {
      const from = parseFloat(previous.style.width);
      if (Number.isFinite(from) && progress.percent && from !== progress.percent) {
        meter.animate({ transform: ['scaleX(' + from / progress.percent + ')', 'scaleX(1)'] },
          { duration: 300, easing: 'cubic-bezier(.2,.7,.2,1)' });
      }
    }
    // 手机不主动聚焦输入框，避免进题时弹出键盘并挤走题干。
    const inp = document.getElementById('ans');
    const finePointer = window.matchMedia && window.matchMedia('(pointer: fine) and (min-width: 701px)').matches;
    if (inp && finePointer) {
      inp.focus({ preventScroll: true });
      if (inp.setSelectionRange && inp.tagName === 'INPUT') inp.setSelectionRange(inp.value.length, inp.value.length);
    }
  }

  function answerOfKey(q, key) {
    const c = (q.choices || []).find(function (x) { return x.key === key; });
    return c ? c.key + '. ' + c.text : key;
  }

  function demoBanner() {
    return h('div', { class: 'banner demo no-print' }, '演示模式：由程序模拟一位学生作答（不会保存进度）。',
      h('a', { href: location.pathname }, '退出演示'));
  }

  /* ------------------------------------------------------------ 分享图 */
  function onShareKey(e) { if (e.key === 'Escape') closeShare(); }
  function closeShare() {
    shareToken++;
    document.removeEventListener('keydown', onShareKey);
    var modal = document.getElementById('share-modal');
    if (modal) modal.remove();
    document.body.classList.remove('share-open');
    if (shareBlobUrl) { URL.revokeObjectURL(shareBlobUrl); shareBlobUrl = null; }
  }
  function shareScopeText() {
    var raw = sessionMeta && sessionMeta.label ? String(sessionMeta.label) : '本次检测';
    raw = raw.replace(/（整体筛查）/g, '').replace(/（整章）/g, '').replace(/（旧编号已对应到小学知识点）/g, '');
    raw = raw.replace(/\s+/g, ' ').trim();
    return displayText(raw || '本次检测');
  }
  function buildShareModel(sum, chapters) {
    var subjectName = subject === 'physics' ? '物理' : '科学';
    var spots = [];
    var spotKind = 'topic';
    if (chapters && chapters.length) {
      spotKind = 'chapter';
      var hot = chapters.filter(function (c) { return c.weak > 0 || c.shaky > 0; });
      if (!hot.length) hot = chapters.slice(0, 3);
      spots = hot.slice(0, 3).map(function (c) {
        return { title: c.label, detail: '薄弱 ' + c.weak + ' · 不稳 ' + c.shaky + ' · 未测 ' + c.untested };
      });
    } else {
      var seen = Object.create(null);
      var ids = [];
      var pushId = function (id) {
        if (!id || seen[id] || ids.length >= 3) return;
        seen[id] = true;
        ids.push(id);
      };
      sum.roots.forEach(function (r) { pushId(r.id); });
      sum.weak.forEach(pushId);
      sum.shaky.forEach(pushId);
      spots = ids.map(function (id) {
        return { title: nameOf(id), detail: STATUS_LABEL[E.statusOf(session, id)] || '' };
      });
    }
    var now = new Date();
    return {
      siteName: '全网路物理学习图谱',
      subject: subjectName,
      scope: shareScopeText(),
      mastered: sum.mastered.length,
      shaky: sum.shaky.length,
      weak: sum.weak.length,
      untested: sum.untested.length,
      spotKind: spotKind,
      spots: spots,
      roots: sum.roots.slice(0, 2).map(function (r) { return nameOf(r.id); }),
      date: now.getFullYear() + '年' + (now.getMonth() + 1) + '月' + now.getDate() + '日'
    };
  }
  function mountShareModal(url) {
    var old = document.getElementById('share-modal');
    if (old) old.remove();
    var img = h('img', { id: 'share-preview', alt: '检测分享图', src: url });
    var modal = h('div', {
      id: 'share-modal', class: 'share-modal no-print', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'share-title',
      onclick: function (e) { if (e.target === modal) closeShare(); }
    }, h('div', { class: 'share-panel', onclick: function (e) { e.stopPropagation(); } },
      h('div', { class: 'share-bar' },
        h('h2', { id: 'share-title', text: '分享图' }),
        h('button', { type: 'button', id: 'share-close', onclick: closeShare }, '关闭')),
      h('p', { id: 'share-hint', class: 'share-hint', text: '长按图片保存' }),
      h('div', { class: 'share-scroll' }, img),
      h('div', { class: 'share-actions' },
        h('a', { id: 'share-download', class: 'btn btn-primary', href: url, download: '知识图谱检测分享.png' }, '下载图片'))));
    document.body.classList.add('share-open');
    document.body.append(modal);
    document.addEventListener('keydown', onShareKey);
  }
  function openShare() {
    if (!window.ShareCard) {
      var host0 = document.getElementById('summary');
      if (host0) host0.append(h('p', { id: 'share-error', class: 'err', text: '分享图没有生成：组件没有加载' }));
      return;
    }
    var token = ++shareToken;
    var sum = E.summarize(D.graph, session);
    var chapters = session.scope ? E.chapterSummary(D.graph, session) : null;
    var model = buildShareModel(sum, chapters);
    window.__shareModel = model;
    var canvas = document.createElement('canvas');
    try { window.ShareCard.draw(canvas, model); }
    catch (err) {
      var host = document.getElementById('summary');
      if (host) host.append(h('p', { id: 'share-error', class: 'err', text: '分享图没有生成：' + (err && err.message ? err.message : err) }));
      return;
    }
    var finish = function (url) {
      if (token !== shareToken) {
        if (String(url).indexOf('blob:') === 0) URL.revokeObjectURL(url);
        return;
      }
      if (shareBlobUrl && shareBlobUrl !== url) URL.revokeObjectURL(shareBlobUrl);
      shareBlobUrl = String(url).indexOf('blob:') === 0 ? url : null;
      mountShareModal(url);
    };
    if (canvas.toBlob) {
      canvas.toBlob(function (blob) {
        if (token !== shareToken) return;
        if (!blob) { finish(canvas.toDataURL('image/png')); return; }
        finish(URL.createObjectURL(blob));
      }, 'image/png');
    } else finish(canvas.toDataURL('image/png'));
  }

  /* ------------------------------------------------------------ 结果页 */
  function standardsBlock(id) {
    const t = D.graph.byId[id];
    const list = t.standards || [];
    if (!list.length) return h('div', { class: 'muted small', text: t.external ? '小学阶段知识点，未对应第四学段课标条目。' : '没有对应的课标条目。' });
    return h('div', null, h('b', null, '课标条目：'), list.map(function (sd) {
      const item = D.stdById[sd.id];
      return h('div', { class: 'std' },
        h('code', { text: sd.id }), h('span', { class: 'conf', text: sd.confidence === 'exact' ? '直接对应' : '推断对应' }),
        h('div', { text: item ? item.text : '（课标文件中找不到该条目）' }),
        sd.note ? h('div', { class: 'muted small', text: '说明：' + sd.note }) : null);
    }));
  }

  function topicBody(id, extra) {
    const t = D.graph.byId[id];
    const body = h('div', { class: 'body' });
    body.append(h('div', { class: 'muted' }, (t.external ? '小学先修知识点（无检测题）' : t.chapter) + (t.domain ? ' · ' + t.domain : '')));
    body.append(h('div', { text: t.description }));
    if (t.mastery_criteria && t.mastery_criteria.length) {
      body.append(h('div', null, h('b', null, '掌握标准：'), h('ul', null, t.mastery_criteria.map(function (m) { return h('li', { text: m }); }))));
    }
    if (extra) body.append(extra);
    body.append(standardsBlock(id));
    return body;
  }

  function topicItem(id, tags, extra) {
    const t = D.graph.byId[id];
    return h('details', { class: 'topic' },
      h('summary', null, tags, h('span', { text: t.name }), ' ', h('span', { class: 'muted small', text: t.external ? '小学' : t.chapter })),
      topicBody(id, extra));
  }

  function tag(cls, text) { return h('span', { class: 'tag ' + cls, text: text }); }
  function statusTags(id, rootSet, targetSet) {
    const st = E.statusOf(session, id);
    const out = [];
    if (targetSet.has(id)) out.push(tag('target', '目标'));
    if (rootSet.has(id)) out.push(tag('root', '根因'));
    if (isPrereqKnowledge(id)) out.push(tag('ext', '前置知识'));
    out.push(tag(st, STATUS_LABEL[st]));
    if (D.graph.byId[id].external) out.push(tag('ext', '小学'));
    return out;
  }

  function compactConclusion(sum) {
    if (D.practice) return { title: sessionMeta.label, label: '练习结束', tone: 'pending',
      note: '样题不计通关。请在题库加载后重新挑战。' };
    if (session.mode === 'textbook') {
      const scope = textbookScopeLabel();
      const passed = session.targets.filter(function (id) {
        return session.status[id] && session.status[id].src === 'direct' && session.status[id].s === 'mastered';
      }).length;
      const failed = session.targets.filter(function (id) {
        const status = E.statusOf(session, id);
        return status === 'weak' || status === 'shaky';
      }).length;
      const pending = session.targets.length - passed - failed;
      const success = passed === session.targets.length;
      return {
        title: sessionMeta.label,
        label: success ? '✓ ' + scope + '挑战通过' : pending ? scope + '挑战待完成' : '× ' + scope + '挑战未通过',
        tone: success ? 'passed' : failed ? 'failed' : 'pending',
        note: success ? '本' + (scope === '单元' ? '单元' : scope === '整册' ? '册教材' : '次范围') + '的 ' + passed + ' 个知识点均已通过，知识图谱已逐点打钩。'
          : '已通过 ' + passed + ' / ' + session.targets.length + ' 个知识点' + (failed ? '，未通过 ' + failed + ' 个' : '') +
            (pending ? '，待完成 ' + pending + ' 个。可在「更多操作」中继续下一轮。' : '。已通过的知识点已打钩，其余知识点需要再巩固。')
      };
    }
    if (session.targets.length === 1) {
      const id = session.targets[0];
      const status = E.statusOf(session, id);
      const passed = status === 'mastered' && session.status[id].src === 'direct';
      const failed = status === 'weak' || status === 'shaky';
      const expert = sessionMeta && sessionMeta.level === 'pro';
      return {
        title: (expert ? '专家挑战 · ' : '') + nameOf(id),
        label: passed ? (expert ? '⭐ 专家通过' : '✓ 通过') : failed ? '× 未通过' : '尚未完成',
        tone: passed ? 'passed' : failed ? 'failed' : 'pending',
        note: expert && passed ? '已获得专家标记。首次通过额外获得 1⭐，重复通过不重复计分。'
          : expert && failed ? '普通检测的通关记录已保留。重新挑战时全部答对即可通过专家模式。'
          : passed ? '这个知识点已通过，可以继续学习其他知识点。'
          : failed ? '可以先看解析，再从图谱重新挑战。每道题首次作答都正确即可通过。'
          : '本轮尚未完成这个知识点的检测，可在「更多操作」中继续。'
      };
    }
    const direct = session.targets.filter(function (id) { return session.status[id] && session.status[id].src === 'direct'; });
    const passed = direct.filter(function (id) { return session.status[id].s === 'mastered'; }).length;
    const failed = direct.length - passed;
    const pending = session.targets.length - direct.length;
    return {
      title: sessionMeta.label,
      label: '✓ ' + passed + ' 个通过 · × ' + failed + ' 个未通过',
      tone: failed ? 'failed' : pending ? 'pending' : 'passed',
      note: pending ? '还有 ' + pending + ' 个知识点尚未完成检测，' +
        (sum.limitReached ? '可在「更多操作」中继续。' : '可返回图谱逐点检查。') : '本轮检测已完成，可以返回图谱继续学习。'
    };
  }

  function resultDisclosure(label, key, panel, onOpen) {
    const button = h('button', {
      type: 'button', id: 'btn-result-' + key, class: 'result-disclosure',
      'aria-controls': panel.id, 'aria-expanded': panel.hidden ? 'false' : 'true',
      onclick: function () {
        panel.hidden = !panel.hidden;
        resultPanelState[key] = !panel.hidden;
        button.setAttribute('aria-expanded', panel.hidden ? 'false' : 'true');
        if (!panel.hidden && onOpen) requestAnimationFrame(function () {
          if (!panel.hidden && document.body.contains(panel)) onOpen();
        });
      }
    }, label);
    return button;
  }

  function renderResult() {
    const sum = E.summarize(D.graph, session);
    const rootSet = new Set(sum.roots.map(function (r) { return r.id; }));
    const textbook = session.mode === 'textbook';
    const screen = !!session.scope;
    const targetSet = new Set(screen ? [] : session.targets);
    const page = h('div', { class: 'compact-result' });
    const analysis = h('section', { id: 'result-analysis', class: 'result-panel', hidden: !resultPanelState.analysis, 'aria-label': '详细分析' });
    const log = h('section', { id: 'result-log', class: 'result-panel', hidden: !resultPanelState.log, 'aria-label': '答题记录' });
    const morePanel = h('section', { id: 'result-more', class: 'result-panel', hidden: !resultPanelState.more, 'aria-label': '更多操作' });
    if (demo) morePanel.append(demoBanner());
    saveToChild(sum);
    noteBlind(sum);
    append(morePanel, childBar('result'));
    const dropped = excludedNote();
    if (dropped) morePanel.append(dropped);

    const targetsMastered = session.targets.every(function (id) { return E.statusOf(session, id) === 'mastered'; });
    const chapters = screen ? E.chapterSummary(D.graph, session) : null;
    const outOfScope = screen ? sum.roots.filter(function (r) { return r.outOfScopePrereqs.length; }) : [];
    let headline;
    if (textbook) {
      const completed = session.order.filter(function (id) { return !!session.status[id]; }).length;
      headline = '按教材顺序已检测 ' + completed + ' / ' + session.order.length + ' 个知识点；通过 ' + sum.mastered.length + '、薄弱 ' + sum.weak.length + '、不稳 ' + sum.shaky.length + '、未测 ' + sum.untested.length + '。每个点都以实际作答为准。';
    } else if (screen) {
      if (!sum.weak.length && !sum.shaky.length) headline = sum.untested.length
        ? '已测到的知识点没有发现薄弱点，另有 ' + sum.untested.length + ' 个没测到。'
        : '范围内的知识点都已掌握，没有发现薄弱点。';
      else headline = '范围内共 ' + session.targets.length + ' 个知识点：薄弱 ' + sum.weak.length + '、不稳 ' + sum.shaky.length + '、未测 ' + sum.untested.length +
        '。先看下面的「按章汇总」，薄弱的章排在前面。';
    }
    else if (!sum.roots.length && !sum.shaky.length && targetsMastered) headline = '目标知识点已掌握，没有发现需要补的先修。';
    else if (!sum.roots.length && !sum.shaky.length) headline = '没有判出薄弱点，但目标尚未全部测到。';
    else if (!sum.roots.length) headline = '没有判出薄弱点，但有 ' + sum.shaky.length + ' 个知识点「不稳」（中途答错过、确认题答对），建议巩固。';
    else headline = '共发现 ' + sum.roots.length + ' 个薄弱根因' + (sum.shaky.length ? '、' + sum.shaky.length + ' 个不稳的知识点' : '') + '，按下面的学习路径从前往后补。';

    const more = textbook ? getSettings().screenLimit : screen ? 10 : 4;
    const nextLimit = textbook ? session.limit + more : Math.min(session.limit + more, 60);
    const nextTopic = session.stack.find(function (id) { return !session.status[id]; });
    const advancedCard = h('div', { class: 'card', id: 'result-statistics' },
      h('h2', { text: '本轮统计和操作' }),
      textbookProgress(nextTopic),
      h('p', null, headline),
      h('div', { class: 'stats' },
        stat('ask', sum.asked, '已答题数'),
        stat('bad', sum.weak.length, '薄弱'),
        stat('shaky', sum.shaky.length, '不稳'),
        stat('ok', sum.mastered.length, '已掌握'),
        stat('unk', sum.untested.length, '未测')),
      sum.unconfirmed.length ? h('p', { class: 'notice' }, '「' + sum.unconfirmed.map(nameOf).join('」「') + '」答错过但还没完成确认就到了题量上限，没来得及复测，暂按薄弱处理。') : null,
      sum.limitReached ? h('p', { class: 'notice' }, textbook
        ? '本轮已达到 ' + sum.limit + ' 题，未完成的知识点保留为「未测」。继续下一轮会接着当前知识点，再按顺序检查后面的点。'
        : '已达到题量上限（' + sum.limit + '），剩余没测到的知识点标为「未测」。薄弱根因的先修里若有未测点，真正的根因可能更靠前。',
        !textbook && session.limit >= 60 ? null : h('button', { id: 'btn-continue', class: 'no-print', style: 'margin-left:8px', onclick: function () { rebuild(session.answers, nextLimit); } },
          textbook ? '继续下一轮（再答 ' + more + ' 题）' : '再多答 ' + (nextLimit - session.limit) + ' 题')) : null,
      h('p', { class: 'muted small' }, '自动判题只是近似的，答题记录里可以更正任何一题。生成时间：' + new Date().toLocaleString('zh-CN')),
      h('div', { class: 'row no-print' },
        h('button', { class: 'primary', id: 'btn-share', onclick: openShare }, '生成分享图'),
        h('button', { id: 'btn-export', onclick: exportJson }, '导出 JSON'),
        h('button', { id: 'btn-print', onclick: printPage }, '打印 / 另存为 PDF'),
        wrongbookLink(),
        h('button', { onclick: function () { if (confirm('重新开始会清除当前进度，确定吗？')) restart(); } }, '重新开始'),
        session.answers.length ? h('button', { onclick: function () { rebuild(session.answers.slice(0, -1)); } }, '撤销上一题') : null));
    morePanel.append(advancedCard);
    const blindCard = blindResultCard(sum);
    if (blindCard) morePanel.append(blindCard);
    if (screen) analysis.append(chaptersCard(chapters, outOfScope));

    analysis.append(h('div', { class: 'card', id: 'roots' },
      h('h2', { text: '薄弱的先修知识点（根因）' }),
      h('p', { class: 'muted small' }, '根因 = 被判为薄弱、且它的直接先修里没有薄弱点的知识点。点击展开看描述、掌握标准和课标条目。'),
      sum.roots.length ? sum.roots.map(function (r) {
        const notes = h('div');
        if (r.pendingPrereqs.length) notes.append(h('div', { class: 'notice', text: '它的先修「' + r.pendingPrereqs.map(nameOf).join('」「') + '」没来得及测（题量用完），真正的根因可能更靠前。' }));
        if (r.outOfScopePrereqs.length) notes.append(h('div', { class: 'notice', text: '它的前置知识「' + r.outOfScopePrereqs.map(nameOf).join('」「') + '」不在所选范围内，没有检查。' }));
        if (r.externalPrereqs.length) notes.append(h('div', { class: 'muted small', text: '小学先修（无检测题，未测）：' + r.externalPrereqs.map(nameOf).join('、') }));
        return topicItem(r.id, statusTags(r.id, rootSet, targetSet), notes);
      }) : h('p', { text: targetsMastered ? '没有。' : '暂未发现。' })));

    analysis.append(h('div', { class: 'card', id: 'shaky' },
      h('h2', { text: '不稳的知识点（' + sum.shaky.length + '）' }),
      h('p', { class: 'muted small' }, '中途答错过，但确认题（同级或更容易）答对了：可能是粗心，也可能掌握得不牢。它们会出现在学习路径里需要巩固，但工具没有继续向它们的先修回溯（只有确认后仍错才回溯）。'),
      sum.shaky.length ? sum.shaky.map(function (id) { return topicItem(id, statusTags(id, rootSet, targetSet)); }) : h('p', { text: '没有。' })));

    analysis.append(h('div', { class: 'card', id: 'path' },
      h('h2', { text: '推荐学习路径' }),
      h('p', { class: 'muted small' }, '从根因（和「不稳」的点）出发到目标之间、尚未判定为掌握的知识点，按年级从低到高排列（同一年级里先修在前），从上往下学。「不稳」「未测」的点也在路径上，建议先巩固 / 自查。'),
      sum.path.length ? h('ol', { class: 'path' }, sum.path.map(function (p) {
        return h('li', null, topicItem(p.id, statusTags(p.id, rootSet, targetSet)));
      })) : h('p', { text: '不需要补课。' })));

    analysis.append(h('div', { class: 'card', id: 'graph' },
      h('h2', { text: '路径图' }),
      h('p', { class: 'muted small' }, '小学、初中和高中用不同颜色。强关联是实线，弱关联是虚线，点线表示中间省略了没画出来的知识点。红框是薄弱根因，蓝框是目标。节点较多时先按年级收起中间点，可再展开。名称太长会省略，悬停或点按可看全名。滚轮缩放，拖动平移。上面的列表是完整学习顺序。'),
      h('div', { class: 'path-tools no-print' },
        h('button', { type: 'button', id: 'path-zoom-out', onclick: function () { pathZoom(0.8); } }, '缩小'),
        h('button', { type: 'button', id: 'path-zoom-in', onclick: function () { pathZoom(1.25); } }, '放大'),
        h('button', { type: 'button', id: 'path-fit', onclick: pathFit }, '适配画面')),
      h('p', { id: 'path-fold', class: 'graph-fold no-print', hidden: true }),
      h('ul', { class: 'legend' },
        h('li', null, h('i', { class: 'swatch sw-p' }), '小学'),
        h('li', null, h('i', { class: 'swatch sw-j' }), '初中'),
        h('li', null, h('i', { class: 'swatch sw-h' }), '高中'),
        h('li', null, h('i', { class: 'swatch sw-root' }), '薄弱根因'),
        h('li', null, h('i', { class: 'swatch sw-target' }), '目标'),
        h('li', null, h('i', { class: 'swatch line-hard' }), '强关联（实线）'),
        h('li', null, h('i', { class: 'swatch line-soft' }), '弱关联（虚线）'),
        h('li', null, h('i', { class: 'swatch line-skip' }), '中间省略（点线）')),
      h('div', { class: 'path-graph' },
        h('div', { id: 'path-cy', role: 'img', 'aria-label': '先修路径图' }),
        h('div', { id: 'node-tip', class: 'node-tip', role: 'tooltip', hidden: true }))));

    analysis.append(h('details', { class: 'card', id: 'mastered' },
      h('summary', null, h('b', null, '已掌握的知识点（' + sum.mastered.length + '）')),
      sum.mastered.map(function (id) {
        const src = session.status[id].src === 'direct' ? '答对' : '由后续知识点答对推断';
        return topicItem(id, [tag('mastered', src)].concat(D.graph.byId[id].external ? [tag('ext', '小学')] : []));
      })));

    analysis.append(h('details', { class: 'card', id: 'untested' },
      h('summary', null, h('b', null, '未测的知识点（' + sum.untested.length + '）')),
      h('p', { class: 'muted small' }, '题量用完，或不必再测，所以没问到的知识点。小学知识点同样会出题。'),
      sum.untested.map(function (id) { return topicItem(id, statusTags(id, rootSet, targetSet)); })));

    analysis.append(standardsCard(sum));
    log.append(logCard());
    const conclusion = compactConclusion(sum);
    page.append(h('div', { class: 'card result-conclusion', id: 'summary' },
      h('p', { class: 'muted small result-kicker', text: demo ? '演示检测结果' : '本次检测结果' }),
      h('h2', { text: conclusion.title }),
      h('p', { class: 'result-verdict ' + conclusion.tone, text: conclusion.label }),
      h('p', { class: 'muted result-note', text: conclusion.note }),
      h('a', { class: 'btn btn-primary result-return no-print', id: 'btn-return-continue', href: returnPath(), onclick: selectSessionOwner }, '返回继续'),
      h('p', { class: 'muted small result-return-hint' }, '回到原来的教材图谱，继续选择其他知识点。')));
    page.append(h('div', { class: 'result-disclosures no-print' },
      resultDisclosure('查看详细分析', 'analysis', analysis, function () { mountPathGraph(sum); }),
      resultDisclosure('答题记录', 'log', log),
      resultDisclosure('更多操作', 'more', morePanel)));
    page.append(analysis, log, morePanel);
    show(page);
    if (resultPanelState.analysis) mountPathGraph(sum);
  }

  function nameList(ids) { return ids.map(nameOf).join('、'); }

  function chaptersCard(chapters, outOfScope) {
    const seg = function (cls, n, total) { return n ? h('i', { class: cls, style: 'width:' + (n / total * 100) + '%' }) : null; };
    return h('div', { class: 'card', id: 'chapters' },
      h('h2', { text: '按章汇总' }),
      h('p', { class: 'muted small' }, session.mode === 'textbook'
        ? '按教材章节顺序汇总实际作答结果；点开查看具体知识点。色条从左到右：掌握、不稳、薄弱、未测。'
        : '每章的知识点掌握情况，薄弱多的章排在前面；点开看具体是哪几个知识点。色条从左到右：掌握、不稳、薄弱、未测。'),
      outOfScope.length ? h('p', { class: 'notice', id: 'out-of-scope' }, '部分薄弱点的前置知识在所选年级之外，未检查（涉及 ' + outOfScope.length + ' 个薄弱点，如「' +
        outOfScope.slice(0, 3).map(function (r) { return nameOf(r.id); }).join('」「') + '」）。可对这些知识点单独做检测，沿先修继续往前查。') : null,
      chapters.map(function (c) {
        return h('details', { class: 'topic chap-sum', open: c.weak > 0 || c.shaky > 0 },
          h('summary', null,
            h('span', { class: 'chap-name', text: c.label }),
            h('span', { class: 'chap-counts' },
              tag('mastered', '掌握 ' + c.mastered), tag('shaky', '不稳 ' + c.shaky), tag('weak', '薄弱 ' + c.weak), tag('unknown', '未测 ' + c.untested)),
            h('span', { class: 'chap-bar', 'aria-hidden': 'true' },
              seg('m', c.mastered, c.total), seg('s', c.shaky, c.total), seg('w', c.weak, c.total), seg('u', c.untested, c.total))),
          h('div', { class: 'body' },
            h('div', { class: 'muted small', text: '共 ' + c.total + ' 个知识点' }),
            c.weakIds.length ? h('div', { class: 'chap-names' }, tag('weak', '薄弱'), nameList(c.weakIds),
              ' ', h('a', { class: 'blind-retest no-print', href: diagnoseHrefFor(c.weakIds), text: '再测本章薄弱' })) : null,
            c.shakyIds.length ? h('div', { class: 'chap-names' }, tag('shaky', '不稳'), nameList(c.shakyIds),
              ' ', h('a', { class: 'blind-retest no-print', href: diagnoseHrefFor(c.shakyIds), text: '再测本章不稳' })) : null,
            !c.weakIds.length && !c.shakyIds.length ? h('div', { class: 'muted small', text: c.untested ? '没有发现薄弱或不稳的点，另有 ' + c.untested + ' 个没测到。' : '没有发现薄弱或不稳的点。' }) : null));
      }));
  }

  function stat(cls, n, label) { return h('div', { class: 'stat ' + cls }, h('b', { text: String(n) }), label); }

  function standardsCard(sum) {
    const ids = new Set(session.scope ? [] : session.targets);
    sum.path.forEach(function (p) { ids.add(p.id); });
    const by = {};
    ids.forEach(function (id) {
      (D.graph.byId[id].standards || []).forEach(function (sd) { (by[sd.id] || (by[sd.id] = [])).push(id); });
    });
    const keys = Object.keys(by).sort();
    return h('div', { class: 'card', id: 'standards' },
      h('h2', { text: '相关课标条目' }),
      h('p', { class: 'muted small' }, subject === 'physics'
        ? '目标与学习路径上的知识点对应的《义务教育物理课程标准（2022年版2025年修订）》和《普通高中物理课程标准（2017年版2020年修订）》内容要求（编号与课标条款一致）。'
        : subject === 'english'
        ? '目标与学习路径上的知识点对应的《义务教育英语课程标准（2022年版）》和《普通高中英语课程标准（2017年版2025年修订）》公开转述（一级、二级、三级，以及高中必修、选择性必修）。'
        : subject === 'chinese'
        ? '目标与学习路径上的知识点对应的《义务教育语文课程标准（2022年版）》第一至第四学段的公开转述。'
        : subject === 'science'
        ? '目标与学习路径上的知识点对应的《义务教育科学课程标准（2022年版）》第一至第三学段学习内容的公开转述。'
        : subject === 'morality'
        ? '目标与学习路径上的知识点对应的《义务教育道德与法治课程标准（2022年版）》第一至第三学段内容要求的公开转述；初中第四学段目前仅作主题推断，非逐字课标原文，页码待核。七至九年级上册已按官方目录录入，九下未建，不含高中。'
        : subject === 'history'
        ? '目标与学习路径上的知识点对应的《义务教育历史课程标准（2022年版）》第四学段内容要求的公开转述。'
        : subject === 'geography'
        ? '目标与学习路径上的知识点对应的《义务教育地理课程标准（2022年版）》第四学段内容要求的公开转述。'
        : subject === 'biology'
        ? '目标与学习路径上的知识点对应的《义务教育生物学课程标准（2022年版）》第四学段内容要求的公开转述。'
        : subject === 'chemistry'
        ? '目标与学习路径上的知识点对应的《义务教育化学课程标准（2022年版）》五个学习主题，以及《普通高中化学课程标准（2017年版）》必修第一册、必修第二册、选择性必修第一册、选择性必修第二册、选择性必修第三册相关内容要求的公开转述。'
        : '目标与学习路径上的知识点对应的《义务教育数学课程标准（2022年版）》内容要求（第一至第四学段）。'),
      keys.length ? keys.map(function (k) {
        const item = D.stdById[k];
        return h('div', { class: 'std' }, h('code', { text: k }),
          h('div', { text: item ? item.text : '' }),
          h('div', { class: 'muted small', text: '对应知识点：' + by[k].map(nameOf).join('、') }));
      }) : h('p', { class: 'muted', text: '无。' }));
  }

  function excludedNote() {
    const xs = sessionMeta && sessionMeta.excluded || [];
    if (!xs.length) return null;
    return h('div', { class: 'card', id: 'stem-excluded' },
      h('h2', { text: '有旧作答未计入' }),
      h('p', null, '这些题号后来改成了别的题。旧作答没有能对上现行题干的快照，不显示成现在的语气题，也不计对错，没有改记到古诗。需要重测。'),
      h('ul', null, xs.map(function (a) {
        return h('li', null, (a.qid || '旧题') + '：' + (a.prompt || '题干未保存') + '（不计入语气）');
      })));
  }

  function logCard() {
    const rows = session.answers.map(function (a, i) {
      const q = E.questionById(D.graph, a.qid) || { prompt: '', answer: '' };
      const shown = window.StemCompat ? window.StemCompat.displayPrompt(a, q) : q.prompt;
      const sel = h('select', {
        onchange: function (e) {
          const next = session.answers.map(function (x, j) { return j === i ? Object.assign({}, x, { result: e.target.value }) : x; });
          rebuild(next);
        }
      }, ['correct', 'wrong', 'skip'].map(function (r) { return h('option', { value: r, selected: r === a.result }, RESULT_LABEL[r]); }));
      return h('tr', null, h('td', { text: String(i + 1) }),
        h('td', null, nameOf(a.id), h('div', { class: 'muted small', text: shown == null ? '这道旧作答对不上现在的题干，不计入。' : (shown.length > 60 ? shown.slice(0, 59) + '…' : shown) })),
        h('td', { class: 'muted', text: shown == null ? '' : (a.text || '') }),
        h('td', null, sel), h('td', { class: 'muted', text: shown == null ? '—' : q.answer }));
    });
    return h('div', { class: 'card', id: 'log' },
      h('h2', { text: '答题记录（可更正）' }),
      h('p', { class: 'muted small' }, '更正会重新计算检测结果。通关按每题首次作答判定，改判或重答不能补发星星。'),
      session.answers.length ? h('table', { class: 'log' },
        h('thead', null, h('tr', null, h('th', { text: '#' }), h('th', { text: '知识点 / 题目' }), h('th', { text: '你的答案' }), h('th', { text: '结果' }), h('th', { text: '参考答案' }))),
        h('tbody', null, rows)) : h('p', { class: 'muted', text: '还没有答题。' }));
  }

  /* ------------------------------------------------------------ 路径图（Cytoscape + dagre） */
  function stageKind(grade) { return grade <= 6 ? 'primary' : grade <= 9 ? 'junior' : 'senior'; }
  function gradeWord(grade) {
    const cn = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
    if (subject === 'english') {
      if (grade >= 1 && grade <= 9) return cn[grade] + '年级';
      const en = { 10: '必修一', 11: '必修二', 12: '必修三', 13: '选必一', 14: '选必二', 15: '选必三', 16: '选必四' };
      return en[grade] || ('册' + grade);
    }
    if (grade >= 1 && grade <= 9) return cn[grade] + '年级';
    if (subject === 'physics') return { 10: '必修一', 11: '必修二', 12: '必修三', 13: '选必一', 14: '选必二', 15: '选必三' }[grade] || ('册' + grade);
    if (subject === 'chemistry') return { 10: '必修一', 11: '必修二', 12: '选必一', 13: '选必二', 14: '选必三' }[grade] || ('册' + grade);
    const math = { 10: '高一', 11: '高二', 12: '选必一', 13: '选必二', 14: '选必三' };
    return math[grade] || ('年级' + grade);
  }
  function toneOf(kind, colors) {
    if (kind === 'primary') return [colors.primaryBg, colors.primary];
    if (kind === 'junior') return [colors.juniorBg, colors.junior];
    return [colors.seniorBg, colors.senior];
  }
  function pathNodeElement(n, colors) {
    const topic = D.graph.byId[n.id];
    const grade = topic && typeof topic.grade === 'number' ? topic.grade : 7;
    const kind = stageKind(grade);
    const name = nameOf(n.id);
    const bits = [name];
    if (n.isRoot) bits.push('薄弱根因');
    if (n.isTarget) bits.push('目标');
    bits.push(STATUS_LABEL[n.status] || n.status);
    const tone = toneOf(kind, colors);
    let bg = tone[0];
    let border = tone[1];
    if (n.isTarget) { bg = colors.currentBg; border = colors.currentBorder; }
    if (n.isRoot) { bg = colors.badBg; border = colors.bad; }
    const classes = [kind];
    if (n.isRoot) classes.push('root');
    if (n.isTarget) classes.push('target', 'current');
    return {
      data: { id: n.id, name: name, full: bits.join(' · '), label: clipLabel(name), bg: bg, border: border, color: colors.text },
      classes: classes.join(' ')
    };
  }
  function buildPathElements(lay, colors, folded) {
    const elements = [];
    const bucket = new Map();
    const gradeMembers = new Map();
    lay.nodes.forEach(function (n) {
      if (!folded || n.isRoot || n.isTarget) {
        bucket.set(n.id, n.id);
        elements.push(pathNodeElement(n, colors));
        return;
      }
      const topic = D.graph.byId[n.id];
      const grade = topic && typeof topic.grade === 'number' ? topic.grade : 0;
      if (!gradeMembers.has(grade)) gradeMembers.set(grade, []);
      gradeMembers.get(grade).push(n.id);
    });
    gradeMembers.forEach(function (ids, grade) {
      const id = 'grade-' + grade;
      const kind = stageKind(grade);
      const tone = toneOf(kind, colors);
      const name = gradeWord(grade) + '·' + ids.length + '个';
      elements.push({
        data: {
          id: id, name: name, full: gradeWord(grade) + '的 ' + ids.length + ' 个知识点',
          label: clipLabel(name), bg: tone[0], border: tone[1], color: colors.text
        },
        classes: kind + ' grade'
      });
      ids.forEach(function (topicId) { bucket.set(topicId, id); });
    });
    const seen = new Map();
    lay.edges.forEach(function (e) {
      const a = bucket.get(e.from);
      const b = bucket.get(e.to);
      if (!a || !b || a === b) return;
      const key = a + '>' + b;
      const kind = !e.direct ? 'indirect' : (e.strength === 'soft' ? 'soft' : 'hard');
      const rank = kind === 'hard' ? 3 : kind === 'soft' ? 2 : 1;
      const prev = seen.get(key);
      if (!prev || rank > prev.rank) seen.set(key, { kind: kind, rank: rank });
    });
    let edgeIndex = 0;
    seen.forEach(function (info, key) {
      const parts = key.split('>');
      const color = info.kind === 'hard' ? colors.edge : colors.edgeSoft;
      elements.push({
        data: { id: 'e' + (edgeIndex++), source: parts[0], target: parts[1], color: color },
        classes: info.kind
      });
    });
    return elements;
  }
  function updatePathFold(total, folded) {
    const box = document.getElementById('path-fold');
    if (!box) return;
    if (total <= PATH_FOLD_AT) {
      box.hidden = true;
      box.replaceChildren();
      return;
    }
    box.hidden = false;
    if (folded) {
      box.replaceChildren(
        document.createTextNode('路径较长，已按年级收起中间知识点。根因和目标仍单独画出。'),
        h('button', { type: 'button', id: 'btn-path-expand', text: '展开全部 ' + total + ' 个' })
      );
    } else {
      box.replaceChildren(
        document.createTextNode('已展开全部 ' + total + ' 个知识点。'),
        h('button', { type: 'button', id: 'btn-path-collapse', text: '按年级收起' })
      );
    }
  }
  function pathZoom(factor) {
    if (!pathCy) return;
    const rect = pathCy.container().getBoundingClientRect();
    pathCy.zoom({
      level: Math.max(pathCy.minZoom(), Math.min(pathCy.maxZoom(), pathCy.zoom() * factor)),
      renderedPosition: { x: rect.width / 2, y: rect.height / 2 }
    });
  }
  function pathFit() {
    if (!pathCy) return;
    pathCy.resize();
    const many = pathCy.nodes().length > 48;
    if (many) pathCy.minZoom(0.45);
    pathCy.fit(undefined, 28);
    if (many && pathCy.zoom() < 0.45) {
      pathCy.zoom(0.55);
      pathCy.center();
    }
  }
  function hidePathTip() {
    const tip = document.getElementById('node-tip');
    if (tip) tip.hidden = true;
  }
  function showPathTip(node) {
    const tip = document.getElementById('node-tip');
    const stage = document.querySelector('.path-graph');
    if (!tip || !stage || !pathCy || !node || node.empty()) return;
    const text = node.data('full') || node.data('label') || '';
    if (!text) { tip.hidden = true; return; }
    tip.textContent = text;
    tip.hidden = false;
    const stageRect = stage.getBoundingClientRect();
    const cyRect = pathCy.container().getBoundingClientRect();
    const bb = node.renderedBoundingBox({ includeLabels: true });
    const tipW = tip.offsetWidth;
    const tipH = tip.offsetHeight;
    const cx = cyRect.left - stageRect.left + (bb.x1 + bb.x2) / 2;
    const top = cyRect.top - stageRect.top + bb.y1;
    let left = Math.max(8, Math.min(cx - tipW / 2, Math.max(8, stageRect.width - tipW - 8)));
    let y = top - tipH - 8;
    if (y < 4) y = cyRect.top - stageRect.top + bb.y2 + 8;
    if (y + tipH > stageRect.height - 4) y = Math.max(4, stageRect.height - tipH - 4);
    tip.style.left = left + 'px';
    tip.style.top = y + 'px';
  }
  function ensureDagre() {
    if (!window.cytoscape || !window.dagre || !window.cytoscapeDagre) throw new Error('图形库没有加载');
    if (!ensureDagre.ready) { window.cytoscape.use(window.cytoscapeDagre); ensureDagre.ready = true; }
  }
  function pathGraphStyles(colors, narrow, heavy) {
    const textMax = narrow ? 104 : 126, boxW = narrow ? 118 : 142;
    const FONT = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", sans-serif';
    return [
      { selector: 'node', style: {
        label: 'data(label)', 'text-wrap': 'ellipsis', 'text-max-width': textMax + 'px',
        'text-overflow-wrap': 'anywhere',
        'text-valign': 'center', 'text-halign': 'center',
        'font-size': 13, 'font-family': FONT, color: 'data(color)',
        'background-color': 'data(bg)', 'border-width': 2, 'border-color': 'data(border)',
        shape: 'round-rectangle', width: boxW, height: 34, padding: 0, 'corner-radius': 8
      } },
      { selector: 'node.current', style: { 'border-width': 4, 'z-index': 8 } },
      { selector: 'node.root', style: {
        'background-color': colors.badBg, 'border-color': colors.bad, 'border-width': 4, 'z-index': 11
      } },
      { selector: 'edge', style: {
        width: 1.6, 'line-color': 'data(color)', 'target-arrow-color': 'data(color)',
        'target-arrow-shape': 'triangle', 'curve-style': heavy ? 'straight' : 'bezier', 'arrow-scale': 0.8, 'line-style': 'solid'
      } },
      { selector: 'edge.soft', style: { 'line-style': 'dashed', width: 1.5 } },
      { selector: 'edge.indirect', style: { 'line-style': 'dotted', width: 1.4 } }
    ];
  }
  function syncPathTheme() {
    if (!pathCy || pathCy.destroyed() || !pathStyleContext) return;
    const colors = theme();
    pathCy.batch(function () {
      pathCy.nodes().forEach(function (node) {
        const kind = node.hasClass('primary') ? 'primary' : node.hasClass('junior') ? 'junior' : 'senior';
        const tone = toneOf(kind, colors), root = node.hasClass('root'), target = node.hasClass('current');
        node.data({ bg: root ? colors.badBg : target ? colors.currentBg : tone[0],
          border: root ? colors.bad : target ? colors.currentBorder : tone[1], color: colors.text });
      });
      pathCy.edges().forEach(function (edge) { edge.data('color', edge.hasClass('hard') ? colors.edge : colors.edgeSoft); });
      pathCy.style().fromJson(pathGraphStyles(colors, pathStyleContext.narrow, pathStyleContext.heavy)).update();
    });
  }

  function mountPathGraph(sum) {
    const token = ++pathToken;
    if (pathCy) { pathCy.destroy(); pathCy = null; window.__pathCy = null; }
    const cyEl = document.getElementById('path-cy');
    if (!cyEl || cyEl.closest('[hidden]')) return;
    cyEl.dataset.ready = '0';
    hidePathTip();
    const lay = E.layout(D.graph, session, sum);
    requestAnimationFrame(function () {
      if (token !== pathToken || !document.body.contains(cyEl) || cyEl.closest('[hidden]')) return;
      try {
        ensureDagre();
        const colors = theme();
        const narrow = labelLimit() <= 8;
        const total = lay.nodes.length;
        const folded = total > PATH_FOLD_AT && !pathExpanded;
        const heavy = !folded && total > 48;
        updatePathFold(total, folded);
        cyEl.dataset.mode = folded ? 'grade' : 'full';
        cyEl.dataset.total = String(total);
        const elements = buildPathElements(lay, colors, folded);
        pathCy = window.cytoscape({
          container: cyEl,
          elements: elements,
          minZoom: heavy ? 0.45 : 0.2,
          maxZoom: 2.8,
          wheelSensitivity: 0.28,
          boxSelectionEnabled: false,
          autoungrabify: true,
          userPanningEnabled: true,
          userZoomingEnabled: true,
          style: pathGraphStyles(colors, narrow, heavy)
        });
        pathStyleContext = { narrow: narrow, heavy: heavy };
        window.__pathCy = pathCy;
        pathCy.on('mouseover', 'node', function (event) { showPathTip(event.target); });
        pathCy.on('mouseout', 'node', function () { if (!pathTipLock) hidePathTip(); });
        pathCy.on('tap', 'node', function (event) { pathTipLock = true; showPathTip(event.target); });
        pathCy.on('tap', function (event) {
          if (event.target === pathCy) { pathTipLock = false; hidePathTip(); }
        });
        const layout = pathCy.layout({
          name: 'dagre', rankDir: 'TB',
          rankSep: heavy ? 46 : 64,
          nodeSep: heavy ? 16 : 22,
          edgeSep: heavy ? 8 : 10,
          ranker: heavy ? 'longest-path' : 'network-simplex',
          padding: 16, animate: false, fit: true, nodeDimensionsIncludeLabels: false, spacingFactor: heavy ? 1.02 : 1.05
        });
        layout.one('layoutstop', function () {
          if (token !== pathToken || !pathCy) return;
          requestAnimationFrame(function () {
            if (token !== pathToken || !pathCy) return;
            pathCy.resize();
            pathCy.fit(undefined, heavy ? 20 : 24);
            if (heavy && pathCy.zoom() < 0.7) {
              pathCy.zoom(0.8);
              const focusNode = lay.nodes.find(function (n) { return n.isRoot; }) || lay.nodes.find(function (n) { return n.isTarget; }) || lay.nodes[0];
              const focus = focusNode ? pathCy.getElementById(focusNode.id) : null;
              if (focus && !focus.empty()) pathCy.center(focus);
            }
            cyEl.dataset.ready = '1';
          });
        });
        layout.run();
      } catch (error) {
        cyEl.dataset.ready = 'err';
        cyEl.append(h('p', { class: 'muted', text: '图没有画出来：' + (error && error.message ? error.message : error) }));
      }
    });
  }

  /* ------------------------------------------------------------ 导出 / 打印 */
  function exportJson() {
    const sum = E.summarize(D.graph, session);
    const stdIds = new Set();
    const brief = function (id) { return { id: id, name: nameOf(id) }; };
    sum.path.concat(session.scope ? [] : session.targets.map(function (id) { return { id: id }; })).forEach(function (p) {
      (D.graph.byId[p.id].standards || []).forEach(function (sd) { stdIds.add(sd.id); });
    });
    const chapters = session.scope ? E.chapterSummary(D.graph, session) : null;
    const out = {
      tool: 'cn-math-taxonomy/diagnose', version: 2, mode: session.mode || 'target', generatedAt: new Date().toISOString(),
      order: session.orderKind || undefined, volume: session.volume || undefined,
      level: sessionMeta.level === 'pro' ? 'pro' : undefined,
      note: '自动判题是近似的，以参考答案为准。',
      label: sessionMeta.label,
      targets: session.targets.map(brief),
      limit: session.limit, seed: session.seed, asked: sum.asked, finished: sum.finished, limitReached: sum.limitReached,
      answers: session.answers.map(function (a, i) {
        const q = E.questionById(D.graph, a.qid) || {};
        const shown = window.StemCompat ? window.StemCompat.displayPrompt(a, q) : q.prompt;
        if (shown == null) {
          return {
            order: i + 1, topicId: a.id, name: nameOf(a.id), questionId: a.qid,
            prompt: a.prompt || null, userAnswer: null, result: null, excluded: true,
            note: '题号已改写，旧作答不计入现行题干'
          };
        }
        return {
          order: i + 1, topicId: a.id, name: nameOf(a.id), questionId: a.qid, difficulty: q.difficulty, type: q.type,
          prompt: shown, userAnswer: a.text == null ? null : a.text, result: a.result,
          referenceAnswer: q.answer, explanation: q.explanation || ''
        };
      }),
      excludedAnswers: (sessionMeta.excluded || []).map(function (a) {
        return { topicId: a.id, questionId: a.qid, prompt: a.prompt || null, result: null, excluded: true, note: '不计入语气，需重测' };
      }),
      chapters: chapters ? chapters.map(function (c) {
        return {
          label: c.label, total: c.total, mastered: c.mastered, shaky: c.shaky, weak: c.weak, untested: c.untested,
          weakTopics: c.weakIds.map(brief), shakyTopics: c.shakyIds.map(brief), untestedTopics: c.untestedIds.map(brief)
        };
      }) : undefined,
      weakRoots: sum.roots.map(function (r) {
        return Object.assign(brief(r.id), {
          pendingPrereqs: r.pendingPrereqs, outOfScopePrereqs: r.outOfScopePrereqs, externalPrereqs: r.externalPrereqs,
          masteryCriteria: D.graph.byId[r.id].mastery_criteria || [],
          standards: (D.graph.byId[r.id].standards || []).map(function (sd) { return sd.id; })
        });
      }),
      path: sum.path.map(function (p, i) { return Object.assign({ order: i + 1 }, brief(p.id), { status: p.status, isRoot: p.isRoot, isTarget: p.isTarget }); }),
      weak: sum.weak.map(brief),
      shaky: sum.shaky.map(brief),
      mastered: sum.mastered.map(function (id) { return Object.assign(brief(id), { source: session.status[id].src }); }),
      untested: sum.untested.map(function (id) { return Object.assign(brief(id), { external: !!D.graph.byId[id].external }); }),
      standards: Array.from(stdIds).sort().map(function (k) { return { id: k, text: D.stdById[k] ? D.stdById[k].text : '' }; })
    };
    const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: 'diagnosis-' + new Date().toISOString().slice(0, 10) + '.json' });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  function preparePrint() {
    document.querySelectorAll('.result-panel[hidden]').forEach(function (panel) {
      panel.hidden = false; panel.dataset.printHidden = '1';
    });
    document.querySelectorAll('details:not([open])').forEach(function (d) { d.setAttribute('open', ''); d.dataset.autoOpen = '1'; });
    const graph = document.getElementById('path-cy');
    if (session && graph && !pathCy && graph.dataset.ready !== '0') mountPathGraph(E.summarize(D.graph, session));
    if (pathCy) { pathCy.resize(); pathCy.fit(undefined, 20); }
  }
  function printPage() {
    preparePrint();
    let frames = 0;
    const ready = function () {
      const graph = document.getElementById('path-cy');
      if (graph && graph.dataset.ready === '0' && frames++ < 30) return requestAnimationFrame(ready);
      window.print();
    };
    requestAnimationFrame(ready);
  }
  window.addEventListener('beforeprint', function () {
    preparePrint();
  });
  window.addEventListener('afterprint', function () {
    document.querySelectorAll('details[data-auto-open]').forEach(function (d) { d.removeAttribute('open'); delete d.dataset.autoOpen; });
    document.querySelectorAll('.result-panel[data-print-hidden]').forEach(function (panel) {
      panel.hidden = true; delete panel.dataset.printHidden;
    });
  });

  /* ------------------------------------------------------------ 启动 */
  function resolveTargets(params) {
    const c = params.get('chapter');
    if (params.has('chapter')) {
      const hit = [];
      VOLUMES.forEach(function (vv) {
        ((D.tree[vv[0]] || {}).chapters || []).forEach(function (ch) { if (c && ch.key === c.trim()) hit.push(ch); });
      });
      if (!hit.length || !hit[0].topics.length) throw new Error('未找到可挑战的单元，请重新选择教材和单元。');
      const selectedVolume = (params.get('volume') || '').trim();
      if (selectedVolume && selectedVolume !== hit[0].volume) throw new Error('所选单元与教材不一致，请重新选择。');
      bookSel = hit[0].volume; chapterSel = hit[0].key; challengeScope = 'chapter';
      return { ids: hit[0].topics.map(function (x) { return x.t.id; }), label: hit[0].volume + ' ' + hit[0].label + '（单元挑战）',
        mode: 'textbook', volume: hit[0].volume };
    }
    const t = params.get('target');
    if (t) {
      const raw = t.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
      const ids = E.resolveTargets(raw, D.aliases);
      const bad = ids.filter(function (id) { return !D.graph.byId[id] || D.graph.byId[id].external; });
      if (bad.length) throw new Error('URL 参数 target 里有无效知识点：' + bad.join(', '));
      const aliased = raw.filter(function (id) { return D.aliases[id]; });
      let label = ids.map(nameOf).join('、');
      if (aliased.length) {
        label = aliased.map(function (id) { return (D.aliases[id].name || id); }).join('、') + '（旧编号已对应到小学知识点）';
        if (ids.length <= 6) label += '：' + ids.map(nameOf).join('、');
      }
      return { ids: ids, label: label, mode: params.get('order') === 'book' ? 'textbook' : undefined };
    }
    const grade = (params.get('grade') || '').trim();
    const volume = (params.get('volume') || '').trim();
    if (grade || volume) {
      let scope = volume || grade;
      const seniorUrl = {
        '高一': '高一', '高一必修': '高一', '高二': '高二', '高二必修': '高二',
        '选必一': '选必一', '选择性必修第一册': '选必一',
        '选必二': '选必二', '选择性必修第二册': '选必二',
        '选必三': '选必三', '选择性必修第三册': '选必三',
        '选必四': '选必四', '选择性必修第四册': '选必四',
        '必修一': '必修一', '必修第一册': '必修一',
        '必修二': '必修二', '必修第二册': '必修二',
        '必修三': '必修三', '必修第三册': '必修三'
      };
      if (seniorUrl[grade]) {
        if (volume && volume !== '必修' && volume !== '整册' && volume !== '必修整册') {
          throw new Error(subject === 'english'
            ? '高中英语不拆上下册：' + grade + ' / ' + volume + '（用 grade=必修一 或 grade=选必一）'
            : subject === 'physics'
            ? '高中物理不拆上下册：' + grade + ' / ' + volume + '（用 grade=必修一 或 grade=选必一）'
            : subject === 'chemistry'
            ? '高中化学不拆上下册：' + grade + ' / ' + volume + '（用 grade=必修一、grade=必修二、grade=选必一、grade=选必二 或 grade=选必三）'
            : '高中不拆上下册：' + grade + ' / ' + volume + '（用 grade=高一、grade=高二 或 grade=选必二）');
        }
        scope = seniorUrl[grade];
      } else if (grade && volume) {
        const gch = /^[一二三四五六七八九]$/.test(grade) ? grade : grade.charAt(0);
        scope = (volume === '全' || volume === '全一册') ? gch + '全' : (/^[上下]$/.test(volume) ? gch + volume : volume);
        if (scope.charAt(0) !== gch) throw new Error('URL 参数 grade 与 volume 不一致：' + grade + ' / ' + volume);
      }
      if (/^[一二三四五六七八九]$/.test(scope)) scope += '年级';
      const g = E.gradeTargets(D.graph, scope, subject);
      if (!g) throw new Error('URL 参数 grade / volume 无法识别：' + (volume || grade) + '（写法如 volume=八上、volume=必修一）');
      if (volume || params.get('order') === 'book') {
        if (g.volumes.length !== 1) throw new Error('请选一册教材，如 volume=八上、volume=八下，不合并上下册。');
        return { ids: g.ids, label: g.label + '（教材顺序）', mode: 'textbook', volume: g.volumes[0] };
      }
      return { ids: g.ids, label: g.label + '（整体筛查）', mode: 'screen' };
    }
    return null;
  }

  function consumeRetry(params) {
    const retry = params.get('retry') === '1';
    if (params.has('retry')) {
      params.delete('retry');
      const query = params.toString();
      history.replaceState(null, '', location.pathname + (query ? '?' + query : '') + (location.hash || ''));
    }
    return retry;
  }

  function showProError(message) {
    const stored = lsGet(sessionKey());
    const resume = new URLSearchParams(location.search).get('resume') === '1';
    const back = safeReturnTo(returnToParam) || (resume && stored && stored.level === 'pro' && safeReturnTo(stored.returnTo)) || returnPath();
    show(h('div', { class: 'card', id: 'pro-challenge-error' },
      h('h2', { text: '专家挑战' }),
      h('p', { text: message }),
      h('a', { class: 'btn btn-primary', href: back, onclick: selectSessionOwner }, '返回知识图谱')));
  }

  async function init() {
    subject = detectSubject();
    applySubjectChrome();
    const params = new URLSearchParams(location.search);
    const savedAtEntry = lsGet(sessionKey());
    sessionLevel = params.get('level') === 'pro' || (params.get('resume') === '1' && !params.has('level') && savedAtEntry && savedAtEntry.level === 'pro') ? 'pro' : 'normal';
    returnToParam = params.has('returnTo') ? safeReturnTo(params.get('returnTo')) : null;
    if (params.has('level') && params.get('level') !== 'pro' && params.get('level') !== 'normal') {
      showProError('无法识别这份挑战，请从知识图谱重新进入。');
      return;
    }
    if (sessionLevel === 'pro') document.title = '专家挑战 · ' + (subject === 'science' ? '小学科学' : '初高中物理');
    try { await loadData(); } catch (e) {
      if (sessionLevel === 'pro') { showProError(String(e.message || e)); return; }
      clearRoot();
      root.append(h('div', { class: 'card' }, h('h2', { class: 'err', text: '数据加载失败' }),
        h('p', null, String(e.message || e)),
        h('p', null, '请在项目根目录运行 ', h('code', { text: 'python3 -m http.server 8000' }), '，再访问 http://localhost:8000/diagnose/ （不能直接用 file:// 打开）。')));
      return;
    }
    if (!D.practice && !params.get('demo')) {
      if (!window.CnmRetakes || !window.CnmProgress) {
        showProError('检测组件尚未加载，请刷新页面后再试。');
        return;
      }
      D.forms = { base: D.graph.bank, rows: null };
    }
    openSession(params, consumeRetry(params));
  }

  function openSession(params, retryCompleted) {
    // 匹配本轮档案与目标后才加载，切换新教材不受上一轮题库可用性的影响。
    function needsRows(saved) {
      return D.forms && !D.forms.rows && saved && Array.isArray(saved.alternate) && saved.alternate.length;
    }
    if (params.has('confirm')) confirmParam = E.clampConfirm(params.get('confirm'));
    let resolved = null;
    try { resolved = resolveTargets(params); } catch (e) {
      if (sessionLevel === 'pro') showProError(e.message); else renderStart(e.message);
      return;
    }
    if (sessionLevel === 'pro' && params.has('demo')) {
      showProError('专家挑战需要真实作答，请从已通过的知识点进入。');
      return;
    }
    if (params.get('seed')) seedParam = params.get('seed');
    const paramLimit = parseInt(params.get('limit'), 10);
    const limit = paramLimit > 0 ? paramLimit : undefined;
    if (resolved && params.get('demo')) {
      demo = { oracle: makeOracle(resolved.ids, resolved.mode) };
      session = E.createSession(D.graph, resolved.ids, {
        mode: resolved.mode, volume: resolved.volume,
        limit: limit || (resolved.mode === 'screen' || resolved.mode === 'textbook' ? getSettings().screenLimit : getSettings().limit),
        confirm: getSettings().confirm, seed: seedParam == null ? 'demo' : seedParam
      });
      sessionMeta = { label: resolved.label, returnTo: returnToParam || '' };
      sessionMeta.returnTo = returnPath();
      const step = parseInt(params.get('step'), 10);
      runDemo(step >= 0 ? step : Infinity);
      render();
      return;
    }
    if (resolved) {
      const saved = lsGet(sessionKey());
      const cur = CC.current();
      const same = saved && JSON.stringify(saved.targets) === JSON.stringify(Array.from(new Set(resolved.ids))) &&
        (saved.mode || 'target') === (resolved.mode || 'target') && (seedParam == null || saved.seed === seedParam) &&
        (saved.level === 'pro' ? 'pro' : 'normal') === sessionLevel &&
        saved.progressChildId === (cur ? cur.id : null);
      if (same && needsRows(saved)) {
        loadAlternate(() => openSession(params, retryCompleted));
        return;
      }
      if (same && restoreSession(saved)) {
        const missed = session.targets.some(id => session.practiceOnly.includes(id) ||
          (session.status[id] && session.status[id].s !== 'mastered'));
        if (!retryCompleted || (!missed && E.nextItem(D.graph, session))) { render(); return; }
      }
      startSession(resolved.ids, resolved.label, limit, resolved.mode, resolved.volume);
      return;
    }
    if (params.get('resume') === '1') {
      if (needsRows(lsGet(sessionKey()))) {
        loadAlternate(() => openSession(params, retryCompleted));
        return;
      }
      const restored = resumeStoredSession();
      if (restored === 'restored') render();
      else {
        const message = restored === 'missing' ? '当前没有可继续的检测，请选择教材开始挑战。'
          : '这份检测进度暂时无法恢复，请到本地个人中心查看。原进度仍保留。';
        if (sessionLevel === 'pro') showProError(message); else renderStart(message);
      }
      return;
    }
    if (sessionLevel === 'pro') { showProError('请从已通过普通检测的知识点进入专家挑战。'); return; }
    renderStart();
  }

  document.addEventListener('click', function (event) {
    const origin = event.target && event.target.closest ? event.target : (event.target && event.target.parentElement);
    if (!origin || !origin.closest) return;
    if (!origin.closest('#btn-path-expand') && !origin.closest('#btn-path-collapse')) return;
    pathExpanded = !!origin.closest('#btn-path-expand');
    if (session && D) mountPathGraph(E.summarize(D.graph, session));
  });

  watchGraphReturn();
  window.addEventListener('cnm:theme', syncPathTheme);
  if (window.matchMedia) {
    const settingsViewport = window.matchMedia(SETTINGS_DESKTOP_QUERY);
    const syncSettingsViewport = function () {
      settingsOpen = settingsViewport.matches;
      challengePreviewOpen = settingsViewport.matches;
      [['testing-settings', settingsOpen], ['challenge-preview', challengePreviewOpen]].forEach(function (item) {
        const details = document.getElementById(item[0]);
        if (!details) return;
        if (!item[1] && details.contains(document.activeElement) && document.activeElement !== details.querySelector('summary')) {
          details.querySelector('summary').focus({ preventScroll: true });
        }
        details.open = item[1];
      });
    };
    if (settingsViewport.addEventListener) settingsViewport.addEventListener('change', syncSettingsViewport);
    else if (settingsViewport.addListener) settingsViewport.addListener(syncSettingsViewport);
    const scheme = window.matchMedia('(prefers-color-scheme: dark)');
    const relayout = function () {
      if (!session || !document.getElementById('path-cy')) return;
      mountPathGraph(E.summarize(D.graph, session));
    };
    if (scheme.addEventListener) scheme.addEventListener('change', function () { if (!window.CnmTheme) syncPathTheme(); });
    const narrow = window.matchMedia('(max-width: 700px)');
    if (narrow.addEventListener) narrow.addEventListener('change', relayout);
  }

  init();
})();
