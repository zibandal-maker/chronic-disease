/**
 * beta.js — 디자인 통일 베타판 빌드 (build.js가 부른다)
 *
 * 목적: 같은 가이드를 /beta/guides/<slug> 에 "디자인 시험판"으로 만든다(본판 출력은 건드리지 않음).
 *       과장이 직접 써 보고 의견을 보내면, 검토 후 본판에 합친다.
 *       2026-12-17: C 디자인을 본판에 반영(shared/site-design.css). 베타는 계속 미리보기용으로 둔다.
 *       베타 페이지 = 본판(site-design.css 포함) + unify-shell.css(시험본). "통일 끔" = 본판 모습.
 *
 * 원칙:
 *  - 대원칙: 기본 데이터셋(DATA)을 임의로 변경하지 않는다.
 *    → 베타 페이지의 <script>는 본판과 바이트 단위로 같아야 한다(베타가 넣은 표식 스크립트만 예외).
 *      다르면 그 가이드는 통일 작업본을 쓰지 않고 "공통 셸" 판으로 대체하고 경고한다.
 *  - 화면만 바꾼다: 공통 셸 CSS(shared/unify-shell.css) + 가이드별 통일 작업본(guides_beta/<src>, 있을 때만).
 *  - 검색엔진에는 내보내지 않는다: noindex 메타 + canonical은 본판 주소 그대로 + sitemap 제외.
 *  - 의견은 기존 피드백 창구(registry meta.feedbackEndpoint)로, 제목 "[베타 디자인 피드백]"을 붙여 보낸다.
 */
const fs = require('fs');
const path = require('path');

const B_MARK = '<!--BETA_UNIFY_V1-->';
const B_END = '<!--/BETA_UNIFY_V1-->';
const STATUS_LABEL = {
  unified: '통일 작업본',
  canonical: '정본형 · 공통 셸',
  shell: '공통 셸만',
  fallback: '검증 실패 · 공통 셸로 대체',
};

function esc(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

// <script>…</script> 밖에서만 바꾼다 (스크립트 = DATA·엔진은 손대지 않음)
function mapOutsideScripts(html, fn) {
  const re = /<script\b[\s\S]*?<\/script>/gi;
  let out = '', last = 0, m;
  while ((m = re.exec(html)) !== null) {
    out += fn(html.slice(last, m.index)) + m[0];
    last = m.index + m[0].length;
  }
  return out + fn(html.slice(last));
}

function scriptsOf(html) {
  return (html.match(/<script\b[\s\S]*?<\/script>/gi) || []).filter(s => !s.includes(B_MARK) && !s.includes('data-beta'));
}

function sameScripts(a, b) {
  const x = scriptsOf(a), y = scriptsOf(b);
  if (x.length !== y.length) return { ok: false, why: `스크립트 개수 ${y.length} → ${x.length}` };
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return { ok: false, why: `${i + 1}번째 스크립트가 다름` };
  return { ok: true, n: x.length };
}

function feedbackScript(endpoint, ctx) {
  // ctx: { guide: '대상 이름', page: 'guide'|'index' }
  return `<script data-beta>${B_MARK}
(function(){
  var EP=${JSON.stringify(endpoint || '')}, CTX=${JSON.stringify(ctx)};
  var css=document.getElementById('beta-unify-css');
  var KEY='betaUnifyOff';
  function shellOn(){ return !(css && css.disabled); }
  function setShell(on){ if(!css) return; css.disabled=!on; try{ on?localStorage.removeItem(KEY):localStorage.setItem(KEY,'1'); }catch(e){}
    document.documentElement.classList.toggle('beta-off',!on);
    var t=document.getElementById('beta-toggle'); if(t){ t.textContent=on?'통일 켬':'통일 끔'; t.setAttribute('aria-pressed',on?'true':'false'); } }
  try{ if(localStorage.getItem(KEY)) setShell(false); else setShell(true); }catch(e){ setShell(true); }
  var tg=document.getElementById('beta-toggle'); if(tg) tg.onclick=function(){ setShell(!shellOn()); };

  var ov=document.getElementById('beta-fb'), st=document.getElementById('beta-fb-st'), msg=document.getElementById('beta-fb-msg'), send=document.getElementById('beta-fb-send');
  function open(){ ov.classList.add('on'); st.textContent=''; st.className='bfb-st'; setTimeout(function(){msg.focus();},150); }
  function close(){ ov.classList.remove('on'); }
  Array.prototype.forEach.call(document.querySelectorAll('[data-beta-fb]'),function(b){ b.onclick=open; });
  document.getElementById('beta-fb-cancel').onclick=close;
  ov.onclick=function(e){ if(e.target===ov) close(); };
  send.onclick=function(){
    var v=msg.value.trim(); var kind=document.getElementById('beta-fb-kind').value;
    if(!v){ st.textContent='내용을 적어 주세요.'; st.className='bfb-st err'; msg.focus(); return; }
    if(!EP){ st.textContent='의견 받는 곳이 설정되지 않았습니다.'; st.className='bfb-st err'; return; }
    send.disabled=true; st.textContent='보내는 중…'; st.className='bfb-st';
    fetch(EP,{method:'POST',headers:{'Accept':'application/json','Content-Type':'application/json'},
      body:JSON.stringify({ 도구:CTX.guide, 유형:'베타 디자인 · '+kind, 내용:v, 통일화면:shellOn()?'켬':'끔',
        화면폭:window.innerWidth+'px', 주소:location.pathname, _subject:'[베타 디자인 피드백] '+CTX.guide+' · '+kind })})
    .then(function(r){ if(r.ok){ st.textContent='보냈습니다. 고맙습니다.'; st.className='bfb-st ok'; msg.value=''; setTimeout(close,1100); }
      else { st.textContent='보내지 못했습니다. 잠시 뒤 다시 해 주세요.'; st.className='bfb-st err'; } })
    .catch(function(){ st.textContent='네트워크 오류입니다.'; st.className='bfb-st err'; })
    .then(function(){ send.disabled=false; });
  };
})();
</script>`;
}

const BETA_UI_CSS = `<style data-beta>
  #portal-hdr.beta{background:rgba(255,248,232,.96);border-bottom-color:rgba(184,117,20,.35)}
  #portal-hdr .ph-beta{font-size:10.5px;font-weight:800;color:#8a560c;background:#fbf0d8;border:1px solid #ecd3a0;
    padding:2px 7px;border-radius:999px;white-space:nowrap}
  #portal-hdr .ph-btn{display:inline-flex;align-items:center;height:28px;padding:0 9px;border-radius:8px;font-size:12px;font-weight:600;line-height:1;font-family:inherit;
    color:#1a2530;background:#fff;border:1px solid rgba(20,40,60,.16);cursor:pointer;white-space:nowrap;text-decoration:none}
  #portal-hdr .ph-btn[aria-pressed=false]{background:#eef1f4;color:#4a5a68}
  #portal-hdr.beta .ph-home,#portal-hdr.beta .ph-tag{display:none}
  @media (max-width:420px){#portal-hdr.beta .ph-emoji,#portal-hdr.beta .ph-accent{display:none}}
  .bfb-ov{position:fixed;inset:0;z-index:100000;display:none;background:rgba(16,28,40,.42);align-items:flex-end;justify-content:center}
  .bfb-ov.on{display:flex}
  .bfb{width:100%;max-width:440px;box-sizing:border-box;background:#fff;border-radius:18px 18px 0 0;padding:18px 16px max(18px,env(safe-area-inset-bottom));
    font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;color:#1a2530;box-shadow:0 -8px 40px rgba(16,28,40,.25)}
  @media (min-width:520px){.bfb-ov{align-items:center}.bfb{border-radius:18px}}
  .bfb h3{margin:0 0 4px;font-size:16px}
  .bfb p{margin:0 0 10px;font-size:12px;color:#4a5a68;line-height:1.5}
  .bfb label{display:block;font-size:12px;font-weight:700;color:#4a5a68;margin:8px 0 4px}
  .bfb select,.bfb textarea{width:100%;box-sizing:border-box;font-size:14px;line-height:1.45;font-family:inherit;color:#1a2530;background:#eef1f4;border:1px solid #d6dde3;border-radius:10px;padding:9px 11px}
  .bfb textarea{min-height:90px;resize:vertical}
  .bfb .bfb-act{display:flex;gap:8px;margin-top:12px}
  .bfb .bfb-act button{flex:1;font-size:14px;font-weight:700;line-height:1;font-family:inherit;padding:11px;border-radius:11px;border:1px solid #d6dde3;background:#fff;color:#4a5a68;cursor:pointer}
  .bfb .bfb-act .go{background:#2c6fb0;border-color:#2c6fb0;color:#fff}
  .bfb .bfb-act .go:disabled{opacity:.6}
  .bfb-st{font-size:12px;margin-top:6px;min-height:16px}
  .bfb-st.ok{color:#1f9d54}.bfb-st.err{color:#c43838}
</style>`;

function feedbackModal(subtitle) {
  return `<div class="bfb-ov" id="beta-fb" aria-hidden="true"><div class="bfb" role="dialog" aria-modal="true" aria-labelledby="beta-fb-h">
  <h3 id="beta-fb-h">디자인 의견 보내기</h3>
  <p>${esc(subtitle)} 내용(약물·용량·급여기준)이 아니라 <b>보기·쓰기 편한지</b>에 대한 의견을 받습니다. 내용 오류는 본판의 피드백으로 보내 주세요.</p>
  <label for="beta-fb-kind">어떤 점인가요</label>
  <select id="beta-fb-kind">
    <option>좋아진 점</option><option>색·글꼴</option><option>카드·표</option><option>탭·메뉴</option>
    <option>깨짐·겹침</option><option>본판이 더 나음</option><option>기타</option>
  </select>
  <label for="beta-fb-msg">내용</label>
  <textarea id="beta-fb-msg" placeholder="예: 급여 카드 색이 본판보다 구분이 잘 됨 / 표 글씨가 작아짐"></textarea>
  <div class="bfb-st" id="beta-fb-st"></div>
  <div class="bfb-act"><button id="beta-fb-cancel">닫기</button><button class="go" id="beta-fb-send">보내기</button></div>
</div></div>`;
}

/** 본판 출력 html → 베타 html */
function toBeta(html, g, endpoint) {
  const slug = g.out.replace(/\.html$/, '');
  // 1) <head>: noindex + 공통 셸 CSS(마지막에 → 우선) + 베타 UI CSS
  const headAdd = `${B_MARK}\n<meta name="robots" content="noindex,nofollow">\n` +
    `<link rel="stylesheet" id="beta-unify-css" href="/beta/shared/unify-shell.css">\n` + BETA_UI_CSS + `\n${B_END}\n`;
  html = html.replace(/<meta\s+name=["']robots["'][^>]*>\s*/gi, '');
  html = html.replace(/<\/head>/i, headAdd + '</head>');

  // 2) 스크립트 밖에서만: 포털 헤더를 베타용으로, 내부 링크를 베타 안에 머물게
  html = mapOutsideScripts(html, part => {
    part = part.replace('<div id="portal-hdr" role="navigation"', '<div id="portal-hdr" class="beta" role="navigation"');
    part = part.replace(/<a class="ph-back" href="\/" title="목록으로">‹ 목록<\/a>/, '<a class="ph-back" href="/beta" title="베타 목록으로">‹ 베타</a>');
    part = part.replace(/<span class="ph-spacer"><\/span>/,
      '<span class="ph-spacer"></span><span class="ph-beta">베타</span>' +
      '<button class="ph-btn" id="beta-toggle" type="button" aria-pressed="true" title="통일 디자인 켜기/끄기(본판 모습과 비교)">통일 켬</button>' +
      '<button class="ph-btn" type="button" data-beta-fb title="디자인 의견 보내기">💬 의견</button>' +
      `<a class="ph-btn" href="/guides/${slug}" title="본판으로">본판</a>`);
    part = part.replace(/href="\/guides\//g, 'href="/beta/guides/');
    part = part.replace(/href="\/"/g, 'href="/beta"');
    return part;
  });

  // 3) </body> 앞: 의견 창 + 스크립트
  const bodyAdd = feedbackModal(`「${g.title}」 베타 화면에 대한 의견입니다.`) + '\n' + feedbackScript(endpoint, { guide: g.title, page: 'guide' }) + '\n';
  const i = html.toLowerCase().lastIndexOf('</body>');
  html = i > -1 ? html.slice(0, i) + bodyAdd + html.slice(i) : html + bodyAdd;
  return html;
}

function indexPage(rows, REG, endpoint, buildDate) {
  const groups = [['unified', '통일 작업본'], ['canonical', '정본형 (원래 통일 틀) · 공통 셸'], ['shell', '공통 셸만 — 가이드별 작업 전'], ['fallback', '검증 실패 — 공통 셸로 대체']];
  const list = groups.map(([k, h]) => {
    const rs = rows.filter(r => r.status === k);
    if (!rs.length) return '';
    return `<h2>${esc(h)} <span class="n">${rs.length}</span></h2><ul>` + rs.map(r =>
      `<li><span class="e">${esc(r.g.emoji)}</span><span class="t">${esc(r.g.title)}${r.note ? `<small>${esc(r.note)}</small>` : ''}</span>` +
      `<a class="b go" href="/beta/guides/${r.slug}">베타</a><a class="b" href="/guides/${r.slug}">본판</a></li>`).join('') + '</ul>';
  }).join('\n');
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>디자인 통일 베타 — 진료지원 시스템</title>
<link rel="stylesheet" id="beta-unify-css" href="/beta/shared/unify-shell.css">
<style>
  body{margin:0;background:var(--bg,#f3f5f7);color:var(--ink,#17212b);font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic",sans-serif}
  .w{max-width:720px;margin:0 auto;padding:18px 14px 40px}
  .top{display:flex;align-items:center;gap:8px;margin-bottom:12px}
  .top a{font-size:13px;font-weight:600;color:#17212b;text-decoration:none;background:#fff;border:1px solid #e1e5ea;border-radius:8px;padding:6px 10px}
  h1{font-size:20px;margin:6px 0 6px}
  .lede{font-size:13px;color:#4b5764;line-height:1.6;margin:0 0 12px}
  .box{background:#fff;border:1px solid #e1e5ea;border-radius:8px;padding:12px 14px;font-size:12.5px;color:#4b5764;line-height:1.6;margin-bottom:14px}
  .box b{color:#17212b}
  .fbb{display:inline-block;margin-top:8px;font-size:13px;font-weight:700;line-height:1;font-family:inherit;color:#fff;background:#17212b;border:0;border-radius:8px;padding:10px 14px;cursor:pointer}
  h2{font-size:14px;margin:18px 0 8px;color:#17212b}
  h2 .n{font-size:11px;color:#6b7684;font-weight:600}
  ul{list-style:none;margin:0;padding:0;background:#fff;border:1px solid #e1e5ea;border-radius:8px;overflow:hidden}
  li{display:flex;align-items:center;gap:9px;padding:10px 12px;border-bottom:1px solid #eef0f3}
  li:last-child{border-bottom:0}
  li .e{font-size:18px}
  li .t{flex:1;font-size:14px;font-weight:600;min-width:0}
  li .t small{display:block;font-size:11px;font-weight:500;color:#6b7684}
  .b{font-size:12px;font-weight:700;text-decoration:none;color:#4b5764;background:#eef0f3;border-radius:8px;padding:6px 10px}
  .b.go{color:#fff;background:#17212b}
  .foot{font-size:11px;color:#6b7684;margin-top:18px;line-height:1.6}
</style>
${BETA_UI_CSS}
</head><body><div class="w">
<div class="top"><a href="/">‹ 본판 대시보드</a></div>
<h1>디자인 통일 베타</h1>
<p class="lede">가이드마다 달랐던 화면을 하나의 디자인으로 맞춰 보는 시험판입니다. 써 보시고 의견을 보내 주시면, 정리해서 본판에 합칩니다.</p>
<div class="box">
  <b>지금 상태:</b> C 디자인(카드 머리줄만 옅은 의미색: 임상=파랑, 급여=황토, 관리=초록)은 본판에 반영됐습니다. 여기서는 다음 화면 변경을 본판보다 먼저 시험합니다.<br>
  <b>바뀌는 것:</b> 글꼴·색·카드·표·탭 같은 화면만.<br>
  <b>그대로인 것:</b> 약물·용량·급여기준·임상 수치·근거 출처 같은 기본 데이터셋과 추천 결과. 빌드할 때 베타 페이지의 프로그램 코드가 본판과 한 글자도 다르지 않은지 자동으로 확인합니다.<br>
  <b>비교:</b> 각 가이드 위쪽의 <b>통일 켬/끔</b> 단추로 본판 모습과 바로 비교할 수 있습니다.<br>
  <button class="fbb" type="button" data-beta-fb>베타 전체에 대한 의견 보내기</button>
</div>
${list}
<p class="foot">검색엔진에는 노출되지 않는 페이지입니다(noindex). 빌드 ${esc(buildDate)}.</p>
</div>
${feedbackModal('베타 전체에 대한 의견입니다.')}
${feedbackScript(endpoint, { guide: '베타 전체', page: 'index' })}
</body></html>
`;
}

/**
 * @param {object} opt { ROOT, REG, buildDate }
 * @returns {object} { add(g, mainHtml, betaHtmlOrNull), finish() }
 */
function createBeta(opt) {
  const { ROOT, REG } = opt;
  const cfgPath = path.resolve(ROOT, 'src', 'beta.json');
  const cfg = fs.existsSync(cfgPath) ? JSON.parse(fs.readFileSync(cfgPath, 'utf8')) : { enabled: true, guides: {} };
  const OUT = path.resolve(ROOT, 'public', 'beta');
  const endpoint = (REG.meta || {}).feedbackEndpoint || '';
  const rows = [];
  if (cfg.enabled === false) return { enabled: false, srcDir: null, add() {}, finish() { console.log('· 베타          → 꺼짐 (src/beta.json enabled:false)'); } };
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(path.join(OUT, 'guides'), { recursive: true });
  fs.mkdirSync(path.join(OUT, 'shared'), { recursive: true });
  for (const f of fs.readdirSync(path.resolve(ROOT, 'shared'))) {
    if (f.endsWith('.css')) fs.copyFileSync(path.resolve(ROOT, 'shared', f), path.join(OUT, 'shared', f));
  }
  const srcDir = path.resolve(ROOT, 'guides_beta');

  return {
    enabled: true,
    srcDir,
    /** mainHtml: 본판 최종 출력, workHtml: guides_beta 작업본을 같은 파이프라인에 통과시킨 결과(없으면 null) */
    add(g, mainHtml, workHtml) {
      const c = (cfg.guides || {})[g.id] || {};
      let status = c.status === 'canonical' ? 'canonical' : 'shell';
      let base = mainHtml, note = c.note || '';
      if (workHtml) {
        const chk = sameScripts(workHtml, mainHtml);
        if (chk.ok) { base = workHtml; status = 'unified'; }
        else { status = 'fallback'; note = `통일 작업본 스크립트가 본판과 다름(${chk.why})`; console.warn(`  ! 베타 ${g.id}: ${note} → 공통 셸판으로 대체`); }
      }
      const out = toBeta(base, g, endpoint);
      const fin = sameScripts(out, mainHtml);
      if (!fin.ok) throw new Error(`베타 ${g.id}: 최종 스크립트 불일치(${fin.why}) — 베타 변환 버그`);
      fs.writeFileSync(path.join(OUT, 'guides', g.out), out);
      rows.push({ g, slug: g.out.replace(/\.html$/, ''), status, note });
    },
    finish() {
      fs.writeFileSync(path.join(OUT, 'index.html'), indexPage(rows, REG, endpoint, opt.buildDate));
      const cnt = k => rows.filter(r => r.status === k).length;
      console.log(`✓ 베타          → beta/ ${rows.length}개 (통일 작업본 ${cnt('unified')}, 정본형 ${cnt('canonical')}, 공통 셸 ${cnt('shell')}, 대체 ${cnt('fallback')}) · 스크립트 동일 확인`);
    },
  };
}

module.exports = { createBeta, sameScripts, scriptsOf, STATUS_LABEL };
