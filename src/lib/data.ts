// 데이터 접근 계층. 1단계에서는 예시 데이터를 돌려준다.
// 백엔드(Supabase/Neon) 확정 후 이 함수만 DB 조회로 바꾸면 화면과 매칭 로직은 그대로 쓸 수 있다.
import { sampleDataset } from "./sample-data";
import type { Dataset } from "./types";

export function getDataset(): Dataset {
  return sampleDataset;
}
