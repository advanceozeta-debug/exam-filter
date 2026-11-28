-- Exam Filter — PostgreSQL 스키마 (1단계)
-- 기획서 15장 데이터베이스 설계를 그대로 옮긴 것이다.
-- 표준 PostgreSQL만 사용하므로 Supabase, Neon, 로컬 Postgres 어디에서나 실행할 수 있다.
-- 로그인(Users.계정 정보)은 백엔드가 정해지면 해당 인증 시스템의 사용자 ID와 연결한다.

-- gen_random_uuid()는 PostgreSQL 13+ 기본 내장 함수다.

-- ---------- 열거형 ----------
create type school_level as enum ('middle', 'high');
create type subject as enum ('korean', 'english', 'math', 'social', 'science');
create type curriculum_version as enum ('2015', '2022');
create type exam_type as enum ('midterm_1', 'final_1', 'midterm_2', 'final_2', 'other');
create type analysis_status as enum ('pending', 'analyzing', 'analyzed', 'review_required', 'verified', 'failed');
create type review_status as enum ('unreviewed', 'confirmed', 'needs_review', 'corrected');
create type usage_permission as enum ('private_owner', 'school_provided', 'public_allowed', 'licensed');
-- 3-3 교육과정 호환성
create type compatibility as enum ('compatible', 'partial', 'incompatible', 'review_required');
-- 10-2 최종 문항 분류
create type match_status as enum ('in_range', 'partial', 'out_of_range', 'review_required');
create type question_format as enum ('multiple_choice', 'written');
create type difficulty as enum ('low', 'mid', 'high');
create type difficulty_source as enum ('ai_estimated', 'measured');
create type concept_role as enum ('core', 'prerequisite');
create type reference_target as enum ('passage', 'material');
create type region_target as enum ('question', 'passage', 'material', 'instruction');

-- ---------- 사용자 / 학교 ----------
create table schools (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  school_level school_level not null,
  region text,
  unique (name, school_level, region)
);

create table users (
  id uuid primary key default gen_random_uuid(),
  school_id uuid references schools(id),
  grade smallint check (grade between 1 and 3),
  auth_user_id text unique,          -- 인증 시스템(Supabase Auth 등)의 사용자 ID
  created_at timestamptz not null default now()
);

-- ---------- 교육과정 ----------
create table curriculum_standards (
  id uuid primary key default gen_random_uuid(),
  curriculum curriculum_version not null,
  school_level school_level not null,
  grade_band text not null,          -- 예: '1-3', '1'
  subject subject not null,
  sub_subject text,                  -- 세부 교과목 (예: 공통수학1)
  official_code text not null,       -- 공식 성취기준 코드 (예: [9수01-01])
  content text not null,
  official_source text not null,     -- 공식 출처 (NCIC 원문 URL 등)
  revision_label text,               -- 이후 일부 개정 반영용 버전 관리
  unique (curriculum, official_code, revision_label)
);

create table concepts (
  id uuid primary key default gen_random_uuid(),
  curriculum curriculum_version not null,
  subject subject not null,
  unit text not null,                -- 단원
  sub_unit text,
  name text not null,                -- 세부 개념
  school_level school_level not null,
  grade smallint,
  level_note text,                   -- 학습 수준
  keywords text[] not null default '{}'  -- 문항 텍스트에서 개념 후보를 찾을 때 쓰는 단어
);

create table works (
  id uuid primary key default gen_random_uuid(),
  subject subject,
  kind text,                         -- literature / textbook / external
  title text not null,
  author text,
  aliases text[] not null default '{}'
);

create table concept_standards (
  concept_id uuid not null references concepts(id) on delete cascade,
  standard_id uuid not null references curriculum_standards(id) on delete cascade,
  primary key (concept_id, standard_id)
);

create table curriculum_mappings (
  id uuid primary key default gen_random_uuid(),
  old_concept_id uuid not null references concepts(id),   -- 2015 개념
  new_concept_id uuid references concepts(id),            -- 2022 개념 (삭제된 개념이면 null)
  compatibility compatibility not null,
  level_difference text,
  rationale text not null,
  review_status review_status not null default 'unreviewed'
);

create table textbooks (
  id uuid primary key default gen_random_uuid(),
  curriculum curriculum_version not null,
  subject subject not null,
  sub_subject text,
  school_level school_level not null,
  grade smallint not null,
  publisher text not null,
  lead_author text not null,
  edition text,
  units jsonb not null default '[]',     -- 단원 정보
  pages jsonb not null default '[]'      -- 페이지 ↔ 단원/개념 대응
);

-- ---------- 시험지 ----------
create table exam_papers (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid references users(id),
  school_id uuid references schools(id),          -- 확인되지 않으면 null (임의 생성 금지)
  year smallint,
  grade smallint,
  semester smallint check (semester in (1, 2)),
  exam_type exam_type,
  subject subject not null,
  sub_subject text,
  curriculum curriculum_version,
  original_file_path text not null,               -- 원본은 수정하지 않고 보존
  answer_file_path text,
  source text,
  file_hash text not null,                        -- 6-4 중복 분석 방지
  permission usage_permission not null default 'private_owner',
  analysis_status analysis_status not null default 'pending',
  created_at timestamptz not null default now()
);
create index exam_papers_hash_idx on exam_papers(file_hash);

create table questions (
  id uuid primary key default gen_random_uuid(),
  exam_paper_id uuid not null references exam_papers(id) on delete cascade,
  original_number text not null,                  -- '12', '서술형 3', '서술형 3-(1)'
  sort_number int,                                -- 정렬용 (서술형 n → 100+n)
  parent_question_id uuid references questions(id),  -- 서술형 하위 문항
  question_type text,
  format question_format,
  analysis_text text,                             -- 검색·분석용 (출력에는 원본 영역 사용)
  difficulty difficulty,
  difficulty_source difficulty_source,
  original_answer text,                           -- 정답표가 있을 때만
  points numeric,
  analysis_status analysis_status not null default 'pending',
  unique (exam_paper_id, original_number)
);

create table passages (
  id uuid primary key default gen_random_uuid(),
  exam_paper_id uuid not null references exam_papers(id) on delete cascade,
  passage_type text not null,         -- literature / nonfiction / textbook / external ...
  label text,                         -- (가), (나)
  work_id uuid references works(id),
  work_title text,
  author text,
  analysis_text text,
  is_common boolean not null default false,
  instruction_text text,              -- 원본 지시문 그대로, 예: [1~3] 다음 글을 읽고...
  instruction_range int4range,        -- 지시문이 적용되는 원본 번호 범위
  instruction_region jsonb            -- 지시문 줄 위치
);

create table materials (
  id uuid primary key default gen_random_uuid(),
  exam_paper_id uuid not null references exam_papers(id) on delete cascade,
  material_type text not null,        -- 보기, 표, 그래프, 그림, 지도, 실험 자료, 수식, 공통 조건
  analysis_text text,
  is_common boolean not null default false,
  embedded_in_question_id uuid        -- 문항 영역 안에 포함된 보기 (따로 출력하지 않음)
);

-- 페이지 이미지와 인식된 텍스트 줄 (원본 파일은 그대로 보존)
create table paper_pages (
  exam_paper_id uuid not null references exam_papers(id) on delete cascade,
  page_number int not null,
  width int not null,
  height int not null,
  image_path text not null,
  text_source text not null,          -- pdf-text / ocr
  lines jsonb not null default '[]',  -- [{text,x,y,w,h,conf}]
  privacy_regions jsonb not null default '[]',  -- 이름·학번 등 가릴 영역
  mean_confidence real,
  primary key (exam_paper_id, page_number)
);

create table question_references (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references questions(id) on delete cascade,
  target_type reference_target not null,
  target_id uuid not null,
  is_required boolean not null default true,
  rationale text,
  review_status review_status not null default 'unreviewed',
  unique (question_id, target_type, target_id)
);

create table question_dependencies (
  question_id uuid not null references questions(id) on delete cascade,
  prerequisite_question_id uuid not null references questions(id) on delete cascade,
  description text,
  primary key (question_id, prerequisite_question_id),
  check (question_id <> prerequisite_question_id)
);

create table source_regions (
  id uuid primary key default gen_random_uuid(),
  target_type region_target not null,
  target_id uuid not null,
  page_number int not null,
  x real not null check (x between 0 and 1),   -- 페이지 크기 기준 정규화 좌표
  y real not null check (y between 0 and 1),
  width real not null check (width > 0 and width <= 1),
  height real not null check (height > 0 and height <= 1),
  region_order int not null default 0,         -- 여러 페이지에 걸친 대상의 순서
  image_path text
);
create index source_regions_target_idx on source_regions(target_type, target_id);

create table question_concepts (
  question_id uuid not null references questions(id) on delete cascade,
  concept_id uuid not null references concepts(id),
  role concept_role not null,
  rationale text,
  primary key (question_id, concept_id)
);

-- ---------- 시험 범위 ----------
create table exam_ranges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  subject subject not null,
  exam_date date,
  curriculum curriculum_version not null default '2022',
  textbook_id uuid references textbooks(id),
  base_range jsonb not null default '{}',
  additional_range jsonb not null default '{}',
  excluded_range jsonb not null default '{}',
  search_options jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table exam_range_materials (
  id uuid primary key default gen_random_uuid(),
  exam_range_id uuid not null references exam_ranges(id) on delete cascade,
  file_path text not null,
  material_type text not null,
  analysis_result jsonb,               -- 사용자 확인 전에는 검색 기준으로 쓰지 않음
  user_confirmed boolean not null default false
);

create table question_match_results (
  question_id uuid not null references questions(id) on delete cascade,
  exam_range_id uuid not null references exam_ranges(id) on delete cascade,
  match_status match_status not null,
  compatibility compatibility not null,
  rationale jsonb not null,
  review_status review_status not null default 'unreviewed',
  primary key (question_id, exam_range_id)
);

-- ---------- 문제집 / 학습 ----------
create table workbooks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  title text not null,
  exam_range_id uuid references exam_ranges(id),
  created_at timestamptz not null default now()
);

create table workbook_questions (
  workbook_id uuid not null references workbooks(id) on delete cascade,
  question_id uuid not null references questions(id),
  position int not null,
  primary key (workbook_id, question_id)
);

create table wrong_answers (
  user_id uuid not null references users(id) on delete cascade,
  question_id uuid not null references questions(id),
  reason text,
  solution_log text,
  review_state text not null default 'todo',
  primary key (user_id, question_id)
);

create table mock_exams (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  time_limit_minutes int,
  question_count int,
  difficulty_settings jsonb,
  workbook_id uuid references workbooks(id)
);
