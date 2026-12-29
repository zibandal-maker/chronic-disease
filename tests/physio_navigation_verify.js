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
  const edition=Number(find('.topbar h1').textContent.match(/v0\.(\d+)/)?.[1]);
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
      assert.ok(note[0].closest('li.sent').querySelector('.tx > .srcs, .tx > details > .srcs'),owner+' 기존 인용');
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
  if (find('.shortcut[data-jump="tx:hem.ac"]')) {
    checkReadingPath('tx:hem.ac', [
      ['아픽사반','apixaban'], ['리바록사반','rivaroxaban'], ['에독사반','edoxaban'],
      ['다비가트란','dabigatran'], ['와파린','warfarin'], ['헤파린','heparin'],
      ['에녹사파린','enoxaparin'], ['폰다파리눅스','fondaparinux'], ['아벨라시맙','abelacimab'],
      ['아순덱시안','asundexian'], ['밀벡시안','milvexian'],
    ], [
      ['drug:rivaroxaban','반감기 두 번','d0e105f6-28f3'],
      ['drug:apixaban','미국 판매','update-safety-andexxa'],
      ['physio:heparin_ufh','시약과 장비','42162738'],
      ['physio:lmwh','332명 중 9명','7715641'],
      ['physio:fxi_inhibitor','LIBREXIA-ACS','42670965'],
    ]);
    click('.card.open .xlink[data-jump="tx:hem.ap"]');
    assert.equal(win.location.hash,'#tx:hem.ap');
  }
  if (find('.shortcut[data-jump="tx:hem.ap"]')) {
    checkReadingPath('tx:hem.ap', [
      ['클로피도그렐','clopidogrel'], ['프라수그렐','prasugrel'], ['티카그렐러','ticagrelor'],
      ['티로피반','tirofiban'], ['아스피린','aspirin'], ['디피리다몰','dipyridamole'],
      ['실로스타졸','cilostazol'],
    ], [
      ['physio:p2y12_irreversible','전령 RNA','9576921'],
      ['physio:p2y12_reversible','일부 단백질','9576921'],
      ['physio:gp2b3a','일부 단백질','9576921'],
      ['physio:cox_inhibitor_platelet','Bcl-3','9576921'],
      ['physio:cox_inhibitor_platelet','새 COX-1 합성','16484611'],
      ['physio:pde_adenosine_platelet','일부 단백질','9576921'],
      ['physio:pde_adenosine_platelet','cGMP 분해효소','f07c8535-f9fb'],
      ['physio:pde_adenosine_platelet','100인년당','92222dd3-7802'],
      ['physio:pde3_inhibitor','일부 단백질','9576921'],
    ]);
    click('.card.open .xlink[data-jump="tx:cv.hf"]');
    assert.equal(win.location.hash,'#tx:cv.hf');
    jump('physio:pde_adenosine_platelet');
    const prior=all('#pane-lib .clsgrp[data-mid="tx:hem.ap"] .prior-wording');
    assert.equal(prior.length,9);
    for (const box of prior) {
      assert.ok(!box.open && box.previousElementSibling?.matches('[data-context]'));
      assert.ok(box.previousElementSibling.textContent.includes('정정 · '));
      assert.ok(box.querySelector('summary') && box.querySelector('a.srcchip[href]'));
    }
    const head=prior.find(box=>box.textContent.includes('28.25%'));
    assert.ok(head?.previousElementSibling.textContent.includes('647/1,650명(39%)'));
    head.querySelector('summary').click();
    assert.ok(head.open);
    head.querySelector('summary').click();
    assert.ok(!head.open);
  }
  if (find('.shortcut[data-jump="tx:hem.rev"]')) {
    checkReadingPath('tx:hem.rev', [
      ['이다루시주맙','idarucizumab'], ['안덱사넷 알파','andexanet_alfa'], ['4인자 PCC','pcc_4f'],
      ['활성화 PCC','apcc_feiba'], ['프로타민','protamine'], ['피토나디온','vitamin_k'],
    ], [
      ['physio:reversal_decoy_fxa','유럽의 조건부 허가','EPAR/ondexxya'],
      ['physio:vitamin_k_repletion','INR 개선에 1~8시간','ddd351d3-8b9e'],
    ]);
    click('.card.open .xlink[data-jump="drug:warfarin"]');
    assert.equal(selected(),'drug:warfarin');
    click('.card.open .xlink[data-jump="physio:factor_concentrate"]');
    assert.equal(active(),'physio:factor_concentrate');
    jump('drug:andexanet_alfa');
    assert.ok(find('.card.open a[href$="/183674/download"]'));
    assert.ok(find('.card.open a[href$="/38749032/"]'));
    click('.card.open .xlink[data-jump="drug:heparin"]');
    assert.equal(selected(),'drug:heparin');
  }
  const hasBd = !!find('.shortcut[data-jump="tx:resp.bd"]');
  const hasAi = !!find('.shortcut[data-jump="tx:resp.ai"]');
  const hasCough = !!find('.shortcut[data-jump="tx:resp.cough"]');
  function checkCorrections(key, count) {
    const boxes=all('#pane-lib .clsgrp[data-mid="'+key+'"] details.prior-wording');
    assert.equal(boxes.length,count,key);
    for (const box of boxes) {
      const note=box.previousElementSibling;
      assert.ok(note.matches('[data-context]') && note.textContent.includes('정정 · '),key);
      assert.ok(note.querySelector('a.srcchip[href]') && box.querySelector('a.srcchip[href]'));
      assert.equal(box.open,false);
      box.querySelector('summary').click();
      assert.ok(box.open);
      box.querySelector('summary').click();
      assert.ok(!box.open);
    }
  }
  if (hasBd) {
    checkReadingPath('tx:resp.bd', [
      ['살부타몰','salbutamol'], ['알부테롤','salbutamol'], ['테르부탈린','terbutaline'],
      ['프로카테롤','procaterol'], ['포르모테롤','formoterol'], ['살메테롤','salmeterol'],
      ['인다카테롤','indacaterol'], ['빌란테롤','vilanterol'], ['올로다테롤','olodaterol'],
      ['이프라트로퓸','ipratropium'], ['티오트로퓸','tiotropium'], ['티오트로피움','tiotropium'],
      ['글리코피로니움','glycopyrronium'], ['유메클리디늄','umeclidinium'], ['아클리디늄','aclidinium'],
      ['테오필린','theophylline'], ['아미노필린','aminophylline'], ['테오브로민','theobromine'],
    ], [
      ['physio:saba','58명 중 31명','7bdda27b-e123'],
      ['physio:saba','피하주사 0.5 mg','5d79e3a0-a83e'],
      ['physio:laba','급속내성','1357550'],
      ['physio:sama','1.6%','ae462cd6-615b'],
      ['physio:lama','두 번에 걸쳐','c6343458-617b'],
      ['drug:tiotropium','같은 캡슐에서 두 번','7b656b14-fcaa'],
      ['physio:methylxanthine','유리 테오필린','882657ae-e15b'],
    ]);
    const has74=!!find('.update-set[data-edition="74"]');
    checkCorrections('tx:resp.bd',has74 ? 10 : 3);
    if (has74) {
      // v0.74의 7개 정정이 계열 2곳과 성분 1곳에 각각 한 번씩 붙는지 확인한다.
      for (const [owner,n] of [['physio:nonselective_adrenergic_nebulized',2],
        ['physio:pde3_pde4_dual_inhaled',3],['drug:ensifentrine',2]]) {
        const notes=all('#pane-lib .clsgrp[data-mid="tx:resp.bd"] [data-context="'+owner+'"] + details.prior-wording')
          .map(box=>box.previousElementSibling.textContent);
        assert.equal(notes.length,n,owner);
        assert.equal(new Set(notes).size,n,owner);
      }
    }
    jump('drug:salbutamol');
    click('.card.open .xlink[data-jump="physio:loop_diuretic"]');
    assert.equal(active(),'physio:loop_diuretic');
    jump('drug:formoterol');
    click('.card.open .xlink[data-jump="drug:budesonide"]');
    assert.equal(selected(),'drug:budesonide');
  }
  if (hasAi) {
    checkReadingPath('tx:resp.ai', [
      ['부데소니드','budesonide'], ['플루티카손 프로피오네이트','fluticasone_propionate'],
      ['플루티카손 푸로에이트','fluticasone_furoate'], ['베클로메타손','beclomethasone'],
      ['시클레소니드','ciclesonide'], ['모메타손','mometasone'], ['몬테루카스트','montelukast'],
      ['프란루카스트','pranlukast'], ['자피르루카스트','zafirlukast'], ['오말리주맙','omalizumab'],
      ['메폴리주맙','mepolizumab'], ['레슬리주맙','reslizumab'], ['벤랄리주맙','benralizumab'],
      ['데페모키맙','depemokimab'], ['두필루맙','dupilumab'], ['테제펠루맙','tezepelumab'],
    ], [
      ['physio:ics','평균 1.2 cm','22938716'],
      ['physio:ltra','몬테루카스트 경고','fda-requires-boxed-warning'],
      ['physio:biologic_ige','투여 전 총 IgE','7f6a2191-adfb'],
      ['physio:biologic_ige','34/68명 대 28/69명','17250692'],
      ['physio:biologic_il5','희귀의약품 지정','EPAR/exdensur'],
      ['physio:biologic_il5','별도 박스 경고는 없다','da6aca1a-19ed'],
      ['physio:biologic_il5','금기와 과민반응 경고','053b9158-2a5b'],
      ['drug:depemokimab','교체 급여','41738176'],
      // v0.90에서 대상 문장과 함께 빠진 안내다. 같은 내용은 계열 설명에 남아 있다.
      ...(edition>=90 ? [] : [['physio:biologic_il4r','이동하는 신호','35350765']]),
      ['physio:biologic_il4r','결막염과 기저 질환','30851191'],
      ['physio:biologic_il4r','6~11세','595f437d-2729'],
      ['physio:biologic_tslp','전체 0.44','33979488'],
    ]);
    checkCorrections('tx:resp.ai',5);
    jump('drug:depemokimab');
    click('.card.open .xlink[data-jump="drug:mepolizumab"]');
    assert.equal(selected(),'drug:mepolizumab');
    jump('drug:zafirlukast');
    click('.card.open .xlink[data-jump="drug:warfarin"]');
    assert.equal(selected(),'drug:warfarin');
  }
  if (hasCough) {
    checkReadingPath('tx:resp.cough', [
      ['코데인','codeine'], ['덱스트로메토르판','dextromethorphan'], ['클로페라스틴','cloperastine'],
      ['벤프로페린','benproperine'], ['지페프롤','zipeprol'], ['노스카핀','noscapine'],
      ['레보드로프로피진','levodropropizine'], ['옥솔아민','oxolamine'], ['옥솔라민','oxolamine'],
      ['구아이페네신','guaifenesin'], ['아세틸시스테인','acetylcysteine'], ['에르도스테인','erdosteine'],
      ['소브레롤','sobrerol'], ['카르보시스테인','carbocisteine'], ['브롬헥신','bromhexine'], ['암브록솔','ambroxol'],
    ], [
      ['physio:antitussive_central_opioid','12~17세','ab0d0c01-34e8'],
      ['physio:antitussive_central_opioid','5일 이내','5819bdf7-300e'],
      ['physio:antitussive_central_nonopioid','소아 100명','15231978'],
      edition>=90 ? ['physio:antitussive_central_nonopioid','서방 현탁액의 미국 표시','e3e1d126-76c2']
        : ['physio:antitussive_central_nonopioid','벤프로페린','12567913'],
      ['physio:antitussive_peripheral','디히드로코데인군 22%','9701421'],
      ['drug:oxolamine','10세 미만','2716683'],
      ['physio:expectorant','378명','24003241'],
      ['physio:mucolytic','전체 악화율','39349461'],
      ['drug:erdosteine','활성 대사체 M1','product/287/smpc'],
      ['physio:mucoregulator','11일 시험','4915361'],
    ]);
    checkCorrections('tx:resp.cough',3);
    jump('drug:noscapine');
    click('.card.open .xlink[data-jump="drug:warfarin"]');
    assert.equal(selected(),'drug:warfarin');
    jump('drug:acetylcysteine');
    click('.card.open .xlink[data-jump="tx:resp.bd"]');
    assert.equal(win.location.hash,'#tx:resp.bd');
  }
  if (hasBd) {
    // 검토 탭에 원문만 따로 남으면 정정의 의미가 사라진다.
    const copies=all('#pane-rev [data-context]');
    const totals={63:[15,3],64:[21,5],65:[26,8],66:[36,10],67:[44,14],68:[52,17],69:[64,23],70:[71,28],71:[81,36],72:[89,41],73:[103,52],74:[129,65],75:[129,65],76:[129,65],77:[134,70],78:[137,73],79:[139,75],80:[140,75],81:[149,84],82:[151,86],83:[154,88],84:[157,91],85:[160,92],86:[161,92],87:[161,92],88:[161,92],89:[161,92],90:[160,92],91:[157,89],92:[150,82],93:[145,82],94:[136,79],95:[136,79],96:[136,79],97:[136,79],98:[136,79],99:[134,77],100:[134,77]};
    // v0.86은 문장을 빼기만 해서 보강 목록에 칸이 없다. 제목에 적힌 판을 읽는다.
    const heading=find('.topbar h1').textContent.match(/v0\.(\d+)/)?.[1];
    const latest=all('.update-set').length ? heading : undefined;
    const [contextCount,correctionCount]=latest ? totals[latest] :
      [hasCough ? 11 : hasAi ? 9 : 5,hasCough ? 3 : hasAi ? 2 : 0];
    assert.equal(copies.length,contextCount);
    assert.equal(all('#pane-rev details.prior-wording').length,correctionCount);
    for (const note of copies) {
      const matches=all('#pane-lib [data-context="'+note.dataset.context+'"]')
        .filter(n=>n.textContent===note.textContent);
      assert.equal(matches.length,1,note.dataset.context);
      const box=note.nextElementSibling;
      const isCorrection=note.querySelector('strong').textContent.startsWith('정정 · ');
      assert.equal(!!box?.matches('details.prior-wording'),isCorrection);
      assert.deepEqual([...note.querySelectorAll('a.srcchip')].map(a=>a.href),
        [...matches[0].querySelectorAll('a.srcchip')].map(a=>a.href));
      if (isCorrection) {
        assert.ok(!box.open && box.querySelector('summary') && box.querySelector('a.srcchip[href]'));
        assert.equal(box.textContent,matches[0].nextElementSibling.textContent);
      }
    }
  }
  if (find('.update-set[data-edition="63"]')) {
    const editions=all('.update-set');
    const expected=[
      [63,5,8], [64,8,11], [65,4,13],
      [66,8,15], [67,2,12], [68,7,11],
      [69,7,14], [70,4,14], [71,6,11],
      [72,0,14], [73,7,15], [74,0,15],
      [75,19,0], [76,25,0], [77,27,0], [78,22,0], [79,14,0], [80,13,0], [81,20,0], [82,16,0], [83,15,0], [84,17,0], [85,18,0],
    ];
    assert.deepEqual(editions.map(e=>[Number(e.dataset.edition),
      e.querySelectorAll('.update-drug').length,e.querySelectorAll('.update-class').length]),
      expected.filter(([v])=>v<=Number(editions.at(-1).dataset.edition)));
    const targets=all('.update-set a[data-jump]');
    assert.equal(new Set(targets.map(a=>a.dataset.jump)).size,targets.length);
    for (const a of targets) assert.equal(a.getAttribute('href'),'#'+a.dataset.jump);
    input(''); click('.updates > summary');
    assert.ok(find('.updates').open);
    click('.update-drug[data-jump="drug:famotidine"]');
    assert.equal(selected(),'drug:famotidine');
    click('.update-set[data-edition="63"] details > summary');
    click('.update-class[data-jump="physio:ppi"]');
    assert.equal(win.location.hash,'#physio:ppi');
    searchDrug('수크랄페이트','sucralfate');
    searchDrug('프루칼로프라이드','prucalopride');
    if (find('.update-set[data-edition="64"]')) {
      searchDrug('부스코판','hyoscine_butylbromide');
      searchDrug('차전자피','psyllium');
      searchDrug('도큐세이트나트륨','docusate');
    }
    if (find('.update-set[data-edition="65"]')) {
      searchDrug('스멕타이트','diosmectite');
      searchDrug('하이드라섹','racecadotril');
      searchDrug('리팍시민','rifaximin');
    }
    if (find('.update-set[data-edition="66"]')) {
      searchDrug('UDCA','ursodeoxycholic_acid');
      searchDrug('스코폴라민','scopolamine');
      searchDrug('오메프라졸','omeprazole');
    }
    if (find('.update-set[data-edition="67"]')) {
      searchDrug('아즈트레오남','aztreonam');
      searchDrug('클린다마이신','clindamycin');
      searchDrug('나프실린','nafcillin');
    }
    if (find('.update-set[data-edition="68"]')) {
      assert.ok(find('#pane-lib [data-context="drug:zoliflodacin"] a.srcchip[href*="fda-approves-two-oral-therapies"]'));
      searchDrug('답토마이신','daptomycin');
      searchDrug('포스포마이신','fosfomycin');
      searchDrug('졸리플로다신','zoliflodacin');
    }
    if (find('.update-set[data-edition="69"]')) {
      searchDrug('미카펀진','micafungin');
      searchDrug('프라지콴텔','praziquantel');
      searchDrug('프리마퀸','primaquine');
    }
    if (find('.update-set[data-edition="70"]')) {
      assert.ok(find('#pane-lib [data-context="drug:bulevirtide"] a.srcchip[href*="fda-approves-first-treatment-chronic-hepatitis"]'));
      searchDrug('발록사비르','baloxavir');
      searchDrug('렘데시비르','remdesivir');
      searchDrug('불레비르타이드','bulevirtide');
    }
    if (find('.update-set[data-edition="71"]')) {
      assert.ok(find('#pane-lib [data-context="physio:activin_ligand_trap"] a.srcchip[href*="39038479"]'));
      searchDrug('수티믈리맙','sutimlimab');
      searchDrug('루스파터셉트','luspatercept');
      searchDrug('리툭시맙','rituximab');
    }
    if (find('.update-set[data-edition="72"]')) {
      searchDrug('데노수맙','denosumab');
      searchDrug('테리파라타이드','teriparatide');
      searchDrug('아데노신','adenosine');
    }
    if (find('.update-set[data-edition="73"]')) {
      assert.equal(all('.owned .drug-jump').filter(a=>!id(a.dataset.jump).classList.contains('drug-detail')).length,0);
      assert.ok(find('#pane-lib [data-context="physio:il6_receptor_blocker"] a.srcchip[href*="33804790"]'));
      searchDrug('콜히친','colchicine');
      searchDrug('토실리주맙','tocilizumab');
      searchDrug('아바타셉트','abatacept');
      searchDrug('필고티닙','filgotinib');
      searchDrug('이미퀴모드','imiquimod');
      searchDrug('플루오로우라실','fluorouracil');
      searchDrug('살리실산','salicylic_acid');
    }
    if (Number(find('.topbar h1').textContent.match(/v0\.(\d+)/)?.[1])>=86) {
      const body=doc.body.textContent;
      for (const gone of ['식도암 연관을 신호','역류질환 환자 16명','묽은 사과주스','간손상 증례가 있다'])
        assert.ok(!body.includes(gone),gone);
      assert.ok(id('drug:lansoprazole').textContent.includes('캐나다 입원 환자 31,152명'));
      assert.ok(id('drug:domperidone').textContent.includes('하루 30 mg을 넘기지'));
      assert.ok(id('drug:prochlorperazine').textContent.includes('좌불안석이 흔하다'));
    }
    if (Number(find('.topbar h1').textContent.match(/v0\.(\d+)/)?.[1])>=87) {
      const body=doc.body.textContent;
      for (const gone of ['림프절 페스트에서 자리가','바베스열원충증에는 아지트로마이신','근이영양증 소아가 세프디토렌'])
        assert.ok(!body.includes(gone),gone);
      assert.ok(id('drug:voriconazole').textContent.includes('최저 농도 1~5.5 mg/L'));
      assert.ok(id('drug:levofloxacin').textContent.includes('다제내성 결핵 환자와 접촉한'));
    }
    if (Number(find('.topbar h1').textContent.match(/v0\.(\d+)/)?.[1])>=88) {
      const body=doc.body.textContent;
      for (const gone of ['심실 조율 실패','시토스테롤이 21% 내렸고','프로베네시드를 더한 교차시험','PDB 6KE5'])
        assert.ok(!body.includes(gone),gone);
      assert.ok(id('drug:felodipine').textContent.includes('에리트로마이신도 농도를'));
      assert.ok(id('drug:bevantolol').textContent.includes('간경변 환자 10명'));
      assert.ok(id('drug:acetazolamide').textContent.includes('복막투석 환자 20.6시간'));
    }
    if (Number(find('.topbar h1').textContent.match(/v0\.(\d+)/)?.[1])>=89) {
      const body=doc.body.textContent;
      for (const gone of ['당뇨병 환자 20명의 교차시험','14개월 아이가 먹은 뒤','아마톡신 중독 2,108명','미글리톨을 이틀 쓴'])
        assert.ok(!body.includes(gone),gone);
      assert.ok(id('drug:pioglitazone').textContent.includes('겜피브로질은 피오글리타존의'));
      assert.ok(id('drug:glibenclamide').textContent.includes('글리벤클라미드 38건'));
      assert.ok(id('drug:teneligliptin').textContent.includes('하루 160 mg에서는 QT'));
    }
    if (Number(find('.topbar h1').textContent.match(/v0\.(\d+)/)?.[1])>=90) {
      const body=doc.body.textContent;
      for (const gone of ['경증 천식 환자 9명에게','지페프롤 섭취 뒤 사망','과거 흡연자 16명을','수컷 쥐에 와파린'])
        assert.ok(!body.includes(gone),gone);
      assert.ok(id('drug:theophylline').textContent.includes('100 mg/L 초과'));
      assert.ok(id('drug:oxolamine').textContent.includes('INR을 연장'));
      assert.ok(id('drug:roflumilast').textContent.includes('FEV1 50% 미만'));
    }
    if (Number(find('.topbar h1').textContent.match(/v0\.(\d+)/)?.[1])>=91) {
      const body=doc.body.textContent;
      for (const gone of ['8개월까지 검출','갈락토올리고당','메틸렌블루보다','RNA 시퀀싱에서 루스파터셉트'])
        assert.ok(!body.includes(gone),gone);
      assert.ok(id('drug:fondaparinux').textContent.includes('의심 환자 133명'));
      assert.ok(id('drug:cyanocobalamin').textContent.includes('위를 모두 잘라 낸 뒤'));
      assert.ok(id('drug:cyclosporine').textContent.includes('11명 중 9명'));
      // v0.91에서 안내가 함께 빠졌지만 신경병증 주의는 본문에 남아야 한다.
      assert.ok(id('physio:pyridoxine_cofactor').textContent.includes('하루 50 mg 미만'));
    }
    if (Number(find('.topbar h1').textContent.match(/v0\.(\d+)/)?.[1])>=92) {
      const body=doc.body.textContent;
      for (const gone of ['자이로릭정 72원','사람 약동학을 이번 묶음에서','두 제품을 한 번씩 교차','미세분쇄 OXYCONTIN'])
        assert.ok(!body.includes(gone),gone);
      assert.ok(id('drug:indomethacin').textContent.includes('건강인 4명 중 2명'));
      assert.ok(id('drug:febuxostat').textContent.includes('2016년 7월 1일'));
      // 안내가 함께 빠졌지만 혈압 재확인과 의존 위험은 본문에 남아야 한다.
      assert.ok(id('physio:cox2_selective').textContent.includes('시작 2주 안에 다시 측정'));
      assert.ok(id('physio:nonopioid_central_analgesic').textContent.includes('의존과 남용 사례가 보고돼'));
    }
    if (Number(find('.topbar h1').textContent.match(/v0\.(\d+)/)?.[1])>=93) {
      const body=doc.body.textContent;
      for (const gone of ['아드반탄','돼지 피부에','Ames test','마개를 꼭 닫아둔다'])
        assert.ok(!body.includes(gone),gone);
      assert.ok(id('drug:clobetasol').textContent.includes('2주 연속을 넘기지 않고'));
      assert.ok(id('drug:fluocinonide').textContent.includes('18명 중 2명'));
      assert.ok(id('drug:alitretinoin').textContent.includes('임부금기 1등급'));
      // 안내가 함께 빠졌지만 약을 끊은 뒤의 재발 자료는 본문에 남아야 한다.
      assert.ok(id('physio:jak_inhibitor_oral_derm').textContent.includes('위약 전환군 80.9%'));
      assert.ok(id('physio:calcineurin_inhibitor_topical').textContent.includes('142일'));
    }
    if (Number(find('.topbar h1').textContent.match(/v0\.(\d+)/)?.[1])>=94) {
      const body=doc.body.textContent;
      for (const gone of ['틱 장애','12,325원','소비자제품안전위원회','이번 조사에서 약동학'])
        assert.ok(!body.includes(gone),gone);
      assert.ok(id('physio:nasal_decongestant_imidazoline').textContent.includes('7일에서 5일로'));
      assert.ok(id('drug:promethazine').textContent.includes('치명적 호흡 억제'));
      assert.ok(id('drug:olopatadine').textContent.includes('본인부담 100%'));
      // 안내가 함께 빠졌지만 중단 뒤 가려움, 세척할 물, 사용 기간은 본문에 남아야 한다.
      assert.ok(id('physio:h1_antihistamine_2nd').textContent.includes('중단한 뒤 드물게 심한 가려움'));
      assert.ok(id('physio:nasal_saline').textContent.includes('끓여 식힌 물'));
      assert.ok(id('physio:nasal_anticholinergic').textContent.includes('감기에 4일 초과'));
      assert.ok(id('physio:corticosteroid_systemic_short').textContent.includes('3~4주 미만'));
    }
    if (Number(find('.topbar h1').textContent.match(/v0\.(\d+)/)?.[1])>=95) {
      const body=doc.body.textContent;
      for (const gone of ['5만 명당 1명 미만','머리대머리로 비교된','KMD-3213G','VESIcare LS'])
        assert.ok(!body.includes(gone),gone);
      // 계열과 약 설명에 겹친 경고는 한쪽에 남아야 한다.
      assert.ok(id('physio:5ari').textContent.includes('2를 곱해'));
      assert.ok(id('physio:5ari').textContent.includes('최소 6개월간 헌혈하지 않는다'));
      assert.ok(id('drug:alfuzosin').textContent.includes('유일하게 QT 연장 경고'));
      assert.ok(id('drug:tadalafil').textContent.includes('유기 질산염이 금기'));
      assert.ok(id('physio:pde5_inhibitor').textContent.includes('최소 하루 전에 α 차단제를 끊어야'));
      assert.ok(id('physio:vasopressin_v2_agonist').textContent.includes('7일 이내와 약 1개월에 측정'));
      assert.ok(id('drug:desmopressin').textContent.includes('국내에서는 다른 제형'));
    }
    if (Number(find('.topbar h1').textContent.match(/v0\.(\d+)/)?.[1])>=96) {
      const body=doc.body.textContent;
      // 정맥영양 망간 용량 정정. 본문과 모식도 어디에도 옛 값이 남지 않아야 한다.
      for (const gone of ['망간 2~5 mg','망간 2–5 mg','티아민 5 mg','다시 나오지 않으므로','글자가 뒤바뀌어'])
        assert.ok(!body.includes(gone),gone);
      const card=id('drug:multivitamin');
      for (const part of ['망간 55 µg','구리 0.3~0.5 mg','티아민 6 mg']) assert.ok(card.textContent.includes(part),part);
      assert.ok(card.querySelector('a.srcchip[href$="Appropriate-Dosing-for-PN.pdf"]'));
      const svg=id('physio:thiamine_micronutrient').querySelector('svg').textContent;
      assert.ok(svg.includes('망간 55 µg')&&svg.includes('티아민 6 mg/일'));
      assert.ok(id('physio:dextrose_iv').textContent.includes('보충이 이루어질 때까지 영양을 더 올리지 않는다'));
      assert.ok(id('drug:kcl').textContent.includes('희석해서만 쓴다'));
      // 이 문장은 v0.97에서 저혈당 예외를 넣어 고쳤다.
      if (Number(find('.topbar h1').textContent.match(/v0\.(\d+)/)?.[1])<97)
        assert.ok(id('physio:thiamine_micronutrient').textContent.includes('티아민보다 먼저 정맥 포도당을 절대 주지 말 것'));
    }
    if (Number(find('.topbar h1').textContent.match(/v0\.(\d+)/)?.[1])>=97) {
      const body=doc.body.textContent;
      for (const gone of ['0.5 g/kg/시간','절대 주지 말 것','SIGN 프로토콜','간독성을 줄인다'])
        assert.ok(!body.includes(gone),gone);
      assert.ok(id('physio:dextrose_iv').textContent.includes('5 mg/kg/분'));
      const thia=id('physio:thiamine_micronutrient');
      for (const part of ['저혈당이면 티아민을 기다리느라 포도당을 늦추지 않는다','200 mg을 하루 세 번','500 mg을 30분에 걸쳐','구리를 아예 끊으면'])
        assert.ok(thia.textContent.includes(part),part);
      const svg=thia.querySelector('svg').textContent;
      assert.ok(svg.includes('저혈당이면 포도당을 바로')&&!svg.includes('SIGN'));
      for (const key of ['20642790','22104258','alcohol-use-disorder/wernicke-encephalopathy'])
        assert.ok(thia.querySelector('a.srcchip[href*="'+key+'"]'),key);
      assert.ok(!all('a.srcchip').some(a=>a.href.includes('?term=')));
    }
    if (Number(find('.topbar h1').textContent.match(/v0\.(\d+)/)?.[1])>=98) {
      const dex=id('physio:dextrose_iv'), aa=id('physio:amino_acid_iv'), lip=id('physio:lipid_emulsion_iv');
      for (const [card,parts] of [[dex,['70% 미만','900 mOsm/L']],[aa,['1.2~1.3 g/kg','보정체중 1 kg에 1.3 g 이상','지속적 신대체요법 중이면 1.5~1.7 g/kg','간부전이라고 단백질을 제한하지 않는다']],[lip,['1.5 g/kg 이하']]])
        for (const part of parts) assert.ok(card.textContent.includes(part),part);
      for (const card of [dex,aa,lip]) for (const gone of ['1.3~1.5 g/kg','1.3–1.5 g/kg','0.7–1.5','2~3일에 걸쳐 그 목표','실제 체중은 과다 투여','양이 아니다','수주–수개월'])
        assert.ok(!card.textContent.includes(gone),gone);
      for (const key of ['ACNM.2024.16.3.89','ACNM.26.0059'])
        assert.ok(aa.querySelector('a.srcchip[href*="'+key+'"]'),key);
      assert.ok(!all('a.srcchip').some(a=>a.href.includes('ESPEN-guideline-on-clinical-nutrition-in-the-intensive-care-unit')));
    }
    if (Number(find('.topbar h1').textContent.match(/v0\.(\d+)/)?.[1])>=99) {
      const tnf=id('physio:tnf_blocker_nonmab'), il6=id('physio:il6_receptor_blocker'), cos=id('physio:costim_modulator'), jak=id('physio:jak1_selective_oral');
      for (const [card,parts] of [[tnf,['근거 수준 낮음']],[il6,['거대세포동맥염','8 mg/kg을 4주마다','같은 금기가 없다']],[cos,['TNF 억제제와는 함께 쓰지 않는다']],[jak,['절대림프구수 500/µL 미만','말기 신장애','모두 효과에 기여한다']]])
        for (const part of parts) assert.ok(card.textContent.includes(part),part);
      for (const card of [tnf,il6,cos,jak]) for (const gone of ['근거 높음','국내 적응증은 셋뿐','림프구를 깎지 않는다','대사체가 한다','병용이 필수가 아니다','끊으면 항체','355,000원'])
        assert.ok(!card.textContent.includes(gone),gone);
      assert.ok(tnf.querySelector('a.srcchip[href*="PMC13619551"]'));
      assert.ok(il6.querySelector('a.srcchip[href*="2018032200005"]')&&il6.querySelector('a.srcchip[href*="2018032200007"]'));
      assert.ok(!tnf.querySelector('.xlink[data-jump="physio:immunomodulator_thiopurine"]'));
    }
    if (Number(find('.topbar h1').textContent.match(/v0\.(\d+)/)?.[1])>=100) {
      const nmba=id('physio:nmba_nondepolarizing'), a2=id('physio:alpha2_sedation');
      for (const [card,parts] of [[nmba,['두 약 모두 오래 간다','22~29분','국가필수의약품','30 mL/분 미만','0.3~0.6 mg/kg/시간','근거 수준 낮음']],[a2,['0.2~0.7 mcg/kg/시간','0.7을 넘기지 않도록','63.7세 이하 중환자의 사망률 증가','중환자실 진정의 저혈압은 24%']]])
        for (const part of parts) assert.ok(card.textContent.includes(part),part);
      for (const card of [nmba,a2]) for (const gone of ['0.2–1 mcg','반대 방향','20~29분','1차 약제로 권고','한 문서 안에서 두 진술'])
        assert.ok(!card.textContent.includes(gone),gone);
      assert.ok(!all('a.srcchip').some(a=>a.href.includes('en.wikipedia.org/wiki/Sugammadex')));
      // 모식도 화살촉은 자기 그림 안의 것을 가리켜야 화면에 나온다.
      const marks=all('.gfig marker').map(m=>m.id);
      assert.strictEqual(new Set(marks).size,marks.length);
      for (const card of [nmba,a2]) for (const line of card.querySelectorAll('.gfig [marker-end]')) {
        const mark=find('#'+line.getAttribute('marker-end').match(/#([^)]+)/)[1]);
        assert.strictEqual(mark?.closest('svg'),line.closest('svg'));
      }
    }
    if (find('.update-set[data-edition="85"]')) {
      searchDrug('밀크시슬','silymarin');
      searchDrug('판크레아틴','pancreatin');
      searchDrug('인클리시란','inclisiran');
      searchDrug('아세타졸아미드','acetazolamide');
      assert.ok(id('drug:silymarin').textContent.includes('독성 간질환'));
    }
    if (find('.update-set[data-edition="84"]')) {
      searchDrug('록사두스타트','roxadustat');
      searchDrug('황산제일철','ferrous_sulfate');
      searchDrug('보울라디','saccharomyces_boulardii');
      searchDrug('경구수액','ors');
      assert.ok(id('drug:hydroxocobalamin').textContent.includes('자체 허가사항'));
    }
    if (find('.update-set[data-edition="83"]')) {
      searchDrug('맥페란','metoclopramide');
      searchDrug('모사프리드','mosapride');
      searchDrug('피나베륨','pinaverium');
      searchDrug('디멘히드리네이트','dimenhydrinate');
    }
    if (find('.update-set[data-edition="82"]')) {
      searchDrug('리팜핀','rifampin');
      searchDrug('보리코나졸','voriconazole');
      searchDrug('아토바퀸','atovaquone');
      searchDrug('테노포비르','tenofovir');
      assert.ok(id('drug:pyrazinamide').textContent.includes('PanD를 없애게'));
    }
    if (find('.update-set[data-edition="81"]')) {
      searchDrug('아미카신','amikacin');
      searchDrug('미노사이클린','minocycline');
      searchDrug('목시플록사신','moxifloxacin');
      searchDrug('테이코플라닌','teicoplanin');
      searchDrug('콜리스틴','colistin');
      assert.ok(id('drug:clarithromycin').textContent.includes('니페디핀에서'));
    }
    if (find('.update-set[data-edition="80"]')) {
      searchDrug('메살라진','mesalazine');
      searchDrug('베돌리주맙','vedolizumab');
      searchDrug('토파시티닙','tofacitinib');
      searchDrug('유파다시티닙','upadacitinib');
      searchDrug('오자니모드','ozanimod');
      assert.ok(id('drug:azathioprine').textContent.includes('TPMT만 보면'));
    }
    if (find('.update-set[data-edition="79"]')) {
      searchDrug('시메티콘','simethicone');
      searchDrug('락툴로스','lactulose');
      searchDrug('피코설페이트','sodium_picosulfate');
      searchDrug('산화마그네슘','magnesium_oxide');
      searchDrug('소르비톨','sorbitol');
      assert.ok(id('drug:ramosetron').textContent.includes('성별에 따라'));
    }
    if (find('.update-set[data-edition="78"]')) {
      searchDrug('일라프라졸','ilaprazole');
      searchDrug('테고프라잔','tegoprazan');
      searchDrug('레바미피드','rebamipide');
      searchDrug('에카베트','ecabet');
      searchDrug('니자티딘','nizatidine');
      assert.ok(id('drug:pantoprazole').textContent.includes('REVISE'));
    }
    if (find('.update-set[data-edition="77"]')) {
      searchDrug('세파클러','cefaclor');
      searchDrug('세프트리악손','ceftriaxone');
      searchDrug('오구멘틴','amoxicillin_clavulanate');
      searchDrug('메로페넴','meropenem');
      searchDrug('세프포독심','cefpodoxime');
      assert.ok(id('drug:piperacillin_tazobactam').textContent.includes('MERINO'));
    }
    if (find('.update-set[data-edition="76"]')) {
      searchDrug('암로디핀','amlodipine');
      searchDrug('레보암로디핀','s_amlodipine');
      searchDrug('텔미사르탄','telmisartan');
      searchDrug('메토프로롤','metoprolol');
      searchDrug('페린도프릴','perindopril');
      assert.ok(id('drug:amlodipine').textContent.includes('PRAISE-2'));
      assert.ok(id('drug:valsartan').textContent.includes('철회됐다'));
    }
    if (find('.update-set[data-edition="75"]')) {
      searchDrug('메트포르민','metformin');
      searchDrug('제미글립틴','gemigliptin');
      searchDrug('테네리글립틴','teneligliptin');
      searchDrug('세마글루타이드','semaglutide');
      searchDrug('글리부라이드','glibenclamide');
      assert.ok(id('drug:semaglutide').textContent.includes('SUSTAIN-6'));
    }
    if (find('.update-set[data-edition="74"]')) {
      assert.ok(find('#pane-lib [data-context="drug:ipratropium_nasal"] a.srcchip[href*="6493c00f-2306-2cb6-9624-4ea678f66576"]'));
      assert.ok(find('#pane-lib [data-context="drug:pimecrolimus_top"] a.srcchip[href*="/mesh/68022061"]'));
      searchDrug('알리트레티노인','alitretinoin');
      searchDrug('세티리진','cetirizine');
      searchDrug('피메크로리무스','pimecrolimus_top');
      searchDrug('엔시펜트린','ensifentrine');
    }
    input('');
  }
  jump('drug:invalid_x');assert.equal(active(),undefined);assert.ok(id('v-top').classList.contains('on'));
  jump('%xx');assert.ok(id('link-feedback').textContent.includes('찾지 못'));
  jump('drug:insulin_glargine'); await tick();
  assert.equal(selected(),'drug:insulin_glargine');
  // 이야기 카드: 그림이 만들어지고, 원래 문장은 접힌 채 남으며, 약 주소로 바로 갈 수 있다.
  for (const card of all('.card.cls.has-story')) {
    jump(card.id); await tick();
    assert.equal(active(),card.id);
    const part=s=>card.querySelector(s);
    assert.ok(part('.sfig svg .pump') && part('.scap').textContent.length>5,card.id+' 그림');
    assert.ok(doc.body.classList.contains('story-on'));
    assert.ok(card.querySelectorAll('details.base-text .sent').length>10 && !part('details.base-text').open);
    for (const b of card.querySelectorAll('.stext .seg button[data-go]')) { b.click(); assert.ok(b.classList.contains('on'),card.id+' '+b.textContent); }
    for (const z of card.querySelectorAll('.quiz')) {
      z.querySelector(`button[data-q="${z.dataset.ok}"]`).click();
      assert.match(z.querySelector('.qa').textContent,/^맞습니다\. .{10,}/,card.id+' 예상 문제');
    }
    part('.stext .k').click(); assert.ok(id('story-pop').textContent.length>5);
    part('.stext .r').click(); assert.ok(id('story-pop').querySelector('a[href^="https://"]'));
    for (const k of card.querySelectorAll('.sdrug .k')) {
      id('story-pop').hidden=true;
      k.dispatchEvent(new win.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
      assert.ok(!id('story-pop').hidden && id('story-pop').textContent.length>5,card.id+' 키보드 용어');
    }
    for (const row of card.querySelectorAll('.drug-detail')) {
      jump(row.id); await tick();
      assert.equal(selected(),row.id); assert.ok(row.querySelector('.sdrug') && !row.closest('details'),row.id);
    }
  }
  assert.deepEqual(errors,[]);
  console.log('PHYSIO NAV PASS',cards.length,'classes',drugs.length,'drugs',nodes.length,'nodes',all('a[data-jump]').length,'links');
}
check().catch(e=>{console.error(e.message,win.location.hash,e.stack?.split('\n').slice(-3).join(' '),errors.slice(0,4));process.exitCode=1;}).finally(()=>win.close());
