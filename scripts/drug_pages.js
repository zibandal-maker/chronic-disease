/* ============================================================
   drug_pages.js v1 (2026-12-17) — 약물 페이지 시범 (G4, SGLT2i)
   스펙: chronic-disease-docs 약물페이지_시범/SGLT2i_시범_SPEC.v1.md

   원칙
   - 기본 데이터셋(DATA)은 읽기만 한다. guides_src의 가이드 원본을 jsdom에서 실행해
     전역 데이터(dm: LIBRARY·REIMB_2DRUG·REIMB_3DRUG·SGLT2I_NONDM·RENAL_DRUG_TABLE·RECOMMENDATIONS,
     hf: HF26·HF_DATA, ckd: CKD_DATA)를 꺼내 쓴다. 가이드 파일은 쓰지 않는다.
   - 페이지에 나오는 수치·고시·등급은 모두 위 데이터에서 온다. 새 값을 지어내지 않는다.
   - 가이드끼리 값이 다르면(예: 비당뇨 CKD 급여 eGFR 범위) 빌드를 멈춘다. 오래된 값이
     약물 페이지로 퍼지지 않게 하기 위해서다.
   - 국내 허가사항(의약품안전나라)은 아직 원문 확인 전이라 허가 섹션은 두지 않는다.
   출력: public/drug/<성분>.html, public/class/sglt2i.html
   ============================================================ */
'use strict';
const fs = require('fs');
const path = require('path');

const VERIFIED = '2026-12-17'; // 급여 수치 최종 확인일(SGLT2i 시범 급여 재검증 로그)
const PAGES = ['dapagliflozin', 'empagliflozin']; // 단독 페이지(질환 3개 횡단표가 채워지는 성분만)
const MEMBERS = [ // 계열 비교표 순서. code = dm 가이드 REIMB_2DRUG의 성분 약칭
  { id: 'dapagliflozin', code: 'dapa', en: 'Dapagliflozin' },
  { id: 'empagliflozin', code: 'empa', en: 'Empagliflozin' },
  { id: 'ertugliflozin', code: 'ertu', en: 'Ertugliflozin' },
  { id: 'ipragliflozin', code: 'ipra', en: 'Ipragliflozin' },
  { id: 'enavogliflozin', code: 'enavo', en: 'Enavogliflozin' },
];
const CLASS_KO = { metformin: '메트포민', su: 'SU', dpp4i: 'DPP-4 억제제', tzd: 'TZD', sglt2i: 'SGLT2 억제제' };
const BAND_HDR = ['≥60', '45–59', '30–44', '15–29', '<15'];

function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
// 받침 유무로 조사 고르기 (예: 다파글리플로진 → 은)
function josa(word, withB, withoutB) { const c = String(word).charCodeAt(String(word).length - 1); return (c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28) ? withB : withoutB; }
const clean = s => String(s || '').replace(/★/g, '').replace(/\s+/g, ' ').trim();
function fail(msg) { throw new Error('[drug_pages] ' + msg); }

// ── 1. 가이드 DATA 읽기 (읽기 전용) ─────────────────────────────
function loadGuide(ROOT, file) {
  const { JSDOM, VirtualConsole } = require('jsdom');
  const vc = new VirtualConsole();
  const errs = [];
  vc.on('jsdomError', e => errs.push(String(e.message || e)));
  const html = fs.readFileSync(path.join(ROOT, 'guides_src', file), 'utf8');
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc, url: 'https://local.invalid/' });
  const w = dom.window;
  const get = expr => { const v = w.eval(expr); return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); };
  return { get, close: () => w.close(), errs };
}

function collect(ROOT, REG) {
  const src = id => (REG.guides.find(g => g.id === id) || fail('registry에 ' + id + ' 없음')).src;
  const dm = loadGuide(ROOT, src('dm'));
  const D = {
    dm: {
      cls: dm.get('(function(){var out=null;JSON.stringify(LIBRARY,function(k,v){if(v&&v.type==="drugclass"&&/SGLT2/.test(v.title))out=v;return v});return out})()'),
      renal: dm.get('RENAL_DRUG_TABLE'),
      nondm: dm.get('SGLT2I_NONDM'),
      pairs: dm.get('Array.from(REIMB_2DRUG.classPairs)'),
      byPartner: dm.get('REIMB_2DRUG.sglt2iByPartner'),
      insulinExclude: dm.get('REIMB_2DRUG.insulinSglt2iExclude'),
      r3: dm.get('REIMB_3DRUG.accepted'),
      recs: dm.get('RECOMMENDATIONS'),
      axis: dm.get('CARDIORENAL_AXIS'),
    },
  };
  dm.close();
  const hf = loadGuide(ROOT, src('hf'));
  D.hf = {
    H: hf.get('HF26'),
    drugs: hf.get('({dapagliflozin:HF_DATA.DRUGS["drug:dapagliflozin"],empagliflozin:HF_DATA.DRUGS["drug:empagliflozin"]})'),
    rct: hf.get('HF_DATA.RCT'),
  };
  hf.close();
  const ckd = loadGuide(ROOT, src('ckd'));
  D.ckd = { C: ckd.get('CKD_DATA') };
  ckd.close();
  if (!D.dm.cls || !D.dm.cls.members) fail('dm 가이드에서 SGLT2 억제제 계열 카드를 찾지 못함');
  return D;
}

// ── 2. 가이드 간 일치 확인 (다르면 빌드 중단) ────────────────────
function crossCheck(D) {
  const problems = [];
  for (const id of PAGES) {
    const c = ((D.ckd.C.REIMB['drug:' + id] || {}).nondm_ckd);
    const m = ((D.dm.nondm[id] || {}).ckd);
    if (!c || !m) { problems.push(id + ': 비당뇨 CKD 급여 항목 없음(dm 또는 ckd)'); continue; }
    if (c.egfr_min !== m.egfrLow || c.egfr_max !== m.egfrHigh)
      problems.push(`${id}: 비당뇨 CKD 급여 eGFR 범위가 다름 (ckd ${c.egfr_min}~${c.egfr_max}, dm ${m.egfrLow}~${m.egfrHigh})`);
    const notices = Object.values(D.hf.H.NOTICES).filter(n => n.items.includes('drug:' + id));
    const latest = notices.sort((a, b) => a.date < b.date ? 1 : -1)[0];
    const hfNo = latest && latest.label.replace(/[^0-9-]/g, '');
    const ckdNo = String(c.notice).replace(/[^0-9-()]/g, '').match(/\d{4}-\d+/);
    // 같은 약의 최신 고시는 HF 가이드 고시 목록과 CKD 가이드 급여 고시가 같아야 한다
    if (!hfNo || !ckdNo || hfNo !== ckdNo[0])
      problems.push(`${id}: HF 가이드 최신 고시(${latest.label})와 CKD 가이드 급여 고시(${c.notice})가 다름`);
  }
  if (problems.length) fail('가이드 간 불일치 — 약물 페이지를 만들지 않음\n  ' + problems.join('\n  '));
}

// ── 3. 조각 만들기 ───────────────────────────────────────────────
function koName(D, id) { return (D.dm.renal['drug:' + id] || {}).name || id; }
function member(D, id) { const ko = koName(D, id); return D.dm.cls.members.find(x => x.nm === ko) || fail('dm 계열 카드에 ' + ko + ' 없음'); }
function bandText(b) {
  const s = String(b);
  if (s === 'ok') return '조절 불필요';
  if (s === 'caution') return '주의';
  if (s === 'no_new') return '신규 시작 안 함';
  if (s === 'stop') return '사용 안 함';
  return clean(s.replace(/^dose:/, '').replace(/^caution:/, '주의: '));
}
function gateHtml(node) {
  if (node.txt) return `<li>${esc(node.txt)}</li>`;
  const word = node.op === 'OR' ? '다음 중 하나' : '다음을 모두 충족';
  const head = node.label ? `<b>${esc(node.label)}</b> — ${word}` : word;
  return `<li>${head}<ul>${node.conds.map(gateHtml).join('')}</ul></li>`;
}
function noticesFor(D, id) {
  return Object.values(D.hf.H.NOTICES).filter(n => n.items.includes('drug:' + id)).sort((a, b) => a.date < b.date ? 1 : -1);
}
function hfRecs(D) { return D.hf.H.REC_2026.filter(r => (r.drugs || []).includes('class:sglt2i')); }
function dmReimb(D, code) {
  const partners = Object.keys(D.dm.byPartner).filter(p => D.dm.byPartner[p].includes(code));
  const three = D.dm.r3.filter(c => !c.sglt2iExclude.includes(code)).map(c => c.classes.map(k => CLASS_KO[k] || k).join(' + '));
  const threeNo = D.dm.r3.filter(c => c.sglt2iExclude.includes(code)).map(c => c.classes.map(k => CLASS_KO[k] || k).join(' + '));
  const insulinOk = !D.dm.insulinExclude.includes(code);
  const dppPair = D.dm.pairs.includes('dpp4i|sglt2i');
  return { partners, three, threeNo, insulinOk, dppPair };
}
function guideLink(REG, id) { const g = REG.guides.find(x => x.id === id); return `<a href="/guides/${esc(g.out.replace(/\.html$/, ''))}">${esc(g.title)} 처방가이드</a>`; }
function dmGuidelineName(REG) { return String(REG.guides.find(g => g.id === 'dm').guideline).split(' · ')[0]; }
function physioLink(REG, key, label) {
  const page = REG.guides.find(g => g.id === 'physio');
  if (!page) return '';
  const slug = page.out.replace(/\.html$/, '');
  return `<li><a href="/guides/${esc(slug)}#${esc(key)}">${esc(label)} · 기전 설명</a> (검토 전 베타)</li>`;
}

// ── 4. 페이지 껍데기 ─────────────────────────────────────────────
const CSS = `
main.dp{max-width:880px;margin:0 auto;padding:16px 16px 48px;line-height:1.6}
.dp-top{display:flex;gap:10px;align-items:center;padding:10px 16px;border-bottom:1px solid var(--line);background:var(--panel)}
.dp-top a{color:var(--ink);text-decoration:none;font-weight:600;font-size:14px}
.dp-crumb{font-size:13px;color:var(--ink-dim);margin:4px 0 12px}.dp-crumb a{color:var(--clin)}
h1{font-size:26px;margin:6px 0 4px}h2{font-size:19px;margin:28px 0 10px;padding-top:8px;border-top:1px solid var(--line)}
h3{font-size:16px;margin:16px 0 6px}
.dp-sub{color:var(--ink-dim);margin:0 0 12px}
.dp-lead{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius);padding:12px 14px}
.dp-card{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius);padding:10px 14px;margin:10px 0}
.dp-card.pay{border-left:4px solid var(--pay)}.dp-card.clin{border-left:4px solid var(--clin)}
.dp-tag{display:inline-block;font-size:12px;font-weight:700;padding:1px 8px;border-radius:999px;margin-right:6px}
.dp-tag.pay{background:var(--pay-bg);color:var(--pay)}.dp-tag.clin{background:var(--clin-bg);color:var(--clin)}
table{border-collapse:collapse;width:100%;font-size:14px;background:var(--panel)}
th,td{border:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:top}th{background:var(--panel2)}
.dp-wrap{overflow-x:auto}
.dp-note{font-size:13px;color:var(--ink-dim)}
.dp-vs{display:grid;grid-template-columns:1fr 1fr;gap:8px}@media(max-width:620px){.dp-vs{grid-template-columns:1fr}}
footer.dp-foot{font-size:13px;color:var(--ink-dim);margin-top:32px;border-top:1px solid var(--line);padding-top:12px}
`;

function shell({ SITE, REG, cssTag, slug, title, desc, h1, crumbs, body, ld }) {
  const url = SITE + slug;
  const siteName = (REG.meta || {}).siteName || (REG.meta || {}).title || '';
  const bc = { '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: [{ name: '홈', url: SITE + '/' }, ...crumbs].map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: c.url })) };
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="article">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(SITE + '/og/default.png')}">
<meta property="og:site_name" content="${esc(siteName)}">
<meta property="og:locale" content="ko_KR">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<script type="application/ld+json">${JSON.stringify(bc).replace(/</g, '\\u003c')}</script>
${cssTag}
<style>${CSS}</style>
</head>
<body>
<nav class="dp-top" aria-label="사이트"><a href="/">‹ 진료지원 시스템</a></nav>
<main class="dp">
<div class="dp-crumb"><a href="/">홈</a> › ${crumbs.map((c, i) => i === crumbs.length - 1 ? esc(c.name) : `<a href="${esc(c.url.replace(SITE, ''))}">${esc(c.name)}</a>`).join(' › ')}</div>
<h1>${esc(h1)}</h1>
${body}
<footer class="dp-foot">
<p>의료진용 참고 자료입니다. 처방 전 최신 심평원 고시와 품목별 허가사항을 확인하세요. 이 페이지의 수치는 당뇨병·심부전·만성콩팥병 처방가이드의 데이터에서 자동으로 가져옵니다.</p>
<p>급여 수치 최종 확인: ${esc(VERIFIED)}${(REG.meta || {}).author ? ' · 작성: ' + esc(REG.meta.author.name) : ''}</p>
</footer>
</main>
</body>
</html>
`;
}

// ── 5. 성분 페이지 ───────────────────────────────────────────────
function drugPage(ctx, D, id) {
  const { REG, SITE } = ctx;
  const M = MEMBERS.find(x => x.id === id);
  const ko = koName(D, id);
  const mem = member(D, id);
  const hfDrug = D.hf.drugs[id] || fail('hf 가이드에 ' + id + ' 없음');
  const status = D.hf.H.DRUG_STATUS['drug:' + id] || {};
  const ckdR = D.ckd.C.REIMB['drug:' + id].nondm_ckd;
  const hfR = Object.values(D.hf.H.REIMB_2026).find(r => (r.drugs || []).includes('drug:' + id));
  const notices = noticesFor(D, id);
  const curNotice = notices[0];
  const dmR = dmReimb(D, M.code);
  const renal = D.dm.renal['drug:' + id];
  const dose = D.hf.H.DOSE_2026['drug:' + id] || {};
  const pillar = (D.ckd.C.RENAL_PROTECTION || []).find(p => p.id === 'sglt2i') || {};
  const flag = (D.hf.H.SAFETY || []).find(s => s.id === 'hf:flag:sglt2i_product_hf');
  const recs = hfRecs(D);
  const escGl = D.hf.H.GUIDELINES['gl:hf:esc-2026'];
  const other = PAGES.find(x => x !== id);

  const ckdRange = `eGFR ${ckdR.egfr_min}~${ckdR.egfr_max}`;
  const title = `${ko}(${M.en}) — 당뇨·심부전·CKD 급여 기준과 권고`;
  const desc = `${ko} 급여 조건을 당뇨병·심부전·만성콩팥병 세 경로로 정리. 비당뇨 CKD 급여 ${ckdRange}(${ckdR.notice}), 심부전 급여 NYHA II~IV, 지침 권고 등급과 eGFR별 사용법.`;

  const lead = `<div class="dp-lead">
<p><b>${esc(ko)}</b>${josa(ko, '은', '는')} SGLT2 억제제로, 당뇨병·심부전·만성콩팥병 처방가이드에 모두 나옵니다. 급여는 세 경로가 따로 있습니다.</p>
<ul>
<li>제2형 당뇨: 당뇨병용제 일반원칙에 따라 ${esc(dmR.partners.map(p => CLASS_KO[p] || p).join('·'))}와 2제부터 급여, 단독은 급여되지 않습니다.</li>
<li>심부전(당뇨 없어도): NYHA II~IV 만성 심부전, LVEF 40% 이하 또는 40% 초과 경로 (${esc(notices.filter(n => (Array.isArray(hfR.notice) ? hfR.notice : [hfR.notice]).includes(n.id)).map(n => n.label).join('·'))})</li>
<li>만성콩팥병(당뇨 없어도): ${esc(ckdRange)} (${esc(ckdR.notice)})</li>
</ul></div>`;

  const sumUl = arr => arr.length ? `<ul>${arr.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
  const reimb = `<h2>급여 조건</h2>
<div class="dp-card pay"><h3><span class="dp-tag pay">급여</span>제2형 당뇨 — 당뇨병용제 일반원칙</h3>
<ul>
<li>${esc(clean(D.dm.cls.reimb))}</li>
<li>2제 급여 짝: ${esc(dmR.partners.map(p => CLASS_KO[p] || p).join(', '))}${dmR.dppPair ? '' : ' (DPP-4 억제제와의 2제는 급여 안 됨)'}</li>
<li>3제 급여 조합: ${esc(dmR.three.join(' / ') || '없음')}${dmR.threeNo.length ? ` · 제외: ${esc(dmR.threeNo.join(' / '))}` : ''}</li>
<li>인슐린 병용: ${dmR.insulinOk ? '급여 인정' : '급여 인정 안 됨'}</li>
</ul></div>
<div class="dp-card pay"><h3><span class="dp-tag pay">급여</span>심부전 — ${esc(hfR.title)}</h3>
<ul>${gateHtml(hfR.gate)}</ul>
${sumUl((hfR.notes || []).map(clean))}
<p class="dp-note">고시: ${esc((Array.isArray(hfR.notice) ? hfR.notice : [hfR.notice]).map(nid => D.hf.H.NOTICES[nid]).filter(n => n && n.items.includes('drug:' + id)).map(n => `${n.label} (${n.date} 시행)`).join(', '))}${hfR.fallback ? ' · ' + esc(hfR.fallback.note) : ''}</p>
${flag ? `<p class="dp-note">${esc(flag.msg)}</p>` : ''}
${status.brand26 ? `<p class="dp-note">제품: ${esc(status.brand26)}</p>` : ''}
</div>
<div class="dp-card pay"><h3><span class="dp-tag pay">급여</span>만성콩팥병 — 비당뇨</h3>
<ul>${ckdR.gate.map(g => `<li>${esc(g)}</li>`).join('')}</ul>
<p class="dp-note">고시: ${esc(ckdR.notice)} · ${esc(clean(ckdR.note))}</p>
</div>`;

  const recRows = [];
  for (const n of [8, 9, 10]) {
    const r = D.dm.recs[n]; if (!r) continue;
    recRows.push(['당뇨병', dmGuidelineName(REG) + ` 권고 ${n}`, r.text, r.ev]);
  }
  for (const r of recs) recRows.push(['심부전', 'ESC 2026 심부전 지침', clean(r.text), `${r.grade} / ${r.loe}`]);
  recRows.push(['만성콩팥병', 'KDIGO (만성콩팥병 가이드)', clean(`${pillar.indication}. ${pillar.note}`), pillar.grade]);
  const recTable = `<h2>질환별 지침 권고</h2>
<div class="dp-wrap"><table><thead><tr><th>가이드</th><th>지침</th><th>권고</th><th>등급</th></tr></thead><tbody>
${recRows.map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td>${esc(r[2])}</td><td>${esc(r[3])}</td></tr>`).join('\n')}
</tbody></table></div>
<p class="dp-note">당뇨·심부전 권고는 SGLT2 억제제 계열 전체에 대한 권고입니다. 심부전 등급은 권고 등급 / 근거 수준입니다.</p>`;

  const th = D.hf.H.TH.sglt2i_egfr_start_ge;
  const vs = (left, right) => `<div class="dp-vs"><div class="dp-card clin"><span class="dp-tag clin">지침</span>${left}</div><div class="dp-card pay"><span class="dp-tag pay">급여</span>${right}</div></div>`;
  const conflicts = `<h2>지침과 급여가 다른 지점</h2>
<p class="dp-note">어느 쪽이 맞다고 판단하지 않고 두 기준을 나란히 둡니다.</p>
<h3>만성콩팥병</h3>
${vs(`${esc(pillar.indication)} (${esc(pillar.grade)}). 심부전 가이드 기준 개시 eGFR ${esc(th)} 이상.`, `${esc(ckdR.gate.slice(1).join('. '))} (${esc(ckdR.notice)})`)}
<h3>심부전</h3>
${vs(esc(clean(recs[0].text)) + ` (${esc(recs[0].grade)}/${esc(recs[0].loe)})`, esc((hfR.notes || []).map(clean).join('. ')))}`;

  const steps = mem.gfrSteps || [];
  const renalSec = `<h2>신기능(eGFR)별 사용</h2>
<div class="dp-wrap"><table><thead><tr><th>eGFR</th><th>당뇨병 가이드</th></tr></thead><tbody>
${steps.map(s => `<tr><td>${esc(s.band)}</td><td>${esc(clean(s.v))}</td></tr>`).join('\n')}
</tbody></table></div>
<p>${esc(clean(mem.stop))}</p>
<div class="dp-wrap"><table><thead><tr>${BAND_HDR.map(b => `<th>${b}</th>`).join('')}</tr></thead><tbody><tr>${renal.bands.map(b => `<td>${esc(bandText(b))}</td>`).join('')}</tr></tbody></table></div>
<p class="dp-note">신기능 구간표(당뇨병 가이드): ${esc(clean(renal.note))}. 심부전 가이드: ${esc(clean(hfDrug.renal))}.</p>
<h3>용량</h3>
<p>심부전: 시작 ${esc(dose.start || hfDrug.start)}, 목표 ${esc(dose.target || hfDrug.target)} (${esc(D.hf.H.DOSE_SRC)}).</p>
<h3>금기·주의</h3>
<ul>${(hfDrug.ci || []).map(x => `<li>금기: ${esc(x)}</li>`).join('')}${(hfDrug.caution || []).map(x => `<li>주의: ${esc(x)}</li>`).join('')}</ul>`;

  const rcts = (hfDrug.key_rct || []).map(p => ({ p, r: D.hf.rct[p] })).filter(x => x.r);
  const evid = `<h2>근거 연구</h2>
<p>${esc(clean(hfDrug.evidence))}</p>
<ul>${rcts.map(x => `<li>${esc(x.r.name)} — ${esc(x.r.topic)} (${esc(x.r.jr)}, <a href="https://pubmed.ncbi.nlm.nih.gov/${esc(x.p)}/" rel="nofollow">PMID ${esc(x.p)}</a>)</li>`).join('')}</ul>`;

  const srcSec = `<h2>출처</h2>
<ul>
<li>${esc(dmGuidelineName(REG))} · 심평원 당뇨병용제 일반원칙</li>
<li>${esc(escGl.title)} · ${esc(D.hf.H.GUIDELINES['gl:hf:kshf-2022'].title)}</li>
<li>KDIGO 만성콩팥병 지침 (만성콩팥병 처방가이드)</li>
${notices.map(n => `<li>심평원 ${esc(n.label)} (${esc(n.date)} 시행)${n.id === curNotice.id ? ' — 현행' : ''}</li>`).join('\n')}
</ul>
<h2>관련 가이드</h2>
<ul><li>${guideLink(REG, 'dm')}</li><li>${guideLink(REG, 'hf')}</li><li>${guideLink(REG, 'ckd')}</li>
${physioLink(REG, 'drug:' + id, ko)}
<li><a href="/class/sglt2i">SGLT2 억제제 계열 비교</a></li>
${other ? `<li><a href="/drug/${other}">${esc(koName(D, other))}</a></li>` : ''}</ul>`;

  const body = `<p class="dp-sub">SGLT2 억제제 · 대표 제품 ${esc(mem.brand)} · ${esc(M.en)}</p>
${lead}${reimb}${recTable}${conflicts}${renalSec}${evid}${srcSec}`;
  const slug = '/drug/' + id;
  const ld = { '@context': 'https://schema.org', '@type': 'MedicalWebPage', name: title, url: SITE + slug, inLanguage: 'ko',
    lastReviewed: VERIFIED, audience: { '@type': 'MedicalAudience', audienceType: 'Clinician' },
    ...(REG.meta && REG.meta.author ? { author: REG.meta.author } : {}),
    about: { '@type': 'Drug', name: M.en, alternateName: [ko, mem.brand].filter(Boolean), drugClass: { '@type': 'DrugClass', name: 'SGLT2 inhibitor' } } };
  return { slug, html: shell({ SITE, REG, cssTag: ctx.cssTag, slug, title, desc, h1: `${ko} (${M.en})`, body, ld,
    crumbs: [{ name: 'SGLT2 억제제', url: SITE + '/class/sglt2i' }, { name: ko, url: SITE + slug }] }) };
}

// ── 6. 계열 페이지 ───────────────────────────────────────────────
function classPage(ctx, D) {
  const { REG, SITE } = ctx;
  const c = D.dm.cls;
  const rows = MEMBERS.map(M => {
    const mem = member(D, M.id);
    const r = dmReimb(D, M.code);
    const nondm = D.dm.nondm[M.id];
    const steps = mem.gfrSteps || [];
    const name = PAGES.includes(M.id) ? `<a href="/drug/${M.id}">${esc(koName(D, M.id))}</a>` : esc(koName(D, M.id));
    return `<tr><td>${name}<br><span class="dp-note">${esc(mem.brand)}</span></td>
<td>${esc(r.partners.map(p => CLASS_KO[p] || p).join(', '))}</td>
<td>${r.three.length === D.dm.r3.length ? '모두' : esc(r.three.join(' / ') || '없음')}</td>
<td>${r.insulinOk ? '인정' : '불인정'}</td>
<td>${nondm ? esc([nondm.heartFailure ? '심부전' : '', nondm.ckd ? `CKD eGFR ${nondm.ckd.egfrLow}~${nondm.ckd.egfrHigh}` : ''].filter(Boolean).join(', ')) : '없음'}</td>
<td>${esc(steps.map(s => `${s.band}: ${clean(s.v)}`).join(' / '))}</td></tr>`;
  }).join('\n');
  const recs = hfRecs(D);
  const pillar = (D.ckd.C.RENAL_PROTECTION || []).find(p => p.id === 'sglt2i') || {};
  const dppPair = D.dm.pairs.includes('dpp4i|sglt2i');
  const title = 'SGLT2 억제제 비교 — 성분별 급여 조합과 eGFR 기준';
  const desc = 'SGLT2 억제제 5개 성분(다파·엠파·에르투·이프라·에나보글리플로진)의 당뇨 2제·3제·인슐린 병용 급여, 비당뇨 심부전·CKD 급여, eGFR별 사용을 한 표로 비교.';
  const body = `<p class="dp-sub">당뇨병·심부전·만성콩팥병 처방가이드 데이터 기준</p>
<div class="dp-lead"><p>${esc(clean(c.mechanism))}. ${esc(clean(c.effect))}.</p>
<p>${esc(clean(c.feature))}</p></div>
<h2>성분별 급여 비교</h2>
<div class="dp-wrap"><table><thead><tr><th>성분</th><th>당뇨 2제 급여 짝</th><th>3제 급여 조합</th><th>인슐린 병용</th><th>비당뇨 급여</th><th>eGFR별 사용</th></tr></thead><tbody>
${rows}
</tbody></table></div>
<p class="dp-note">3제 급여 조합: ${esc(D.dm.r3.map(x => x.classes.map(k => CLASS_KO[k] || k).join(' + ') + (x.sglt2iExclude.length ? ` (${x.sglt2iExclude.map(code => koName(D, MEMBERS.find(m => m.code === code).id)).join('·')} 제외)` : '')).join(', '))}.
${dppPair ? '' : 'SGLT2 억제제와 DPP-4 억제제의 2제 병용은 급여되지 않습니다.'}</p>
<h2>당뇨병 급여 원칙</h2>
<p>${esc(clean(c.reimb))}</p>
<h2>지침 권고 (계열 전체)</h2>
<ul>
${[8, 9, 10].map(n => D.dm.recs[n] ? `<li>${esc(dmGuidelineName(REG))} 권고 ${n}: ${esc(D.dm.recs[n].text)} (${esc(D.dm.recs[n].ev)})</li>` : '').join('\n')}
${recs.map(r => `<li>ESC 2026 심부전: ${esc(clean(r.text))} (${esc(r.grade)}/${esc(r.loe)})</li>`).join('\n')}
<li>KDIGO 만성콩팥병: ${esc(pillar.indication)} (${esc(pillar.grade)})</li>
</ul>
<h2>이상반응과 금기</h2>
<ul><li>이상반응: ${esc(clean(c.ae))}</li><li>금기·주의: ${esc(clean(c.contra))}</li></ul>
<h2>관련 페이지</h2>
<ul>${PAGES.map(id => `<li><a href="/drug/${id}">${esc(koName(D, id))}</a></li>`).join('')}
${physioLink(REG, 'physio:sglt2_inhibitor', 'SGLT2 억제제')}
<li>${guideLink(REG, 'dm')}</li><li>${guideLink(REG, 'hf')}</li><li>${guideLink(REG, 'ckd')}</li></ul>`;
  const slug = '/class/sglt2i';
  const ld = { '@context': 'https://schema.org', '@type': 'MedicalWebPage', name: title, url: SITE + slug, inLanguage: 'ko',
    lastReviewed: VERIFIED, audience: { '@type': 'MedicalAudience', audienceType: 'Clinician' },
    ...(REG.meta && REG.meta.author ? { author: REG.meta.author } : {}),
    about: { '@type': 'DrugClass', name: 'SGLT2 inhibitor', drug: MEMBERS.map(m => ({ '@type': 'Drug', name: m.en, alternateName: koName(D, m.id) })) } };
  return { slug, html: shell({ SITE, REG, cssTag: ctx.cssTag, slug, title, desc, h1: 'SGLT2 억제제 계열 비교', body, ld,
    crumbs: [{ name: 'SGLT2 억제제', url: SITE + slug }] }) };
}

// ── 7. 진입점 ───────────────────────────────────────────────────
function buildDrugPages({ ROOT, REG, SITE, cssTag }) {
  const D = collect(ROOT, REG);
  crossCheck(D);
  const ctx = { REG, SITE, cssTag };
  const pages = [classPage(ctx, D), ...PAGES.map(id => drugPage(ctx, D, id))];
  for (const p of pages) {
    const out = path.join(ROOT, 'public', p.slug.replace(/^\//, '') + '.html');
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, p.html);
  }
  return pages.map(p => ({ loc: SITE + p.slug, lastmod: VERIFIED, slug: p.slug, bytes: Buffer.byteLength(p.html) }));
}

module.exports = { buildDrugPages, collect, crossCheck, VERIFIED, PAGES, MEMBERS };
