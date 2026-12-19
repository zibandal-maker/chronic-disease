#!/usr/bin/env node
/* 약물 생리 기전 층(베타)을 포털에 등록한다.
 * - src/registry.json  : guides 배열 맨 끝에 physio 항목 + changelog 맨 앞에 기록
 * - src/index.template.html : 카드에 "베타" 배지 (CSS + 렌더)
 *
 * 저장소 루트에서:  node add_physio_beta.js
 * 두 번 돌려도 안전하다(이미 있으면 건너뛴다). 줄끝(CRLF/LF)은 원래대로 보존한다.
 * guides_src/physio_layer_guide.html 은 따로 넣어야 한다.
 */
const fs = require('fs'), path = require('path');

const root = process.cwd();
const REG = path.join(root, 'src', 'registry.json');
const TPL = path.join(root, 'src', 'index.template.html');
for (const f of [REG, TPL]) {
  if (!fs.existsSync(f)) {
    console.error(`✗ ${path.relative(root, f)} 가 없습니다. 저장소 루트에서 실행하세요.`);
    console.error(`  지금 위치: ${root}`);
    process.exit(1);
  }
}
const SRC_HTML = path.join(root, 'guides_src', 'physio_layer_guide.html');
let changed = 0;

// ── 1. registry.json ────────────────────────────────────────────────────
const regRaw = fs.readFileSync(REG, 'utf8');
const regCRLF = regRaw.includes('\r\n');
const reg = JSON.parse(regRaw);

const ENTRY = {
  id: 'physio',
  title: '약물 생리 기전 층',
  seoTitle: '약물 생리 기전 층 — 계열별 6단 약리 기전 (베타)',
  emoji: '🧬',
  src: 'physio_layer_guide.html',
  out: 'physio.html',
  guideline: '약 369종·166계열을 ①정상 생리 ②약이 끊는 지점 ③표적 장기 ④부작용 기전 ⑤보상 반응 ⑥발현·지속 시간 6단으로 · 계열별 모식도 · 문장마다 출처·확실도 · FDA 라벨·PubMed 429건 · 검토 전 베타',
  group: 'A',
  accent: '#6b4fa0',
  tag: '기전',
  beta: true,
  keywords: '약리기전 생리기전 작용기전 기전 약물기전 pharmacology mechanism 부작용기전 약동학 반감기 단백결합 내성기전 보상반응 모식도 계열 약효군 FDA라벨 PubMed 확실도 베타',
  contentUpdated: '2026-12-19'
};
const LOG = {
  id: 'upd:2026-12-19:physio-beta',
  date: '2026-12-19',
  guides: ['physio'],
  kind: 'new',
  title: '약물 생리 기전 층 (베타) — 약 369종·166계열의 6단 약리 기전',
  summary: '만성질환·항감염제 처방에 나오는 약을 계열로 묶어 ①정상 생리 ②약이 끊는 지점 ③표적 장기 ④다른 세포의 부작용 기전 ⑤몸의 보상 반응 ⑥발현·지속 시간의 6단으로 정리했습니다. 계열마다 모식도가 있고, 문장마다 출처(FDA 라벨·PubMed)와 확실도가 붙습니다. 검토 전 초안이라 베타로 둡니다 — 진료 판단의 근거로 쓰지 마십시오.',
  items: [
    '166계열 369약, 출처 429건(FDA 라벨 263 · 리뷰·원저 등 166)',
    '대분류 6(심혈관·내분비·소화기·호흡기·항감염제·혈액)→중분류 27로 찾아 들어가는 구조',
    '문장마다 확실도 표시 — 확립 1,515 / 유력 229 / 해석 235 / 미상 190 / 가설 27',
    '미검토 452문장(해석·가설·미상)은 그대로 두고 베타로 표시. 검토 탭에서 따로 모아 볼 수 있음',
    '약물 선택·용량·급여는 각 질환 가이드를 따르십시오'
  ]
};

if (reg.guides.some(g => g.id === 'physio')) {
  console.log('· registry guides: physio 항목이 이미 있습니다 — 건너뜀');
} else {
  reg.guides.push(ENTRY);                       // 배열 맨 끝 = 대시보드 맨 아래
  console.log(`✓ registry guides: physio 추가 (맨 끝, 총 ${reg.guides.length}개)`);
  changed++;
}
if (!Array.isArray(reg.changelog)) reg.changelog = [];
if (reg.changelog.some(c => c.id === LOG.id)) {
  console.log('· registry changelog: 기록이 이미 있습니다 — 건너뜀');
} else {
  reg.changelog.unshift(LOG);                   // 최신이 맨 앞
  console.log(`✓ registry changelog: 기록 추가 (총 ${reg.changelog.length}건)`);
  changed++;
}
let regOut = JSON.stringify(reg, null, 2) + '\n';
if (regCRLF) regOut = regOut.replace(/\n/g, '\r\n');   // 원래 줄끝 보존
fs.writeFileSync(REG, regOut, 'utf8');

// ── 2. index.template.html ──────────────────────────────────────────────
let tpl = fs.readFileSync(TPL, 'utf8');
const EDITS = [
  { name: '베타 배지 CSS',
    find: '  a.beta-chip{text-decoration:none;color:#8a560c;background:#fbf0d8;border-color:#ecd3a0;}',
    repl: '  .beta-badge{font-size:10px;font-weight:800;color:#8a560c;background:#fbf0d8;border:1px solid #ecd3a0;border-radius:9px;padding:1px 7px;margin-left:5px;vertical-align:middle;}\n  a.beta-chip{text-decoration:none;color:#8a560c;background:#fbf0d8;border-color:#ecd3a0;}',
    done: '.beta-badge{' },
  { name: '배지 변수',
    find: "    const extBadge = g.external ? '<span class=\"ext-badge\">외부</span>' : '';",
    repl: "    const extBadge = g.external ? '<span class=\"ext-badge\">외부</span>' : '';\n    const betaBadge = g.beta ? '<span class=\"beta-badge\">베타</span>' : '';",
    done: 'const betaBadge' },
  { name: '카드에 배지 출력',
    find: '<div class="t">${g.title}<span class="tag">${g.tag}</span>${extBadge}</div>',
    repl: '<div class="t">${g.title}<span class="tag">${g.tag}</span>${extBadge}${betaBadge}</div>',
    done: '${extBadge}${betaBadge}' }
];
for (const e of EDITS) {
  if (tpl.includes(e.done)) { console.log(`· 템플릿 ${e.name}: 이미 적용됨 — 건너뜀`); continue; }
  const f = tpl.includes(e.find) ? e.find : (tpl.includes(e.find.replace(/\n/g, '\r\n')) ? e.find.replace(/\n/g, '\r\n') : null);
  if (!f) { console.error(`✗ 템플릿 ${e.name}: 붙일 자리를 못 찾았습니다. 수동 확인 필요:\n    ${e.find.slice(0, 80)}`); process.exit(2); }
  const r = f.includes('\r\n') ? e.repl.replace(/\n/g, '\r\n') : e.repl;
  tpl = tpl.replace(f, r);
  console.log(`✓ 템플릿 ${e.name}`);
  changed++;
}
fs.writeFileSync(TPL, tpl, 'utf8');

// ── 3. 안내 ─────────────────────────────────────────────────────────────
console.log('');
if (!fs.existsSync(SRC_HTML)) {
  console.log('⚠ guides_src/physio_layer_guide.html 이 아직 없습니다. 그 파일을 넣어야 빌드됩니다.');
} else {
  const mb = (fs.statSync(SRC_HTML).size / 1048576).toFixed(1);
  console.log(`✓ guides_src/physio_layer_guide.html 확인 (${mb} MB)`);
}
console.log(changed ? `\n${changed}곳 반영했습니다. 다음:` : '\n바뀐 것이 없습니다(이미 전부 반영됨). 다음:');
console.log('  node scripts/verify_all_seo.js guides_src');
console.log('  node scripts/build.js');
console.log('  git add -A && git commit -m "약물 생리 기전 층 (베타) 추가" && git push');
