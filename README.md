# Exam Filter

실제 과거 학교 기출문제 중 **2022 개정 교육과정과 내 시험 범위에 해당하는 문항만** 골라 맞춤형 문제집을 만드는 반응형 웹사이트입니다.
AI는 시험지 분석·분류·연결 관계 파악에만 사용하며, **새로운 문제를 생성하지 않습니다.**

## 현재 단계: 1단계 (기본 UI 및 데이터 구조)

| 기획서 항목 | 상태 |
|---|---|
| 메인 화면 (13-1), 과목 선택 (13-2) | ✅ |
| 기출문제 등록 화면 (13-3) — 형식·용량 검증, SHA-256 중복 확인, 이용 권한 확인 | ✅ (파일 저장·AI 분석은 2단계) |
| 시험 범위 설정 (5장, 13-4) — 기본/추가/제외 범위, 충돌 경고, 검색 조건 | ✅ (자료 업로드 분석은 2~4단계) |
| 매칭 알고리즘 (10장) — 범위 내/일부 포함/범위 외/확인 필요 + 판단 근거 | ✅ 예시 데이터로 동작 |
| 검색 결과 화면 (13-5), 문항 부족 안내 (12장) | ✅ 예시 데이터 |
| 문제집 구성 (11-3, 11-4) — 공통 지문 1회 출력, 개별 보기, 선행 문항 자동 포함, 원본 지시문 보존 안내 | ✅ 미리보기 (PDF는 5단계) |
| DB 스키마 (15장) — 22개 테이블 | ✅ `db/schema.sql` |

**예시 데이터**(`src/lib/sample-data.ts`)는 가상 학교·가상 작품·가상 문항이며 실제 기출문제가 아닙니다. 화면에도 항상 예시로 표시됩니다. 2015→2022 대응표 역시 공식 자료로 검증한 것이 아니며, 3단계에서 국가교육과정정보센터(NCIC) 원문을 바탕으로 구축합니다.

## 웹사이트 (GitHub Pages)

https://advanceozeta-debug.github.io/exam-filter/

`docs/` 폴더가 배포본입니다. 코드를 바꾼 뒤 `npm run build:pages` 로 다시 만들어 함께 커밋합니다.

## 실행

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # 매칭·문제집 구성 로직 테스트 (17개)
npm run test:db    # db/schema.sql 을 PostgreSQL(PGlite)에서 생성해 보는 검사
npm run build
```

## 구조

```
db/schema.sql            PostgreSQL 스키마 (Supabase·Neon·로컬 Postgres 공용)
src/lib/types.ts         도메인 타입 (스키마와 1:1)
src/lib/matching.ts      시험 범위 매칭 알고리즘 (10장)
src/lib/workbook.ts      문제집 구성 (공통 지문 중복 방지, 의존 문항, 검증)
src/lib/data.ts          데이터 접근 계층 — 백엔드 확정 후 여기만 DB 조회로 교체
src/lib/store.tsx        1단계 상태 저장 (브라우저 localStorage)
src/app/                 화면: / · /papers/new · /range · /search · /workbook
```

## 다음 단계 전에 정해야 할 것

- **백엔드**: Supabase 또는 Neon(+파일 저장소) — 로그인, 시험지 원본 파일 저장, DB
- **이미지 분석 AI API**: 2단계 시험지 구조 분석에 사용 (키는 서버에서만 관리)
- 교육과정 원문·교과서 목차 데이터 확보 방법 (3단계)
