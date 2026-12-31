#!/usr/bin/env node
'use strict';
const assert=require('assert');
const fs=require('fs');
const path=require('path');
const cytoscape=require('../assets/vendor/cytoscape.min.js');
const Halo=require('../assets/graph-halo.js');
let passed=0;
function test(name,fn){fn();passed++;console.log('  ok   '+name);}
function target(extra={}){const listeners=new Map();return {...extra,
  addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);},
  removeEventListener(type,fn){if(listeners.has(type))listeners.get(type).delete(fn);},
  fire(type,event={}){for(const fn of [...(listeners.get(type)||[])])fn(event);},
  count(){return [...listeners.values()].reduce((n,set)=>n+set.size,0);}};}
const badge=color=>'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22"><circle cx="11" cy="11" r="10" fill="'+color+'"/></svg>');
function fixture({paused=false,reduced=false,experts=true}={}){
  function styles(color){return [
    {selector:'node',style:{width:'data(w)',height:'data(h)','background-color':'data(bg)','border-color':'data(border)','border-width':3,'background-image':badge(color),'background-width':22,'background-height':22,'background-image-opacity':1}},
    {selector:'node.test-expert',style:{'background-image':['none',badge(color)],'background-width':[212,22],'background-height':[96,22],'background-image-opacity':[.7,1]}}
  ];}
  const cy=cytoscape({headless:true,styleEnabled:true,autoungrabify:false,layout:{name:'preset',fit:false},elements:[
    {data:{id:'cnp_053',w:156,h:40,bg:'#d4e1eb',border:'#4f6c83'},position:{x:120,y:120},classes:'expert-unlocked current '+(experts?'test-expert':'test-passed')},
    {data:{id:'cnp_054',w:132,h:40,bg:'#e8e0ed',border:'#877491'},position:{x:330,y:300},classes:'expert-unlocked '+(experts?'test-expert':'test-passed')},
    {data:{id:'cnp_055',w:132,h:40,bg:'#e8e0ed',border:'#877491'},position:{x:120,y:330},classes:'test-failed'},
    {data:{id:'cnp_056',w:156,h:42,bg:'#d4e1eb',border:'#4f6c83'},position:{x:350,y:120},classes:'expert-unlocked current test-passed'}
  ],style:styles('#9a7e46')});cy.zoom(1.1);cy.pan({x:5,y:-3});
  const container=target({dataset:{},clientWidth:500,clientHeight:500}),doc=target({hidden:false}),win=target(),media=target({matches:reduced});
  let time=0,serial=0;const frames=new Map(),microtasks=[];
  const api=Halo.create({cy,container,document:doc,window:win,matchMedia:()=>media,
    requestFrame(fn){const id=++serial;frames.set(id,fn);return id;},cancelFrame(id){frames.delete(id);},queueMicrotask(fn){microtasks.push(fn);}});
  const node=id=>cy.$id(id);
  const pose=()=>cy.nodes().map(n=>({id:n.id(),position:{...n.position()},width:n.width(),height:n.height(),data:{...n.data()},classes:n.classes(),fill:n.style('background-color'),border:n.style('border-color')}));
  const look=()=>cy.nodes().map(n=>({width:n.pstyle('background-width').value.slice(),height:n.pstyle('background-height').value.slice(),opacity:n.pstyle('background-image-opacity').value.slice()}));
  const base=pose(),camera={zoom:cy.zoom(),pan:{...cy.pan()}};
  function flush(){while(microtasks.length)microtasks.shift()();}
  function tick(ms=16){flush();time+=ms;const pending=[...frames.values()];frames.clear();pending.forEach(fn=>fn(time));}
  function run(ms){for(let t=0;t<ms;t+=16)tick(Math.min(16,ms-t));}
  return {cy,api,container,doc,win,media,frames,microtasks,flush,node,pose,look,base,camera,tick,run,styles,dispose(){api.destroy();cy.destroy();}};
}
test('透明贴图缓存带足够外延，兼容回退没有filter、mask或实心底板',()=>{
  const a=Halo.image(156,40,'#d5b85f');assert.equal(a,Halo.image(156,40,'#d5b85f'));
  assert.equal(a.width,156+Halo.PADDING*2);assert.equal(a.height,40+Halo.PADDING*2);
  assert.notEqual(a.url,Halo.image(156,40,'#e5c96d').url);
  const svg=decodeURIComponent(a.url);assert.ok(svg.includes('fill="none"'));assert.ok(!/<filter|<mask|fill="white"/.test(svg));
});
test('可见专家节点持续扩散呼吸、周期错相，角标不透明，其他节点与相机数据不变',()=>{
  const f=fixture();const start=f.look();const variations=new Set();
  for(let t=0;t<8000;t+=160){f.run(160);const look=f.look();variations.add(look[0].opacity[0].toFixed(3));
    for(const index of [0,1]){assert.equal(look[index].opacity[1],1);assert.equal(look[index].width[1],22);assert.equal(look[index].height[1],22);}
    for(const index of [2,3])assert.deepEqual(look[index],start[index]);
    for(const property of ['background-width','background-height','background-image-opacity'])assert.ok(!f.node('cnp_056').pstyle(property).bypass,'普通通过不生成动态覆盖');
    assert.deepEqual(f.pose(),f.base);assert.deepEqual({zoom:f.cy.zoom(),pan:{...f.cy.pan()}},f.camera);
  }
  assert.ok(variations.size>20);assert.notEqual(f.look()[0].opacity[0],f.look()[1].opacity[0]);assert.equal(f.frames.size,1);f.dispose();
});
test('更新限频，暂停冻结当前光晕，恢复首帧不会突然跳到另一相位',()=>{
  const f=fixture();f.tick();const first=f.look();f.run(48);assert.deepEqual(f.look(),first);
  f.run(480);const at=f.look();f.api.setPaused(true);assert.equal(f.frames.size,0);f.run(6000);assert.deepEqual(f.look(),at);
  f.api.setPaused(false);f.tick();assert.deepEqual(f.look(),at);f.run(800);assert.notDeepEqual(f.look(),at);f.dispose();
});
test('view/dialog和手动暂停分别控制，隐藏pane不占RAF，CSS恢复后重新运行',()=>{
  const f=fixture();f.run(200);f.api.hold('view');f.container.clientWidth=0;assert.equal(f.frames.size,0);
  f.api.hold('dialog');f.api.release('view');f.container.clientWidth=500;assert.equal(f.frames.size,0);
  f.api.setPaused(true);f.api.release('dialog');assert.equal(f.frames.size,0);
  f.api.setPaused(false);f.run(300);assert.equal(f.api.active(),true);f.dispose();
});
test('减少动态效果始终静态柔光，没有RAF，运行中切换也能停止和恢复',()=>{
  const f=fixture({reduced:true});assert.equal(f.frames.size,0);assert.equal(f.container.dataset.halo,'reduced');
  const still=f.look();f.run(6000);assert.deepEqual(f.look(),still);
  f.media.matches=false;f.media.fire('change');f.run(700);assert.equal(f.api.active(),true);
  f.media.matches=true;f.media.fire('change');assert.equal(f.frames.size,0);assert.equal(f.look()[0].opacity[1],1);f.dispose();
});
test('失焦、后台与原生grab分别暂停，恢复后不写节点位置',()=>{
  for(const cause of ['blur','pagehide','hidden','grab']){
    const f=fixture();f.run(300);
    if(cause==='hidden'){f.doc.hidden=true;f.doc.fire('visibilitychange');}
    else if(cause==='grab')f.node('cnp_053').emit('grab');else f.win.fire(cause);
    assert.equal(f.frames.size,0,cause);const look=f.look();f.run(500);assert.deepEqual(f.look(),look,cause);
    if(cause==='hidden'){f.doc.hidden=false;f.doc.fire('visibilitychange');}
    else if(cause==='grab')f.node('cnp_053').emit('free');else f.win.fire(cause==='blur'?'focus':'pageshow');
    f.run(300);assert.equal(f.api.active(),true,cause);assert.deepEqual(f.pose(),f.base);f.dispose();
  }
});
test('只有普通通过和失败节点时无光晕、动态bypass或RAF，减少动态效果时也相同',()=>{
  for(const reduced of [false,true]){
    const f=fixture({experts:false,reduced}),start=f.look();assert.equal(f.frames.size,0);f.run(1000);assert.deepEqual(f.look(),start);
    for(const node of f.cy.nodes())for(const property of ['background-width','background-height','background-image-opacity']){
      assert.deepEqual(node.pstyle(property).value,property==='background-image-opacity'?[1]:[22]);
      assert.ok(!node.pstyle(property).bypass);
    }
    f.node('cnp_053').removeClass('test-passed expert-unlocked').addClass('test-failed');f.flush();
    assert.equal(f.frames.size,0);assert.deepEqual(f.look(),start,'普通重测失败不遗留光晕');f.dispose();
  }
});
test('撤销专家通过会清掉动态bypass，普通通过仍可挑战；重新通过专家可续动',()=>{
  for(const status of ['test-passed','test-failed','']){
    const f=fixture();f.run(300);
    f.node('cnp_053').removeClass('test-expert').addClass(status);f.flush();
    assert.ok(f.node('cnp_053').hasClass('expert-unlocked'),'专家状态与挑战资格分别管理');
    for(const property of ['background-width','background-height','background-image-opacity']){
      const style=f.node('cnp_053').pstyle(property);
      assert.deepEqual(style.value,property==='background-image-opacity'?[1]:[22]);assert.ok(!style.bypass);
    }
    f.node('cnp_054').removeClass('test-expert').addClass('test-passed');f.flush();assert.equal(f.frames.size,0);
    f.node('cnp_053').removeClass(status).addClass('test-expert');f.run(300);assert.equal(f.api.active(),true);assert.equal(f.node('cnp_053').pstyle('background-image-opacity').value[1],1);f.dispose();
  }
});
test('多指取消没有free时，最后一个pointer或touch结束会解除原生drag暂停',()=>{
  const f=fixture();f.container.fire('pointerdown',{pointerId:1});f.node('cnp_053').emit('grab');
  f.container.fire('pointerdown',{pointerId:2});assert.equal(f.container.dataset.halo,'held');assert.equal(f.frames.size,0);
  f.doc.fire('pointerup',{pointerId:1});assert.equal(f.frames.size,0,'仍有一个手指时保持暂停');
  f.doc.fire('pointercancel',{pointerId:2});f.run(200);assert.equal(f.api.active(),true);
  for(const type of ['touchend','touchcancel']){
    f.node('cnp_053').emit('grab');f.doc.fire(type,{touches:[{}]});assert.equal(f.frames.size,0);
    f.doc.fire(type,{touches:[]});f.run(200);assert.equal(f.api.active(),true,type);
  }
  f.node('cnp_053').emit('grab');f.doc.fire('mouseup');f.run(200);assert.equal(f.api.active(),true);
  assert.deepEqual(f.pose(),f.base);f.dispose();
});
test('手势结束仅清原生drag，不解除view/dialog或手动暂停',()=>{
  const f=fixture();f.api.hold('view');f.api.hold('dialog');f.node('cnp_053').emit('grab');f.api.setPaused(true);
  f.doc.fire('touchend',{touches:[]});f.api.release('view');f.api.setPaused(false);assert.equal(f.frames.size,0);
  assert.equal(f.container.dataset.halo,'held');f.api.release('dialog');f.run(200);assert.equal(f.api.active(),true);
  f.cy.destroy();assert.doesNotThrow(()=>f.doc.fire('touchcancel',{touches:[]}));f.api.destroy();
  assert.equal(f.container.count()+f.doc.count()+f.win.count()+f.media.count(),0);
});
test('主题重置stylesheet时只保留尺寸透明度bypass，不锁住旧角标或改变相机',()=>{
  const f=fixture();f.run(200);const old=f.node('cnp_053').pstyle('background-image').value[1];
  f.cy.style().fromJson(f.styles('#ffffff')).update();f.win.fire('cnm:theme');
  assert.notEqual(f.node('cnp_053').pstyle('background-image').value[1],old);assert.equal(f.node('cnp_053').pstyle('background-image-opacity').value[1],1);
  assert.deepEqual({zoom:f.cy.zoom(),pan:{...f.cy.pan()}},f.camera);assert.deepEqual(f.pose(),f.base);f.dispose();
});
test('没有可见专家节点时停止调度，平移出现时可以恢复',()=>{
  const f=fixture();f.cy.pan({x:10000,y:10000});assert.equal(f.frames.size,0);
  f.cy.pan(f.camera.pan);f.run(200);assert.equal(f.api.active(),true);f.dispose();
});
test('renderer销毁后安全清理RAF与监听，不访问已经删除的renderer',()=>{
  const f=fixture();f.run(300);assert.doesNotThrow(()=>f.cy.destroy());assert.equal(f.frames.size,0);assert.doesNotThrow(()=>f.api.destroy());
  assert.equal(f.container.count()+f.doc.count()+f.win.count()+f.media.count(),0);
  const g=fixture();g.run(300);g.api.destroy();assert.equal(g.frames.size,0);assert.equal(g.container.dataset.halo,'stopped');
  assert.equal(g.node('cnp_053').pstyle('background-width').value[0],212,'销毁解除仅用于动画的宽高覆盖');g.cy.destroy();
});
test('批量class事件只安排一次刷新，销毁前的未结微任务不会触碰renderer',()=>{
  const f=fixture();for(let i=0;i<90;i++){f.node('cnp_053').toggleClass('test-expert');f.node('cnp_054').toggleClass('test-passed');}
  assert.equal(f.microtasks.length,1);f.flush();assert.equal(f.microtasks.length,0);
  f.node('cnp_053').removeClass('test-expert');assert.equal(f.microtasks.length,1);
  f.cy.destroy();assert.doesNotThrow(f.flush);assert.equal(f.frames.size,0);f.api.destroy();
});
test('长时间动画只使用有限的背景样式状态，避免纹理缓存无限增长',()=>{
  const f=fixture(),keys=new Set();
  for(let t=0;t<60000;t+=80){f.run(80);const n=f.look()[0];keys.add(JSON.stringify(n));}
  assert.ok(keys.size>=20);assert.ok(keys.size<=25,keys.size);f.dispose();
});
test('浏览器/CommonJS API一致，未创建controller不会写存储或创建RAF',()=>{
  const source=fs.readFileSync(path.join(__dirname,'../assets/graph-halo.js'),'utf8');
  assert.ok(!/localStorage|sessionStorage|CnmProgress|\.position\(/.test(source));
  const context={window:{},Map};require('vm').runInNewContext(source,context);assert.equal(typeof context.window.CnmGraphHalo.create,'function');
});
const Reward=require('../assets/graph-reward.js');
test('晶石只标记未首次通过的知识点，旧版记录和重测均保留解封状态',()=>{
  assert.ok(Reward.sealed(null));
  assert.ok(Reward.sealed({status:'failed'}));
  assert.ok(!Reward.sealed({status:'mastered'}));
  assert.ok(!Reward.sealed({status:'failed'},'2026-01-01'));
  assert.ok(!Reward.sealed(null,'2026-01-01'));
});
function awardFixture(event={},ctx={}){
  const key='cnmGraphReward.v1', now=200000;
  const data=new Map([[key,JSON.stringify({ids:['a'],at:now,childId:'c1',subject:'physics',level:'normal',moons:1,total:3,...event})]]);
  const storage={getItem:k=>data.get(k),removeItem:k=>data.delete(k)};
  const context={childId:'c1',subject:'physics',byId:new Map([['a',{}],['b',{}],['c',{}]]),
    achievements:{earned:{normal:{a:1,b:1},pro:{b:1}},total:3},
    progressOf:id=>({status:'mastered',expert:id==='b'}),...ctx};
  return {data,read:()=>Reward.take(storage,context,now)};
}
test('首轮和专家用同一账号的真实获星记录，每条消息只读一次',()=>{
  const f=awardFixture();
  assert.deepStrictEqual(f.read(),{ids:['a'],moons:1,pro:false});
  assert.equal(f.read(),null);
  assert.deepStrictEqual(awardFixture({level:'pro',ids:['b']}).read(),{ids:['b'],moons:1,pro:true});
  assert.equal(awardFixture({level:'pro',ids:['a']}).read(),null);
  assert.equal(awardFixture({level:'pro',ids:['b']},{progressOf:()=>({status:'mastered'})}).read(),null);
  assert.equal(awardFixture({},{progressOf:()=>({status:'failed'})}).read(),null);
});
test('过期、跨档案、跨学科、撤回或损坏的消息不会重播或阻塞图谱',()=>{
  for(const event of [{at:1},{at:209999},{subject:'science'},{childId:null},{childId:'c2'},{ids:['c']},{ids:[]},{ids:null},{level:'x'}]){
    const f=awardFixture(event);
    assert.equal(f.read(),null);assert.equal(f.data.size,0);
  }
  const f=awardFixture();f.data.set('cnmGraphReward.v1','{');
  assert.equal(f.read(),null);assert.equal(f.data.size,0);
  assert.equal(Reward.take({getItem(){throw Error('blocked');}}),null);
});
test('合成月亮遵循三颗星的上限，重复、跨档或不可核实的数量不补播',()=>{
  assert.equal(awardFixture({moons:5}).read().moons,1);
  for(const e of [{moons:'3'},{moons:-1},{total:4},{ids:['a','a']},{ids:['a','invalid']}]){
    assert.deepStrictEqual(awardFixture(e).read(),{ids:['a'],moons:0,pro:false});
  }
});
test('星座只点亮本次新通过的完整章节，跨教材同名章节、外部点和专家复测不干扰',()=>{
  const topics=[{id:'a',book:1},{id:'b',book:1},{id:'c',book:2},{id:'d',book:1,external:true}];
  const chapters=(ids,pro=false,failed='')=>Reward.completedChapters({ids,pro},topics,
    t=>t.book+'|力',id=>id==='d'?null:{status:id===failed?'failed':'mastered'});
  assert.deepStrictEqual(chapters(['a']),[['a','b']]);
  assert.deepStrictEqual(chapters(['a'],false,'b'),[]);
  assert.deepStrictEqual(chapters(['a'],true),[]);
  assert.deepStrictEqual(chapters(['b','c']),[['a','b'],['c']]);
});
test('提前点按可立即清掉动画、监听器与临时标记，不改变图谱节点、视口或进度',()=>{
  const f=fixture({experts:false});
  let finishes=0,frame=0,layer=null;
  const win=target({innerWidth:500,innerHeight:500,requestAnimationFrame:()=>++frame,cancelAnimationFrame:()=>--frame});
  const document={documentElement:{dataset:{}},querySelector:()=>null,getElementById:()=>null,
    createElement:()=>({dataset:{},setAttribute(){},getContext:()=>({scale(){}}),remove(){layer=null;}}),
    body:{appendChild(el){layer=el;}}};
  const host={ownerDocument:document,getBoundingClientRect:()=>({left:0,top:0,right:500,bottom:500,width:500,height:500})};
  require('vm').runInNewContext(fs.readFileSync(path.join(__dirname,'../assets/graph-reward.js'),'utf8'),{window:win});
  const stop=win.CnmGraphReward.play({cy:f.cy,host,reward:{ids:['cnp_053']},chapters:[],onFinish(){finishes++;}});
  assert.equal(layer.dataset.effect,'crystal');assert.equal(frame,1);
  assert.ok(f.node('cnp_053').hasClass('reward-opening'));
  win.fire('pointerdown');stop();
  assert.equal(layer,null);assert.equal(frame,0);assert.equal(finishes,1);assert.equal(win.count(),0);
  assert.deepStrictEqual(f.pose(),f.base);assert.deepStrictEqual({zoom:f.cy.zoom(),pan:{...f.cy.pan()}},f.camera);
  f.dispose();
});
console.log('test_graph_halo: '+passed+' passed');
