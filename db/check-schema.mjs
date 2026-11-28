// db/schema.sql 이 실제 PostgreSQL(PGlite)에서 오류 없이 생성되는지 확인한다.
// 실행: npm run test:db
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const db = new PGlite();
await db.exec(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
const { rows } = await db.query("select table_name from information_schema.tables where table_schema='public' order by 1");
console.log(`OK — ${rows.length} tables:`, rows.map((r) => r.table_name).join(", "));
await db.close();
