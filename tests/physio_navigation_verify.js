#!/usr/bin/env node
/* node tests/physio_navigation_verify.js [단독 HTML 또는 빌드한 페이지]
 * 진료 수치는 원고 저장소에서 검사한다. 공개 페이지에서는 ID와 읽기 경로를 확인한다. */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { JSDOM, VirtualConsole } = require('jsdom');
const filename = process.argv[2] || path.join(__dirname, '../public/guides/physio.html');
const offline = /review\.v|physio-v\d+\.\d+\.html$/.test(filename);
const html = fs.readFileSync(filename, 'utf8');
const errors = [];
const log = new VirtualConsole().on('jsdomError', err => {
  if(!/Could not (parse CSS|load link)/.test(err.message))errors.push(err.message);
});
let copied = '';
const dom = new JSDOM(html, {
  url:(offline?'file:///review.html':'https://cdguide.kr/guides/physio?preview=test')+'#drug:insulin_glargine',
  virtualConsole:log, runScripts:'dangerously', pretendToBeVisual:true,
  beforeParse(w) {
    w.scrollTo=()=>{};
    w.HTMLElement.prototype.scrollIntoView=function(){};
    Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async s=>{copied=s;}}});
  }
});
const win=dom.window, doc=win.document;
const find=s=>doc.querySelector(s), all=s=>Array.from(doc.querySelectorAll(s));
const id=k=>doc.getElementById(k);
const active=()=>find('.card.cls.open:not(.hidden)')?.id;
const selected=()=>find('.drug-detail.active')?.id;
const tick=()=>new Promise(r=>setTimeout(r,45));
async function traverse(method,expected) {
  // DOM이 큰 페이지는 한 프레임 안에 이동이 끝난다고 가정할 수 없다.
  await new Promise((done, reject) => {
    const timer=setTimeout(()=>reject(new Error('히스토리 이동 시간 초과 '+method+' '+win.location.hash)),15000);
    // file:의 앵커 이동에서 먼저 들어온 이벤트를 실제 앞뒤 이동으로 오인하지 않는다.
    function arrived() {
      if(win.location.hash!==expected) return;
      clearTimeout(timer);
      win.removeEventListener('popstate',arrived);
      done();
    }
    win.addEventListener('popstate',arrived);
    win.history[method]();
  });
}
const click=s=>{const el=find(s);assert.ok(el,s);el.click();};
function input(t) {
  id('q').value=t;
  id('q').dispatchEvent(new win.Event('input',{bubbles:true}));
}
function jump(key) {
  win.location.hash=key;
  win.dispatchEvent(new win.HashChangeEvent('hashchange'));
}
async function check() {
  await tick();
  assert.deepEqual(errors,[]);
  assert.equal(active(),'physio:insulin');
  assert.equal(selected(),'drug:insulin_glargine');
  assert.ok(find('.clsgrp[data-mid="tx:endo.ins"]:not(.hidden)'));
  const expected=doc.querySelector('.topbar .sub').textContent.match(/(\d+)계열\s+(\d+)약/);
  const cards=all('#v-cls .card.cls'), drugs=all('.owned .drug-jump');
  const nodes=all('.tile,.mrow').map(e=>e.dataset.go);
  const keys=[...nodes,...cards.map(e=>e.id),...drugs.map(e=>e.dataset.jump)];
  assert.equal(cards.length,+expected[1]);
  assert.equal(drugs.length,+expected[2]);
  assert.equal(new Set(keys).size,keys.length,'ID 중복');
  for(const a of drugs) {
    const target=id(a.dataset.jump);
    assert.ok(target,a.dataset.jump);
    assert.equal(a.closest('.card'),target.closest('.card'),a.dataset.jump);
    assert.equal(target.matches('.drug-detail,.drug-jump'),true);
  }
  const valid=new Set(keys);
  for(const a of all('a[data-jump]')){
    assert.ok(valid.has(a.dataset.jump),a.dataset.jump);
    assert.equal(a.getAttribute('href'),'#'+a.dataset.jump);
  }
  click('#crumb .reader-action');
  await tick();
  assert.equal(copied,(offline?'':'https://cdguide.kr/guides/physio')+'#drug:insulin_glargine');
  click('#crumb .back');
  assert.equal(active(),'physio:insulin');
  assert.equal(selected(),undefined);
  click('.card.open .owned [data-jump="drug:insulin_lispro"]');
  assert.equal(selected(),'drug:insulin_lispro');
  await traverse('back','#physio:insulin');
  assert.equal(active(),'physio:insulin'); assert.equal(selected(),undefined);
  await traverse('forward','#drug:insulin_lispro'); assert.equal(selected(),'drug:insulin_lispro');
  click('#tab-src'); assert.ok(id('pane-src').classList.contains('on'));
  click('#tab-lib'); assert.equal(selected(),'drug:insulin_lispro');
  click('#tab-rev');
  for(const top of ['tx:cv','all']) {
    click('#revFilter [data-top="'+top+'"]');
    assert.equal(find('#revFilter [aria-pressed="true"]').dataset.top,top);
    assert.equal(all('#revFilter [aria-pressed="true"]').length,1);
  }
  click('#pane-rev .rvh a');
  assert.ok(id('pane-lib').classList.contains('on'));assert.ok(active());
  input('인슐린 글라진');
  assert.ok(!id('physio:insulin').classList.contains('hidden'));
  id('q').dispatchEvent(new win.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  assert.equal(selected(),'drug:insulin_glargine');
  input('#drug:pregabalin');assert.equal(selected(),'drug:pregabalin');
  input('insulin glargine u300');
  id('q').dispatchEvent(new win.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  assert.equal(selected(),'drug:insulin_glargine_u300');
  input('zz_NO_MATCH_99X');
  assert.equal(id('nohit').classList.contains('hidden'),false);
  input(''); assert.ok(id('v-top').classList.contains('on'));
  click('.tile[data-go="tx:endo"]');click('.mrow[data-go="tx:endo.cx"]');
  id('physio:snri').querySelector('.ch').click();
  assert.equal(active(),'physio:snri');
  click('.card.open .xlink[data-jump="physio:gabapentinoid"]');
  assert.equal(active(),'physio:gabapentinoid');
  click('.card.open .xlink[data-jump="tx:pain.opioid"]');
  assert.equal(win.location.hash,'#tx:pain.opioid');
  const without=drugs.find(a=>a.id===a.dataset.jump);
  if(without) {
    jump(without.id);assert.equal(active(),without.closest('.card').id);
    assert.ok(without.classList.contains('active'));
    assert.ok(id('link-feedback').textContent.includes('소속'));
  }
  click('#certFilter [data-cert="미상"]');
  assert.equal(find('#certFilter [aria-pressed="true"]').dataset.cert,'미상');
  assert.ok(all('#pane-lib .sent.hidden').length>0);
  jump('physio:insulin');
  assert.equal(all('#pane-lib .sent.hidden').length,0);
  jump('tx:cv.lipid'); assert.ok(find('[data-mid="tx:cv.lipid"]:not(.hidden)'));
  jump('drug:ezetimibe'); assert.equal(active(),'physio:cholesterol_absorption_inhibitor');
  if (find('.shortcut[data-jump="tx:cv.lipid"]')) {
    assert.equal(selected(),'drug:ezetimibe');
    assert.ok(id(selected()).textContent.includes('IMPROVE-IT'));
    click('.card.open .xlink[data-jump="drug:fenofibrate"]');
    assert.equal(selected(),'drug:fenofibrate');
    assert.equal(active(),'physio:fibrate');
    assert.equal(find('.card.open a[href$="/10.1056/NEJMx100016"]').textContent,'정정문');
    click('.card.open .xlink[data-jump="drug:simvastatin"]');
    assert.equal(selected(),'drug:simvastatin');
    click('.card.open .xlink[data-jump="drug:gemfibrozil"]');
    assert.equal(selected(),'drug:gemfibrozil');
    click('.card.open .xlink[data-jump="drug:repaglinide"]');
    assert.equal(selected(),'drug:repaglinide');
    jump('physio:pcsk9_mab');
    click('.card.open .xlink[data-jump="physio:pcsk9_sirna"]');
    assert.equal(active(),'physio:pcsk9_sirna');
    assert.ok(id(active()).textContent.includes('ORION-5'));
    for (const [ko, key] of [
      ['아토르바스타틴','atorvastatin'], ['로수바스타틴','rosuvastatin'],
      ['피타바스타틴','pitavastatin'], ['프라바스타틴','pravastatin'],
      ['심바스타틴','simvastatin'], ['로바스타틴','lovastatin'],
      ['에볼로쿠맙','evolocumab'], ['알리로쿠맙','alirocumab'],
      ['인클리시란','inclisiran'], ['에제티미브','ezetimibe'],
      ['벰페도산','bempedoic_acid'], ['페노피브레이트','fenofibrate'],
      ['겜피브로질','gemfibrozil'], ['이코사펜트 에틸','icosapent_ethyl'], ['오메가3','omega3'],
    ]) {
      input(ko);
      id('q').dispatchEvent(new win.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
      assert.equal(selected(),'drug:'+key,ko);
      assert.equal(win.location.hash,'#drug:'+key);
    }
    click('#crumb .reader-action'); await tick();
    assert.equal(copied,(offline?'':'https://cdguide.kr/guides/physio')+'#drug:omega3');
    input(''); click('.shortcut[data-jump="tx:cv.lipid"]');
    assert.equal(win.location.hash,'#tx:cv.lipid');
  }
  function searchDrug(name, key) {
    input(name);
    id('q').dispatchEvent(new win.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
    assert.equal(selected(),'drug:'+key,name);
    assert.equal(win.location.hash,'#drug:'+key);
  }
  function checkReadingPath(key, items, notes) {
    const selector='.shortcut[data-jump="'+key+'"]';
    input(''); click(selector);
    assert.equal(win.location.hash,'#'+key);
    assert.ok(find('.clsgrp[data-mid="'+key+'"]:not(.hidden)'));
    for (const item of items) searchDrug(...item);
    for (const [owner, words, src] of notes) {
      const note=all('#pane-lib [data-context="'+owner+'"]').filter(n=>n.textContent.includes(words));
      assert.equal(note.length,1,owner+' '+words);
      assert.ok(note[0].querySelector('a.srcchip[href*="'+src+'"]'),owner+' '+src);
      assert.ok(note[0].closest('li.sent').querySelector('.tx > .srcs'),owner+' 기존 인용');
    }
  }
  if (find('.shortcut[data-jump="tx:cv.diur"]')) {
    checkReadingPath('tx:cv.diur', [
      ['피네레논','finerenone'], ['HCTZ','hydrochlorothiazide'], ['클로르탈리돈','chlorthalidone'],
      ['인다파미드','indapamide'], ['푸로세미드','furosemide'], ['토라세미드','torsemide'],
      ['부메타니드','bumetanide'], ['스피로놀락톤','spironolactone'], ['에플레레논','eplerenone'],
      ['에사크세레논','esaxerenone'], ['아밀로라이드','amiloride'], ['아세타졸아미드','acetazolamide'],
      ['파티로머','patiromer'], ['SZC','sodium_zirconium_cyclosilicate'],
    ], [
      ['physio:ns_mra','일시 보류','fc726765-5d5a'],
      ['physio:ns_mra_esax','감량하거나','33239409'],
      ['physio:ns_mra_esax','25명','35976603'],
      ['physio:enac_blocker','6~9시간','e0cc2d44-436a'],
      ['physio:potassium_binder','예외','bf002984-d6c9'],
      ['drug:sodium_zirconium_cyclosilicate','746명','8833d6e6-33ab'],
    ]);
    click('.card.open .xlink[data-jump="drug:spironolactone"]');
    assert.equal(selected(),'drug:spironolactone');
    click('.card.open .xlink[data-jump="drug:amiloride"]');
    assert.equal(selected(),'drug:amiloride');
  }
  if (find('.shortcut[data-jump="tx:cv.hf"]')) {
    checkReadingPath('tx:cv.hf', [
      ['사쿠비트릴/발사르탄','sacubitril_valsartan'], ['이바브라딘','ivabradine'],
      ['디곡신','digoxin'], ['디기톡신','digitoxin'], ['베리시구앗','vericiguat'],
      ['이소소르비드이질산염','isosorbide_dinitrate'], ['타파미디스','tafamidis'],
      ['아코라미디스','acoramidis'], ['부트리시란','vutrisiran'],
    ], [
      ['physio:arni','항상 오르는','30846338'],
      ['drug:sacubitril_valsartan','36시간','000dc81d-ab91'],
      ['physio:if_inhibitor','심실 부정맥','92018a65-38f6'],
      ['physio:cardiac_glycoside','낮은 농도','f6c7ca21-1c76'],
      ['physio:sgc_stimulator','탐색적','26547357'],
      ['physio:sgc_stimulator','저혈압 위험','17056d73-1b1b'],
    ]);
    click('.card.open .xlink[data-jump="physio:ttr_stabilizer"]');
    assert.equal(active(),'physio:ttr_stabilizer');
    click('.card.open .xlink[data-jump="drug:rosuvastatin"]');
    assert.equal(selected(),'drug:rosuvastatin');
    jump('physio:sgc_stimulator');
    assert.ok(find('.card.open a[href$="/41352970/"]'),'VICTOR 정정 공지');
  }
  jump('drug:invalid_x');assert.equal(active(),undefined);assert.ok(id('v-top').classList.contains('on'));
  jump('%xx');assert.ok(id('link-feedback').textContent.includes('찾지 못'));
  jump('drug:insulin_glargine'); await tick();
  assert.equal(selected(),'drug:insulin_glargine');
  assert.deepEqual(errors,[]);
  console.log('PHYSIO NAV PASS',cards.length,'classes',drugs.length,'drugs',nodes.length,'nodes',all('a[data-jump]').length,'links');
}
check().catch(e=>{console.error(e.message,win.location.hash,e.stack?.split('\n').slice(-3).join(' '),errors.slice(0,4));process.exitCode=1;}).finally(()=>win.close());
