/* 相邻轮次按知识点轮换原题与平行题。同一轮始终使用同一套，保留题量和错后确认规则。 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CnmRetakes = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';

  // 每行：知识点 | 共用问题 | 四组情境与结论 | 解析。原始题库与专家分片不变。
  function parse(text, subject) {
    const pattern = subject === 'physics' ? /^cnp_h?\d{3}$/ : /^cns_p\d{3}$/;
    const rows = new Map();
    text.trim().split(/\r?\n/).forEach(function (line) {
      const parts = line.split('|').map(s => s.trim());
      const [id, stem] = parts;
      const cases = [parts[2], parts[4], parts[6], parts[8]];
      const results = [parts[3], parts[5], parts[7], parts[9]];
      if (!pattern.test(id) || rows.has(id) || parts.length !== 11 || !parts.every(Boolean) ||
          new Set(cases).size !== 4 || new Set(results).size !== 4) throw new Error('平行题格式错误 ' + id);
      rows.set(id, { stem, cases, results, reason: parts[10] });
    });
    return rows;
  }

  // 最新题号覆盖旧记录；新版本安装前只有直接检测记录的点，上次用的是原题。
  function plan(scope, pro, statuses, seen) {
    const previous = new Map();
    for (const qid of seen) {
      const match = /^(cn[ps]_[hp]?\d{3})_q(\d+)$/.exec(qid);
      if (!match || (Number(match[2]) >= 101) !== pro) continue;
      previous.set(match[1], Number(match[2]) >= (pro ? 111 : 11));
    }
    return scope.filter(id => previous.has(id) ? !previous.get(id) : statuses[id] && !statuses[id].alternate);
  }

  // 选项位置由本轮种子固定，刷新、撤销、错题本和回放都能对上同一个答案。
  function shuffle(values, key) {
    let n = 0;
    for (let i = 0; i < key.length; i++) n = (Math.imul(31, n) + key.charCodeAt(i)) >>> 0;
    const out = values.slice();
    for (let i = out.length - 1; i > 0; i--) {
      n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
      const j = Math.floor((n / 4294967296) * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  function make(row, topicId, original, i, pro, seed) {
    const { stem, cases, results, reason } = row;
    const id = topicId + '_q' + ((pro ? 111 : 11) + i);
    let prompt = stem + '\n' + cases[i];
    let options = results, right = results[i];
    let explanation = cases[i] + ' → ' + right + '。' + reason;
    if (pro) {
      // 两个独立判断，每一列都有两个可能值，只判断第一项无法排除干扰项。
      const j = (i + 1) % 4, k = (i + 2) % 4, l = (i + 3) % 4;
      prompt = stem + '\n① ' + cases[i] + '\n② ' + cases[j] + '\n按①、②的顺序选择。';
      options = [i, k].flatMap(a => [j, l].map(b => results[a] + '；' + results[b]));
      right = options[0];
      explanation = '① ' + cases[i] + ' → ' + results[i] + '。② ' + cases[j] + ' → ' + results[j] + '。' + reason;
    }
    const choices = shuffle(options, seed + '|' + id).map((text, n) => ({key:'ABCD'[n], text}));
    const question = {id, topicId, prompt, type:'choice', difficulty:original.difficulty, choices,
      answer:choices.find(c => c.text === right).key, explanation};
    if (pro) { question.level = 'pro'; question.origin = 'original'; }
    return question;
  }

  function bank(base, rows, alternate, pro, seed) {
    if (!alternate.length) return base;
    const next = Object.assign(Object.create(null), base);
    for (const id of alternate) {
      if (!base[id] || !rows || !rows.has(id) || ![3,4].includes(base[id].length)) throw new Error('缺少平行题 ' + id);
      next[id] = base[id].map((original, i) => make(rows.get(id), id, original, i, pro, seed));
    }
    return next;
  }
  return { parse, plan, bank };
});
