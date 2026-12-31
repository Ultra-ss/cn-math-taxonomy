/* 图谱破封。静止时同一尺寸与配色复用透明贴图；只有本次获星才临时创建一张动画画布。 */
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CnmGraphReward = api;
})(typeof window === 'undefined' ? globalThis : window, function (win) {
  'use strict';
  const KEY = 'cnmGraphReward.v1';
  const textures = new Map();
  const TAU = 2 * Math.PI;
  const clamp = n => Math.max(0, Math.min(1, n));
  const step = (x, a, b) => clamp((x - a) / (b - a));
  const ease = t => 1 - (1 - t) ** 3;
  const mix = (a, b, t) => a + (b - a) * t;

  // 成就与最近检测结果分开：已经获得过基础星星的知识点，重测失败只标叉。
  function sealed(status, firstPass) {
    return !firstPass && (!status || status.status !== 'mastered');
  }

  // 临时消息只决定演出，绝不修改进度。过期、错档、跨学科或已撤回的成绩不播放。
  function take(storage, context, now) {
    let event;
    try {
      const raw = storage.getItem(KEY);
      if (!raw) return null;
      storage.removeItem(KEY);
      event = JSON.parse(raw);
    } catch (_) { return null; }
    if (!event || event.subject !== context.subject || event.childId !== context.childId ||
        !['normal', 'pro'].includes(event.level) || !Array.isArray(event.ids) ||
        !Number.isFinite(event.at) || now - event.at > 120000 || now < event.at - 5000) return null;
    const pro = event.level === 'pro';
    const earned = context.achievements.earned[event.level];
    const ids = Array.from(new Set(event.ids)).filter(id => {
      if (typeof id !== 'string' || !context.byId.has(id) || !earned[id]) return false;
      const latest = context.progressOf(id);
      return latest && latest.status === 'mastered' && (!pro || latest.expert);
    });
    if (!ids.length) return null;
    const total = context.achievements.total;
    const moons = event.total === total && ids.length === event.ids.length && Number.isSafeInteger(event.moons)
      ? Math.max(0, Math.min(Math.floor(total / 3) - Math.floor((total - ids.length) / 3), event.moons)) : 0;
    return { ids, pro, moons };
  }

  // 只在整章的所有直接检测均达标时点亮星座。搜索、教材筛选和局部图不改变分母。
  function completedChapters(reward, topics, keyOf, progressOf) {
    if (reward.pro) return [];
    const added = new Set(reward.ids), chapters = new Map();
    topics.forEach(topic => {
      if (topic.external) return;
      const key = keyOf(topic);
      if (!chapters.has(key)) chapters.set(key, []);
      chapters.get(key).push(topic.id);
    });
    return Array.from(chapters.values()).filter(ids => ids.some(id => added.has(id)) &&
      ids.every(id => { const row = progressOf(id); return row && row.status === 'mastered'; }));
  }

  function path(c, pts, fill, stroke, width) {
    c.beginPath();
    for (let i = 0; i < pts.length; i += 2) {
      if (!i) c.moveTo(pts[i], pts[i + 1]);
      else c.lineTo(pts[i], pts[i + 1]);
    }
    if (fill) { c.closePath(); c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = width; c.stroke(); }
  }
  function disc(c, x, y, radius, color) {
    c.beginPath(); c.arc(x, y, radius, 0, TAU); c.fillStyle = color; c.fill();
  }
  function sparkle(c, x, y, r, color) {
    if (r <= 0) return;
    c.beginPath(); c.moveTo(x, y - r);
    for (let i = 1; i <= 4; i++) {
      const a = i * Math.PI / 2;
      c.quadraticCurveTo(x + r * .19 * Math.sin(a - .78), y - r * .19 * Math.cos(a - .78),
        x + r * .78 * Math.sin(a), y - r * Math.cos(a));
    }
    c.fillStyle = color; c.fill();
  }
  function star(c, x, y, r, a) {
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const radius = i % 2 ? r * .51 : r;
      pts.push(x + radius * Math.sin(a + i * TAU / 10), y - radius * Math.cos(a + i * TAU / 10));
    }
    path(c, pts, '#ffe17b', '#ac701c', Math.max(.65, r * .085));
    sparkle(c, x - r * .2, y - r * .28, r * .38, '#fffce4');
  }
  function glow(c, x, y, r, color) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color); g.addColorStop(1, color + '00');
    disc(c, x, y, r, g);
  }

  const day = ['#ffffff', '#e6e8ff', '#bbc2ed', '#989dd0', '#7276a9', '#656798'];
  const night = ['#f4f7ff', '#d9dafe', '#abb5f7', '#848bd1', '#6264a7', '#434677'];
  function facet(c, points, pal) {
    let x = 0, y = 0;
    for (let i = 0; i < points.length; i += 2) { x += points[i]; y += points[i + 1]; }
    x /= points.length / 2; y /= points.length / 2;
    path(c, points, pal[2], pal[5], 1.45);
    for (let i = 0; i < points.length; i += 2) {
      const k = (i + 2) % points.length;
      const a = points[i], b = points[i + 1], d = points[k], e = points[k + 1];
      const shade = (b + e) / 2 < y - 1 ? 0 : (b + e) / 2 > y + 1 ? 4 : i % 4 ? 1 : 3;
      path(c, [a, b, d, e, mix(d, x, .45), mix(e, y, .45), mix(a, x, .45), mix(b, y, .45)], pal[shade]);
    }
  }
  // 以边缘为原点，刻面向外生长，给两行长标题和右上角检测标记留出空间。
  const corner = [
    [-17, -2, -9, -5, -2, -3, 0, 1, -6, 4, -12, 2],
    [0, 1, 4, 5, 3, 12, -1, 15, -3, 8, -6, 4]
  ];
  function crystal(c, w, h, dark, current, time) {
    const colors = dark ? night : day;
    const power = step(time, -.24, 0) * (1 - step(time, 0, .075));
    for (const dir of [-1, 1]) {
      c.save(); c.scale(dir, 1);
      for (let i = 0; i < 4; i++) {
        const upper = i < 2, side = upper ? -1 : 1;
        const v = step(time, i * .011, .45 + i * .035);
        if (v >= 1) continue;
        c.save();
        c.globalAlpha *= 1 - step(v, .42, 1);
        c.translate(w / 2 - 1 + (23 + 7 * i) * v, side * (h / 2 - 1) + (side * (35 + 11 * (i % 2)) - 29) * v + 42 * v * v);
        c.rotate((i % 2 ? 2 : -2.8) * v);
        const scale = (1 - .57 * v) * (current ? .98 : .74);
        c.scale(scale * (.38 + .62 * Math.abs(Math.cos(v * 3))), -side * scale);
        facet(c, corner[i % 2], colors);
        if (i % 2 && current) sparkle(c, 0, 6, 2.35, '#ffffff');
        if (power > 0) path(c, [-6, 4, 0, 1, 3, 6], null, '#fbfffd', power * 1.7);
        c.restore();
      }
      const f = step(time, 0, .54);
      if (f < 1) {
        c.save();
        c.globalAlpha *= 1 - step(f, .5, 1);
        c.translate(f * (dir > 0 ? 40 : 34), h / 2 + (current ? 4.5 : 4) + (dir * 10 - 11) * f + 61 * f * f);
        c.rotate(f * 2.2);
        const scale = (current ? .73 : .54) * (1 - .44 * f);
        c.scale(scale, scale);
        facet(c, [0,-12, 9,-8, 12,0, 8,8, 0,13, 0,4, dir*2,2, -dir,-3, 0,-5], colors);
        path(c, [0,-8, 6,-5, 7,2, 0,9, 0,4, dir*2,2, -dir,-3, 0,-5], dark ? '#7368ba' : '#7975c1');
        path(c, [0,-6, 1.5,-1.6, 5,0, 1.3,1.6, 0,6], '#fff1b9');
        if (power > 0) { c.globalAlpha *= power; glow(c, 0, 0, 20, '#d9fff5'); path(c,[0,-12,-dir,-3,dir*2,2,0,4,0,13],null,'#fff',1.6); }
        c.restore();
      }
      c.restore();
    }
  }

  function texture(width, height, dark, current) {
    const key = [width, height, dark, current].join('|');
    if (textures.has(key)) return textures.get(key);
    const el = win.document.createElement('canvas');
    el.width = Math.ceil(width + 32) * 3; el.height = Math.ceil(height + 32) * 3;
    const c = el.getContext('2d');
    c.translate(el.width / 2, el.height / 2); c.scale(3, 3); c.lineJoin = 'round';
    crystal(c, width, height, dark, current, -1);
    const image = { url: el.toDataURL(), w: el.width / 3, h: el.height / 3 };
    textures.set(key, image);
    return image;
  }
  function styles(width, dark, failedBadge) {
    const rules = [];
    for (const current of [false, true]) {
      const img = texture(current ? width * 1.05 : width, current ? 42 : 40, dark, current);
      for (const failed of [false, true]) {
        const pair = (a, b) => failed ? [a, b] : [a];
        rules.push({
          selector: 'node.is-sealed' + (current ? '.current' : '') + (failed ? '.test-failed' : ''),
          style: {
            'background-image': pair(img.url, failedBadge),
            'background-width': pair(img.w, 22), 'background-height': pair(img.h, 22),
            'background-position-x': pair('50%', '100%'), 'background-position-y': pair('50%', '0%'),
            'background-offset-x': pair(0, 7), 'background-offset-y': pair(0, -7),
            'background-fit': pair('none', 'none'), 'background-clip': pair('none', 'none'),
            'background-image-containment': pair('over', 'over'), 'bounds-expansion': 16
          }
        });
      }
    }
    rules.push({ selector: 'node.reward-opening', style: { 'background-image': 'none', 'border-color': 'data(border)' } });
    return rules;
  }

  function burst(c, point, t, dark, pro) {
    const { w, h, z, x, y } = point;
    c.save(); c.translate(x, y); c.scale(z, z);
    const gold = '#ffda71', mint = dark ? '#9dffe9' : '#4bc8b7', color = pro ? gold : mint;
    const shock = step(t, 0, .45);
    if (shock > 0 && shock < 1) {
      c.save(); c.globalAlpha = (1 - shock) ** 2 * .86;
      const offset = ease(shock) * 24 + 2;
      c.beginPath();
      if (c.roundRect) c.roundRect(-w / 2 - offset, -h / 2 - offset, w + offset * 2, h + offset * 2, offset + 11);
      else c.ellipse(0, 0, w / 2 + offset, h / 2 + offset, 0, 0, TAU);
      c.lineWidth = 2; c.strokeStyle = color; c.stroke();
      c.restore();
    }
    if (!pro) crystal(c, w, h, dark, point.current, t);
    else {
      if (t < 0) {
        const bx = w / 2 - 4, by = -h / 2 + 4;
        disc(c, bx, by, 10.3, dark ? '#b1c5ae' : '#287661');
        path(c, [bx-5,by,bx-2,by+3,bx+5,by-4], null, dark ? '#25372c' : '#fff', 2.4);
      }
      const u = step(t, -.28, .38);
      if (u > 0 && u < 1) {
        // 金色轨迹绕过文字，在右上角收束。
        c.save(); c.globalAlpha = Math.sin(u * Math.PI);
        const a = u * TAU - .64, px = w * .6, py = h * .97;
        for (let i = 0; i < 15; i++) {
          const q = a - i * .056;
          path(c, [px*Math.cos(q),py*Math.sin(q), px*Math.cos(q-.056), py*Math.sin(q-.056)], null, gold, 2.6-i*.15);
        }
        glow(c, px*Math.cos(a), py*Math.sin(a), 19, gold);
        sparkle(c, px*Math.cos(a), py*Math.sin(a), 7, '#fffbe6');
        c.restore();
      }
    }
    if (t > 0 && t < .85) {
      for (let i = 0; i < 18; i++) {
        const v = step(t, (i % 3) * .05, .48 + (i % 7) * .057);
        const px = (i % 2 ? 1 : -1) * (w / 2 - 7 + (19 + (i * 17) % 47) * v);
        const py = (i % 4 < 2 ? -1 : 1) * h / 2 + ((i * 31) % 97 - 88) * v + 47 * v * v;
        const r = Math.sin(v * Math.PI) * (i % 3 ? 4 : 7);
        if (r <= 0) continue;
        if (pro && i % 4 === 0) star(c, px, py, r, v);
        else sparkle(c, px, py, r, i % 3 === 0 ? (dark ? '#fffce4' : '#a18bf4') : color);
      }
      const q = step(t, 0, .51), px = w / 2 - 4, py = 4 - h / 2;
      if (q < 1) {
        c.save(); c.globalAlpha *= 1 - q;
        glow(c, px, py, 30, color);
        if (pro) star(c, px, py - 18 * Math.sin(q * Math.PI), 11 + 9 * Math.sin(q * Math.PI), q * 1.2);
        else sparkle(c, px, py, 17 * (1 - q), '#fffde7');
        c.restore();
      }
    }
    c.restore();
  }

  function moon(c, x, y, r) {
    c.save(); c.translate(x, y); c.rotate(-.34); c.beginPath();
    c.arc(0, 0, r, -.27, 4.25);
    c.bezierCurveTo(-r*.62, r*.06, r*.41, r*.39, Math.cos(-.27)*r, Math.sin(-.27)*r);
    c.fillStyle = '#ffdf86'; c.fill(); c.lineWidth = 1; c.strokeStyle = '#ba8535'; c.stroke();
    sparkle(c, r*.41, -r*.67, r*.34, '#ffd461'); c.restore();
  }
  function fly(c, from, dest, t, reward) {
    if (t <= 0 || t >= 1.47) return;
    const u = step(t, 0, .58);
    const at = v => ({
      x: mix(from.x, dest.x, v) - Math.sin(v * Math.PI) * Math.min(80, Math.abs(from.x - dest.x) * .25),
      y: mix(from.y, dest.y, 1 - (1-v)**2)
    });
    c.save();
    c.globalAlpha = step(t, 0, .09) * (1 - step(t, 1.12, 1.46));
    if (u < 1) {
      for (let j = 1; j <= 9; j++) {
        const q = at(Math.max(0, u - j * .017));
        sparkle(c, q.x, q.y, (10 - j) * .57, '#f6c960');
      }
    }
    const pos = at(u);
    const join = step(t, .52, .94);
    if (reward.moons && join > 0) {
      const radius = (1 - join) * 32;
      for (let i = 0; i < 3 && join < 1; i++) {
        const angle = i * TAU / 3 + join * 3.8;
        star(c, pos.x + radius * Math.sin(angle), pos.y + radius * Math.cos(angle), 10 - join*4, angle);
      }
      const grow = ease(step(join, .65, 1));
      if (grow > 0) {
        glow(c, pos.x, pos.y, 32, '#ffc860'); moon(c, pos.x, pos.y, 14 * grow);
        if (reward.moons > 1) amount(c, pos, reward.moons);
      }
    } else {
      glow(c, pos.x, pos.y, 22, '#ffda6d'); star(c, pos.x, pos.y, 12, u * 1.25);
      amount(c, pos, reward.ids.length);
    }
    c.restore();
  }
  function amount(c, pos, n) {
    const text = '+' + n;
    c.font = 'bold 15px system-ui,sans-serif'; c.textAlign = 'right'; c.textBaseline = 'middle';
    c.lineWidth = 3; c.strokeStyle = '#523d61'; c.fillStyle = '#fff4c0';
    c.strokeText(text, pos.x - 14, pos.y); c.fillText(text, pos.x - 14, pos.y);
  }

  // 星座缩影包含全章每个点，图中只点亮可见的真实节点，不移动用户的相机。
  function lightChapter(c, t, chapter, rect, dark) {
    if (t <= 0 || t >= 1.47) return;
    const n = chapter.ids.length;
    const width = Math.min(284, rect.width - 28);
    const x = rect.left + rect.width / 2, y = chapter.y;
    c.save();
    c.globalAlpha = step(t, 0, .19) * (1 - step(t, 1.17, 1.47));
    c.translate(x, y + 11 * (1 - ease(step(t, 0, .3))));
    c.fillStyle = dark ? '#302f56f5' : '#fbf9fff5';
    c.strokeStyle = dark ? '#9b8ace' : '#b3a7ea'; c.lineWidth = 1;
    c.beginPath();
    if (c.roundRect) c.roundRect(-width/2, -20, width, 40, 18);
    else c.rect(-width/2, -20, width, 40);
    c.fill(); c.stroke();
    c.fillStyle = dark ? '#fff7db' : '#554587'; c.font = '600 14px system-ui,sans-serif';
    c.textAlign = 'left'; c.textBaseline = 'middle';
    c.fillText(chapter.title, -width/2 + 14, 0, width * .58);
    const points = [], count = 1 + Math.floor(step(t, .04, .76) * (n - 1));
    for (let i = 0; i < count; i++) points.push(width*.16 + (n === 1 ? .5 : i/(n-1))*width*.275, Math.sin(i * 2.2 + .1) * 7);
    path(c, points, null, dark ? '#ffe082' : '#cfa441', 1.5);
    for (let k = 0; k < points.length; k += 2) {
      star(c, points[k], points[k+1], k === points.length-2 ? 6 : Math.min(4, 33/n), 0);
    }
    c.restore();
  }

  function play(options) {
    const { cy, host, reward, chapters, selected } = options;
    const doc = host.ownerDocument, dark = doc.documentElement.dataset.theme === 'dark';
    const rect = host.getBoundingClientRect(), z = cy.zoom();
    if (!rect.width || !rect.height) return null;
    function point(id) {
      const node = cy.getElementById(id);
      if (node.empty() || !node.visible()) return null;
      const pos = node.renderedPosition();
      if (pos.x < 0 || pos.x > rect.width || pos.y < 0 || pos.y > rect.height) return null;
      return { node, x: rect.left + pos.x, y: rect.top + pos.y, z, w: node.width(), h: node.height(), current: node.hasClass('current') };
    }
    const visible = reward.ids.map(point).filter(Boolean);
    const focus = visible.find(p => p.current) || visible[visible.length - 1];
    const group = chapters.find(ids => ids.includes(selected)) || chapters[chapters.length-1];
    const lit = (group || reward.ids).map(point).filter(Boolean);
    const chapter = group && { ids: group, title: chapters.length > 1 ? chapters.length + ' 个章节全部通过' :
      options.title(group[0]) + ' · ' + group.length + '/' + group.length };
    if (chapter) {
      // 只在开场时找一次留白，避开上下两组操作按钮和正在破封的知识点。
      const margin = Math.min(92, rect.height * .27);
      const slots = [rect.top + margin, rect.bottom - margin];
      const scores = [0, 0];
      cy.nodes().forEach(node => {
        const pos = node.renderedPosition();
        if (!node.visible() || Math.abs(pos.x - rect.width / 2) > 145 + node.width()*z/2) return;
        slots.forEach((y, i) => {
          if (Math.abs(rect.top + pos.y - y) < node.height()*z/2 + 35) scores[i] += node.hasClass('current') ? 100 : 1;
        });
      });
      chapter.y = slots[scores[0] < scores[1] ? 0 : 1];
    }
    const anchor = [doc.querySelector('#main-nav a[href*="children/"]'),doc.getElementById('mobile-menu-toggle')]
      .find(el => el && el.getClientRects().length);
    const target = anchor && anchor.getBoundingClientRect();
    const dest = { x: target ? Math.min(win.innerWidth-43, Math.max(82, target.left+target.width/2)) : rect.right - 42,
      y: target ? Math.max(38, target.bottom+7) : rect.top+40 };
    const from = focus ? { x: focus.x + (focus.w/2-4)*z, y: focus.y - (focus.h/2-4)*z } :
      { x: rect.left + rect.width/2, y: rect.top + rect.height/2 };
    const layer = doc.createElement('canvas');
    const ratio = Math.min(win.devicePixelRatio || 1, 2, Math.sqrt(2600000 / (win.innerWidth * win.innerHeight)));
    layer.width = Math.ceil(win.innerWidth * ratio); layer.height = Math.ceil(win.innerHeight * ratio);
    layer.className = 'graph-reward-layer';
    layer.dataset.effect = reward.pro ? 'expert' : 'crystal';
    if (chapter) layer.dataset.chapter = String(group.length);
    if (reward.moons) layer.dataset.moons = String(reward.moons);
    layer.setAttribute('aria-hidden', 'true');
    const c = layer.getContext('2d');
    if (!c) return null;
    c.scale(ratio, ratio);
    c.lineJoin = 'round'; c.lineCap = 'round';
    let frame, start, done = false, revealed = !focus, traced = false;
    function reveal() {
      if (revealed) return;
      revealed = true;
      if (!cy.destroyed() && !focus.node.removed()) focus.node.removeClass('reward-opening');
    }
    function close() {
      if (done) return;
      done = true;
      win.cancelAnimationFrame(frame);
      cy.off('grab destroy', close);
      win.removeEventListener('pointerdown', close, true);
      win.removeEventListener('wheel', close, true);
      win.removeEventListener('resize', close);
      win.removeEventListener('scroll', close, true);
      reveal();
      layer.remove();
      options.onFinish();
    }
    function draw(now) {
      if (done) return;
      if (!options.allowed() || cy.destroyed()) return close();
      if (start === undefined) start = now;
      const t = (now - start) / 1000 - .44;
      if (t >= (chapter ? 2.18 : 1.93)) return close();
      c.clearRect(0, 0, win.innerWidth, win.innerHeight);
      if (t >= (reward.pro ? .27 : .115)) reveal();
      if (t > .35 && !traced) {
        traced = true;
        if (focus && focus.current && !reward.pro) options.trace();
      }
      c.save(); c.beginPath(); c.rect(rect.left, rect.top, rect.width, rect.height); c.clip();
      if (focus && t < .88) burst(c, focus, t, dark, reward.pro);
      if (chapter || lit.length > 1) {
        lit.forEach((p, i) => {
          const phase = step(t - .61 - .65 * (i / lit.length), 0, .48);
          if (phase > 0 && phase < 1) {
            const x = p.x + (p.w/2-4)*z, y = p.y - (p.h/2-4)*z;
            c.save(); c.globalAlpha = Math.sin(phase*Math.PI);
            glow(c, x, y, 24, '#ffdc71'); sparkle(c, x, y, 12, '#fff9cc'); c.restore();
          }
        });
      }
      if (chapter) lightChapter(c, t-.67, chapter, rect, dark);
      c.restore();
      fly(c, from, dest, t - .43, reward);
      frame = win.requestAnimationFrame(tick);
    }
    function tick(now) {
      try { draw(now); } catch (_) { close(); }
    }
    doc.body.appendChild(layer);
    if (focus) focus.node.addClass('reward-opening');
    cy.on('grab destroy', close);
    win.addEventListener('pointerdown', close, true);
    win.addEventListener('wheel', close, { capture: true, passive: true });
    win.addEventListener('resize', close);
    win.addEventListener('scroll', close, true);
    frame = win.requestAnimationFrame(tick);
    return close;
  }
  return { sealed, take, completedChapters, styles, play };
});
