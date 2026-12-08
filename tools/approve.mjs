// 利用者が確かめた文言・価格を、承認の控えとして残す（Windows / Mac 共通）
// 使い方（graphics_template フォルダで）：node tools/approve.mjs <作品フォルダ名>
//   design.json の画面に出る文言（product・store と、文字を出す要素ごとの bind・text・items・joiner）を <作品>/approved.json に写す
//   注文書の承認後（compose で組み立てた直後）と、文言・価格を直して利用者が確かめた後にだけ使う
//   build・export は approved.json と design.json を比べ、違いがあればエラーにする（確かめていない文言のまま書き出さない）
import { writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { ROOT, loadDesign, approvedDiff, wording, APPROVED } from "./lib.mjs";

const name = process.argv[2];
const { dir, design } = loadDesign(name, { layers: false });
if (!Array.isArray(design.layers)) console.log("注意：まだ組み立てていない（layers がない）ので、商品情報だけを控えました。compose の後にもう一度実行してください");
const diff = approvedDiff(dir, design);
writeFileSync(join(dir, APPROVED), JSON.stringify({ approvedAt: new Date().toLocaleString("sv-SE"), ...wording(design) }, null, 2) + "\n");
console.log(`承認した文言の控えを残しました：${relative(ROOT, join(dir, APPROVED))}`);
if (diff?.length) console.log("前の控えから変わった所：\n" + diff.map((d) => "  " + d).join("\n"));
