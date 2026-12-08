// 背景を消した写真のふちを整える：PNG の不透明度から外形を取り、image 要素の clip.d（紙面の座標）に書く（Windows / Mac 共通）
// ふちに残ったにじみ・半透明の縁を、外形の内側でまっすぐ・なめらかに切り落とす（docs/parts.md の「写真の見せ方」）
// 使い方（graphics_template フォルダで）：
//   node tools/photo_clip.mjs <作品名> <要素名>            … 外形を計算して、点の数と clip の大きさを出す（design.json は変えない）
//   node tools/photo_clip.mjs <作品名> <要素名> --apply    … design.json のその要素の clip に { "d": … } を書く（前の clip は置き換える）
//   --threshold 245 … 外形の境にする不透明度（0〜255。初期 245。大きいほど内側で切る）
//   --fair 1.5      … 外形の芯をならす幅（紙面の単位。A4 は mm で初期 1.5、SNS は px で初期 6）。まっすぐな辺はまっすぐに、ゆるい曲線は曲線のまま残る。
//                     芯より内側へ食い込んだくぼみ・段差（にじみの欠け）は、その深さの分だけ芯を内側へ、なめらかに寄せて切り落とす
//   --smooth 0.1    … 縁の画素の段差を先にならす幅（A4 は mm で初期 0.1、SNS は px で初期 0.4）
//   --inset 0.05    … 外形全体を内側へ寄せる幅（A4 は mm で初期 0.05、SNS は px で初期 0.2）
//   --corner 35     … 角（切っ先・箱の角・つなぎ目）とみなす曲がり（度。初期 35。輪郭の上で、前後に fair の2倍の長さの向きの差で測る。腕を倍にしても曲がりがあまり増えない所だけ＝丸い縁は角にしない）。角はならさずに尖らせたまま残す
// 写真は PNG（背景が透明なもの）だけ。いちばん大きな外形だけを使う（取っ手の穴など、内側の抜けは clip にしない）
// 書いたら node tools/build.mjs で組み、node tools/zoom.mjs で**ふちを一周すべて**拡大して確かめる
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { fail, loadDesign } from "./lib.mjs";
import { readPng } from "./png.mjs";

// マーチングスクエア：不透明度 thr の等高線を、画素の間を補間して引く。戻り値は閉じた輪郭（[x, y] の列。画素の座標）の一覧
export function contours(alpha, w, h, thr) {
  const A = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : alpha[y * w + x]);
  // 辺の名前：横の辺 "h,x,y"（(x,y)–(x+1,y)）・縦の辺 "v,x,y"（(x,y)–(x,y+1)）。画素の中心を格子点とみなす
  const pt = (kind, x, y) => {
    const a = A(x, y), b = kind === "h" ? A(x + 1, y) : A(x, y + 1), t = (thr - a) / (b - a || 1e-9);
    return kind === "h" ? [x + t, y] : [x, y + t];
  };
  const next = new Map(), pos = new Map();
  const seg = (e1, e2) => { next.set(e1, e2); };
  for (let y = -1; y < h; y++) for (let x = -1; x < w; x++) {
    const tl = A(x, y) >= thr, tr = A(x + 1, y) >= thr, br = A(x + 1, y + 1) >= thr, bl = A(x, y + 1) >= thr;
    const c = (tl ? 8 : 0) | (tr ? 4 : 0) | (br ? 2 : 0) | (bl ? 1 : 0);
    if (c === 0 || c === 15) continue;
    const T = `h,${x},${y}`, B = `h,${x},${y + 1}`, L = `v,${x},${y}`, R = `v,${x + 1},${y}`;
    for (const [k, kind, X, Y] of [[T, "h", x, y], [B, "h", x, y + 1], [L, "v", x, y], [R, "v", x + 1, y]]) if (!pos.has(k)) pos.set(k, [kind, X, Y]);
    // 内側（不透明）を右手に見て進む向きで、辺どうしをつなぐ
    const center = (A(x, y) + A(x + 1, y) + A(x + 1, y + 1) + A(x, y + 1)) / 4 >= thr;
    switch (c) {
      case 1: seg(L, B); break; case 2: seg(B, R); break; case 3: seg(L, R); break; case 4: seg(R, T); break;
      case 5: if (center) { seg(L, T); seg(R, B); } else { seg(L, B); seg(R, T); } break;
      case 6: seg(B, T); break; case 7: seg(L, T); break; case 8: seg(T, L); break; case 9: seg(T, B); break;
      case 10: if (center) { seg(T, R); seg(B, L); } else { seg(T, L); seg(B, R); } break;
      case 11: seg(T, R); break; case 12: seg(R, L); break; case 13: seg(R, B); break; case 14: seg(B, L); break;
    }
  }
  const loops = [], seen = new Set();
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const loop = [];
    let k = start;
    while (k && !seen.has(k)) { seen.add(k); const [kind, x, y] = pos.get(k); loop.push(pt(kind, x, y)); k = next.get(k); }
    if (loop.length > 2) loops.push(loop);
  }
  return loops;
}

const area = (p) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;

// 点を間引く（Ramer–Douglas–Peucker）。残した点の番号を返す。閉じた輪郭は、いちばん離れた2点で2つに分けて間引く
function rdpIdx(pts, i0, i1, eps, out) {
  const a = pts[i0], b = pts[i1 % pts.length], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1e-9;
  let mi = -1, md = 0;
  for (let i = i0 + 1; i < i1; i++) { const p = pts[i % pts.length], d = Math.abs(dy * p[0] - dx * p[1] + b[0] * a[1] - b[1] * a[0]) / len; if (d > md) { md = d; mi = i; } }
  if (mi < 0 || md <= eps) return;
  rdpIdx(pts, i0, mi, eps, out); out.push(mi); rdpIdx(pts, mi, i1, eps, out);
}
function keyPoints(loop, eps) {
  let far = 0, fd = 0;
  for (let i = 1; i < loop.length; i++) { const d = Math.hypot(loop[i][0] - loop[0][0], loop[i][1] - loop[0][1]); if (d > fd) { fd = d; far = i; } }
  const out = [0];
  rdpIdx(loop, 0, far, eps, out); out.push(far); rdpIdx(loop, far, loop.length, eps, out);
  return out;
}

// 点の列をならす（周りの点の重み付き平均。sigma は点の数）。閉じていない列は、端に近いほど幅を狭め、端の点は動かさない
function fair(P, sigma, closed) {
  const m = P.length;
  if (sigma < 0.5) return P.map((p) => [...p]);
  return P.map((p, i) => {
    const sg = closed ? sigma : Math.min(sigma, Math.min(i, m - 1 - i) / 2.5);
    if (sg < 0.5) return [...p];
    const R = Math.ceil(sg * 2.5);
    let x = 0, y = 0, sw = 0;
    for (let j = -R; j <= R; j++) {
      const q = P[closed ? (((i + j) % m) + m) % m : Math.max(0, Math.min(m - 1, i + j))], wt = Math.exp(-(j * j) / (2 * sg * sg));
      x += q[0] * wt; y += q[1] * wt; sw += wt;
    }
    return [x / sw, y / sw];
  });
}
// 数の列をならす（窓 W の最大値 → 重み付き平均）。くぼみの深さを、まわりへなめらかに広げる
function spread(v, W, closed) {
  const m = v.length, at = (i) => v[closed ? ((i % m) + m) % m : Math.max(0, Math.min(m - 1, i))];
  const mx = v.map((_, i) => { let x = 0; for (let j = -W; j <= W; j++) x = Math.max(x, at(i + j)); return x; });
  const sg = Math.max(0.5, W / 2), R = Math.ceil(sg * 2.5), atm = (i) => mx[closed ? ((i % m) + m) % m : Math.max(0, Math.min(m - 1, i))];
  return mx.map((_, i) => { let s = 0, sw = 0; for (let j = -R; j <= R; j++) { const wt = Math.exp(-(j * j) / (2 * sg * sg)); s += atm(i + j) * wt; sw += wt; } return s / sw; });
}

// 外形の芯を作り、くぼみの分だけ内側へ寄せた点の列（閉じた輪郭を角で分けた区間ごと）を返す。座標は写真の画素
//   S：輪郭の点（画素の段差をならしたもの）、inside(x, y)：その点が写真の中か
//   arm：角を測る腕の長さ（点の数）、corner：角とみなす曲がり（度）、fairS：芯をならす幅、win：くぼみを広げる窓、inset：全体を寄せる幅
export function innerRuns(S, inside, { arm, corner, fairS, win, inset }) {
  const N = S.length, P = (i) => S[((i % N) + N) % N];
  // 角：前後 arm 点（芯をならす幅の2倍の長さ）の向きの差が corner 度より大きい点のうち、近くでいちばん曲がる点。
  // 腕が長いので、くぼみの縁の短い折れは角にならない。大きくならした芯の上で測ると、鋭い角も鈍って見えて拾えない
  const turnBy = (i, r) => {
    const a = P(i - r), b = P(i), c = P(i + r), v1 = [b[0] - a[0], b[1] - a[1]], v2 = [c[0] - b[0], c[1] - b[1]];
    return Math.abs((Math.atan2(v1[0] * v2[1] - v1[1] * v2[0], v1[0] * v2[0] + v1[1] * v2[1]) * 180) / Math.PI);
  };
  // 曲がりが1点に集まっている所だけを角にする：腕を倍にしても曲がりがほとんど増えない（なめらかな曲線は、腕を倍にすると曲がりもほぼ倍になる）
  const turn = (i) => { const t1 = turnBy(i, arm), t2 = turnBy(i, Math.min(2 * arm, Math.floor(N / 3))); return t1 > 0.6 * t2 ? t1 : 0; };
  const T = S.map((_, i) => turn(i)), cs = [];
  for (let i = 0; i < N; i++) {
    if (T[i] <= corner) continue;
    let best = true;
    for (let j = -arm; j <= arm && best; j++) if (j && (T[((i + j) % N + N) % N] > T[i] || (T[((i + j) % N + N) % N] === T[i] && j < 0))) best = false;
    if (best) cs.push(i);
  }
  // 角の点そのものは、ならす前の輪郭の点（尖ったまま）を使う
  const Sp = (i) => S[((i % N) + N) % N];
  const runs = cs.length ? cs.map((c, k) => { const e = cs[(k + 1) % cs.length], len = ((e - c + N) % N) || N, out = []; for (let t = 0; t <= len; t++) out.push(Sp(c + t)); return { pts: out, closed: false }; })
    : [{ pts: S.map((p) => [...p]), closed: true }];
  return { closed: !cs.length, runs: runs.map(({ pts, closed }) => {
    const m = pts.length, H = fair(pts, fairS, closed);
    // 芯の内向きの法線（前後の点の向きに直角で、写真の中を向くほう）
    const nrm = H.map((h, i) => {
      const a = H[closed ? (i - 2 + m) % m : Math.max(0, i - 2)], b = H[closed ? (i + 2) % m : Math.min(m - 1, i + 2)];
      const tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1, nx = -ty / l, ny = tx / l;
      return inside(h[0] + nx * 2, h[1] + ny * 2) ? [nx, ny] : [-nx, -ny];
    });
    // くぼみの深さ：元の輪郭が芯より内側に入り込んだ量
    const dev = pts.map((p, i) => Math.max(0, (p[0] - H[i][0]) * nrm[i][0] + (p[1] - H[i][1]) * nrm[i][1]));
    const D = spread(dev, win, closed);
    return H.map((h, i) => {
      const taper = closed ? 1 : Math.min(1, Math.min(i, m - 1 - i) / Math.max(1, win));   // 角の近くは寄せない（角を尖らせたまま残す）
      const d = (D[i] + inset) * taper;
      return [h[0] + nrm[i][0] * d, h[1] + nrm[i][1] * d];
    }).map((p, i) => (closed || (i > 0 && i < m - 1) ? p : pts[i]));
  }) };
}

// 点の列を Catmull-Rom の曲線（3次ベジエ）でつなぐ。closed でなければ両端の接線は列の中だけで決める
function bezier(pts, closed) {
  const m = pts.length, Q = (i) => (closed ? pts[((i % m) + m) % m] : pts[Math.max(0, Math.min(m - 1, i))]), out = [];
  for (let i = 0; i < (closed ? m : m - 1); i++) {
    const p0 = Q(i - 1), p1 = Q(i), p2 = Q(i + 1), p3 = Q(i + 2);
    out.push([[p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6], p2]);
  }
  return out;
}
const thin = (pts, eps, closed) => {
  if (closed) { const k = keyPoints(pts, eps); return k.map((i) => pts[i]); }
  // 始まりと終わりが同じ点（角が1か所だけの外形）は、いちばん離れた点で2つに分けて間引く
  const L = pts.length - 1;
  let far = L, fd = -1;
  if (Math.hypot(pts[L][0] - pts[0][0], pts[L][1] - pts[0][1]) < 1) for (let i = 1; i < L; i++) { const dd = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]); if (dd > fd) { fd = dd; far = i; } }
  const out = [0]; rdpIdx(pts, 0, far, eps, out);
  if (far < L) { out.push(far); rdpIdx(pts, far, L, eps, out); }
  out.push(L); return out.map((i) => pts[i]);
};

// 写真の画素の座標 → 紙面の座標（components/engine.js の image の置き方と同じ：box・fit・focus）
export function placeOf(e, w, h) {
  const b = e.box, fit = e.fit ?? "contain", focus = e.focus ?? [0.5, 0.5];
  const s = (fit === "cover" ? Math.max : Math.min)(b.w / w, b.h / h);
  return { x: b.x + (b.w - w * s) * focus[0], y: b.y + (b.h - h * s) * focus[1], s };
}

// 外形の clip.d を作る。戻り値 { d, points, loops, corners（角の数） }
//   smooth：画素の段差をならす幅・fairW：芯をならす幅・inset：全体を寄せる幅（どれも紙面の単位）・corner：角の曲がり（度）
export function photoClip(png, e, { threshold = 245, corner = 35, smooth, fair: fairW, inset } = {}) {
  const { w, h, data } = png, alpha = new Uint8Array(w * h);
  let transparent = false;
  for (let i = 0; i < w * h; i++) { alpha[i] = data[i * 4 + 3]; if (alpha[i] < 250) transparent = true; }
  if (!transparent) throw new Error("この写真には透明な所がありません。ふちを整える道具は、背景を消した PNG に使います");
  const loops = contours(alpha, w, h, threshold);
  if (!loops.length) throw new Error(`不透明度 ${threshold} 以上の所がありません（--threshold を下げてください）`);
  const main = loops.reduce((a, b) => (Math.abs(area(b)) > Math.abs(area(a)) ? b : a));
  const pl = placeOf(e, w, h), px = e.__px, u = (v) => v / pl.s;   // 紙面の単位 → 写真の画素
  const sm = smooth ?? (px ? 0.4 : 0.1), fw = fairW ?? (px ? 6 : 1.5), ins = inset ?? (px ? 0.2 : 0.05);
  // 輪郭の点はおよそ1画素おき。ならす幅・窓・腕は点の数で渡す
  const S = fair(main, u(sm), true);
  const inside = (x, y) => { const X = Math.round(x), Y = Math.round(y); return X >= 0 && Y >= 0 && X < w && Y < h && alpha[Y * w + X] >= threshold; };
  const { runs, closed } = innerRuns(S, inside, { arm: Math.max(2, Math.round(u(fw * 2))), corner, fairS: u(fw), win: Math.max(2, Math.round(u(fw * 3))), inset: u(ins) });
  const fine = Math.max(0.5, u(px ? 0.15 : 0.04));
  const fmt = (v) => String(+v.toFixed(2)), P = ([x, y]) => `${fmt(pl.x + (x + 0.5) * pl.s)},${fmt(pl.y + (y + 0.5) * pl.s)}`;
  let d = "", n = 0;
  runs.forEach((r, k) => {
    const isClosed = closed;
    const pts = thin(r, fine, isClosed);
    if (!k) d += `M${P(pts[0])}`;
    else d += ` L${P(pts[0])}`;
    for (const [c1, c2, p] of bezier(pts, isClosed)) d += ` C${P(c1)} ${P(c2)} ${P(p)}`;
    n += pts.length;
  });
  return { d: d + " Z", points: n, loops: loops.length, corners: closed ? 0 : runs.length };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), flag = (k, v) => { const i = args.indexOf(k); return i < 0 ? v : Number(args[i + 1]); };
  const [name, id] = args.filter((a, i) => !a.startsWith("--") && !["--threshold", "--corner", "--smooth", "--inset", "--fair"].includes(args[i - 1]));
  if (!name || !id) fail("使い方：node tools/photo_clip.mjs <作品名> <要素名> [--apply] [--threshold 245] [--fair 1.5] [--smooth 0.1] [--inset 0.05] [--corner 35]");
  const { dir } = loadDesign(name, { contents: false });
  const file = join(dir, "design.json"), design = JSON.parse(readFileSync(file, "utf8"));
  const e = design.layers.flatMap((l) => l.elements || []).find((x) => x.id === id) || fail(`要素「${id}」がありません（名札の名前で指定してください）`);
  if (e.type !== "image") fail(`要素「${id}」は写真（type: image）ではありません`);
  if (!e.box || e.box === "full") fail(`要素「${id}」の box は { x, y, w, h } で書いてください`);
  const src = design.images?.[e.src] || fail(`写真「${e.src}」が images にありません`);
  if (!/\.png$/i.test(src)) fail(`写真 ${src} は PNG ではありません。ふちを整える道具は、背景を消した PNG に使います`);
  const threshold = flag("--threshold", 245), corner = flag("--corner", 35), smooth = flag("--smooth", undefined), inset = flag("--inset", undefined), fairW = flag("--fair", undefined);
  if (!(threshold > 0 && threshold <= 255)) fail("--threshold は 1〜255 の数です");
  let r;
  try { r = photoClip(readPng(resolve(dir, src)), { ...e, __px: design.format?.unit === "px" }, { threshold, corner, smooth, inset, fair: fairW }); } catch (err) { fail(err.message); }
  console.log(`外形を取りました：「${id}」（不透明度 ${threshold} 以上・点 ${r.points} 個・角 ${r.corners} か所・clip ${(r.d.length / 1024).toFixed(1)}KB${r.loops > 1 ? `。外形は ${r.loops} つあり、いちばん大きなものを使います` : ""}）`);
  if (!args.includes("--apply")) { console.log("  design.json に書くときは --apply を付けてください"); process.exit(0); }
  if (e.clip) console.log(`  前の clip を置き換えます：${JSON.stringify(e.clip).slice(0, 80)}…`);
  e.clip = { d: r.d };
  writeFileSync(file, JSON.stringify(design, null, 2) + "\n");
  console.log(`  design.json の「${id}」に clip を書きました。node tools/build.mjs ${name} で組み、zoom.mjs でふちを一周確かめてください`);
}
