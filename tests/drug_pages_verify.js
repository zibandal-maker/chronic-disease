#!/usr/bin/env node
/* drug_pages_verify.js — 약물 페이지 시범(G4, SGLT2i) 검증
   실행: node tests/drug_pages_verify.js   (npm run build 뒤에 돌려도 되고, 단독으로도 페이지를 새로 만든다)
   확인하는 것
   1) 페이지의 급여 수치·고시·용량·제품이 가이드 DATA와 같다
   2) 다파와 엠파 페이지가 서로 다른 값을 보여준다(틀 복사 방지)
   3) canonical·JSON-LD·breadcrumb이 맞다
   4) 가이드끼리 값이 다르면 빌드가 멈춘다(교차 확인이 실제로 작동)
   5) 페이지를 만들어도 guides_src 원본은 한 바이트도 바뀌지 않는다 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..');
const REG = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'registry.json'), 'utf8'));
const SITE = (REG.meta.siteUrl || '').replace(/\/+$/, '');
const DP = require(path.join(ROOT, 'scripts', 'drug_pages.js'));

let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) pass++; else { fail++; console.log('  ✗ ' + msg); } }
const hashDir = d => fs.readdirSync(d).sort().map(f => f + ':' + crypto.createHash('sha256').update(fs.readFileSync(path.join(d, f))).digest('hex')).join('\n');
const text = html => html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

// 5) 원본 무변경 + 페이지 생성
const before = hashDir(path.join(ROOT, 'guides_src'));
const urls = DP.buildDrugPages({ ROOT, REG, SITE, cssTag: '' });
ok(hashDir(path.join(ROOT, 'guides_src')) === before, 'guides_src가 바뀌었다');
ok(urls.length === 3, '페이지 3개가 아니다: ' + urls.length);

const D = DP.collect(ROOT, REG);
const read = slug => fs.readFileSync(path.join(ROOT, 'public', slug.replace(/^\//, '') + '.html'), 'utf8');

// 1) 성분 페이지 값 = DATA
const pages = {};
for (const id of DP.PAGES) {
  const html = read('/drug/' + id), t = text(html);
  pages[id] = t;
  const ckd = D.ckd.C.REIMB['drug:' + id].nondm_ckd;
  const ko = D.dm.renal['drug:' + id].name;
  ok(t.includes(`eGFR ${ckd.egfr_min}~${ckd.egfr_max}`), `${id}: CKD 급여 eGFR ${ckd.egfr_min}~${ckd.egfr_max} 없음`);
  ok(t.includes(ckd.notice), `${id}: CKD 고시 ${ckd.notice} 없음`);
  for (const g of ckd.gate) ok(t.includes(g), `${id}: CKD 급여 조건 문구 없음: ${g}`);
  const hfNotices = Object.values(D.hf.H.NOTICES).filter(n => n.items.includes('drug:' + id));
  const cur = hfNotices.sort((a, b) => a.date < b.date ? 1 : -1)[0];
  ok(t.includes(`${cur.label} (${cur.date} 시행)`), `${id}: HF 현행 고시 ${cur.label} 없음`);
  const dose = D.hf.H.DOSE_2026['drug:' + id];
  ok(t.includes(`시작 ${dose.start}, 목표 ${dose.target}`), `${id}: HF 용량 없음`);
  const mem = D.dm.cls.members.find(m => m.nm === ko);
  ok(t.includes(mem.brand), `${id}: 제품명 ${mem.brand} 없음`);
  for (const s of mem.gfrSteps) ok(t.includes(s.band), `${id}: eGFR 구간 ${s.band} 없음`);
  for (const p of D.hf.drugs[id].key_rct) ok(t.includes('PMID ' + p), `${id}: 근거 연구 PMID ${p} 없음`);
  const nondm = D.dm.nondm[id].ckd;
  ok(nondm.egfrLow === ckd.egfr_min && nondm.egfrHigh === ckd.egfr_max, `${id}: dm·ckd 가이드 eGFR 범위 불일치`);
  // 허가 섹션·ATC는 아직 넣지 않는다(원문 미확인)
  ok(!/<h2>[^<]*허가/.test(html), `${id}: 허가 섹션이 있다`);
  ok(!/ATC/.test(t), `${id}: ATC 코드가 있다`);

  // 3) SEO
  ok(html.includes(`<link rel="canonical" href="${SITE}/drug/${id}">`), `${id}: canonical`);
  ok(html.includes(`href="/guides/physio#drug:${id}"`), `${id}: 기전 설명 링크`);
  const lds = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));
  const page = lds.find(x => x['@type'] === 'MedicalWebPage');
  ok(page && page.lastReviewed === DP.VERIFIED && page.about && page.about['@type'] === 'Drug' && page.about.alternateName.includes(ko), `${id}: JSON-LD MedicalWebPage/Drug`);
  ok(lds.some(x => x['@type'] === 'BreadcrumbList' && x.itemListElement.length === 3), `${id}: BreadcrumbList`);
  ok(urls.some(u => u.loc === `${SITE}/drug/${id}` && u.lastmod === DP.VERIFIED), `${id}: 사이트맵 항목`);
}

// 2) 다파·엠파가 서로 다른 값을 보여준다
const [a, b] = DP.PAGES;
const ra = D.ckd.C.REIMB['drug:' + a].nondm_ckd, rb = D.ckd.C.REIMB['drug:' + b].nondm_ckd;
ok(!pages[a].includes(`eGFR ${rb.egfr_min}~${rb.egfr_max}`), `${a} 페이지에 ${b}의 CKD 범위가 있다`);
ok(!pages[b].includes(`eGFR ${ra.egfr_min}~${ra.egfr_max}`), `${b} 페이지에 ${a}의 CKD 범위가 있다`);
const strip = (t, id) => t.split(D.dm.renal['drug:' + id].name).join('X').replace(/[A-Z][a-z]+gliflozin/g, 'X');
ok(strip(pages[a], a) !== strip(pages[b], b), '다파·엠파 페이지가 이름만 다른 같은 틀이다');

// 계열 페이지
{
  const html = read('/class/sglt2i'), t = text(html);
  for (const m of DP.MEMBERS) {
    const ko = D.dm.renal['drug:' + m.id].name;
    ok(t.includes(ko), `계열: ${ko} 없음`);
    const partners = Object.keys(D.dm.byPartner).filter(p => D.dm.byPartner[p].includes(m.code));
    ok(partners.length > 0, `계열: ${ko} 2제 짝 없음`);
  }
  for (const id of DP.PAGES) {
    const n = D.dm.nondm[id].ckd;
    ok(t.includes(`CKD eGFR ${n.egfrLow}~${n.egfrHigh}`), `계열: ${id} CKD 범위 없음`);
    ok(html.includes(`href="/drug/${id}"`), `계열: /drug/${id} 링크 없음`);
  }
  ok(html.includes(`<link rel="canonical" href="${SITE}/class/sglt2i">`), '계열: canonical');
  ok(html.includes('href="/guides/physio#physio:sglt2_inhibitor"'), '계열: 기전 설명 링크');
  ok(!D.dm.pairs.includes('dpp4i|sglt2i') === t.includes('DPP-4 억제제의 2제 병용은 급여되지 않습니다'), '계열: DPP-4 2제 문구가 DATA와 다르다');
}

// 4) 교차 확인이 실제로 멈추는지
{
  const bad = JSON.parse(JSON.stringify(D));
  bad.dm.nondm.empagliflozin.ckd.egfrHigh = 45;
  let threw = false;
  try { DP.crossCheck(bad); } catch (e) { threw = /eGFR 범위가 다름/.test(e.message); }
  ok(threw, '교차 확인: dm·ckd eGFR 범위가 달라도 멈추지 않았다');
  const bad2 = JSON.parse(JSON.stringify(D));
  bad2.ckd.C.REIMB['drug:empagliflozin'].nondm_ckd.notice = '고시 제2025-169호(2025.10.24.)';
  threw = false;
  try { DP.crossCheck(bad2); } catch (e) { threw = /고시/.test(e.message); }
  ok(threw, '교차 확인: 고시 번호가 달라도 멈추지 않았다');
  let clean = true;
  try { DP.crossCheck(D); } catch (e) { clean = false; console.log(e.message); }
  ok(clean, '교차 확인: 현재 DATA에서 멈췄다');
}

console.log(fail ? `DRUG PAGES FAIL ${fail} (통과 ${pass})` : `DRUG PAGES ALL PASS ${pass}`);
process.exit(fail ? 1 : 0);
