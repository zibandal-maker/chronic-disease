#!/usr/bin/env node
/**
 * beta_verify.js — 디자인 통일 베타 검증 (npm run build 뒤에 실행)
 *  1) 베타 페이지의 <script>가 본판과 바이트 단위로 같다(베타 표식 스크립트 제외) → 기본 데이터셋·엔진 무변경
 *  2) noindex 메타가 있고 canonical은 본판 주소를 가리킨다
 *  3) jsdom에서 열었을 때 베타 페이지의 스크립트 오류가 본판보다 많지 않다
 *  4) 통일 켬/끔 단추가 공통 셸 CSS를 실제로 끄고 켠다
 * 사용: node tests/beta_verify.js
 */
const fs = require('fs'), path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const { sameScripts } = require('../scripts/beta');
const ROOT = path.resolve(__dirname, '..');
const MAIN = path.join(ROOT, 'public', 'guides'), BETA = path.join(ROOT, 'public', 'beta', 'guides');
const IGN = /scrollTo|not implemented|Could not parse CSS|Could not load link|fetch is not defined/i;

function load(file) {
  return new Promise(res => {
    const vc = new VirtualConsole(); const errs = [];
    vc.on('jsdomError', e => { const m = String(e.message || e); if (!IGN.test(m)) errs.push(m); });
    const dom = new JSDOM(fs.readFileSync(file, 'utf8'), { runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc, url: 'https://cdguide.kr/' });
    setTimeout(() => res({ dom, errs }), 250);
  });
}

(async () => {
  const files = fs.readdirSync(BETA).filter(f => f.endsWith('.html'));
  let fail = 0;
  for (const f of files) {
    const m = fs.readFileSync(path.join(MAIN, f), 'utf8'), b = fs.readFileSync(path.join(BETA, f), 'utf8');
    const probs = [];
    const s = sameScripts(b, m); if (!s.ok) probs.push('스크립트 ' + s.why);
    if (!/<meta name="robots" content="noindex,nofollow">/.test(b)) probs.push('noindex 없음');
    const cm = (m.match(/<link rel="canonical" href="([^"]+)"/) || [])[1], cb = (b.match(/<link rel="canonical" href="([^"]+)"/) || [])[1];
    if (cm !== cb) probs.push(`canonical 다름 ${cb}`);
    const [lm, lb] = await Promise.all([load(path.join(MAIN, f)), load(path.join(BETA, f))]);
    if (lb.errs.length > lm.errs.length) probs.push(`스크립트 오류 증가 ${lm.errs.length}→${lb.errs.length}: ${lb.errs[0].slice(0, 120)}`);
    const d = lb.dom.window.document, css = d.getElementById('beta-unify-css'), t = d.getElementById('beta-toggle');
    if (!css || !t) probs.push('통일 단추/CSS 없음');
    else { t.click(); const off = css.disabled; t.click(); if (!(off && !css.disabled)) probs.push('통일 켬/끔 동작 안 함'); }
    if (!d.getElementById('beta-fb')) probs.push('의견 창 없음');
    lm.dom.window.close(); lb.dom.window.close();
    console.log((probs.length ? '✗ ' : '✓ ') + f.padEnd(22) + (probs.length ? probs.join(' / ') : `스크립트 ${s.n}개 동일`));
    if (probs.length) fail++;
  }
  console.log(fail ? `BETA FAIL ${fail}` : `BETA ALL PASS (${files.length}개)`);
  process.exit(fail ? 1 : 0);
})();
