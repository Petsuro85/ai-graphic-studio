// 生成スクリプト（作品/source/generate.mjs）が使う共通部品。tools/generate.mjs が作品ごとに作って gen として渡す
// 生成スクリプトは Paper.js・Rough.js を直接読み込まず、ここを通して使う（版・乱数の種・丸め・使えるタグをそろえるため）
import { readFileSync, existsSync } from "node:fs";
import { resolve, join, relative, sep, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { readPng } from "./png.mjs";
import { makeField, makePhoto } from "./gen_field.mjs";
import { makeScreen } from "./gen_screen.mjs";
import { makeFigure, makeMotif } from "./gen_figure.mjs";
import { makeRiso } from "./recipes/riso.mjs";
import { makeKit, makePreset, clipToArea } from "./recipes/common.mjs";
import { makeLigne } from "./recipes/ligne.mjs";
import { makeWoodcut } from "./recipes/woodcut.mjs";
import { makePop } from "./recipes/pop.mjs";
import { makeDuotone } from "./recipes/duotone.mjs";
import { makeMemphis } from "./recipes/memphis.mjs";
import { makeHalftone } from "./recipes/halftone.mjs";
import { makePsychedelic } from "./recipes/psychedelic.mjs";
import { makeNouveau } from "./recipes/nouveau.mjs";
import { makeSynthwave } from "./recipes/synthwave.mjs";
import { makeCyberpunk } from "./recipes/cyberpunk.mjs";
import { makePixel } from "./recipes/pixel.mjs";
import { makeGlass } from "./recipes/glass.mjs";
import { makeArtdeco } from "./recipes/artdeco.mjs";
import { makeStreamline } from "./recipes/streamline.mjs";
import { makeMemphisDesign } from "./recipes/memphis_design.mjs";
import { makeConstructivism } from "./recipes/constructivism.mjs";
import { makeAfrofuturism } from "./recipes/afrofuturism.mjs";
import { makeCollage } from "./recipes/collage.mjs";
import { makePunk } from "./recipes/punk.mjs";
import { makeGrunge } from "./recipes/grunge.mjs";
import { makeWabisabi } from "./recipes/wabisabi.mjs";
import { makeChicano } from "./recipes/chicano.mjs";
import { makeGlitch } from "./recipes/glitch.mjs";
import { makeClay } from "./recipes/clay.mjs";
import { makeChrome } from "./recipes/chrome.mjs";
import { makeBaroque } from "./recipes/baroque.mjs";
import { makeExpressionism } from "./recipes/expressionism.mjs";
import { makeEthereal } from "./recipes/ethereal.mjs";
import { makeIsometric } from "./recipes/isometric.mjs";
import { makeFinish } from "./gen_finish.mjs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

// 使っている道具の版。作品の custom 要素の gen.lib に記録する（版が変わると、同じ種でも形が変わることがある）
// 入っていないとき（npm install 前）は null。読み込むだけで止まらないようにする（lib.mjs からも読むため）
// package.json を外に見せていない道具（exports で閉じている）もあるので、node_modules の中を直接探す
const versionOf = (n) => { for (const p of require.resolve.paths(n) || []) { const f = join(p, n, "package.json"); if (existsSync(f)) return JSON.parse(readFileSync(f, "utf8")).version; } return null; };
export const LIB = Object.fromEntries(["paper", "roughjs", "perfect-freehand", "culori", "simplex-noise", "d3-delaunay"].map((n) => { try { return [n, versionOf(n)]; } catch { return [n, null]; } }));

// custom に書いてよいタグ。components/engine.js の ALLOWED から、文字（text・tspan）を除いたもの（custom の中の文字は検査がエラーにする）
// engine.js の一覧と食い違わないことは tools/test.mjs が確かめる
export const ALLOWED = new Set(["g", "path", "rect", "circle", "ellipse", "polygon", "polyline", "line", "image", "use", "defs", "title",
  "linearGradient", "radialGradient", "stop", "clipPath", "mask", "pattern",
  "filter", "feGaussianBlur", "feOffset", "feFlood", "feComposite", "feMerge", "feMergeNode", "feColorMatrix", "feTurbulence", "feDisplacementMap", "feBlend", "feDropShadow", "feMorphology"]);

// 文字から決まる 32bit の数（FNV-1a）。要素の id から乱数の種を作るのに使う
export const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

// ─── 生成した中身の置き場所（design.json の外） ───
// 生成スクリプトが作った custom の中身（SVG）と画像（PNG）は、作品の assets/gen/ に置く。design.json には参照（svgFile・src）だけを残す
// SVG は、その層だけをダブルクリックで見られるように、紙面の大きさの <svg> で包んで書く（読むときに外す）
export const GEN_DIR = "assets/gen";
export const genName = (id) => `gen_${hash(id).toString(36)}`;
export const wrapSvg = (inner, W, H) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">\n${inner}\n</svg>\n`;
export const unwrapSvg = (text) => { const t = String(text).trim(), m = t.match(/^<svg\b[^>]*>([\s\S]*)<\/svg>$/); return m ? m[1].replace(/^\n|\n$/g, "") : t; };
// 作り方の印：スクリプトの中身・種・条件・道具の版・読み込んだファイルの中身から決まる。前に作ったときの印と違えば「作り直していない」と分かる
// inputs（読み込んだファイル → 中身の印）は、ファイルを読んだ要素にだけ入る。入っていない古い記録の印は今までと同じ値になる
export const genSignature = (scriptText, { seed, params, lib, inputs } = {}) => hash(JSON.stringify({ s: hash(scriptText), seed: seed ?? null, params: params ?? null, lib: lib ?? null, ...(inputs && Object.keys(inputs).length ? { inputs } : {}) })).toString(36);

// ─── 生成スクリプトが読み込んだファイル（写真・マスク・ひな形の JSON） ───
// 中身の印（sha1 の先頭 16 桁）を gen.inputs に記録し、差し替えたら「作り直していない」と分かるようにする
// 名前は、作品の中のファイルなら作品から見た場所（assets/a.png）、テンプレートのファイルなら template: を付けた場所（template:styles/sketch.json）
const TEMPLATE_ROOT = fileURLToPath(new URL("..", import.meta.url));
export const fileDigest = (file) => createHash("sha1").update(readFileSync(file)).digest("hex").slice(0, 16);
const inside = (root, file) => { const r = relative(root, file); return r && !r.startsWith("..") && !isAbsolute(r) ? r.split(sep).join("/") : null; };
export const inputKey = (dir, file) => { const f = file instanceof URL ? fileURLToPath(file) : resolve(file), w = inside(dir, f); if (w) return w; const t = inside(TEMPLATE_ROOT, f); return t ? `template:${t}` : f; };
export const inputPath = (dir, key) => (key.startsWith("template:") ? join(TEMPLATE_ROOT, key.slice(9)) : resolve(dir, key));
export const inputsOf = (dir, files) => Object.fromEntries([...new Set([...files].map((f) => inputKey(dir, f)))].sort().map((k) => [k, fileDigest(inputPath(dir, k))]));

// ─── 生成スクリプトが読んだ design の設定 ───
// 読んだ場所を「/colors/background」の形（JSON Pointer。~ は ~0、/ は ~1）で知らせる。キーの一覧を読んだら「/colors/*」
// 値は readPointer で取る（記録は generate が書き込みを終えた後の design から取るので、generate が足す src・images の gen_〜 で古くならない）
// 生成の記録（gen）・生成した中身（svg・svgFile）と、組み立てのたびに足す取引先の基準（rules）は数えない（作り直すたびに変わるため）
const SKIP_KEYS = new Set(["gen", "svg", "svgFile"]);
// JSON.stringify・await・文字への変換が内部で問い合わせる名前（設定ではない）
const PROBES = new Set(["toJSON", "then", "constructor", "valueOf", "toString"]);
const ptr = (path, k) => `${path}/${k.replace(/~/g, "~0").replace(/\//g, "~1")}`;
// キーの並びは実際の順のまま（Object.values の順に描くスクリプトがあるため）。作り直すたびに変わる・組み立てのたびに足すもの（rules・images の gen_〜）は外す
const keysOf = (o, path) => Object.keys(o).filter((k) => !SKIP_KEYS.has(k) && !(path === "" && k === "rules") && !(path === "/images" && k.startsWith("gen_")));
// 値の形：数・文字・true/false・null はそのまま。未設定 { $: "なし" }・まとまり { $: "まとまり" }・並び { $: "並び" } と区別する（未設定 → まとまりを足した変更も分かる）
const NONE = { $: "なし" };
const shapeOf = (v) => (v === undefined ? NONE : Array.isArray(v) ? { $: "並び" } : v && typeof v === "object" ? { $: "まとまり" } : v);
export function watchReads(obj, note, path = "") {
  return new Proxy(obj, {
    get(t, k, r) {
      const v = Reflect.get(t, k, r);
      if (typeof k !== "string" || SKIP_KEYS.has(k) || PROBES.has(k) || (!path && k === "rules") || typeof v === "function") return v;
      if (!Object.hasOwn(t, k) && k in t) return v;   // 配列の length 以外の継承したもの
      const p = ptr(path, k);
      note(p);
      return v && typeof v === "object" ? watchReads(v, note, p) : v;
    },
    has(t, k) { if (typeof k === "string" && !SKIP_KEYS.has(k) && !PROBES.has(k)) note(ptr(path, k)); return Reflect.has(t, k); },   // "ink" in design.paint
    ownKeys(t) { if (!Array.isArray(t)) note(`${path}/*`); return Reflect.ownKeys(t); },
  });
}
// 場所の今の値（watchReads の場所と同じ形。「/*」はキーの並び）
export function readPointer(obj, p) {
  const parts = p.split("/").slice(1).map((k) => k.replace(/~1/g, "/").replace(/~0/g, "~"));
  let v = obj;
  for (const [i, k] of parts.entries()) {
    if (i === parts.length - 1 && k === "*") return v && typeof v === "object" ? keysOf(v, p.slice(0, -2)) : NONE;
    if (v === null || typeof v !== "object" || !Object.hasOwn(v, k)) return NONE;
    v = v[k];
  }
  return shapeOf(v);
}
// 注意の文言用
export const sayValue = (v) => (Array.isArray(v) ? v.join(",") || "（空）" : v && typeof v === "object" ? (v.$ === "なし" ? "未設定" : v.$) : v === null ? "null" : String(v));

// 種を固定した乱数（0 以上 1 未満）。これまでの生成スクリプトと同じ線形合同法
export const rng = (seed) => { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };

// 要素ごとの種：要素に記録された種（gen.seed）があればそれ、なければ作品の種（design.design.seed、初期 1）と要素の id から決める
// 要素ごとに分けるので、1つの要素の条件を変えても、ほかの要素の形は変わらない
export const seedFor = (design, id) => {
  const e = (design.layers || []).flatMap((l) => l.elements || []).find((x) => x.id === id);
  return Number.isInteger(e?.gen?.seed) ? e.gen.seed >>> 0 : hash(`${design.design?.seed ?? 1}:${id}`);
};

// 小数の丸め。mm の紙面は 2 桁、px の画面は 1 桁（design.json を軽くする）
export const digitsOf = (design) => (design.format?.unit === "px" ? 1 : 2);
export const rounder = (digits) => (n) => { const k = 10 ** digits, v = Math.round(n * k) / k; return Object.is(v, -0) ? 0 : v; };
// path の d・points の中の数をまとめて丸める（1e-7 のような指数の書き方も直す）
export const RATIO_ATTRS = new Set(["opacity", "fill-opacity", "stroke-opacity", "stop-opacity", "flood-opacity", "offset", "baseFrequency", "k1", "k2", "k3", "k4"]);
export const roundRatio = rounder(3);
export const roundPath = (d, digits) => { const r = rounder(digits); return String(d).replace(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi, (m) => String(r(Number(m)))); };

const esc = (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

// custom の SVG（文字）の中身を確かめる。問題の一覧を返す（空なら問題なし）
export function checkSvg(svg) {
  const out = [];
  if (typeof svg !== "string" || !svg.trim()) return ["中身が空です"];
  for (const [, tag] of svg.matchAll(/<\s*([A-Za-z][\w:-]*)/g)) {
    if (tag === "text" || tag === "tspan") out.push("文字（<text>）は custom に書けません。text 部品で出してください");
    else if (!ALLOWED.has(tag)) out.push(`使えないタグ <${tag}> があります`);
  }
  if (/\son\w+\s*=/i.test(svg)) out.push("動きを付ける命令（on〜）は使えません");
  // 属性の検査は components/engine.js の sanitize と同じ規則（組み立てで初めてエラーになるのを防ぐ）。引用符は " でも ' でもよい
  for (const [, name, , dq, sq] of svg.matchAll(/\s([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) {
    const v = (dq ?? sq ?? "").trim();
    if (/(^|:)href$/i.test(name) && !/^(#|data:image\/(png|jpeg|webp);)/i.test(v)) out.push(`外のファイルへのつながり（${name}="${v.slice(0, 40)}"）は使えません`);
    else if (/javascript:|url\(\s*['"]?(?!#)/i.test(v)) out.push(`外のファイルへのつながり（${name}="${v.slice(0, 40)}"）は使えません`);
  }
  return [...new Set(out)];
}

// 図形の計算（Paper.js）。形を足す・引く・重なり、線に沿った位置と向き、交点、なめらかにする・点を減らす
// 形は Paper.js の形のまま受け渡し、最後に d(形) で丸めた path の文字列にする。座標は紙面の座標（mm または px）
const GEO_USAGE = { circle: "circle(cx, cy, r) か circle([cx, cy], r)", ellipse: "ellipse(cx, cy, rx, ry) か ellipse([cx, cy], rx, ry)", rect: "rect(x, y, w, h, 角の丸み) か rect([x, y], w, h, 角の丸み)" };
export function makeGeo(digits) {
  const paper = require("paper/dist/paper-core.js");
  const scope = new paper.PaperScope();
  scope.setup(new scope.Size(1, 1));
  scope.settings.insertItems = false;   // 作った形を画面（project）に溜めない
  const P = scope;
  const isItem = (x) => x instanceof P.PathItem;
  const pt = (p) => (Array.isArray(p) ? new P.Point(p[0], p[1]) : new P.Point(p.x, p.y));
  // 形を作る部品の引数：最初が [x, y] なら中心（左上）として開く。数でない・無限の値はエラー
  const ctr = (a) => (Array.isArray(a[0]) ? [a[0][0], a[0][1], ...a.slice(1)] : a);
  const nums = (fn, o) => {
    const bad = Object.entries(o).filter(([, v]) => !Number.isFinite(v));
    if (bad.length) throw new Error(`gen.geo.${fn}：${bad.map(([k, v]) => `${k} が数ではありません（${JSON.stringify(v) ?? String(v)}）`).join("・")}。書き方：${GEO_USAGE[fn]}`);
  };
  const pointsOf = (pts, fn) => {
    if (!Array.isArray(pts)) throw new Error(`gen.geo.${fn}：点の列（[[x, y], …]）を渡してください`);
    return pts.map((p, i) => { const q = pt(p); if (!Number.isFinite(q.x) || !Number.isFinite(q.y)) throw new Error(`gen.geo.${fn}：${i} 番目の点が数ではありません（${JSON.stringify(p)}）`); return q; });
  };
  const need = (x, fn) => { if (!isItem(x)) throw new Error(`gen.geo.${fn}：形（gen.geo で作ったもの）を渡してください`); return x; };
  const empty = (x) => !x || (x.children ? x.children.length === 0 : x.segments.length === 0) || Math.abs(x.area) < 1e-9 && !x.length;
  // 形どうしの計算。境目がほぼ同じ線の上で重なる形（gen.photo の隣り合う部位など）では、Paper.js がまれに失敗する
  // （例：接する2つの部位の unite が面積 19 になる）。結果の面積がありえない値なら、片方をごくわずか（0.01 前後）ずらして計算し直す
  const ar = (x) => Math.abs(x.area);
  const plausible = (op, a, b, r) => {
    const tol = Math.max(1e-6, 0.002 * (a + b));
    if (op === "unite") return r >= Math.max(a, b) - tol && r <= a + b + tol;
    if (op === "subtract") return r <= a + tol && r >= a - b - tol;
    if (op === "intersect") return r <= Math.min(a, b) + tol;
    return r <= a + b + tol && r >= Math.abs(a - b) - tol;   // exclude
  };
  const NUDGE = [[0.011, 0.007], [-0.009, 0.013], [0.013, -0.01], [-0.012, -0.008]];
  const boolOne = (op, A, B) => {
    const r = A[op](B, { insert: false });
    if (!(A.closed || A.children) || !(B.closed || B.children)) return r;   // 開いた線は面積で確かめられない
    const a = ar(A), b = ar(B);
    if (plausible(op, a, b, ar(r))) return r;
    for (const [dx, dy] of NUDGE) {
      const r2 = A[op](B.clone({ insert: false }).translate(new P.Point(dx, dy)), { insert: false });
      if (!plausible(op, a, b, ar(r2))) continue;
      // ずらしたことで境目にできた、髪の毛ほどの細い穴・かけらは捨てる（面積÷周の長さ＝平均の半分の太さで判定）
      const thin = 1e-3 * Math.sqrt(ar(r2) || 1);
      if (r2.children) for (const c of [...r2.children]) if (c.length > 0 && ar(c) / c.length < thin) c.remove();
      return r2;
    }
    throw new Error(`gen.geo.${op}：形の計算に失敗しました（境目が重なりすぎている形どうしかもしれません。面積 ${a.toFixed(1)} と ${b.toFixed(1)} → ${ar(r).toFixed(1)}）`);
  };
  const bool = (op) => (a, ...rest) => {
    let r = need(a, op);
    for (const b of rest) r = boolOne(op, r, need(b, op));
    return r;
  };
  const geo = {
    paper: scope,   // 細かい操作が要るときだけ使う（ふつうは下の部品で足りる）
    // 形を作る
    path: (d) => P.PathItem.create(String(d)),
    // 中心は (cx, cy, …) でも ([cx, cy], …) でもよい（gen.field の書き方と同じ）。数でない値はエラー（NaN の形は計算が止まらなくなる）
    circle: (...a) => { const [cx, cy, r] = ctr(a); nums("circle", { cx, cy, r }); return new P.Path.Circle({ center: [cx, cy], radius: r }); },
    ellipse: (...a) => { const [cx, cy, rx, ry] = ctr(a); nums("ellipse", { cx, cy, rx, ry }); return new P.Path.Ellipse({ center: [cx, cy], radius: [rx, ry] }); },
    rect: (...a) => { const [x, y, w, h, r = 0] = ctr(a); nums("rect", { x, y, w, h, r }); return new P.Path.Rectangle({ point: [x, y], size: [w, h], radius: r }); },
    poly: (pts, closed = true) => new P.Path({ segments: pointsOf(pts, "poly"), closed }),
    // 点の列を通るなめらかな線（closed で閉じた形）
    smooth: (pts, closed = true) => { const p = new P.Path({ segments: pointsOf(pts, "smooth"), closed }); p.smooth({ type: "catmull-rom", factor: 0.5 }); return p; },
    // 形どうしの計算（足す・引く・重なり・重ならない所）。3つ以上も順に計算する
    unite: bool("unite"), subtract: bool("subtract"), intersect: bool("intersect"), exclude: bool("exclude"),
    // 線（閉じていない形）を面で切る：inside が true なら面の内側の部分、false なら外側の部分（線のまま。端は面の縁で止まる）
    clipLine: (line, shape, inside = true) => need(line, "clipLine")[inside ? "intersect" : "subtract"](need(shape, "clipLine"), { insert: false, trace: false }),
    // 動かす・回す・大きさを変える（元の形は変えずに、新しい形を返す）
    move: (x, dx, dy) => need(x, "move").clone({ insert: false }).translate(new P.Point(dx, dy)),
    rotate: (x, deg, c) => need(x, "rotate").clone({ insert: false }).rotate(deg, c ? pt(c) : undefined),
    scale: (x, sx, sy = sx, c) => need(x, "scale").clone({ insert: false }).scale(sx, sy, c ? pt(c) : undefined),
    // 点を減らしてなめらかにする（tolerance が大きいほど点が減る）
    simplify: (x, tolerance = 0.5) => { const c = need(x, "simplify").clone({ insert: false }); (c.children || [c]).forEach((p) => p.simplify(tolerance)); return c; },
    // 線に沿った点：count 個を等間隔に、または spacing ごとに。{ x, y, angle（進む向き・度）, nx, ny（左向きの法線）, at（始点からの長さ）, t（0〜1） }
    along: (x, { count, spacing, from = 0, to } = {}) => {
      const p = need(x, "along"), path = p.children ? p.children[0] : p, L = path.length, end = to ?? L;
      if (!(L > 0)) return [];
      const n = count ?? Math.max(1, Math.floor((end - from) / spacing) + 1);
      const step = count ? (n > 1 ? (end - from) / (path.closed ? n : n - 1) : 0) : spacing;
      return Array.from({ length: n }, (_, i) => {
        const at = Math.min(from + i * step, L), q = path.getPointAt(at), tg = path.getTangentAt(at), nm = path.getNormalAt(at);
        return { x: q.x, y: q.y, angle: tg.angle, nx: nm.x, ny: nm.y, at, t: at / L };
      });
    },
    // 2つの形の交点。{ x, y, atA, atB（それぞれの始点からの長さ） }
    intersections: (a, b) => need(a, "intersections").getIntersections(need(b, "intersections")).map((c) => ({ x: c.point.x, y: c.point.y, atA: c.offset, atB: c.intersection.offset })),
    // 離れた部分ごとに分ける（重なりの計算結果が何か所かに分かれたとき、1か所ずつ扱う）。穴は外側の部分にまとめたまま
    parts: (x) => {
      const p = need(x, "parts");
      if (!p.children) return [p];
      // 計算結果の形は、外側と穴で線の回る向きが逆になっている。いちばん大きい線と同じ向きを外側とする
      const kids = p.children.map((c) => c.clone({ insert: false }));
      const cw = kids.reduce((a, c) => (Math.abs(c.area) > Math.abs(a.area) ? c : a)).clockwise;
      const outer = kids.filter((c) => c.clockwise === cw), holes = kids.filter((c) => c.clockwise !== cw);
      const owner = (h) => outer.filter((o) => o.contains(h.interiorPoint)).sort((a, b) => Math.abs(a.area) - Math.abs(b.area))[0];
      return outer.map((o) => { const hs = holes.filter((h) => owner(h) === o); return hs.length ? geo.subtract(o, ...hs) : o; });
    },
    length: (x) => need(x, "length").length,
    area: (x) => Math.abs(need(x, "area").area),
    bounds: (x) => { const b = need(x, "bounds").bounds; return { x: b.x, y: b.y, w: b.width, h: b.height }; },
    contains: (x, p) => need(x, "contains").contains(pt(p)),
    isEmpty: (x) => empty(need(x, "isEmpty")),
    // 形を丸めた path の d にする。空の形はエラー（計算の結果が消えていないかを確かめる）
    d: (x, { allowEmpty = false } = {}) => {
      need(x, "d");
      if (empty(x) && !allowEmpty) throw new Error("gen.geo.d：形が空です（足す・引くの結果が何も残っていません）");
      // Paper.js の pathData は相対座標なので、丸めると誤差が積み重なる。絶対座標で書き直す
      const r = rounder(digits), f = (p) => `${r(p.x)},${r(p.y)}`;
      return (x.children || [x]).filter((p) => p.segments.length).map((p) => {
        const s = p.segments, out = [`M${f(s[0].point)}`];
        const seg = (a, b) => (a.handleOut.isZero() && b.handleIn.isZero() ? `L${f(b.point)}` : `C${f(a.point.add(a.handleOut))} ${f(b.point.add(b.handleIn))} ${f(b.point)}`);
        for (let i = 1; i < s.length; i++) out.push(seg(s[i - 1], s[i]));
        if (p.closed) { if (!(s.at(-1).handleOut.isZero() && s[0].handleIn.isZero())) out.push(seg(s.at(-1), s[0])); out.push("Z"); }
        return out.join(" ");
      }).join(" ");
    },
  };
  return geo;
}

// ---- 手描き風の線（Rough.js） ----
// 設定のひな形は styles/sketch.json。長さはすべて mm で書き、画面用（px）の作品では scale 倍して使う
export const SKETCH_FILE = new URL("../styles/sketch.json", import.meta.url);
export const readSketch = () => JSON.parse(readFileSync(SKETCH_FILE, "utf8"));
// 画面用（px）の作品の 1mm を何 px とみなすか：横幅を A4 縦の幅（210mm）に見立てる
export const sketchScale = (design) => (design.format?.unit === "px" ? design.format.widthPx / 210 : 1);
const LENGTHS = ["strokeWidth", "maxRandomnessOffset", "fillWeight", "hachureGap", "dashOffset", "dashGap", "zigzagOffset"];
const SKETCH_KEYS = new Set(["roughness", "bowing", "curveFitting", "curveStepCount", "curveTightness", "hachureAngle", "disableMultiStroke", "disableMultiStrokeFill", "preserveVertices", "fillShapeRoughnessGain", "fillStyle", ...LENGTHS]);
// ひな形（名前か、{ preset, …上書き }）を Rough.js の設定に直す。知らない名前・知らない項目はエラー
export function roughOptions(spec, scale = 1, presets = readSketch().presets) {
  const o = typeof spec === "string" ? { preset: spec } : { ...spec };
  const base = presets.find((p) => p.id === (o.preset ?? "pencil-soft"));
  if (!base) throw new Error(`手描きのひな形「${o.preset}」がありません（${presets.map((p) => p.id).join("・")}）`);
  const { id, label, for: _f, note, fill: baseFill = {}, ...b } = base;
  const { preset, fill: overFill = {}, seed, ...over } = o;
  // 強い順：直接書いた項目（hachureGap など）→ 上書きの fill → ひな形の fill → ひな形
  const fillMap = (f) => ({ ...(f.style && { fillStyle: f.style }), ...(f.gap !== undefined && { hachureGap: f.gap }), ...(f.angle !== undefined && { hachureAngle: f.angle }), ...(f.weight !== undefined && { fillWeight: f.weight }) });
  const merged = { ...b, ...fillMap(baseFill), ...fillMap(overFill), ...over };
  const out = {};
  for (const [k, v] of Object.entries(merged)) {
    if (!SKETCH_KEYS.has(k)) throw new Error(`手描きの設定に知らない項目「${k}」があります`);
    out[k] = LENGTHS.includes(k) && typeof v === "number" && v >= 0 ? v * scale : v;
  }
  return out;
}
// Rough.js の乱数は種 0 だと毎回変わるので、1〜2147483646 に収める
export const roughSeed = (s) => (Math.abs(Math.trunc(s)) % 2147483646) + 1;
// 長さのない線（同じ点だけの M…C…）を取り除く（Rough.js の塗りに多く入り、重くなる）
const dropDots = (d) => d.split(/(?=M)/).filter((sp) => new Set(sp.match(/-?\d+(?:\.\d+)?/g)?.reduce((a, n, i, arr) => (i % 2 ? a : [...a, `${n},${arr[i + 1]}`]), [])).size > 1).join(" ").replace(/\s+/g, " ").trim();

// 部品の sketch 指定（rect・circle・arrow・ribbon・badge・panel）を、エンジンに渡す設定に直す（tools/lib.mjs の renderDesign が使う）
// 書き方："marker"（ひな形の名前）か { preset, seed, hatch（斜線の色）, outline（輪郭の色）, …ひな形の上書き }
// 戻り値：{ 要素の id: { opts（Rough.js の設定）, hatch, outline } または { error } }
export const SKETCH_TYPES = ["rect", "circle", "arrow", "ribbon", "badge"];
export function partSketches(design) {
  const out = {}, scale = sketchScale(design);
  let presets;
  for (const e of (design.layers || []).flatMap((l) => l.elements || [])) {
    if (!e.sketch) continue;
    if (!SKETCH_TYPES.includes(e.type) && !e.panel) { out[e.id] = { error: `sketch（手描き風）は ${SKETCH_TYPES.join("・")} と台紙（panel）にだけ使えます` }; continue; }
    try {
      presets ??= readSketch().presets;
      const { hatch, outline, seed, ...spec } = typeof e.sketch === "string" ? { preset: e.sketch } : e.sketch;
      const opts = roughOptions(spec, scale, presets);
      if (hatch && opts.fillStyle === "dots") throw new Error("点描（stipple）の斜線（hatch）は部品には使えません。生成スクリプトの gen.sketch で描いてください");
      // widthSet：sketch に strokeWidth を直接書いたか。書いたときは、元の形の線の太さよりそちらを使う
      out[e.id] = { opts: { ...opts, seed: roughSeed(Number.isFinite(seed) ? seed : hash(`${design.design?.seed ?? 1}:${e.id}`)) }, hatch, outline, widthSet: spec.strokeWidth !== undefined };
    } catch (err) { out[e.id] = { error: err.message }; }
  }
  return out;
}

export function makeSketch(design, digits, geoOf, track = () => {}) {
  track(SKETCH_FILE);
  const rough = require("roughjs"), gen = rough.generator(), presets = readSketch().presets, scale = sketchScale(design);
  const esc2 = (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  // shape：gen.geo の形・path の d・{ curve: [[x, y], …]（なめらかな開いた線） }・{ rect: [x, y, w, h] }・{ circle: [cx, cy, r] }・{ ellipse: [cx, cy, rx, ry] }・{ line: [x1, y1, x2, y2] }・{ poly: [[x, y], …], closed }
  // opts：preset（ひな形の名前）・seed（必須）・stroke・fill（塗りの色）・ひな形の上書き（strokeWidth など。mm）。stroke: "none" で輪郭なし、fill を書かなければ塗りなし
  return (shape, opts = {}) => {
    if (!Number.isFinite(opts.seed)) throw new Error("gen.sketch：seed（乱数の種）を必ず書いてください（例：gen.seed(\"要素の id\") + 番号）");
    const { stroke = "#2E2822", fill, base, contain = !!base, preset, seed, opacity, ...over } = opts;
    const o = { ...roughOptions({ preset, ...over }, scale, presets), seed: roughSeed(seed), stroke: stroke === "none" ? "none" : stroke };
    // 点描（dots）は Rough.js に任せると1粒ずつ楕円の線になり、とても重くなる。形の内側に、少しずらした格子で本物の円を置く
    const stipple = fill && o.fillStyle === "dots";
    if (fill && !stipple) o.fill = fill;
    const d = (x) => (typeof x === "string" ? x : geoOf().d(x));
    // 開いた線（gen.geo の閉じていない形・{ curve: 点の列 }）は、Rough.js の curve で1本の続いた線として描く（path のままだと継ぎ目ごとに線が切れる）
    // 点ごとに揺れが付くので、点は線の長さの 1/10（6〜20mm おき）にする。細かすぎるとギザギザになる
    // 点は始点から終点まで等間隔に取り、短い線でも始点と終点の2点は必ず入れる（途中で切れたり、消えたりしないように）
    const openPts = shape?.className === "Path" && !shape.closed
      ? (() => { const G = geoOf(), L = G.length(shape), step = Math.min(20, Math.max(6, L / scale / 10)) * scale; return G.along(shape, { count: Math.max(2, Math.ceil(L / step) + 1) }).map((p) => [p.x, p.y]); })()
      : shape?.curve;
    const draw = (o) =>
      openPts ? gen.curve(openPts, o)
      : typeof shape === "string" || shape?.className === "Path" || shape?.className === "CompoundPath" ? gen.path(d(shape), o)
      : shape.rect ? gen.rectangle(...shape.rect, o)
      : shape.circle ? gen.circle(shape.circle[0], shape.circle[1], shape.circle[2] * 2, o)
      : shape.ellipse ? gen.ellipse(shape.ellipse[0], shape.ellipse[1], shape.ellipse[2] * 2, shape.ellipse[3] * 2, o)
      : shape.line ? gen.line(...shape.line, o)
      : shape.poly ? (shape.closed === false ? gen.linearPath(shape.poly, o) : gen.polygon(shape.poly, o))
      : (() => { throw new Error("gen.sketch：形の書き方が分かりません（gen.geo の形・d・{ rect }・{ circle }・{ ellipse }・{ line }・{ poly }・{ curve }）"); })();
    // 形を gen.geo の形にする（点描・下地に使う）
    const toArea = () => {
      const G = geoOf();
      const area = typeof shape === "string" ? G.path(shape) : shape?.className ? shape
        : shape.rect ? G.rect(...shape.rect) : shape.circle ? G.circle(...shape.circle) : shape.ellipse ? G.ellipse(...shape.ellipse) : shape.poly ? G.poly(shape.poly) : null;
      if (!area) throw new Error("gen.sketch：線（line）には塗り（点描・base）を付けられません");
      return area;
    };
    // base：手描きの塗りの下に敷く、正確な形の平らな塗り（重なった形が透けない・色の面として読める）
    const under = base ? `<path d="${geoOf().d(toArea())}" fill="${esc2(base)}"/>` : "";
    let dots = "";
    if (stipple) {
      const G = geoOf(), r = rounder(digits), rnd = rng(roughSeed(seed)), area = toArea();
      const b = G.bounds(area), gap = o.hachureGap > 0 ? o.hachureGap : 1.2 * scale, rad = (o.fillWeight > 0 ? o.fillWeight : 0.35 * scale) / 2, out = [];
      for (let y = b.y + gap / 2, row = 0; y < b.y + b.h; y += gap * 0.87, row++)
        for (let x = b.x + (row % 2 ? gap / 2 : 0); x < b.x + b.w; x += gap) {
          const p = [x + (rnd() - 0.5) * gap * 0.7, y + (rnd() - 0.5) * gap * 0.7], k = 0.7 + rnd() * 0.6;
          if (G.contains(area, p)) out.push(`<circle cx="${r(p[0])}" cy="${r(p[1])}" r="${r(rad * k)}"/>`);
        }
      dots = `<g fill="${esc2(fill)}">${out.join("")}</g>`;
    }
    // contain（base があれば初期は true）：塗りの線を、形の縁で本当に切る（はみ出さない）。輪郭の線は手描きのまま
    let raw;
    if (contain && o.fill) {
      const G = geoOf(), area = toArea();
      // 斜線・ジグザグなど線の塗りは clipLine で線として切る。べた塗り（solid）の面は intersect で面として切る（線として切ると中が抜ける）
      const cut = (p) => {
        const isArea = p.fill && p.fill !== "none", piece = isArea ? G.intersect(G.path(p.d), area) : G.clipLine(G.path(p.d), area);
        return G.isEmpty(piece) ? "" : G.d(piece);
      };
      const fills = gen.toPaths(draw({ ...o, stroke: "none" })).map((p) => ({ ...p, d: cut(p) }));
      const { fill: _f, ...lineOnly } = o;
      raw = [...fills, ...(o.stroke === "none" ? [] : gen.toPaths(draw(lineOnly)))];
    } else raw = gen.toPaths(draw(o));
    const paths = raw.map((p) => ({ ...p, d: dropDots(roundPath(p.d, digits)) })).filter((p) => p.d && !(p.stroke === "none" && (!p.fill || p.fill === "none")));
    const r = rounder(digits);
    const body = under + dots + paths.map((p) => `<path d="${p.d}" fill="${esc2(p.fill || "none")}" stroke="${esc2(p.stroke)}" stroke-width="${r(p.strokeWidth)}" stroke-linecap="round" stroke-linejoin="round"/>`).join("");
    return opacity === undefined ? body : `<g opacity="${r(opacity)}">${body}</g>`;
  };
}

// 作品ごとの gen を作る。seeds には、使った種を要素の id ごとに記録する（tools/generate.mjs が design.json の gen.seed に書く）
// ─── アートの表現の部品（筆の線・色・ノイズ・点描・紙の質感） ───
// perfect-freehand・culori・simplex-noise・d3-delaunay は ESM の形で入っているので、古い Node でも読めるように import() で先に読む
// tools/generate.mjs がスクリプトを動かす前に loadArt() を呼ぶ。読んでいないときに gen.brush などを使うとエラー
let ART = null;
export async function loadArt() {
  if (ART) return ART;
  try {
    const [pf, culori, sn, dl] = await Promise.all(["perfect-freehand", "culori", "simplex-noise", "d3-delaunay"].map((n) => import(n)));
    ART = { getStroke: pf.getStroke ?? pf.default, culori: culori.interpolate ? culori : culori.default, createNoise2D: sn.createNoise2D, Delaunay: dl.Delaunay };
  } catch (e) { ART = { error: e.message }; }
  return ART;
}
const art = (what) => { if (!ART || ART.error) throw new Error(`gen.${what}：道具が読み込まれていません（npm install を実行してください${ART?.error ? `。${ART.error}` : ""}）`); return ART; };

// なめらかな曲線に点を足す（Catmull-Rom）。step おき（紙面の単位）。点に3つ目の数（筆圧）があれば、それも補う
export function curvePoints(pts, step = 0.6) {
  if (pts.length < 2 || !(step > 0)) return pts.map((p) => [...p]);
  const out = [], P = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let i = 0; i < pts.length - 1; i++) {
    const [p0, p1, p2, p3] = [P(i - 1), P(i), P(i + 1), P(i + 2)], n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
      const q = [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])];
      if (p1.length > 2) q.push(p1[2] + (p2[2] - p1[2]) * t);
      out.push(q);
    }
  }
  out.push([...pts.at(-1)]);
  return out;
}

// 筆の線（perfect-freehand）：点の列 → 太さが変わる線の輪郭（閉じた path の d）。塗り（fill）で描く
// opts：size（いちばん太い所の太さ）・pressure（(t, x, y) → 0〜1。t は線の始め 0 〜 終わり 1。点に筆圧を書いてもよい。初期は根元から先へ細く）
//       taper：[入り, 抜き]（尖らせる長さ。初期 [0, size×2]）・thinning（筆圧で細くなる強さ 0〜1）・smoothing・streamline・step（点を足す間隔。0 で足さない）
function makeBrush(round) {
  return (points, opts = {}) => {
    const { getStroke } = art("brush");
    const size = opts.size ?? 1.2, step = opts.step ?? Math.max(0.2, size * 0.25);
    const pts = curvePoints(points, step), N = pts.length;
    const pr = opts.pressure ?? (points[0]?.length > 2 ? null : (t) => 1 - t * 0.75);
    const withP = pts.map(([x, y, p], k) => [x, y, pr ? Math.max(0.05, Math.min(1, pr(N > 1 ? k / (N - 1) : 0, x, y))) : p]);
    const [t0, t1] = opts.taper ?? [0, size * 2], thinning = opts.thinning ?? 0.6;
    // perfect-freehand の size は、筆圧 1 のとき size×(1＋thinning) の太さになる。ここでは size を「いちばん太い所の太さ」にそろえる
    const o = getStroke(withP, { size: size / (1 + Math.max(0, thinning)), thinning, smoothing: opts.smoothing ?? 0.55, streamline: opts.streamline ?? 0.3, simulatePressure: false, last: true,
      start: { taper: t0, cap: true }, end: { taper: t1, cap: true } });
    if (o.length < 3) throw new Error("gen.brush：線が短すぎて形になりません（点がないか、size が小さすぎる）");
    let d = `M${round(o[0][0])},${round(o[0][1])} Q`;
    for (let i = 0; i < o.length; i++) { const [x0, y0] = o[i], [x1, y1] = o[(i + 1) % o.length]; d += `${round(x0)},${round(y0)} ${round((x0 + x1) / 2)},${round((y0 + y1) / 2)} `; }
    return d.trim() + " Z";
  };
}

// 色（culori）：OKLCH（見た目の明るさ・鮮やかさ・色相）で補間する。RGB で混ぜると中間が灰色に濁るのを避ける
function makeColor(round) {
  const hex = (c) => { const { culori } = art("color"); return culori.formatHex(culori.clampChroma(c, "oklch")); };
  return {
    // from から to へ n 色（両端を含む）。mode："oklch"（初期）・"oklab"・"rgb"
    ramp: (from, to, n, mode = "oklch") => { const { culori } = art("color"), f = culori.interpolate([from, to], mode); return Array.from({ length: n }, (_, i) => hex(f(n === 1 ? 0 : i / (n - 1)))); },
    mix: (a, b, t = 0.5, mode = "oklch") => { const { culori } = art("color"); return hex(culori.interpolate([a, b], mode)(t)); },
    // 明るさ（OKLCH の L）を dl だけ変える（＋で明るく）。chroma を倍率で変えるときは k
    shade: (c, dl = 0, k = 1) => { const { culori } = art("color"), o = culori.oklch(c); return hex({ ...o, l: Math.max(0, Math.min(1, o.l + dl)), c: (o.c ?? 0) * k }); },
    // グラデーションの <stop> を並べた文字（<linearGradient>・<radialGradient> の中に入れる）。opacity は数・色と同じ数の配列・(i, n) → 数 のどれか
    // 数でない透明度は stop-opacity="NaN" になり、閲覧ソフトによっては不透明として描かれる（白い面が紙面を覆う）ので、エラーで止める
    stops: (colors, opacity) => {
      if (Array.isArray(opacity) && opacity.length !== colors.length) throw new Error(`gen.color.stops：透明度の配列（${opacity.length} 個）は、色の列（${colors.length} 色）と同じ数にしてください`);
      return colors.map((c, i) => {
        if (opacity === undefined) return `<stop offset="${round(colors.length === 1 ? 0 : i / (colors.length - 1))}" stop-color="${c}"/>`;
        const o = typeof opacity === "function" ? opacity(i, colors.length) : Array.isArray(opacity) ? opacity[i] : opacity;
        if (typeof o !== "number" || !Number.isFinite(o) || o < 0 || o > 1) throw new Error(`gen.color.stops：${i + 1} 番目の透明度が ${JSON.stringify(o)} です。0〜1 の数（数・色と同じ数の配列・(i, n) => 数）で書いてください`);
        return `<stop offset="${round(colors.length === 1 ? 0 : i / (colors.length - 1))}" stop-color="${c}" stop-opacity="${round(o)}"/>`;
      }).join("");
    },
  };
}

// ノイズ（simplex-noise）：要素ごとの種で決まる、なめらかな乱れ。流れ・輪郭の揺れ・密度の偏りに使う
function makeNoise(seedOf) {
  return (id) => {
    const { createNoise2D } = art("noise"), n = createNoise2D(rng(seedOf(id)));
    const fbm = (x, y, oct = 4) => { let v = 0, a = 0.5, f = 1; for (let i = 0; i < oct; i++) { v += a * n(x * f, y * f); f *= 2; a *= 0.5; } return v / (1 - 0.5 ** oct); };
    return { at: (x, y) => n(x, y), fbm, angle: (x, y, scale = 1) => n(x / scale, y / scale) * Math.PI };   // at・fbm は -1〜1 くらい
  };
}

// 点描（d3-delaunay）：写真（PNG）の暗さを重みにして点を置き、ボロノイの重心へ動かす（Lloyd 法）を繰り返して並びを整える。点の大きさも暗さで変える
// src：作品から見た PNG の場所か images の名前。box：写真を置く範囲（{ x, y, w, h }。写真の縦横比は保ち、中央に置く）
// opts：count（点の数）・iterations（整える回数）・grid（重みを読む細かさ）・base（明るい所にも置く点の割合。手の形などが消えないように）
//       gamma（暗さの強調）・black / range（この明るさより暗い所を range の幅で 0〜1 にする）・minR / maxR（点の半径）・color・seedId（種の名前）
function makeStipple(design, dir, seedOf, round, track = () => {}) {
  return (src, box, opts = {}) => {
    const { Delaunay } = art("stipple");
    if (!dir) throw new Error("gen.stipple：作品のフォルダが分かりません（tools/generate.mjs から使ってください）");
    const rel = design.images?.[src] ?? src, file = resolve(dir, rel);
    if (!existsSync(file)) throw new Error(`gen.stipple：写真 ${rel} がありません`);
    track(file);
    const img = readPng(file), k = design.format?.unit === "px" ? Math.min(design.format.widthPx, design.format.heightPx) / 210 : 1;
    const { count = 6000, iterations = 25, grid = 360, base = 0.07, gamma = 1.7, black = 0.98, range = 0.7, minR = 0.12 * k, maxR = 0.48 * k, color = "#1B2238", seedId = "点描" } = opts;
    const s = Math.min(box.w / img.w, box.h / img.h), ox = box.x + (box.w - img.w * s) / 2, oy = box.y + (box.h - img.h * s) / 2;
    const G = grid, gw = G, gh = Math.max(1, Math.round((G * img.h) / img.w)), wgt = new Float32Array(gw * gh);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      let lum = 0, a = 0, c = 0;
      for (let y = Math.floor((j * img.h) / gh); y < Math.max(Math.floor((j * img.h) / gh) + 1, Math.floor(((j + 1) * img.h) / gh)); y++)
        for (let x = Math.floor((i * img.w) / gw); x < Math.max(Math.floor((i * img.w) / gw) + 1, Math.floor(((i + 1) * img.w) / gw)); x++) {
          const o = (y * img.w + x) * 4, al = img.data[o + 3] / 255;
          lum += ((0.2126 * img.data[o] + 0.7152 * img.data[o + 1] + 0.0722 * img.data[o + 2]) / 255) * al; a += al; c++;
        }
      const L = a ? lum / a : 1, A = a / c;
      wgt[j * gw + i] = A < 0.5 ? 0 : (base + (1 - base) * Math.min(1, Math.max(0, (black - L) / range)) ** gamma) * A;
    }
    const r = rng(seedOf(seedId)), pts = new Float64Array(count * 2);
    if (!wgt.some((w) => w > 0)) throw new Error(`gen.stipple：写真 ${rel} に点を置ける所がありません（全部が透明か、とても明るい）`);
    for (let n = 0, guard = 0; n < count && guard < count * 4000; guard++) { const x = r() * gw, y = r() * gh; if (r() < wgt[Math.floor(y) * gw + Math.floor(x)]) { pts[2 * n] = x; pts[2 * n + 1] = y; n++; } }
    for (let it = 0; it < iterations; it++) {
      const dl = new Delaunay(pts), sx = new Float64Array(count), sy = new Float64Array(count), sw = new Float64Array(count);
      let near = 0;
      for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const w = wgt[j * gw + i]; if (!w) continue; near = dl.find(i + 0.5, j + 0.5, near); sx[near] += (i + 0.5) * w; sy[near] += (j + 0.5) * w; sw[near] += w; }
      for (let n = 0; n < count; n++) if (sw[n]) { pts[2 * n] = sx[n] / sw[n]; pts[2 * n + 1] = sy[n] / sw[n]; }
    }
    const sc = (img.w * s) / gw;
    let out = "";
    for (let n = 0; n < count; n++) {
      const x = pts[2 * n], y = pts[2 * n + 1], w = wgt[Math.min(gh - 1, Math.floor(y)) * gw + Math.min(gw - 1, Math.floor(x))];
      out += `<circle cx="${round(ox + x * sc)}" cy="${round(oy + y * sc)}" r="${round(minR + (maxR - minR) * Math.sqrt(w))}"/>`;
    }
    return `<g fill="${esc(color)}">${out}</g>`;
  };
}

// 紙の質感（PNG）：紙の繊維・大きなムラ・細かい粒・刷りのかすれを、暗い粒の透明度として作る（下の色を活かす）。種で決まり、毎回同じ
// 戻り値は image 要素に返す形 { png: { w, h, data } }。tools/generate.mjs が assets/gen/ に書き、その image 要素の src にする
// opts：w・h（紙面の単位。質感を置く image 要素の box と同じに）・dpi（印刷用の細かさ。初期 150）・ink（粒の色）・strength（濃さ）
function makeTexture(design, seedOf) {
  return (id, { w, h, dpi = 150, ink = "#26201C", strength = 0.9 } = {}) => {
    const { createNoise2D } = art("texture");
    if (!(w > 0 && h > 0)) throw new Error("gen.texture：w・h（質感を置く範囲の大きさ）を書いてください");
    const px = design.format?.unit === "px", W = px ? Math.round(w) : Math.ceil((w / 25.4) * dpi - 1e-6), H = px ? Math.round(h) : Math.ceil((h / 25.4) * dpi - 1e-6);   // mm は切り上げ（丸めると 149.98dpi になり「粗め」の注意が出る）
    if (W * H > 30e6) throw new Error(`gen.texture：画像が大きすぎます（${W}×${H}）。dpi を下げてください`);
    const sd = seedOf(id), n1 = createNoise2D(rng(sd)), n2 = createNoise2D(rng(sd + 1)), n3 = createNoise2D(rng(sd + 2)), r = rng(sd + 3);
    const fb = (n, x, y, o) => { let v = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { v += a * n(x * f, y * f); f *= 2; a *= 0.5; } return v / (1 - 0.5 ** o); };
    const m = /^#?([0-9a-f]{6})$/i.exec(ink) || [0, "26201C"], c = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
    const u = (dpi / 150) * (px ? 0.6 : 1), data = Buffer.alloc(W * H * 4);   // 粒の大きさを dpi に合わせる
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const fiber = Math.max(0, fb(n1, x / (90 * u), y / (7 * u), 3)) * 0.55, blot = (fb(n2, x / (260 * u), y / (260 * u), 3) + 1) * 0.5;
      const fine = r() ** 3, spot = Math.max(0, n3(x / (3.2 * u), y / (3.2 * u))) ** 6 * 0.9;
      const a = Math.min(1, (fiber * 0.18 + blot * 0.06 + fine * 0.16 + spot * 0.25) * strength), o = (y * W + x) * 4;
      data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = Math.round(a * 255);
    }
    return { png: { w: W, h: H, data } };
  };
}

export function makeGen(design, seeds = new Map(), { dir, params: used = new Map(), defaults: usedDefaults = new Map(), reads, notes } = {}) {
  // 読み込んだファイル（tools/generate.mjs が gen.inputs に記録する）
  const track = (file) => reads?.add(file instanceof URL ? fileURLToPath(file) : resolve(file));
  const digits = digitsOf(design), round = rounder(digits);
  const W = design.format?.unit === "px" ? design.format.widthPx : null;
  // 割合（透明度・グラデーションの位置・ノイズの細かさ・合成の係数）は長さではないので、紙面の単位によらず小数3桁で残す
  // （px の紙面の1桁で丸めると、opacity 0.06 が 0.1 になり、A4 と SNS で同じ作風の見た目が変わる）
  const fmt = (k, v) => (typeof v === "number" ? (RATIO_ATTRS.has(k) ? roundRatio(v) : round(v)) : k === "d" || k === "points" ? roundPath(v, digits) : v);
  // SVG の要素を1つ文字にする。数と path は丸める。使えないタグ・文字はその場でエラー
  const el = (tag, attrs = {}, inner = "") => {
    if (tag === "text" || tag === "tspan" || !ALLOWED.has(tag)) throw new Error(`gen.el：<${tag}> は custom に書けません`);
    const a = Object.entries(attrs).filter(([, v]) => v !== undefined && v !== null && v !== false).map(([k, v]) => ` ${k}="${esc(fmt(k, v))}"`).join("");
    return inner ? `<${tag}${a}>${inner}</${tag}>` : `<${tag}${a}/>`;
  };
  // 要素 id ごとの種。同じ id なら何度呼んでも同じ種
  const seed = (id) => { const s = seedFor(design, id); seeds.set(id, s); return s; };
  let geo, sketch, field;
  const geoOf = () => (geo ??= makeGeo(digits));
  const fieldOf = () => (field ??= makeField(design, geoOf));
  const screen = makeScreen(design, geoOf, el, round, seed), noise = makeNoise(seed);
  // 点の列から path の d を作る（closed で閉じる）
  const poly = (pts, closed = false) => pts.map((p, i) => `${i ? "L" : "M"}${round(p[0])},${round(p[1])}`).join(" ") + (closed ? " Z" : "");
  const kit = makeKit(design, { geoOf, screen, el, fieldOf, noise, brush: makeBrush(round), color: makeColor(round), rng: (id) => rng(seed(id)), poly });
  const texture = makeTexture(design, seed);
  const recipe = {
    riso: makeRiso(kit), ligne: makeLigne(kit), woodcut: makeWoodcut(kit), pop: makePop(kit),
    duotone: makeDuotone(kit), memphis: makeMemphis(kit), halftone: makeHalftone(kit), psychedelic: makePsychedelic(kit),
    nouveau: makeNouveau(kit), synthwave: makeSynthwave(kit), cyberpunk: makeCyberpunk(kit), pixel: makePixel(kit), glass: makeGlass(kit),
    artdeco: makeArtdeco(kit), streamline: makeStreamline(kit), memphisDesign: makeMemphisDesign(kit), constructivism: makeConstructivism(kit), afrofuturism: makeAfrofuturism(kit),
    collage: makeCollage(kit), punk: makePunk(kit), grunge: makeGrunge(kit), wabisabi: makeWabisabi(kit), chicano: makeChicano(kit),
    glitch: makeGlitch(kit), clay: makeClay(kit), chrome: makeChrome(kit), baroque: makeBaroque(kit),
    expressionism: makeExpressionism(kit), ethereal: makeEthereal(kit), isometric: makeIsometric(kit),
  };
  Object.assign(recipe, clipToArea(recipe, kit));   // 紙面の一部（area）に描くときは、地を area で切り抜く
  recipe.preset = makePreset(recipe, { read: (f) => readFileSync(f, "utf8"), track });
  return {
    LIB, digits, round, unit: design.format?.unit === "px" ? "px" : "mm", widthPx: W,
    // Paper.js・Rough.js は使うときだけ読み込む
    get geo() { return (geo ??= makeGeo(digits)); },
    get sketch() { return (sketch ??= makeSketch(design, digits, () => (geo ??= makeGeo(digits)), track)); },
    seed,
    rng: (id) => rng(seed(id)),
    // 作り方の条件：design.json の要素の gen.params に書いた値を、スクリプトの初期値に重ねて返す（その値が gen.params に記録される）
    // 利用者の「線を減らして」は、design.json の gen.params の数を変えて作り直す。初期値と違う種類の値・初期値にない名前はエラー
    // 前回の初期値（gen.defaults）も記録する。記録の値が前回の初期値のままなら、スクリプトの新しい初期値に切り替える
    // （スクリプトの初期値を直しても、記録の値が勝って絵が変わらないのを防ぐ）。利用者が変えた値はそのまま使い、初期値も変わっていたら注意する
    params: (id, defaults = {}) => {
      const el = (design.layers || []).flatMap((l) => l.elements || []).find((x) => x.id === id), stored = { ...(el?.gen?.params || {}) }, prev = el?.gen?.defaults;
      for (const [k, v] of Object.entries(stored)) {
        if (!(k in defaults)) throw new Error(`gen.params：「${id}」の条件「${k}」はスクリプトにありません（使える条件：${Object.keys(defaults).join("・") || "なし"}）`);
        if (typeof v !== typeof defaults[k] || Array.isArray(v) !== Array.isArray(defaults[k])) throw new Error(`gen.params：「${id}」の条件「${k}」は ${Array.isArray(defaults[k]) ? "並び" : typeof defaults[k]} で書いてください（いまは ${JSON.stringify(v)}）`);
        const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
        if (same(v, defaults[k])) continue;
        if (prev && k in prev) {
          if (same(v, prev[k])) delete stored[k];   // 前回の初期値のまま → 新しい初期値を使う
          else if (!same(prev[k], defaults[k])) notes?.push(`gen.params：「${id}」の「${k}」は design.json に書いた ${JSON.stringify(v)} を使いました（スクリプトの初期値も ${JSON.stringify(prev[k])} → ${JSON.stringify(defaults[k])} に変わっています。初期値を使うなら design.json の gen.params からこの条件を消してください）`);
        } else notes?.push(`gen.params：「${id}」の「${k}」は design.json に記録された ${JSON.stringify(v)} を使いました（スクリプトの初期値は ${JSON.stringify(defaults[k])}。初期値を使うなら design.json の gen.params からこの条件を消してください）`);
      }
      const p = { ...defaults, ...stored };
      used.set(id, p);
      usedDefaults.set(id, { ...defaults });
      return p;
    },
    roundPath: (d) => roundPath(d, digits),
    el,
    // 点の列から path の d を作る（closed で閉じる）
    poly,
    check: checkSvg,
    // アートの表現の部品（使う前に tools/generate.mjs が loadArt() で道具を読み込む）
    brush: makeBrush(round),
    curve: curvePoints,
    color: makeColor(round),
    noise,
    stipple: makeStipple(design, dir, seed, round, track),
    texture,
    // 全体にかける仕上げ（質感の層）：紙の粒・繊維・焼け・網目・粒子・周辺・光漏れと、その組（印刷・版画・紙・画面・写真・フィルム）（tools/gen_finish.mjs）
    finish: makeFinish(el, texture, hash),
    // 場（内側が負の数の関数）から形を取り出す・部品をなめらかに溶け合わせる（tools/gen_field.mjs）
    get field() { return fieldOf(); },
    // 写真を読み、色の見本で部位の形にする・明るさを陰の濃さとして読む（tools/gen_field.mjs）
    photo: (src, box, opts) => makePhoto(design, dir, fieldOf(), art, track)(src, box, opts),
    // 刷りの表現：網点・線の網を形の中に並べる・版ずれと乗算の重ね刷り（tools/gen_screen.mjs）
    screen,
    // 絵を切ってずらす：窓（形）ごとに中の絵をずらす・窓ごと動かす（tools/gen_slice.mjs。グリッチアート・サイバーパンクの帯のずれ）
    slice: kit.slice,
    // 平らな形を立体として陰を付ける：縁から丸く盛り上がる面の向き → 光・つや・映り込みの値 → 段ごとの形で塗る（tools/gen_volume.mjs。クレイ・クローム・バロック）
    volume: kit.volume,
    // 形・人物をゆがめる：渦・波・傾けて伸ばす写しを、形や gen.figure の人物（部位・関節・陰ごと）にかける（tools/gen_warp.mjs。表現主義）
    warp: kit.warp,
    // 立体の投影（アイソメトリック）：世界の (x, y, z) → 紙面、箱・床の升目・円柱・円錐・立てた板の影・足もとを床に合わせる（tools/gen_iso.mjs）
    iso: kit.iso,
    // 下絵（関節で区切った塗り分け図）から人物の部位・まとまり・関節・陰の濃さを取り出す（tools/gen_figure.mjs）
    figure: (src, box, opts) => makeFigure(design, makePhoto(design, dir, fieldOf(), art, track), geoOf, fieldOf, (m) => notes?.push(m))(src, box, opts),
    // 人物以外（商品・物・動物・植物）の塗り分け図から部分の形を取り出す。作風の部品（gen.recipe）にそのまま渡せる（tools/gen_figure.mjs）
    motif: (src, box, opts) => makeMotif(design, makePhoto(design, dir, fieldOf(), art, track), geoOf, fieldOf, (m) => notes?.push(m))(src, box, opts),
    // 作風の部品：gen.figure の人物をその作風で描く（tools/recipes/。リゾグラフは版ごとの中身、ほかは { 地, 人物 } を返す。額縁・走査線などがある部品は 前 も）
    // preset(人物, 名前, 上書き)：作風の条件の組（styles/recipe_presets.json）で描く
    recipe,
  };
}
