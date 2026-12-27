#!/usr/bin/env node
/**
 * build.js — 만성질환 가이드 포털 빌드
 *
 * 원칙:
 *  - 대원칙: 기본 데이터셋(DATA: 약물·용량·급여기준·임상 수치·근거 출처·전역 ID)을 임의로 변경하지 않는다.
 *    변경은 원문 재확인 + 명시 승인 + changelog 기록 시에만. 화면·디자인·구조는 고칠 수 있으나
 *    고친 뒤 DATA와 recommend() 결과가 이전과 같음을 검증한다.
 *  - 이 빌드는 guides_src를 읽어 가공본을 public/guides에 쓴다. 빌드 중 소스 파일은 덮어쓰지 않는다.
 *  - 각 가이드 상단에 "공통 헤더"를 주입한다 (position:fixed 상단바 + body push-down).
 *    → 기존 가이드의 sticky 탭바와 충돌하지 않게, 주입 헤더 높이만큼 body를 내린다.
 *  - 멱등(idempotent): 이미 주입된 표식(MARK)이 있으면 건너뛴다.
 *  - registry.json 단일 진실 공급원. 가이드 추가/이모지/제목 변경은 여기만 고친다.
 *
 * 사용:  node scripts/build.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SRC_DIRS = [
  path.resolve(ROOT, 'guides_src'),                 // 1순위: 리포 내 원본
  '/mnt/user-data/uploads',                         // 2순위: 업로드 폴더(빌드 환경)
];
const OUT_DIR = path.resolve(ROOT, 'public', 'guides');
const REG = JSON.parse(fs.readFileSync(path.resolve(ROOT, 'src', 'registry.json'), 'utf8'));

const MARK = '<!--PORTAL_HEADER_V1-->';
const HDR_H = 46; // px, 주입 헤더 높이

// ── 공용 뒤로가기 트랩(Back-Trap): 모든 가이드에 자동 주입 ──
// 모바일/브라우저 뒤로가기가 페이지를 이탈시키지 않고 (1)열린 팝업을 닫거나 (2)앱 내부 "도서관 돌아가기" 뷰-백을 실행.
// build.js가 이 모듈의 단일 소스. 신규 가이드는 registry 추가 후 빌드만 하면 자동 적용. (원본 소스 무손상)
const BT_MARK = '<!--BACK_TRAP_V6-->';
const BT_OLD_MARKS = ['<!--BACK_TRAP_V1-->','<!--BACK_TRAP_V2-->','<!--BACK_TRAP_V3-->','<!--BACK_TRAP_V4-->','<!--BACK_TRAP_V5-->','<!--BACK_TRAP_V6-->',
  '<!--PORTAL_VIEWER_V1-->'];
const BACKTRAP = BT_MARK + `
<script>
/* 공용 뒤로가기 트랩 v6 (build.js 자동 주입) — 뒤로가기 시 열린 팝업을 닫거나, 없으면 "‹ 도서관/돌아가기/목록으로" 뷰-백 실행.
   둘 다 없으면 정상 이탈. 앱 내부 함수명을 몰라도 DOM 레벨로 동작.
   v6: (1) 화면 덮는 패널이 열리면 포털 헤더를 잠시 숨겨 패널 상단 닫기 버튼 노출 (3) 반투명 배경 탭 = 닫기 (2) 팝업을 닫을 때 닫기 함수를 순위 그룹(팝업 계열 → 기타 → 뷰 계열 closeTopic 등)으로 호출, 앞 그룹이 오버레이를 건드리면 중단.
   v5: (1) 네이티브 <dialog open>이 있으면 대기(소유 모듈이 자체 history로 처리) (2) 런타임 뷰-백 감지는 뷰포트 무관(스크롤로 버튼이 가려져도 무장 유지). 로드 시 판정은 v4와 동일. */
(function(){
  "use strict";
  if(window.__backTrapInstalled) return; window.__backTrapInstalled=true;
  var armed=false, consuming=false, baseline=null, backTrapOK=true, lastSched=-1;
  var SHOW_CLASSES=['on','open','active','show','visible','is-open','opened','shown','in'];
  function inView(el){
    var r=el.getBoundingClientRect();
    var iw=Math.min(r.right,innerWidth)-Math.max(r.left,0);
    var ih=Math.min(r.bottom,innerHeight)-Math.max(r.top,0);
    if(iw<=0||ih<=0) return false;
    return iw>=innerWidth*0.5 && (iw*ih)>=innerWidth*innerHeight*0.22;
  }
  function znum(s){ var z=parseInt(s.zIndex,10); return isNaN(z)?0:z; }
  function candidates(){
    var out=[], body=document.body; if(!body) return out;
    var all=body.getElementsByTagName('*');
    for(var i=0;i<all.length;i++){
      var el=all[i];
      if(el.id==='portal-hdr') continue;
      var s=getComputedStyle(el);
      if(s.position!=='fixed' && s.position!=='absolute') continue;
      if(s.display==='none'||s.visibility==='hidden'||parseFloat(s.opacity||'1')<0.05) continue;
      if(znum(s) < 10) continue;
      if(!inView(el)) continue;
      out.push(el);
    }
    return out;
  }
  function overlays(){ if(!baseline) return []; return candidates().filter(function(el){ return !baseline.has(el); }); }
  function isVisible(el, inViewport){
    var s=getComputedStyle(el); if(s.display==='none'||s.visibility==='hidden'||parseFloat(s.opacity||'1')<0.05) return false;
    var r=el.getBoundingClientRect(); if(!(r.width>4 && r.height>4)) return false;
    return inViewport ? (r.bottom>0 && r.top<innerHeight) : true;
  }
  var BACK_ARROW=/[\\u2039\\u2190\\u25C0\\u27E8\\u276E<]/;
  function looksBack(t){
    if(!t) return false; t=t.replace(/\\s+/g,' ').trim(); if(t.length>16) return false;
    if(/\\uB3CC\\uC544\\uAC00\\uAE30/.test(t)) return true;            // 돌아가기
    if(/\\uBAA9\\uB85D\\uC73C\\uB85C/.test(t)) return true;            // 목록으로
    if(/\\uB3C4\\uC11C\\uAD00/.test(t) && BACK_ARROW.test(t)) return true;  // 도서관 + 화살표
    if(BACK_ARROW.test(t) && /\\uBAA9\\uB85D|\\uB9AC\\uC2A4\\uD2B8|\\uCC98\\uC74C|home/i.test(t)) return true;
    return false;
  }
  function backControl(inViewport){
    var nodes=document.body.querySelectorAll('[onclick],a,button,[role=button]');
    for(var i=0;i<nodes.length;i++){
      var el=nodes[i];
      if(el.id==='portal-hdr'||el.closest('#portal-hdr')) continue;
      if(!isVisible(el, inViewport)) continue;
      if(looksBack(el.textContent||'')) return el.closest('[onclick],a,button,[role=button]')||el;
    }
    return null;
  }
  function closeTarget(){
    if(overlays().length>0) return {type:'overlay'};
    if(backTrapOK){ var b=backControl(false); if(b) return {type:'back', el:b}; }
    return null;
  }
  var POPUP_NAME=/modal|img|image|sheet|popup|pop|drawer|dialog|overlay|ref|calc|score|fb|lightbox|menu|tip|layer|^closed$/i;
  var VIEW_NAME=/topic|page|view|detail|section|hub|cat|tab|panel|chapter|floor|lesson/i;
  function closerRank(k){ return POPUP_NAME.test(k.replace(/^(close|hide|dismiss)/i,''))?0:(VIEW_NAME.test(k)?2:1); }
  function appClosers(){
    var bad={close:1,closed:1,stop:1,print:1,open:1,opener:1,focus:1,blur:1,alert:1,confirm:1,prompt:1};
    var list=[];
    for(var k in window){
      try{ if(/^(close|hide|dismiss)/i.test(k) && !bad[k] && typeof window[k]==='function' && window[k].length===0 && (''+window[k]).indexOf('[native code]')<0) list.push({k:k,fn:window[k],r:closerRank(k)}); }catch(e){}
    }
    try{ if(typeof window.close==='function' && (''+window.close).indexOf('[native code]')<0) list.push({k:'close',fn:window.close,r:0}); }catch(e){}
    /* v6: 순위 그룹 [팝업 계열(0), 기타(1), 뷰 계열(2: closeTopic 등)] — 앞 그룹이 오버레이를 건드리면 뒤 그룹은 호출 안 함 */
    return [0,1,2].map(function(r){ return list.filter(function(x){ return x.r===r; }).map(function(x){ return x.fn; }); }).filter(function(g){ return g.length; });
  }
  function ovSig(el){ var s=el.className+'|'+(el.getAttribute('style')||'')+'|'+el.hidden; for(var c=el.firstElementChild,n=0;c&&n<6;c=c.nextElementSibling,n++) s+='|'+c.className+(c.getAttribute('style')||''); return s; }
  function closeOverlays(){
    var ov0=overlays(), snap=ov0.map(ovSig), groups=appClosers();
    for(var gi=0;gi<groups.length;gi++){
      groups[gi].forEach(function(fn){ try{fn.call(window);}catch(e){} });
      var now=overlays(); if(!now.length) break;
      var touched=ov0.some(function(el,i){ return now.indexOf(el)<0 || ovSig(el)!==snap[i]; });
      if(touched) break;
    }
    overlays().forEach(function(el){ SHOW_CLASSES.forEach(function(c){ el.classList.remove(c); }); });
    try{ if(!overlays().length) document.body.style.overflow=''; }catch(e){}
  }
  function held(){ try{ return !!document.querySelector('dialog[open]'); }catch(e){ return false; } }
  /* v6: 화면 덮는 패널/팝업이 포털 헤더 영역까지 올라오면 헤더를 잠시 숨김 — 패널 상단의 닫기·뒤로 버튼이 헤더에 가려지는 문제 방지 */
  function syncHdr(){
    var h=document.getElementById('portal-hdr'); if(!h) return;
    var hb=h.offsetHeight||46, cover=false;
    try{ cover=overlays().some(function(el){ return el.getBoundingClientRect().top < hb; }); }catch(e){}
    var v=cover?'hidden':''; if(h.style.visibility!==v) h.style.visibility=v;
  }
  function refreshOnce(){
    syncHdr();
    if(held()) return;
    var has=!!closeTarget();
    if(has && !armed){ armed=true; try{history.pushState({backTrap:1},'');}catch(e){} }
    else if(!has && armed && !consuming){ consuming=true; try{history.back();}catch(e){} }
  }
  function schedule(){
    var t=(window.performance&&performance.now)?performance.now():+new Date();
    if(lastSched>=0 && t-lastSched<80) return; lastSched=t;
    [0,100,250,450,700].forEach(function(d){ setTimeout(refreshOnce,d); });
  }
  window.addEventListener('popstate', function(){
    if(consuming){ consuming=false; armed=false; return; }
    if(held()) return;
    var tgt=closeTarget();
    if(tgt){
      armed=false;
      if(tgt.type==='overlay') closeOverlays();
      else if(tgt.el){ try{tgt.el.click();}catch(e){} }
      schedule();
    } else { armed=false; }
  });
  function init(){
    baseline=new WeakSet();
    candidates().forEach(function(el){ baseline.add(el); });
    backTrapOK = (backControl(true)===null);
    /* v6: 반투명 배경(backdrop) 자체를 탭하면 닫기 — 가이드가 자체 처리하면(먼저 닫히면) 아무것도 안 함. 불투명 전체화면 패널은 제외 */
    document.addEventListener('click',function(e){
      var t=e.target; if(!t||held()) return;
      var ov=overlays(); if(ov.indexOf(t)<0) return;
      var bg=getComputedStyle(t).backgroundColor||'', a=1;
      if(bg==='transparent'){ a=0; } else if(bg.indexOf('(')>=0){ var parts=bg.slice(bg.indexOf('(')+1, bg.indexOf(')')).split(','); a=parts.length>3?parseFloat(parts[3]):1; }
      if(a>=0.95) return;
      setTimeout(function(){ if(overlays().indexOf(t)>=0){ closeOverlays(); schedule(); } },0);
    },false);
    var mo=new MutationObserver(schedule);
    mo.observe(document.body,{subtree:true,attributes:true,attributeFilter:['class','style','hidden'],childList:true});
    document.addEventListener('click',function(){ schedule(); },true);
    window.addEventListener('resize',schedule);
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',function(){ setTimeout(init,80); });
  else setTimeout(init,80);
})();
</script>
`;

// 기존 트랩 블록 제거(버전 정규화 + 검색색인 오염 방지)
function stripBackTrap(html){
  for(const MK of BT_OLD_MARKS){
    let i=html.indexOf(MK);
    while(i>=0){
      const end=html.indexOf('</script>', i);
      if(end<0) break;
      let e=end+'</script>'.length; if(html[e]==='\n') e++;
      html=html.slice(0,i)+html.slice(e);
      i=html.indexOf(MK);
    }
  }
  return html;
}
// 공용 팝업·그림 뷰어(PortalDialog·PortalLightbox): 단일 소스 scripts/portal_viewer.js — 트랩과 함께 주입
const PV_MARK = '<!--PORTAL_VIEWER_V1-->';
const PORTAL_VIEWER = PV_MARK + '\n<script>\n' + fs.readFileSync(path.join(__dirname, 'portal_viewer.js'), 'utf8').replace(/<\/script/gi, '<\\/script') + '</script>\n';
// </body> 직전에 최신 트랩 주입
function injectBackTrap(html){
  const m=html.match(/<\/body>/i);
  if(!m){ return html; }
  const idx=html.lastIndexOf(m[0]);
  // v0.53 생리 기전 도서관은 ID별 주소와 뒤로가기를 직접 관리한다.
  // 공용 그림 뷰어는 유지하고, 같은 뒤로가기에서 두 번 이동하지 않도록 한다.
  const trap = /<body\b[^>]*\bdata-physio-history="id"/i.test(html) ? '' : BACKTRAP;
  return html.slice(0,idx)+PORTAL_VIEWER+trap+'\n'+html.slice(idx);
}

function findSrc(filename) {
  for (const d of SRC_DIRS) {
    const p = path.join(d, filename);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

// ── 가이드 본문에서 검색 색인 텍스트 추출 ──
// JS 데이터 객체 안에 콘텐츠가 있는 가이드(dm 등)를 위해 script 내 문자열 리터럴도 긁는다.
function extractSearchIndex(html) {
  let s = html;
  // style 블록 제거 (검색 가치 없음)
  s = s.replace(/<style[\s\S]*?<\/style>/gi, ' ');
  // script 내 따옴표 문자열 리터럴 추출 (약물명·상품명이 여기 있음)
  const literals = [];
  const reLit = /["'`]([^"'`\n]{2,80})["'`]/g;
  let m;
  while ((m = reLit.exec(s)) !== null) literals.push(m[1]);
  // 태그 사이 텍스트 노드 추출 (script 제거 후)
  let noScript = s.replace(/<script[\s\S]*?<\/script>/gi, ' ');
  noScript = noScript.replace(/<[^>]+>/g, ' ');
  let text = literals.join(' ') + ' ' + noScript;
  // HTML 엔티티 디코드 (간이)
  text = text.replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>')
             .replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&nbsp;/g,' ');
  // 토큰화: 한글/영문/숫자 덩어리만, 코드성 토큰(함수명·CSS·색상값) 걸러내기
  const tokens = text.match(/[가-힣A-Za-z][가-힣A-Za-z0-9.\-]{1,}/g) || [];
  const STOP = new Set(['function','return','const','var','let','this','null','true','false',
    'div','span','class','style','color','width','height','padding','margin','border','background',
    'document','window','length','push','href','onclick','value','innerHTML','forEach','querySelector',
    'addEventListener','px','rgba','rgb','solid','flex','none','block','center','left','right','top','bottom']);
  const seen = new Set();
  const out = [];
  for (let t of tokens) {
    const low = t.toLowerCase();
    // CSS/색상/순수숫자/너무짧은 영문 제거
    if (/^[0-9.\-]+$/.test(t)) continue;
    if (/^[a-f0-9]{6}$/i.test(t)) continue; // hex color
    if (STOP.has(low)) continue;
    if (/^[a-z]{1,2}$/.test(low)) continue; // 1~2자 영문 약어는 노이즈 많음
    if (seen.has(low)) continue;            // 중복 제거 → 색인 압축
    seen.add(low);
    out.push(t);
    if (out.length >= 3000) break;          // 도구당 상한(색인 비대화 방지)
  }
  return out.join(' ');
}

function headerSnippet(g) {
  // 같은 origin이라 부모 페이지로 history.back; 단독 진입 시엔 index로.
  return `${MARK}
<style>
  #portal-hdr{position:fixed;top:0;left:0;right:0;height:${HDR_H}px;z-index:99999;
    display:flex;align-items:center;gap:10px;padding:0 12px;box-sizing:border-box;
    background:rgba(248,250,252,.94);backdrop-filter:saturate(1.4) blur(10px);
    -webkit-backdrop-filter:saturate(1.4) blur(10px);
    border-bottom:1px solid rgba(20,40,60,.10);
    font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;}
  #portal-hdr a.ph-back,#portal-hdr a.ph-home{display:inline-flex;align-items:center;justify-content:center;
    height:30px;border-radius:8px;text-decoration:none;font-size:13px;font-weight:600;
    color:#1a2530;background:#fff;border:1px solid rgba(20,40,60,.14);transition:.15s;}
  #portal-hdr a.ph-back{padding:0 11px 0 8px;gap:3px;}
  #portal-hdr a.ph-home{width:32px;font-size:15px;}
  #portal-hdr a.ph-back:active,#portal-hdr a.ph-home:active{transform:scale(.96);background:#eef1f4;}
  #portal-hdr .ph-emoji{font-size:17px;line-height:1;}
  #portal-hdr .ph-title{font-size:14.5px;font-weight:700;color:#16202b;white-space:nowrap;
    overflow:hidden;text-overflow:ellipsis;}
  #portal-hdr h1.ph-title{margin:0;padding:0;line-height:inherit;min-width:0;}
  #portal-hdr .ph-tag{font-size:11px;font-weight:600;color:#5a6a78;background:#eef1f4;
    padding:2px 7px;border-radius:999px;white-space:nowrap;}
  #portal-hdr .ph-accent{width:3px;height:18px;border-radius:2px;background:${g.accent};flex:0 0 auto;}
  #portal-hdr .ph-spacer{flex:1 1 auto;min-width:0;}
  body{padding-top:${HDR_H}px !important;}
  @media (max-width:380px){#portal-hdr .ph-tag{display:none;}}
</style>
<div id="portal-hdr" role="navigation" aria-label="포털 내비게이션">
  <a class="ph-back" href="/" title="목록으로">‹ 목록</a>
  <a class="ph-home" href="/" title="홈">🏠</a>
  <span class="ph-accent"></span>
  <span class="ph-emoji">${g.emoji}</span>
  <span class="ph-title">${g.title}</span>
  <span class="ph-spacer"></span>
  <span class="ph-tag">${g.tag}</span>
</div>
`;
}

function injectHeader(html, g) {
  if (html.includes(MARK)) {
    // 이미 주입됨 → 기존 주입 블록을 최신 스니펫으로 교체(멱등 + 갱신)
    const re = new RegExp(MARK + '[\\s\\S]*?<\\/div>\\s*(?=<!--\\/PORTAL_HEADER_V1-->)?', '');
    // 안전하게: 종료 마커 기반 교체
    const start = html.indexOf(MARK);
    const endMark = '<!--/PORTAL_HEADER_V1-->';
    const endIdx = html.indexOf(endMark);
    if (endIdx > -1) {
      return html.slice(0, start) + headerSnippet(g) + '\n' + html.slice(endIdx);
    }
    return html; // 종료 마커 없으면 손대지 않음(보수적)
  }
  const snippet = headerSnippet(g) + '\n<!--/PORTAL_HEADER_V1-->\n';
  // <body ...> 여는 태그 바로 뒤에 삽입
  const m = html.match(/<body[^>]*>/i);
  if (!m) {
    console.warn('  ! <body> 태그 없음 — 헤더 미주입');
    return html;
  }
  const idx = m.index + m[0].length;
  return html.slice(0, idx) + '\n' + snippet + html.slice(idx);
}

// ── SEO 정합 후처리 V1 (2026-10-05) — guides_src 무손상, 출력본(public/guides)에만 적용 ──
// (1) canonical·og:url·JSON-LD url을 registry slug로 정합 (404 canonical 방지)
// (2) JSON-LD "Drug" → "DefinedTerm" (schema.org Drug⊂Product → GSC '제품 스니펫' 오류 방지)
// (3) 관련 가이드 내부링크 블록 (크롤러가 따라갈 <a href> 링크망; GSC '참조 페이지 없음' 해소)
const SEO_SITE = ((REG.meta || {}).siteUrl || '').replace(/\/+$/, '');
const slugOf = g => g.out.replace(/\.html$/, '');
const pageUrl = g => SEO_SITE + '/guides/' + slugOf(g);
const REL_MARK = '<!--SEO_RELATED_V1-->', REL_END = '<!--/SEO_RELATED_V1-->';

function fixCanonical(html, g) {
  const want = pageUrl(g);
  const headEnd = html.search(/<\/head>/i);
  if (headEnd < 0) return html;
  let head = html.slice(0, headEnd), rest = html.slice(headEnd);
  const m = head.match(/<link[^>]*rel=["']canonical["'][^>]*>/i);
  if (!m) return head + `<link rel="canonical" href="${want}">\n` + rest;
  const hm = m[0].match(/href=["']([^"']+)["']/i);
  const cur = hm ? hm[1] : '';
  if (cur === want) return html;
  if (/^https?:\/\//.test(cur)) {
    // head 영역 안에서 정확히 같은 URL 문자열(따옴표 경계)만 교체 → canonical·og:url·JSON-LD url 동시 정합
    head = head.split('"' + cur + '"').join('"' + want + '"');
  } else {
    head = head.replace(m[0], `<link rel="canonical" href="${want}">`);
  }
  return head + rest;
}

function fixJsonLdTypes(html) {
  return html.replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g, (all, body) => {
    let d; try { d = JSON.parse(body); } catch (e) { return all; }
    let n = 0;
    (function walk(o) {
      if (Array.isArray(o)) o.forEach(walk);
      else if (o && typeof o === 'object') {
        if (o['@type'] === 'Drug') { o['@type'] = 'DefinedTerm'; n++; }
        Object.values(o).forEach(walk);
      }
    })(d);
    if (!n) return all;
    return '<script type="application/ld+json">' + JSON.stringify(d).replace(/</g, '\\u003c') + '</script>';
  });
}

function relatedNav(g) {
  const internal = REG.guides.filter(x => !x.external && x.id !== g.id);
  const same = internal.filter(x => x.tag === g.tag);
  const others = internal.filter(x => x.tag !== g.tag);
  const li = x => `<li><a href="/guides/${slugOf(x)}">${esc(x.emoji)} ${esc(x.title)}</a></li>`;
  return `${REL_MARK}
<style>
#seo-related{max-width:960px;margin:28px auto 16px;padding:14px 16px;box-sizing:border-box;border-top:1px solid rgba(20,40,60,.12);
  font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#33414d;font-size:13px;line-height:1.5;}
#seo-related h2{font-size:13px;font-weight:700;margin:10px 0 6px;color:#1a2530;}
#seo-related ul{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:6px 14px;}
#seo-related a{color:#2b5d7d;text-decoration:none;}
#seo-related a:hover{text-decoration:underline;}
</style>
<nav id="seo-related" aria-label="관련 진료 가이드">
${same.length ? `<h2>관련 가이드 · ${esc(g.tag)}</h2>\n<ul>${same.map(li).join('')}</ul>\n` : ''}<h2>다른 진료 가이드</h2>
<ul>${others.map(li).join('')}</ul>
<p style="margin:10px 0 0"><a href="/">진료지원 시스템 — 전체 가이드</a></p>
</nav>
${REL_END}`;
}

function injectRelated(html, g) {
  const a = html.indexOf(REL_MARK), b = html.indexOf(REL_END);
  if (a > -1 && b > a) html = html.slice(0, a) + html.slice(b + REL_END.length); // 멱등: 기존 블록 제거 후 재주입
  const idx = html.toLowerCase().lastIndexOf('</body>');
  if (idx < 0) return html;
  return html.slice(0, idx) + relatedNav(g) + '\n' + html.slice(idx);
}

// ── SEO 요약 승격 V2 (2026-10-13) — <noscript> 정적 앵커 → 렌더 DOM의 접이식 <details> ──
// Googlebot은 JS를 실행해 렌더 DOM으로 판단 → <noscript> 내부는 본문으로 잡히지 않음.
// 소스의 noscript 블록을 출력본에서만 <details>로 옮겨 본문 끝(관련 가이드 위)에 둔다. 소스 무손상.
// 블록 내부 id는 'seo-' 접두사(앱 요소 id 충돌 방지: anemia drug/type/class, gerd reimb, nutrition tpn).
const SUM_MARK = '<!--SEO_SUMMARY_V2-->', SUM_END = '<!--/SEO_SUMMARY_V2-->';
function promoteNoscript(html, g) {
  if (html.includes(SUM_MARK)) return html;
  const re = /<noscript>\s*(<div class="seo-content"[\s\S]*?)<\/noscript>/;
  const m = html.match(re);
  if (!m) return html;
  const seen = {};
  const inner = m[1].replace(/(\s)id="([^"]+)"/g, (a, sp, id) => {
    seen[id] = (seen[id] || 0) + 1;                       // 소스 블록 내 중복 id(dialysis concept-*) 방지
    return `${sp}id="seo-${id}${seen[id] > 1 ? '-' + seen[id] : ''}"`;
  }).replace(/<h1(?=[\s>])/gi, '<h2').replace(/<\/h1\s*>/gi, '</h2>'); // V3: 요약 블록은 h1 금지(페이지당 h1 하나)
  html = html.slice(0, m.index) + html.slice(m.index + m[0].length);
  const block = `${SUM_MARK}
<style>
#seo-summary{max-width:960px;margin:24px auto 0;padding:0 16px;box-sizing:border-box;
  font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#33414d;font-size:13px;line-height:1.55;}
#seo-summary>summary{cursor:pointer;font-weight:700;font-size:13.5px;color:#1a2530;padding:12px 0 10px;border-top:1px solid rgba(20,40,60,.12);}
#seo-summary .seo-content{padding:4px 0 12px;}
#seo-summary h2{font-size:15px;margin:12px 0 6px;color:#1a2530;}
#seo-summary h3{font-size:13.5px;margin:10px 0 4px;color:#1a2530;}
#seo-summary p,#seo-summary li{margin:3px 0;}
#seo-summary a{color:#2b5d7d;}
</style>
<details id="seo-summary"><summary>${esc(g.emoji)} ${esc(g.title)} 가이드 수록 내용 — 약물·급여·근거 요약</summary>
${inner}
</details>
${SUM_END}`;
  const idx = html.toLowerCase().lastIndexOf('</body>');
  if (idx < 0) return html;
  return html.slice(0, idx) + block + '\n' + html.slice(idx);
}

// ── 작성자·내용 업데이트일 표시 V1 (2026-12-14) — 출력본에만 적용, guides_src 무손상 ──
// 단일 소스: registry meta.author(작성자) · guides[].contentUpdated(내용이 마지막으로 바뀐 날) · guides[].reviewed(선택, 실제 검토일).
// 화면에 보이는 문구와 JSON-LD(author·dateModified·lastReviewed)를 같은 값으로 맞춘다.
// lastReviewed는 reviewed가 있을 때만 넣는다(화면에 안 보이는 옛 lastReviewed 값은 출력본에서 제거).
const META_MARK = '<!--GUIDE_META_V1-->', META_END = '<!--/GUIDE_META_V1-->';
const AUTHOR = (REG.meta || {}).author || null;
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const korDate = s => { const [y, mo, d] = s.split('-').map(Number); return `${y}년 ${mo}월 ${d}일`; };

function authorLabel(a) {
  if (!a || !a.name) return '';
  const extra = [a.jobTitle, a.affiliation].filter(Boolean).join(', ');
  return extra ? `${a.name} (${extra})` : a.name;
}
function authorLd(a) {
  if (!a || !a.name) return null;
  if (a.type === 'Person') {
    const p = { '@type': 'Person', name: a.name };
    if (a.jobTitle) p.jobTitle = a.jobTitle;
    if (a.affiliation) p.affiliation = { '@type': 'Organization', name: a.affiliation };
    if (a.url) p.url = a.url;
    return p;
  }
  const o = { '@type': 'Organization', name: a.name };
  if (a.url) o.url = a.url;
  return o;
}

function guideMetaBlock(g) {
  const who = authorLabel(AUTHOR);
  const parts = [];
  if (who) parts.push(`<span><b>작성</b> ${esc(who)}</span>`);
  if (isDate(g.contentUpdated)) parts.push(`<span><b>내용 업데이트</b> <time datetime="${g.contentUpdated}">${korDate(g.contentUpdated)}</time></span>`);
  if (isDate(g.reviewed)) parts.push(`<span><b>최종 검토</b> <time datetime="${g.reviewed}">${korDate(g.reviewed)}</time></span>`);
  if (!parts.length) return '';
  return `${META_MARK}
<style>
#guide-meta{max-width:960px;margin:28px auto 0;padding:12px 16px;box-sizing:border-box;border-top:1px solid rgba(20,40,60,.12);
  font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#33414d;font-size:12.5px;line-height:1.6;}
#guide-meta .gm-row{display:flex;flex-wrap:wrap;gap:4px 16px;}
#guide-meta b{font-weight:700;color:#1a2530;margin-right:4px;}
#guide-meta .gm-basis{margin:4px 0 0;color:#5a6a78;}
</style>
<aside id="guide-meta" aria-label="가이드 정보">
<div class="gm-row">${parts.join('')}</div>
${g.guideline ? `<p class="gm-basis">근거: ${esc(g.guideline)}</p>\n` : ''}</aside>
${META_END}`;
}

function injectGuideMeta(html, g) {
  const a = html.indexOf(META_MARK), b = html.indexOf(META_END);
  if (a > -1 && b > a) html = html.slice(0, a) + html.slice(b + META_END.length);
  const block = guideMetaBlock(g);
  if (!block) return html;
  const idx = html.toLowerCase().lastIndexOf('</body>');
  if (idx < 0) return html;
  return html.slice(0, idx) + block + '\n' + html.slice(idx);
}

function fixJsonLdMeta(html, g) {
  const au = authorLd(AUTHOR);
  let done = false;
  return html.replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g, (all, body) => {
    if (done) return all;
    let d; try { d = JSON.parse(body); } catch (e) { return all; }
    const isPage = o => o && typeof o === 'object' && [].concat(o['@type'] || []).includes('MedicalWebPage');
    const nodes = Array.isArray(d) ? d : (d['@graph'] || [d]);
    const page = nodes.find(isPage);
    if (!page) return all;
    if (au) page.author = au; else delete page.author;
    if (isDate(g.contentUpdated)) page.dateModified = g.contentUpdated; else delete page.dateModified;
    if (isDate(g.reviewed)) {
      page.lastReviewed = g.reviewed;
      if (au) page.reviewedBy = au;
    } else { delete page.lastReviewed; delete page.reviewedBy; }
    done = true;
    const pretty = /\n/.test(body.trim()); // 원래 줄바꿈 서식이면 유지
    const out = JSON.stringify(d, null, pretty ? 2 : 0).replace(/</g, '\\u003c');
    return '<script type="application/ld+json">' + (pretty ? '\n' + out + '\n' : out) + '</script>';
  });
}

// ── h1 정리 V1 (2026-12-14) — 렌더된 화면에 h1이 정확히 하나 ──
// (1) 마크업(스크립트·스타일 밖)에 h1이 여러 개 → 첫 번째만 두고 나머지는 h2[data-h1-demoted]로 바꾸고,
//     그 h1을 꾸미던 CSS 규칙을 같은 자리에 복제해 모양은 그대로 둔다. (예: 간질환 셸 + 질환별 패널 3개)
// (2) 마크업에도 스크립트(화면을 그리는 JS)에도 h1이 없으면 → 주입 헤더의 제목(span.ph-title)을 h1로.
// 스크립트가 innerHTML로 한 번에 한 화면만 그리는 h1(류마티스 등)은 손대지 않는다.
function splitByCode(html) {
  const re = /<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
  const parts = []; let last = 0, m;
  while ((m = re.exec(html))) {
    if (m.index > last) parts.push({ code: false, s: html.slice(last, m.index) });
    parts.push({ code: true, tag: m[1].toLowerCase(), s: m[0] });
    last = re.lastIndex;
  }
  if (last < html.length) parts.push({ code: false, s: html.slice(last) });
  return parts;
}

function fixHeadings(html) {
  const parts = splitByCode(html);
  const markupH1 = parts.filter(p => !p.code).reduce((n, p) => n + (p.s.match(/<h1(?=[\s>])/gi) || []).length, 0);
  const scriptH1 = parts.filter(p => p.code && p.tag === 'script')
    .reduce((n, p) => n + (p.s.match(/<h1(?=[\s>])|createElement\(\s*["']h1["']/gi) || []).length, 0);

  if (markupH1 === 0 && scriptH1 === 0) {
    return html.replace(/<span class="ph-title">([\s\S]*?)<\/span>/, '<h1 class="ph-title">$1</h1>');
  }
  if (markupH1 <= 1) return html;

  let seen = 0, open = false;
  for (const p of parts) {
    if (p.code) continue;
    p.s = p.s.replace(/<h1(?=[\s>])|<\/h1\s*>/gi, t => {
      if (t[1] !== '/') { seen++; if (seen === 1) return t; open = true; return '<h2 data-h1-demoted'; }
      if (open) { open = false; return '</h2>'; }
      return t;
    });
  }
  const cloneRule = css => css.replace(/([^{}]+)\{([^{}]*)\}/g, (all, sel, decl) => {
    if (/^\s*@/.test(sel)) return all;
    const hits = sel.split(',').filter(s => !s.includes('#portal-hdr') && /(^|[\s>+~(])h1(?![\w-])/.test(s));
    if (!hits.length) return all;
    const cloned = hits.map(s => s.replace(/(^|[\s>+~(])h1(?![\w-])/g, '$1h2[data-h1-demoted]').trim()).join(',');
    return `${all}\n${cloned}{${decl}}`;
  });
  for (const p of parts) {
    if (p.code && p.tag === 'style') {
      p.s = p.s.replace(/^(<style\b[^>]*>)([\s\S]*?)(<\/style\s*>)$/i, (a, o, css, c) => o + cloneRule(css) + c);
    }
  }
  let out = parts.map(p => p.s).join('');
  // h1 기본 크기·여백 흉내(특정도 0 — 페이지 규칙이 있으면 그쪽이 이김)
  const base = '<style>:where(h2[data-h1-demoted]){font-size:2em;margin:.67em 0;}</style>\n';
  const hs = out.search(/<head[^>]*>/i);
  if (hs > -1) { const e = out.indexOf('>', hs) + 1; out = out.slice(0, e) + '\n' + base + out.slice(e); }
  return out;
}

function seoPostProcess(html, g) {
  html = fixCanonical(html, g);
  html = fixJsonLdTypes(html);
  html = fixJsonLdMeta(html, g);   // 작성자·dateModified·lastReviewed (화면 표시와 같은 값)
  html = injectGuideMeta(html, g); // 본문 끝: 작성자·내용 업데이트일 (요약·관련 가이드 위)
  html = promoteNoscript(html, g); // V2: noscript → <details> (관련 가이드 위)
  html = injectRelated(html, g);
  html = fixHeadings(html);        // 페이지당 h1 하나
  html = fixShareMeta(html, g);    // 짧은 제목·공유 미리보기(og:image)·이동 경로(BreadcrumbList)
  return html;
}

// ── 공유·검색 메타 V1 (2026-12-16) — 출력본 <head>만 손댐, 화면 h1·본문 무손상 ──
// (1) <title>·og:title·twitter:title ← registry guides[].seoTitle (없으면 원본 그대로)
// (2) og:image(1200×630, public/og/<id>.png → 없으면 default.png)·og:site_name·twitter:card=summary_large_image
// (3) og:url·og:locale·og:type 누락 보충
// (4) BreadcrumbList JSON-LD: 홈 › 가이드 (주입 헤더의 "🏠 › 제목"과 같은 경로)
const OG_DIR = path.resolve(ROOT, 'public', 'og');
const SITE_NAME = (REG.meta || {}).siteName || (REG.meta || {}).title || '';
const BC_MARK = '<!--SEO_BREADCRUMB_V1-->';
function ogImageFor(id) {
  const f = fs.existsSync(path.join(OG_DIR, id + '.png')) ? id : 'default';
  return SEO_SITE + '/og/' + f + '.png';
}
function setMeta(head, attr, key, content) {
  const tag = `<meta ${attr}="${key}" content="${esc(content)}">`;
  const re = new RegExp(`<meta\\b[^>]*\\b(?:property|name)=["']${key.replace(/[.:]/g, '\\$&')}["'][^>]*>`, 'gi');
  let hit = false;
  head = head.replace(re, () => { if (hit) return ''; hit = true; return tag; }); // 중복 태그는 하나로
  if (hit) return head;
  return head + tag + '\n';
}
function fixShareMeta(html, g) {
  const headEnd = html.search(/<\/head>/i);
  if (headEnd < 0) return html;
  let head = html.slice(0, headEnd), rest = html.slice(headEnd);
  const curTitle = ((head.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '').trim();
  const title = g.seoTitle || curTitle;
  if (g.seoTitle) {
    if (/<title>[\s\S]*?<\/title>/i.test(head)) head = head.replace(/<title>[\s\S]*?<\/title>/i, `<title>${esc(title)}</title>`);
    else head += `<title>${esc(title)}</title>\n`;
  }
  const hasMeta = k => new RegExp(`(?:property|name)=["']${k}["']`, 'i').test(head);
  if (title) { head = setMeta(head, 'property', 'og:title', title); head = setMeta(head, 'name', 'twitter:title', title); }
  if (!hasMeta('og:type')) head = setMeta(head, 'property', 'og:type', 'website');
  head = setMeta(head, 'property', 'og:url', pageUrl(g));
  if (!hasMeta('og:locale')) head = setMeta(head, 'property', 'og:locale', 'ko_KR');
  if (SITE_NAME) head = setMeta(head, 'property', 'og:site_name', SITE_NAME);
  const img = ogImageFor(g.id);
  const alt = (title.split(' — ')[0] || g.title).trim();
  head = setMeta(head, 'property', 'og:image', img);
  head = setMeta(head, 'property', 'og:image:width', '1200');
  head = setMeta(head, 'property', 'og:image:height', '630');
  head = setMeta(head, 'property', 'og:image:alt', alt);
  head = setMeta(head, 'name', 'twitter:card', 'summary_large_image');
  head = setMeta(head, 'name', 'twitter:image', img);
  const desc = (head.match(/<meta\b[^>]*name=["']description["'][^>]*content=["']([^"']*)["']/i) || [])[1];
  if (desc && !hasMeta('twitter:description')) head += `<meta name="twitter:description" content="${desc}">\n`;
  // 이동 경로
  const bi = head.indexOf(BC_MARK);
  if (bi > -1) { const e = head.indexOf('</script>', bi); if (e > -1) head = head.slice(0, bi) + head.slice(e + 9); }
  const bc = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: SITE_NAME || '홈', item: SEO_SITE + '/' },
    { '@type': 'ListItem', position: 2, name: g.title, item: pageUrl(g) } ] };
  head += `${BC_MARK}<script type="application/ld+json">${JSON.stringify(bc).replace(/</g, '\\u003c')}</script>\n`;
  return head + rest;
}

// ── 페이지 무게 V1 (2026-12-16) — 본문에 박힌 base64 그림을 캐시되는 파일로 분리 ──
// 당뇨(2.4MB)·이상지질혈증(1MB)·부정맥·COPD 가이드는 진료지침 그림을 base64 문자열로 품고 있어
// HTML이 그만큼 무겁다(base64는 압축도 안 됨). 출력본에서만 data:image… 문자열을 /assets/img/<해시>.<확장자>
// 주소로 바꾸고 파일을 따로 쓴다. 그림은 img src·확대 모달에서 주소로만 쓰이므로 동작은 같다.
// 파일명은 내용 해시 → 그림이 바뀌면 주소도 바뀌어, 1년 캐시(vercel.json)를 걸어도 안전.
const crypto = require('crypto');
const IMG_DIR = path.resolve(ROOT, 'public', 'assets', 'img');
const IMG_MIN = 4096; // 이보다 작은 아이콘류는 그대로 둔다
const IMG_EXT = { 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg' };
let imgStats = { n: 0, bytes: 0 };
function externalizeImages(html) {
  return html.replace(/data:(image\/(?:jpeg|jpg|png|gif|webp|svg\+xml));base64,([A-Za-z0-9+\/]+=*)(?=["'`)\\])/g, (all, mime, b64) => {
    if (b64.length < IMG_MIN) return all;
    const buf = Buffer.from(b64, 'base64');
    if (buf.toString('base64').replace(/=+$/, '') !== b64.replace(/=+$/, '')) return all; // 온전한 base64만
    const name = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16) + '.' + IMG_EXT[mime];
    const file = path.join(IMG_DIR, name);
    if (!fs.existsSync(file)) fs.writeFileSync(file, buf);
    imgStats.n++; imgStats.bytes += all.length;
    return '/assets/img/' + name;
  });
}

// ── 본판 디자인 V1 (2026-12-17) — 출력본 <head> 끝에 공통 디자인 CSS 링크만 추가. 스크립트·DATA 무손상 ──
// shared/site-design.css(확정본)를 내용 해시 이름으로 /assets/css/에 쓴다(오래 캐시해도 바뀌면 새 이름).
// 베타는 이 위에 shared/unify-shell.css(시험본)를 덧씌운다 → 베타의 "통일 끔" = 본판 모습.
const CSS_DIR = path.resolve(ROOT, 'public', 'assets', 'css');
fs.rmSync(CSS_DIR, { recursive: true, force: true });
fs.mkdirSync(CSS_DIR, { recursive: true });
const SITE_CSS = fs.readFileSync(path.resolve(ROOT, 'shared', 'site-design.css'));
const SITE_CSS_FILE = 'site-design.' + crypto.createHash('sha256').update(SITE_CSS).digest('hex').slice(0, 12) + '.css';
fs.writeFileSync(path.join(CSS_DIR, SITE_CSS_FILE), SITE_CSS);
const SITE_CSS_TAG = `<link rel="stylesheet" id="site-design-css" href="/assets/css/${SITE_CSS_FILE}">`;
function injectSiteDesign(html) {
  html = html.replace(/<link[^>]*id="site-design-css"[^>]*>\s*/g, ''); // 재주입 방지
  return html.replace(/<\/head>/i, SITE_CSS_TAG + '\n</head>');
}

fs.rmSync(IMG_DIR, { recursive: true, force: true }); // 생성물만 담는 폴더 — 매 빌드 새로
fs.mkdirSync(IMG_DIR, { recursive: true });
fs.mkdirSync(OUT_DIR, { recursive: true });

// 본판·베타 공통 가공 파이프라인 (입력: stripBackTrap을 거친 원본)
function pipeline(html, g) {
  html = injectHeader(html, g);
  html = injectBackTrap(html);  // 공용 뒤로가기 트랩 자동 주입(전 가이드 공통)
  html = seoPostProcess(html, g); // SEO 정합 후처리 V1 (canonical·JSON-LD·관련링크)
  html = externalizeImages(html); // base64 그림 → /assets/img/ 파일 (페이지 무게)
  html = injectSiteDesign(html); // 본판 디자인 CSS 링크 (<head> 끝)
  return html;
}
const BETA = require('./beta').createBeta({ ROOT, REG, buildDate: new Date().toISOString().slice(0, 10) });

let ok = 0, miss = 0;
const built = [];
const searchIndex = {}; // id → 본문 추출 색인 텍스트
for (const g of REG.guides) {
  if (g.external) {
    console.log(`↗ ${g.id.padEnd(14)} → 외부 링크 (${g.href}) — 빌드 제외`);
    continue;
  }
  const srcPath = findSrc(g.src);
  if (!srcPath) {
    console.warn(`✗ ${g.id}: 원본 없음 (${g.src}) — 건너뜀`);
    miss++;
    continue;
  }
  let html = fs.readFileSync(srcPath, 'utf8');
  html = stripBackTrap(html);   // 소스에 남은 트랩 제거(색인 오염 방지 + 버전 정규화)
  // 본문 검색 색인 추출 (헤더·트랩 주입 전 원본 기준)
  searchIndex[g.id] = extractSearchIndex(html);
  html = pipeline(html, g);
  fs.writeFileSync(path.join(OUT_DIR, g.out), html);
  // 디자인 통일 베타: guides_beta/<src> 작업본이 있으면 같은 파이프라인을 거쳐 비교, 없으면 본판에 공통 셸만
  if (BETA.enabled) {
    const wp = path.join(BETA.srcDir, g.src);
    const work = fs.existsSync(wp) ? pipeline(stripBackTrap(fs.readFileSync(wp, 'utf8')), g) : null;
    BETA.add(g, html, work);
  }
  const idxKb = (searchIndex[g.id].length/1024).toFixed(0);
  console.log(`✓ ${g.id.padEnd(14)} → guides/${g.out}  (${(html.length/1024).toFixed(0)} KB, 색인 ${idxKb}KB)`);
  ok++;
  built.push({ id: g.id, out: g.out });
}

BETA.finish();

// 검색 색인은 별도 파일로 (홈 HTML 무게 V1, 2026-12-16)
// 예전에는 registry 사본에 _idx로 붙여 홈 HTML에 넣었다(약 600KB). 이제 /data/search-index.<해시>.json에 쓰고
// 홈은 검색창을 쓰거나 첫 화면이 한가해질 때 불러온다. 불러오기 전에도 제목·키워드 검색은 그대로 된다.
const DATA_DIR = path.resolve(ROOT, 'public', 'data');
fs.rmSync(DATA_DIR, { recursive: true, force: true });
fs.mkdirSync(DATA_DIR, { recursive: true });
const searchJson = JSON.stringify(searchIndex);
const searchFile = 'search-index.' + crypto.createHash('sha256').update(searchJson).digest('hex').slice(0, 12) + '.json';
fs.writeFileSync(path.join(DATA_DIR, searchFile), searchJson);
const SEARCH_INDEX_URL = '/data/' + searchFile;
const REG_WITH_INDEX = JSON.parse(JSON.stringify(REG)); // (이름 유지) 홈에 넣는 registry 사본 — 색인은 안 붙임

// ── 대시보드 index.html 생성 (템플릿에 registry + SEO 인라인 주입) ──
const tpl = fs.readFileSync(path.resolve(ROOT, 'src', 'index.template.html'), 'utf8');
const buildDate = new Date().toISOString().slice(0, 10);
const M = REG.meta || {};
const SITE = (M.siteUrl || '').replace(/\/+$/, ''); // 끝 슬래시 제거

function esc(s){ return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

// noscript 정적 링크 (크롤러용)
const noscriptLinks = REG.guides.map(g => {
  const href = g.external ? g.href : 'guides/' + g.out.replace(/\.html$/, '');
  return `<li><a href="${href}">${esc(g.emoji)} ${esc(g.title)}</a> — ${esc(g.guideline)}</li>`;
}).join('\n        ');

// JSON-LD 구조화 데이터 (WebSite + ItemList)
const jsonld = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  "name": "진료지원 시스템",
  "description": M.seoDescription || "",
  "url": SITE + "/",
  "publisher": { "@type": "Organization", "name": M.owner || "" },
  "mainEntity": {
    "@type": "ItemList",
    "itemListElement": REG.guides.map((g, i) => ({
      "@type": "ListItem", "position": i + 1, "name": g.title,
      "url": g.external ? g.href : SITE + "/guides/" + g.out.replace(/\.html$/, '')
    }))
  }
};

const indexHtml = tpl
  .split('__REGISTRY__').join(JSON.stringify(REG_WITH_INDEX))
  .split('__BUILD_DATE__').join(buildDate)
  .split('__SEO_DESC__').join(esc(M.seoDescription || ''))
  .split('__SEO_KEYWORDS__').join(esc(M.seoKeywords || ''))
  .split('__SITE_URL__').join(SITE)
  .split('__SEARCH_INDEX_URL__').join(SEARCH_INDEX_URL)
  .split('__OG_IMAGE__').join(SITE + '/og/default.png')
  .split('__SITE_NAME__').join(esc(SITE_NAME))
  .split('__NOSCRIPT_LINKS__').join(noscriptLinks)
  .split('__JSONLD__').join(JSON.stringify(jsonld, null, 2));
fs.writeFileSync(path.join(ROOT, 'public', 'index.html'), indexHtml);
console.log(`✓ 대시보드      → index.html`);

// ── sitemap.xml 생성 (index + 내부 가이드만; 외부 링크는 제외) ──
// lastmod = 내용이 실제로 바뀐 날. 홈은 가이드·업데이트 기록 중 가장 최근 날(빌드할 때마다 바뀌던 빌드일 대신).
// changefreq·priority는 구글이 쓰지 않아 뺐다.
const guideUrls = REG.guides.filter(g => !g.external).map(g => ({ loc: SITE + '/guides/' + g.out.replace(/\.html$/, ''),
    lastmod: [g.contentUpdated, g.reviewed].filter(isDate).sort().pop() }));
const homeLastmod = [...guideUrls.map(u => u.lastmod), ...(REG.changelog || []).map(c => c.date)].filter(isDate).sort().pop();
// 약물 페이지 시범(G4, SGLT2i): 가이드 DATA를 읽기만 해서 public/drug·public/class에 쓴다.
// 가이드끼리 값이 다르면 여기서 빌드가 멈춘다(scripts/drug_pages.js).
const { buildDrugPages } = require('./drug_pages.js');
const drugUrls = buildDrugPages({ ROOT, REG, SITE, cssTag: SITE_CSS_TAG });
console.log(`✓ 약물 페이지   → ${drugUrls.map(u => u.slug).join(', ')}`);
const urls = [{ loc: SITE + '/', lastmod: homeLastmod }, ...guideUrls, ...drugUrls.map(u => ({ loc: u.loc, lastmod: u.lastmod }))];
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url>
    <loc>${u.loc}</loc>
    <lastmod>${u.lastmod || buildDate}</lastmod>
  </url>`).join('\n')}
</urlset>
`;
fs.writeFileSync(path.join(ROOT, 'public', 'sitemap.xml'), sitemap);
console.log(`✓ sitemap.xml   → ${urls.length}개 URL`);

// ── robots.txt 생성 ──
const robots = `User-agent: *
Allow: /

Sitemap: ${SITE}/sitemap.xml
`;
fs.writeFileSync(path.join(ROOT, 'public', 'robots.txt'), robots);
console.log(`✓ robots.txt`);

// 빌드 매니페스트(대시보드 fallback/디버그용)
fs.writeFileSync(
  path.join(ROOT, 'public', 'build-manifest.json'),
  JSON.stringify({ builtAt: new Date().toISOString(), built }, null, 2)
);

console.log(`✓ 그림 분리     → assets/img/ ${imgStats.n}개 (${(imgStats.bytes/1048576).toFixed(1)} MB를 HTML에서 뺌)`);
console.log(`✓ 검색 색인     → data/${searchFile} (${(Buffer.byteLength(searchJson)/1024).toFixed(0)} KB)`);
console.log(`\n빌드 완료: ${ok}개 성공, ${miss}개 누락.`);
if (!SITE || SITE.includes('YOUR-DOMAIN')) {
  console.log('\n⚠️  registry.json의 meta.siteUrl을 실제 배포 도메인으로 바꾸세요.');
  console.log('   현재 sitemap.xml·canonical·JSON-LD가 플레이스홀더 도메인을 가리킵니다.');
}
if (miss > 0) process.exitCode = 0; // 누락은 경고만, 배포는 진행
