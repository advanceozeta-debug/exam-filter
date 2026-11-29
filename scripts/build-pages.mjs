// GitHub Pages용 정적 사이트를 docs/ 에 만든다. docs/locked(비밀번호로 잠긴 묶음)는 그대로 둔다.
import { execSync } from "node:child_process";
import fs from "node:fs";

const keep = fs.existsSync("docs/locked") ? fs.mkdtempSync("/tmp/locked-") : null;
if (keep) fs.cpSync("docs/locked", keep, { recursive: true });
execSync("sh scripts/copy-assets.sh", { stdio: "inherit" });
execSync("npx next build", { stdio: "inherit", env: { ...process.env, PAGES: "1" } });
fs.rmSync("docs", { recursive: true, force: true });
fs.cpSync("out", "docs", { recursive: true });
fs.writeFileSync("docs/.nojekyll", "");
if (keep) {
  fs.cpSync(keep, "docs/locked", { recursive: true });
  fs.rmSync(keep, { recursive: true, force: true });
}
