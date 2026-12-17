# 기본 데이터셋 변경 기록 (DATA_CHANGELOG)

원칙: 기본 데이터셋(약제·용량·급여기준·임상수치·근거출처·글로벌 ID)은 임의로 바꾸지 않는다.
바꿀 때는 ① 원문 재확인 ② 과장 명시 승인 ③ 이 파일에 기록, 세 가지를 모두 거친다.

## 2026-12-17 · 기능성위장 가이드 수산화마그네슘 ATC → WHO 색인 값 (fgid)

- 대상: `guides_src/fgid_guide.html` 약물 패치(fgid_drug_patch)의 `drug:magnesium_hydroxide` atc 칸.
- 이전: ["A06AD02","A02AA04"]. A06AD02는 WHO 기준 magnesium oxide 코드(같은 패치의 `drug:magnesium_oxide`와 겹침).
- 변경: ["A02AA04","G04BX01"]. WHO 색인의 magnesium hydroxide 코드 두 개.
- 근거: WHO ATC/DDD Index 2026 (atcddd.fhi.no) A06AD·A02AA 목록과 성분명 검색, 색인 최종 갱신 2026-01-20, 2026-12-17 확인.
- 승인: 박형도 과장 — "10종 모두 고치기"(2026-12-17, 레지스트리 ATC 10종 정정에 이 항목 포함).
- 함께 바뀐 것: 문서 리포 통합 약물 레지스트리 v3.5(ATC 10종 정정, 옛 코드는 atc_legacy).
- 그대로 둔 것: 수산화마그네슘의 계열(class:osmotic_laxative), 용량·문구 전부. 다른 가이드에는 바꾼 10종의 ATC 값이 적혀 있지 않음.
- 검증: 가이드 안에서 약별 atc나 계열 atc_prefix를 읽는 코드가 없음. 빌드 산출물 차이는 fgid 페이지와 검색 색인 해시뿐. 화면에 보이는 변화가 없어 홈 업데이트 기록에는 넣지 않음.

## 2026-12-17 · 위식도역류 가이드 위산 억제제 ATC 코드 → WHO 색인 값 (gerd)

- 대상: `guides_src/gerd_guide.html` 약물 정의(`D(...)`)의 atc 칸 4곳.
- 이전: ilaprazole "A02BC08", tegoprazan·fexuprazan·vonoprazan "A02BC"(4단계 앞자리만).
- 변경: ilaprazole "A02BC11", tegoprazan "A02BC09", fexuprazan "A02BC10", vonoprazan "A02BC08".
- 근거: WHO Collaborating Centre for Drug Statistics Methodology, ATC/DDD Index 2026 (atcddd.fhi.no) A02BC 목록, 색인 최종 갱신 2026-01-20, 2026-12-17 원문 확인.
  이전 값 A02BC08은 WHO 기준 vonoprazan 코드였음.
- 승인: 박형도 과장 — "P-CAB 3개도 채우기"(2026-12-17, ilaprazole 정정에 P-CAB 3개 코드 채움 포함).
- 함께 바뀐 것: 문서 리포 통합 약물 레지스트리 v3.4(ilaprazole A02BC11, vonoprazan A02BC08).
- 그대로 둔 것: 계열 정의의 atc_prefix, 약 이름·용량·급여·권고 문구 전부.
- 검증: 이 atc 칸은 화면에 표시되지 않고 진료 흐름 판정에도 쓰이지 않음(가이드 안에서 약별 atc를 읽는 코드 없음). 빌드 산출물 차이는 gerd 페이지와 검색 색인 해시뿐. 화면에 보이는 변화가 없어 홈 업데이트 기록에는 넣지 않음.

## 2026-12-17 · Rome V(2026) 진단 기준 반영 (fgid·gerd)

- 대상: `guides_src/fgid_guide.html` (도서관 IBS 카드 제목·기준·부제, IBS 플로우 n1 라벨, 만성변비 카드 첫 문장, 만성설사 카드에 기능성설사 문장 1개 추가, FGID_SOURCES에 Rome V 출처 2개 추가),
  `guides_src/gerd_guide.html` (gl:rome5-eso·ev:rome5-fh-rh 추가, 역류 과민성·기능성 가슴쓰림의 cause 문구와 guideline 목록에 Rome V 추가, 관계 2개 추가)
- 이전: IBS "최근 3개월간 주 1회 이상의 반복적 복통" (Rome IV). 만성변비 카드 "기능성 변비는…". 식도 기능성질환 출처 Rome IV만.
- 변경: IBS "최근 3개월간 평균 월 3일 이상 반복되는 복통 또는 복부 불편감", 깨어 있는 동안 매일 내내 계속되는 통증 제외, 보조 기준(월경과만 관련되지 않음), 유병률 변화와 국내 KSNM 2025가 Rome IV 기반임을 덧붙임. "기능성 변비" → "만성변비(Rome V에서 바꾼 이름)". 기능성설사: 변비 유발 약 없이는 굳은 변이 드묾. 식도: Rome V 출처 추가(Rome IV 출처는 그대로 둠).
- 근거: Corsetti M 외. Bowel Disorders. Gastroenterology 2026;170(6):1261-1282, doi:10.1053/j.gastro.2026.02.003 (유료라 초록만 확인).
  변경 내용은 Krause A, Chang L. Rome V Criteria for Adults: What's New and Why? UEG J 2026;14(8):e70307, doi:10.1002/ueg2.70307 (PMC 전문)으로 확인.
- 승인: 박형도 과장 — "요약 논문 기준 진행"(2026-12-17, 원문 PDF 대신 요약 논문을 근거로 선택), 병합으로 최종 승인.
- 그대로 둔 것: 만성변비 진단 기준 문구(주 3회 미만, 6개월 등)와 IBS 아형의 Bristol 판정 문구. 요약 논문에 Rome V 기준 문구가 없어 원문 확인 전까지 이전 값 유지.
  KSNM 2025 권고 문장의 "Rome IV 기반"(원문 기록)과 임상시험 대상 기준(Rome II·III)은 출처 기록이라 바꾸지 않음. 기능성 가슴쓰림 정의의 "생검 정상" 문구도 그대로 둠.
- 검증: 빌드 산출물 차이는 fgid·gerd 페이지, 홈 업데이트 기록, 검색 색인 해시뿐. 두 페이지 jsdom 로드 오류 0(변경 전과 같음). 진료 흐름 분기·약물 데이터는 바뀌지 않음(바뀐 것은 플로우 n1 표시 문구뿐).
- 추가(같은 날): `src/registry.json` fgid·gerd 항목의 `guideline` 근거 줄 표기 "Rome IV" → "Rome V". 승인: 박형도 과장 "두 줄 고쳐줘"(2026-12-17). GERD 검색 키워드의 "RomeIV"는 검색어라 그대로 둠.

## 2026-12-17 · 엠파글리플로진 비당뇨 CKD 급여기준 → 고시 제2026-159호

- 대상: `guides_src/ckd_guide.html` (REIMB `drug:empagliflozin`.nondm_ckd, 엔진 reimbDrug, 출처·noscript 문구),
  `guides_src/dm_guide__5_.html` (SGLT2I_NONDM.empagliflozin.ckd, 출처 주석, 개별고시 카드, 약제 카드 tip)
- 이전: eGFR 20–75 + (dipstick 1+ 또는 uACR≥200) + ACEi/ARB 최대내약 4주 (2025.8.1 시행)
- 변경: eGFR 20–90. eGFR 45–90이면 uACR≥200 mg/g 또는 uPCR≥300 mg/g, eGFR 20–44는 단백뇨 조건 없음 (2026.8.1 시행)
- 근거: 2026-11-01 심평원 원문 확인 기록(심부전 급여 재검증 로그, 박형도 님 Chrome에서 확인).
  보조: 의학신문 2026-07-23 보도, 대한고혈압학회 공지 목록(2026.07.30 게시).
- 승인: 박형도 과장 — "11월 1일 기록으로 진행하자"(2026-12-17, 출처 선택), 병합으로 최종 승인.
- 그대로 둔 것: "ACEi/ARB 최대내약 4주" 문구와 dipstick 처리. 11월 1일 기록에 언급이 없어 이전 값 유지.
  2026-11-01 이후 고시는 확인하지 못함.
- 검증: CKD 엔진 9,360개 입력 조합에서 recommend() 차이 0, 다파·피네레논·구형흡착탄·ESA 급여 판정 차이 0.
  바뀐 것은 엠파 판정뿐(eGFR 20–44 단백뇨 낮음 → 급여가능, 76–90 → 급여가능, 45–90 uPCR≥300 → 급여가능).
  빌드 산출물 차이는 dm·ckd 페이지와 검색 색인 해시뿐. SEO 점검 결과 변경 전후 동일(36/39, 기존 실패 3건 무관).
