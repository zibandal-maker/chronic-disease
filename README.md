# 진료지원 시스템 포털

한국 학회 진료지침 + 심평원 급여 기준 기반 외래 처방 보조 도구.
12개 진료지원 도구(만성질환 가이드 10 + 감염·항생제 + ICU 계산기)를 하나의 대시보드에서 진입. 각 가이드는 공통 헤더와 공용 디자인 시스템을 공유하는 방향으로 통일해 가며,
**기본 데이터셋(DATA)은 임의로 변경하지 않는다**(아래 대원칙).

---

## 구조

```
portal/
├── src/
│   ├── registry.json          ← 단일 진실 공급원 (질환·이모지·색·파일명·출처)
│   └── index.template.html    ← 대시보드 템플릿 (빌드 시 registry 주입)
├── guides_src/                ← 원본 가이드 HTML (수정·교체는 여기에)
│   ├── htn_prescribing_guide__7_.html
│   ├── dm_guide__5_.html
│   └── … (9개)
├── scripts/
│   └── build.js               ← 헤더 주입 + 대시보드 생성 (멱등)
├── public/                    ← 배포 산출물 (Vercel outputDirectory)
│   ├── index.html             ← 생성됨
│   └── guides/*.html          ← 헤더 주입된 가이드 (생성됨)
├── vercel.json
└── package.json
```

### 대원칙
**기본 데이터셋(DATA)을 임의로 변경하지 않는다.** DATA는 약물·용량·급여기준·임상 수치·근거 출처·전역 ID를 말한다.
바꿀 때는 ① 원문(지침·고시) 재확인 ② 과장 명시 승인 ③ changelog 기록을 모두 갖춘다.
화면·디자인·파일 구조·빌드는 자유롭게 고치되, 고친 뒤 DATA와 `recommend()` 결과가 이전과 같음을 검증한다.
(이전의 "단일 HTML"·"원본/정본 수정 금지" 원칙은 2026-12-16 이 대원칙으로 대체되었다.)

### 설계 원칙
- **데이터 불변**: 위 대원칙. 빌드는 `guides_src/`를 읽어 `public/guides/`에 가공본을 쓰며, 빌드 중 소스 파일을 덮어쓰지 않는다.
- **멱등 빌드**: 헤더 주입은 마커(`PORTAL_HEADER_V1`) 기반. 재빌드해도 중복 주입 안 됨.
- **단일 진실 공급원**: 가이드 추가·이모지·제목·색·출처는 `src/registry.json`만 고친다.
- **충돌 회피**: 주입 헤더는 `position:fixed` + `body{padding-top}`. 각 가이드의 기존 sticky 탭바를
  밀어내지 않고 그 아래에 자연스럽게 쌓는다. (9개 서로 다른 헤더 구조에서 검증 완료)

---

## 로컬 빌드 / 미리보기

```bash
npm run build      # public/ 생성
npm run dev        # 빌드 후 http://localhost:3000 서빙
```

빌드 결과: `9개 성공` 메시지 + `public/index.html` + `public/guides/*.html`.

---

## Vercel 배포 (GitHub 연동)

### 최초 1회 세팅
1. 이 폴더를 GitHub 리포지토리로 push.
2. [vercel.com](https://vercel.com) → **Add New… → Project** → 해당 리포 Import.
3. Framework Preset: **Other** (자동 감지됨). 빌드 설정은 `vercel.json`이 처리:
   - Build Command: `node scripts/build.js`
   - Output Directory: `public`
4. **Deploy**. 끝. 도메인(`*.vercel.app`)이 발급된다.

### 이후 업데이트 (가이드 수정·교체)
가이드를 고칠 때는 **`guides_src/`의 해당 파일만 교체**하면 된다:

```bash
# 예: 당뇨 가이드 새 버전으로 교체
cp ~/Downloads/dm_guide_new.html guides_src/dm_guide__5_.html
git add . && git commit -m "update dm guide" && git push
```

push 즉시 Vercel이 자동 재빌드·재배포(약 30초). **나머지 8개 가이드·대시보드는 무영향.**

> 파일명을 바꾸고 싶으면 `guides_src/`에 새 파일을 두고 `src/registry.json`의 해당 `src` 값만 수정.

### GitHub 웹에서만 교체하는 경우 (노드 빌드 없이)
빌드 산출물(`public/`)도 리포에 커밋되어 있으므로, 급하면 GitHub 웹 UI에서
`public/guides/<파일>.html`을 직접 교체해도 배포된다. 단 이 경우 공통 헤더가 빠지므로,
정식 워크플로는 `guides_src/` 교체 + push(자동 빌드)를 권장.

---

## 작성자·업데이트일 표시 (가이드 하단)

빌드가 각 가이드 본문 끝에 "작성 · 내용 업데이트 · (최종 검토) · 근거" 한 줄을 넣고, 같은 값을 JSON-LD(author·dateModified·lastReviewed)에 맞춘다.
- 작성자: `src/registry.json`의 `meta.author` 하나만 고치면 전 가이드에 반영.
- 내용 업데이트일: `guides[].contentUpdated` (YYYY-MM-DD). **가이드 내용을 고쳐 올릴 때 이 날짜도 같이 바꾼다.** sitemap lastmod에도 쓰인다.
- 최종 검토일(선택): `guides[].reviewed`. 실제로 다시 검토를 마친 날만 적는다. 있으면 화면에 "최종 검토"로, JSON-LD에 lastReviewed로 나간다.
- h1: 빌드가 페이지마다 h1이 하나가 되게 정리한다(여러 개면 첫 번째만 남기고 모양은 유지한 h2로, 없으면 상단 헤더 제목을 h1로).

---

## 새 가이드 추가

1. HTML을 `guides_src/`에 넣는다.
2. `src/registry.json`의 `guides[]`에 항목 추가:
   ```json
   {
     "id": "gout",
     "title": "통풍",
     "emoji": "🦶",
     "src": "gout_guide.html",
     "out": "gout.html",
     "guideline": "대한류마티스학회 통풍 진료지침 · 심평원 급여",
     "group": "A",
     "accent": "#7a4fb0",
     "tag": "류마티스"
   }
   ```
3. `git push`. 대시보드에 자동 노출된다.

| 필드 | 의미 |
|---|---|
| `id` | 안정적 식별자 (URL·디버그용, 변경 금지 권장) |
| `emoji` | 카드·헤더 이모지 |
| `src` | `guides_src/` 내 원본 파일명 |
| `out` | `public/guides/` 출력 파일명 (URL이 됨) |
| `accent` | 카드 좌측 띠·헤더 액센트 색 |
| `tag` | 분류 필터 그룹 (자동으로 필터 버튼 생성) |

---

## 디자인 통일 베타 (/beta)

본판은 그대로 두고, 같은 가이드를 `/beta/guides/<slug>`에 디자인 통일 시험판으로 만든다. 대시보드의 **🧪 디자인 통일 베타** 칩에서 들어간다.

- `shared/canonical-view.css`: 정본 v1.0 공통 부품(드라이브 ui_통일 원본과 같은 값).
- `shared/unify-shell.css`: 모든 베타 가이드에 얹는 공통 셸(글꼴·바탕·정본 토큰). 화면만 바꾼다.
- `guides_beta/<원본파일명>`: 가이드별 통일 작업본. 있으면 그 가이드 베타판은 작업본으로 만든다.
- `src/beta.json`: 베타 켜기/끄기, 가이드별 표시.
- 각 베타 페이지 위쪽: **통일 켬/끔**(본판 모습과 비교), **💬 의견**(기존 피드백 창구로 "[베타 디자인 피드백]" 제목), **본판** 링크.
- 검색 노출 안 함: noindex 메타 + X-Robots-Tag 헤더, canonical은 본판 주소, sitemap 제외.
- 검증: 빌드가 베타 페이지의 `<script>`를 본판과 바이트 단위로 비교한다(기본 데이터셋·엔진 무변경). 작업본이 다르면 그 가이드는 공통 셸판으로 대체하고 경고한다. `npm run verify:beta`로 따로 확인(스크립트 동일·noindex·canonical·오류 수·켬/끔 동작).
- 본판 합치기: 과장 승인 뒤 작업본을 `guides_src`로 옮기고 changelog에 기록.

## 통일 정책

모든 가이드의 디자인과 구성을 **공용 디자인 시스템(색 토큰·부품·공용 골격)으로 통일**한다.
기준은 당뇨(DM) 기반 정본 디자인 v1.0이다. 가이드 안에는 색·글꼴 값을 직접 적지 않고 공용 토큰만 쓴다.
천식의 흡입제 관행색(핑크/퍼플), 고혈압의 가이드라인 비교색(KSH/ESC/AHA)처럼 색 자체가 임상적 의미를 담는 경우는
이름 붙은 토큰(예: `--inhaler-ics`)으로 옮겨 보존한다. 이전은 단계별 PR로 진행하며, 각 단계는 DATA 불변과
`recommend()` 결과 불변 검증을 통과해야 배포한다.
