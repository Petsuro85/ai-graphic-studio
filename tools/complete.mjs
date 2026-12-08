// 書き出しまで終えた作品を complete/ へ移す（Windows / Mac 共通）
// 使い方（graphics_template フォルダで）：node tools/complete.mjs <作品フォルダ名>
//   作品を complete/<作品名>/ に移し、確認画面（index.html）の書体・部品へのパスを作り直し、作品一覧（works_index）を作り直す
//   移した後の修正は complete/ の中で行い、道具には complete/<作品名> で渡す
import { existsSync, mkdirSync, renameSync, readdirSync } from "node:fs";
import { join, basename } from "node:path";
import { execFileSync } from "node:child_process";
import { refreshIndex } from "./works_index.mjs";
import { ROOT, fail } from "./lib.mjs";

const name = process.argv[2];
if (!name) fail("使い方：node tools/complete.mjs <作品フォルダ名>");
const from = join(ROOT, name), to = join(ROOT, "complete", name);
if (!existsSync(join(from, "design.json"))) fail(`${name}/design.json がありません`);
if (!existsSync(join(from, "export")) || !readdirSync(join(from, "export")).length) fail(`${name} はまだ書き出していません（export/ が空）`);
// SVG は書き出しの最後に作る。ないときは書き出しが途中で止まっている
if (!existsSync(join(from, "export", `${basename(from)}.svg`))) fail(`${name} の書き出しが途中で止まっているようです（export/${basename(from)}.svg がありません）。node tools/export.mjs ${name} で書き出し直してください`);
if (existsSync(to)) fail(`complete/${name} はもうあります`);
mkdirSync(join(ROOT, "complete"), { recursive: true });
renameSync(from, to);
// 置き場所が1段深くなるので、確認画面（index.html）を作り直す
try { execFileSync(process.execPath, [join(ROOT, "tools", "build.mjs"), join("complete", name)], { cwd: ROOT, stdio: "ignore" }); }
catch { console.log(`注意：移しましたが、確認画面の作り直しで問題が出ました。node tools/build.mjs complete/${name} で確かめてください`); }
console.log(`complete/${name}/ に移しました`);
await refreshIndex();
