// 生成スクリプトの部品：場（gen.field）と写真（gen.photo）。tools/gen.mjs が gen に入れる
//
// 場（field）：紙面の (x, y) ごとに数を返す関数。形の内側が負、外側が正（縁が 0。値はおおよそ縁までの距離）
//   - 部品（棒・楕円・多角形）を「なめらかに溶け合わせて」足すと、継ぎ目のない有機的な形になる（関節・指の付け根・首）
//   - 写真の部位（gen.photo の regions）も場から輪郭を取り出して作る
//   - 等高線・波紋のように、値の段ごとに形を取り出すこともできる（levels）
// 写真（photo）：作品の写真（PNG）を読み、色の見本で部位に分けて形にする・明るさを陰の濃さとして読む
//   人物などの有機的な形は、コードで座標を書くより、利用者の写真から形を取るほうが自然になる
import { pageSize } from "./page.mjs";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { readPng } from "./png.mjs";

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);

// 紙面の大きさ（紙面の単位）。印刷用は mm、画面用は px
export function pageOf(design) {
  const f = design.format || {};
  const [w, h] = pageSize(f);
  return { w, h, px: f.unit === "px" };
}

// ─── 場 → 形（マーチングスクエア） ───
// 格子の上で場の値を読み、0 をまたぐ所を線でつないで輪にし、Paper.js の形にする（なめらかにして点を減らす）
// 輪は内側を同じ向きに回るように作り、exclude（偶奇）で重ねるので、穴（中の抜け）もそのまま形になる
function traceField(geo, f, { x0, y0, x1, y1, step, smooth, minArea, level = 0 }) {
  const nx = Math.ceil((x1 - x0) / step) + 1, ny = Math.ceil((y1 - y0) / step) + 1;
  if (nx * ny > 4e6) throw new Error(`gen.field：格子が細かすぎます（${nx}×${ny}）。step を大きくするか、box を小さくしてください`);
  const v = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const edge = i === 0 || j === 0 || i === nx - 1 || j === ny - 1;
    let val = f(x0 + i * step, y0 + j * step) - level;
    if (!Number.isFinite(val)) throw new Error(`gen.field：場の値が数ではありません（${val}。位置 ${x0 + i * step}, ${y0 + j * step}）`);
    if (val === 0) val = 1e-9;
    v[j * nx + i] = edge ? Math.max(val, 1e-6) : val;   // 枠の外は外側として閉じる
  }
  const P = (i, j) => [x0 + i * step, y0 + j * step];
  const next = new Map(), pts = new Map();
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const cs = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
    const vals = cs.map(([a, b]) => v[b * nx + a]), ins = vals.map((x) => x < 0), n = ins.filter(Boolean).length;
    if (n === 0 || n === 4) continue;
    // 辺 k は角 k と角 k+1 の間。辺の名前は格子の上で一つに決まる（隣の升目と同じ点を共有する）
    const key = (k) => { const a = cs[k], b = cs[(k + 1) % 4]; return a[1] === b[1] ? `h${Math.min(a[0], b[0])},${a[1]}` : `v${a[0]},${Math.min(a[1], b[1])}`; };
    const at = (k) => { const a = P(...cs[k]), b = P(...cs[(k + 1) % 4]), va = vals[k], t = va / (va - vals[(k + 1) % 4]); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
    // 向き：升目の角を時計回りにたどり、内→外へ出る辺から、外→内へ入る辺へ線を引く（どの升目でも同じ向きになり、輪がつながる）
    const add = (exit, entry) => { const A = key(exit), B = key(entry); pts.set(A, at(exit)); pts.set(B, at(entry)); next.set(A, B); };
    const crossing = [0, 1, 2, 3].filter((k) => ins[k] !== ins[(k + 1) % 4]);
    if (crossing.length === 2) {
      const [e1, e2] = crossing;
      if (ins[e1]) add(e1, e2); else add(e2, e1);
    } else {
      // 鞍点（対角だけが内側）：升目の中心の値で、どちらの角どうしがつながるかを決める
      const center = vals.reduce((a, b) => a + b) / 4 < 0;
      for (let k = 0; k < 4; k++) {
        if (ins[k] === center) continue;
        if (ins[k]) add(k, (k + 3) % 4); else add((k + 3) % 4, k);
      }
    }
  }
  const seen = new Set(), loops = [];
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const loop = [];
    for (let k = start; k && !seen.has(k); k = next.get(k)) { seen.add(k); loop.push(pts.get(k)); }
    if (loop.length < 4) continue;
    // 点を間引いて（RDP）から、点を通るなめらかな曲線にする。Paper.js の simplify は閉じた小さな輪を縮める（面積が 2 割減る）ので使わない
    const p = new geo.paper.Path({ segments: smooth > 0 ? densify(thin(loop, smooth), step * 4) : loop, closed: true });
    if (smooth > 0) p.smooth({ type: "catmull-rom", factor: 0.5 });
    if (Math.abs(p.area) >= minArea) loops.push(p);
  }
  if (!loops.length) return null;
  return loops.slice(1).reduce((a, p) => a.exclude(p, { insert: false }), loops[0]);
}

// 閉じた点の列を、形からのずれが tol 以下になるように間引く（Ramer-Douglas-Peucker。いちばん離れた2点で2つに分けて、それぞれに使う）
function thin(loop, tol) {
  if (loop.length < 8) return loop;
  const rdp = (pts) => {
    const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
    const st = [[0, pts.length - 1]];
    while (st.length) {
      const [i0, i1] = st.pop(), [ax, ay] = pts[i0], [bx, by] = pts[i1], ex = bx - ax, ey = by - ay, L = Math.hypot(ex, ey) || 1e-12;
      let md = -1, mi = -1;
      for (let i = i0 + 1; i < i1; i++) { const d = Math.abs((pts[i][0] - ax) * ey - (pts[i][1] - ay) * ex) / L; if (d > md) { md = d; mi = i; } }
      if (md > tol) { keep[mi] = 1; st.push([i0, mi], [mi, i1]); }
    }
    return pts.filter((_, i) => keep[i]);
  };
  let far = 0, fd = -1; for (let i = 1; i < loop.length; i++) { const d = (loop[i][0] - loop[0][0]) ** 2 + (loop[i][1] - loop[0][1]) ** 2; if (d > fd) { fd = d; far = i; } }
  const a = rdp(loop.slice(0, far + 1)), b = rdp([...loop.slice(far), loop[0]]);
  const out = [...a, ...b.slice(1, -1)];
  return out.length >= 4 ? out : loop;
}

// 距離の変換（Felzenszwalb）：target と違う値の格子から、いちばん近い target の格子までの距離の2乗。target の格子は 0
function edt(mask, nx, ny, target) {
  const INF = 1e20, g = new Float64Array(nx * ny);
  for (let k = 0; k < nx * ny; k++) g[k] = mask[k] === target ? 0 : INF;
  const n = Math.max(nx, ny), f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  const pass = (len, get, set) => {
    for (let q = 0; q < len; q++) f[q] = get(q);
    let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let q = 1; q < len; q++) {
      let sx = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (sx <= z[k]) { k--; sx = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = sx; z[k + 1] = Infinity;
    }
    k = 0;
    for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) ** 2 + f[v[k]]; }
    for (let q = 0; q < len; q++) set(q, d[q]);
  };
  for (let x = 0; x < nx; x++) pass(ny, (y) => g[y * nx + x], (y, val) => { g[y * nx + x] = val; });
  for (let y = 0; y < ny; y++) pass(nx, (x) => g[y * nx + x], (x, val) => { g[y * nx + x] = val; });
  return g;
}

// 長い辺に点を足す（間引いたあとの直線の辺が、なめらかな曲線にしたときにふくらまないように）
function densify(loop, max) {
  const out = [];
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i], b = loop[(i + 1) % loop.length], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / max);
    for (let k = 0; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}

export function makeField(design, geoOf) {
  const page = pageOf(design), px = page.px;
  const D = { step: px ? 3 : 0.4, smooth: px ? 0.6 : 0.08, minArea: px ? 40 : 0.4 };
  const boxOf = (b) => {
    const r = b ?? { x: 0, y: 0, w: page.w, h: page.h };
    if (!(r.w > 0 && r.h > 0)) throw new Error("gen.field：box は { x, y, w, h }（紙面の単位）で書いてください");
    return { x0: r.x, y0: r.y, x1: r.x + r.w, y1: r.y + r.h };
  };
  const opts = (o = {}) => ({ ...boxOf(o.box), step: o.step ?? D.step, smooth: o.smooth ?? D.smooth, minArea: o.minArea ?? D.minArea });
  const need = (fn, name) => { if (typeof fn !== "function") throw new Error(`gen.field.${name}：場（(x, y) → 数 の関数）を渡してください`); return fn; };
  // なめらかな最小（k の幅で溶け合う）。k が 0 以下なら角のある最小
  const smin = (a, b, k) => { if (k <= 0) return Math.min(a, b); const h = clamp(0.5 + (0.5 * (b - a)) / k); return b + (a - b) * h - k * h * (1 - h); };
  const field = {
    // ─ 形を取り出す ─
    // 場の内側（値が level より小さい所）の形。何もなければ null。opts：box・step（格子の間隔）・smooth（なめらかさ。点を減らす強さ）・minArea（これより小さい輪は捨てる）・level
    shape: (f, o = {}) => traceField(geoOf(), need(f, "shape"), { ...opts(o), level: o.level ?? 0 }),
    // 値の段ごとの形（等高線・波紋）。values の各値より内側の形を、同じ順に並べて返す（形がない段は null）
    levels: (f, values, o = {}) => { need(f, "levels"); if (!Array.isArray(values)) throw new Error("gen.field.levels：段の値を並びで渡してください"); const op = opts(o); return values.map((lv) => traceField(geoOf(), f, { ...op, level: lv })); },
    // ─ 部品（紙面の単位。内側が負） ─
    circle: ([cx, cy], r) => (x, y) => Math.hypot(x - cx, y - cy) - r,
    // 先細りの棒：a から b へ、半径 ra から rb へ（腕・脚・指・茎）
    capsule: (a, b, ra, rb = ra) => (x, y) => {
      const bx = b[0] - a[0], by = b[1] - a[1], qx = x - a[0], qy = y - a[1], L = bx * bx + by * by;
      const h = L ? clamp((qx * bx + qy * by) / L) : 0;
      return Math.hypot(qx - bx * h, qy - by * h) - (ra + (rb - ra) * h);
    },
    // 楕円（deg 度だけ回す）
    ellipse: ([cx, cy], rx, ry, deg = 0) => { const t = (deg * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t), m = Math.min(rx, ry); return (x, y) => {
      const dx = x - cx, dy = y - cy; return (Math.hypot((dx * c + dy * s) / rx, (-dx * s + dy * c) / ry) - 1) * m;
    }; },
    // 多角形（round で角を丸める＝外へ太らせる）
    poly: (pts, round = 0) => (x, y) => {
      let d = Infinity, inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [ax, ay] = pts[j], [bx, by] = pts[i], ex = bx - ax, ey = by - ay, wx = x - ax, wy = y - ay, L = ex * ex + ey * ey;
        const h = L ? clamp((wx * ex + wy * ey) / L) : 0;
        d = Math.min(d, Math.hypot(wx - ex * h, wy - ey * h));
        if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
      }
      return (inside ? -d : d) - round;
    },
    // ─ 組み合わせ ─
    // 足す：k の幅でなめらかに溶け合う（0 で角のある足し算）
    union: (k, ...fs) => { fs.forEach((f) => need(f, "union")); if (!fs.length) throw new Error("gen.field.union：足す場がありません"); return (x, y) => { let a = fs[0](x, y); for (let i = 1; i < fs.length; i++) a = smin(a, fs[i](x, y), k); return a; }; },
    // 引く・重なり（k でなめらかに）
    subtract: (f, g, k = 0) => { need(f, "subtract"); need(g, "subtract"); return (x, y) => -smin(-f(x, y), g(x, y), k); },
    intersect: (f, g, k = 0) => { need(f, "intersect"); need(g, "intersect"); return (x, y) => -smin(-f(x, y), -g(x, y), k); },
    // 太らせる（r が正）・細らせる（負）
    offset: (f, r) => { need(f, "offset"); return (x, y) => f(x, y) - r; },
    // 内か外か（(x, y) → true/false。gen.photo の inside・gen.geo.contains など）から、縁までの距離の場を作る（内側が負）
    // 格子（step 間隔）で数えてなめらかにつなぐ。写真の人型から波紋・等高線を広げるときなどに使う
    distance: (inside, o = {}) => {
      if (typeof inside !== "function") throw new Error("gen.field.distance：内か外かを返す関数（(x, y) → true/false）を渡してください");
      const { x0, y0, x1, y1 } = boxOf(o.box), st = o.step ?? D.step, nx = Math.ceil((x1 - x0) / st) + 1, ny = Math.ceil((y1 - y0) / st) + 1;
      if (nx * ny > 4e6) throw new Error(`gen.field.distance：格子が細かすぎます（${nx}×${ny}）。step を大きくしてください`);
      const inn = new Uint8Array(nx * ny);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) inn[j * nx + i] = inside(x0 + i * st, y0 + j * st) ? 1 : 0;
      const toOut = edt(inn, nx, ny, 0), toIn = edt(inn, nx, ny, 1);   // 外までの距離（内の点）・内までの距離（外の点）。格子の数の2乗
      const sd = new Float32Array(nx * ny);
      for (let k = 0; k < nx * ny; k++) sd[k] = (inn[k] ? -(Math.sqrt(toOut[k]) - 0.5) : Math.sqrt(toIn[k]) - 0.5) * st;
      return (x, y) => {
        const fx = clamp((x - x0) / st, 0, nx - 1.001), fy = clamp((y - y0) / st, 0, ny - 1.001), i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j, q = j * nx + i;
        const v = sd[q] * (1 - a) * (1 - b) + sd[q + 1] * a * (1 - b) + sd[q + nx] * (1 - a) * b + sd[q + nx + 1] * a * b;
        return v + Math.max(0, Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1)));   // 範囲の外は、範囲の端からの距離を足す
      };
    },
    // 縁の陰の濃さ 0〜1：光（dir の向きから来る）と反対側の縁ほど濃い。depth は丸みが回り込む深さ（紙面の単位）
    // 平塗りの形に、網点・斜線・粒の濃さとして使う（丸みが出る）
    light: (f, x, y, { dir = [-0.6, -0.8], depth = px ? 34 : 6, base = 0.06 } = {}) => {
      const v = f(x, y), e = px ? 1.5 : 0.25, gx = f(x + e, y) - f(x - e, y), gy = f(x, y + e) - f(x, y - e), g = Math.hypot(gx, gy) || 1;
      const L = Math.hypot(dir[0], dir[1]) || 1, facing = (gx * dir[0] + gy * dir[1]) / g / L;
      return clamp(base + clamp(1 + v / depth) * (0.5 - 0.55 * facing) * 1.1);
    },
  };
  return field;
}

// ─── 写真 ───
// 箱ぼかし（半径 r 画素）を2回かける（ガウスぼかしに近い）。端は端の値を延ばす
function blur(src, w, h, r) {
  if (r < 1) return src;
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h), n = 2 * r + 1;
  const pass = (a, b) => {
    for (let y = 0; y < h; y++) { const o = y * w; let s = a[o] * (r + 1); for (let k = 1; k <= r; k++) s += a[o + Math.min(w - 1, k)]; for (let x = 0; x < w; x++) { tmp[o + x] = s / n; s += a[o + Math.min(w - 1, x + r + 1)] - a[o + Math.max(0, x - r)]; } }
    for (let x = 0; x < w; x++) { let s = tmp[x] * (r + 1); for (let k = 1; k <= r; k++) s += tmp[Math.min(h - 1, k) * w + x]; for (let y = 0; y < h; y++) { b[y * w + x] = s / n; s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x]; } }
  };
  pass(src, out); const out2 = new Float32Array(w * h); pass(out, out2);
  return out2;
}

export function makePhoto(design, dir, field, artOf, track = () => {}) {
  const page = pageOf(design), px = page.px;
  return (src, box, o = {}) => {
    if (!dir) throw new Error("gen.photo：作品のフォルダが分かりません（tools/generate.mjs から使ってください）");
    if (!box || !(box.w > 0 && box.h > 0)) throw new Error("gen.photo：写真を置く範囲 box（{ x, y, w, h }、紙面の単位）を書いてください");
    const rel = design.images?.[src] ?? src, file = resolve(dir, rel);
    if (!existsSync(file)) throw new Error(`gen.photo：写真 ${rel} がありません`);
    track(file);
    const raw = readPng(file);
    // 大きな写真は縮めて読む（長い辺 maxSize 画素。平均を取る）
    // trim（初期 true）：透明な余白を切り詰めて、写っている物の範囲だけを置く
    let cx0 = 0, cy0 = 0, cx1 = raw.w, cy1 = raw.h;
    if (o.trim !== false) {
      cx0 = raw.w; cy0 = raw.h; cx1 = 0; cy1 = 0;
      for (let y = 0; y < raw.h; y++) for (let x = 0; x < raw.w; x++) if (raw.data[(y * raw.w + x) * 4 + 3] >= 128) { if (x < cx0) cx0 = x; if (x >= cx1) cx1 = x + 1; if (y < cy0) cy0 = y; if (y >= cy1) cy1 = y + 1; }
      if (cx1 <= cx0) throw new Error(`gen.photo：写真 ${rel} は全部が透明です`);
    }
    const RW = cx1 - cx0, RH = cy1 - cy0;
    const maxSize = o.maxSize ?? 900, k = Math.max(1, Math.ceil(Math.max(RW, RH) / maxSize)), w = Math.floor(RW / k), h = Math.floor(RH / k);
    const rgba = new Float32Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const acc = [0, 0, 0, 0];
      for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) { const q = ((cy0 + y * k + j) * raw.w + cx0 + x * k + i) * 4, a = raw.data[q + 3]; acc[0] += raw.data[q] * a; acc[1] += raw.data[q + 1] * a; acc[2] += raw.data[q + 2] * a; acc[3] += a; }
      const o4 = (y * w + x) * 4; rgba[o4 + 3] = acc[3] / (k * k * 255);
      for (let c = 0; c < 3; c++) rgba[o4 + c] = acc[3] ? acc[c] / acc[3] : 255;
    }
    // 置き方：縦横比を保って box の中央に（contain）。align: [横, 縦]（0〜1。初期 [0.5, 0.5]）で寄せる。fit: "cover" で box を埋める（はみ出しは使わない）
    const [ax, ay] = o.align ?? [0.5, 0.5], s = (o.fit === "cover" ? Math.max : Math.min)(box.w / w, box.h / h), ox = box.x + (box.w - w * s) * ax, oy = box.y + (box.h - h * s) * ay;
    const placed = { x: Math.max(box.x, ox), y: Math.max(box.y, oy), w: Math.min(box.w, w * s), h: Math.min(box.h, h * s) };
    const toPx = (x, y) => [(x - ox) / s - 0.5, (y - oy) / s - 0.5];
    const sample = (m, x, y, outside = 0) => {
      const [fx0, fy0] = toPx(x, y);
      if (fx0 < 0 || fy0 < 0 || fx0 > w - 1 || fy0 > h - 1) return outside;
      const i = Math.min(w - 2, Math.floor(fx0)), j = Math.min(h - 2, Math.floor(fy0)), fx = fx0 - i, fy = fy0 - j, q = j * w + i;
      return m[q] * (1 - fx) * (1 - fy) + m[q + 1] * fx * (1 - fy) + m[q + w] * (1 - fx) * fy + m[q + w + 1] * fx * fy;
    };
    const radius = (soft) => Math.max(0, Math.round(soft / s / 2));   // 紙面の単位 → 写真の画素（2回かけるので半分）
    const lumRaw = new Float32Array(w * h), alpha = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) { lumRaw[i] = (0.2126 * rgba[i * 4] + 0.7152 * rgba[i * 4 + 1] + 0.0722 * rgba[i * 4 + 2]) / 255; alpha[i] = rgba[i * 4 + 3]; }
    const lumCache = new Map(), lumOf = (soft) => { const r = radius(soft); if (!lumCache.has(r)) lumCache.set(r, blur(lumRaw, w, h, r)); return lumCache.get(r); };
    const defSoft = px ? 3 : 0.5;

    const photo = {
      box: placed,
      // 写真のある所（透明でない所）か
      inside: (x, y) => sample(alpha, x, y) >= 0.5,
      // 明るさ 0（黒）〜1（白）。soften でぼかして読む
      lum: (x, y, { soften = 0 } = {}) => sample(lumOf(soften), x, y, 1),
      // 陰の濃さ 0〜1：明るさが light 以上で 0、dark 以下で 1。steps で段に分ける（2 なら 0・0.5・1）。網点・斜線の濃さに使う
      tone: (x, y, { light = 0.85, dark = 0.3, soften = 0, steps = 0 } = {}) => {
        const t = clamp((light - sample(lumOf(soften), x, y, 1)) / (light - dark || 1e-6));
        return steps > 0 ? Math.round(t * steps) / steps : t;
      },
      // その位置の色（#rrggbb。soften の範囲の平均）。透明な所は null。部位の色の見本を、写真の場所から取るのに使う
      colorAt: (x, y, { soften = px ? 4 : 0.6 } = {}) => {
        const [fx, fy] = toPx(x, y), r = Math.max(0, Math.round(soften / s)), acc = [0, 0, 0, 0];
        for (let j = Math.round(fy) - r; j <= Math.round(fy) + r; j++) for (let i = Math.round(fx) - r; i <= Math.round(fx) + r; i++) {
          if (i < 0 || j < 0 || i >= w || j >= h) continue; const q = j * w + i, a = rgba[q * 4 + 3];
          acc[0] += rgba[q * 4] * a; acc[1] += rgba[q * 4 + 1] * a; acc[2] += rgba[q * 4 + 2] * a; acc[3] += a;
        }
        if (acc[3] < 0.5 * (2 * r + 1) ** 2) return null;
        return "#" + acc.slice(0, 3).map((v) => Math.round(v / acc[3]).toString(16).padStart(2, "0")).join("");
      },
      // 写真のおもな色（多い順）。regions の色の見本を決めるのに使う。{ color: "#rrggbb", share（割合 0〜1） }
      colors: (n = 6) => {
        const { culori } = artOf("photo");
        const P = [];
        for (let i = 0; i < w * h; i += 3) if (alpha[i] >= 0.5) { const c = culori.oklab({ mode: "rgb", r: rgba[i * 4] / 255, g: rgba[i * 4 + 1] / 255, b: rgba[i * 4 + 2] / 255 }); P.push([c.l, c.a, c.b]); }
        if (!P.length) throw new Error(`gen.photo：写真 ${rel} は全部が透明です`);
        let C = Array.from({ length: n }, (_, i) => P[Math.floor(((i + 0.5) * P.length) / n)].slice());
        const lab = P.map(() => 0);
        for (let it = 0; it < 12; it++) {
          const sum = C.map(() => [0, 0, 0, 0]);
          P.forEach((p, i) => { let b = 0, bd = Infinity; C.forEach((c, j) => { const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2; if (d < bd) { bd = d; b = j; } }); lab[i] = b; sum[b][0] += p[0]; sum[b][1] += p[1]; sum[b][2] += p[2]; sum[b][3]++; });
          C = C.map((c, j) => (sum[j][3] ? [sum[j][0] / sum[j][3], sum[j][1] / sum[j][3], sum[j][2] / sum[j][3]] : c));
        }
        const cnt = C.map((_, j) => lab.filter((b) => b === j).length);
        return C.map((c, j) => ({ color: culori.formatHex(culori.clampChroma({ mode: "oklab", l: c[0], a: c[1], b: c[2] }, "oklch")), share: Math.round((cnt[j] / P.length) * 1000) / 1000 })).filter((c) => c.share > 0).sort((a, b) => b.share - a.share);
      },
      // 部位の形：色の見本（名前 → 色か色の並び）でいちばん近い部位に画素を分け、ぼかしてから輪郭を取る。{ 名前: 形か null }
      // 部位どうしは隙間も重なりもなく接する（同じ境目を共有する）。写真の外と透明な所はどの部位にも入らない
      // opts：soften（まとめ具合。紙面の単位。大きいほど細部が消えて絵らしくなる。数か { 名前: 数 }）
      //       detail（細部を残す範囲 [{ x, y, w, h, soften }]。顔・手など。範囲の中は soften をこの値にする）
      //       islands（これより小さい島＝ロゴ・柄などを周りの部位に混ぜる。紙面の単位の面積。0 で混ぜない）
      //       lightWeight（色の近さで明るさの差をどれだけ見るか。初期 0.35。明るさで分けたい部位があるときは 1 へ）
      //       step・smooth・minArea（gen.field.shape と同じ）
      regions: (samples, opts = {}) => {
        const { culori } = artOf("photo");
        const names = Object.keys(samples || {});
        if (!names.length) throw new Error("gen.photo.regions：部位の色の見本を { 名前: \"#rrggbb\" } で書いてください（写真の色は colors() で調べられる）");
        const toLab = (hex) => { const c = culori.oklab(hex); if (!c) throw new Error(`gen.photo.regions：色「${hex}」が読めません（#rrggbb で書いてください）`); return [c.l, c.a, c.b]; };
        const refs = names.flatMap((nm, ci) => [].concat(samples[nm]).map((hex) => ({ ci, lab: toLab(hex) })));
        const cls = new Int8Array(w * h), lw = opts.lightWeight ?? 0.35;   // 明るさの差を軽く見る（同じ布の明るい所・暗い所を同じ部位にする）
        const detail = [].concat(opts.detail || []);
        for (const d of detail) if (!(d.w > 0 && d.h > 0 && d.soften >= 0)) throw new Error("gen.photo.regions：detail は [{ x, y, w, h, soften }]（紙面の単位）で書いてください");
        for (let i = 0; i < w * h; i++) {
          if (alpha[i] < 0.5) { cls[i] = -1; continue; }
          const c = culori.oklab({ mode: "rgb", r: rgba[i * 4] / 255, g: rgba[i * 4 + 1] / 255, b: rgba[i * 4 + 2] / 255 });
          let b = 0, bd = Infinity;
          for (const r of refs) { const d = lw * (c.l - r.lab[0]) ** 2 + (c.a - r.lab[1]) ** 2 + (c.b - r.lab[2]) ** 2; if (d < bd) { bd = d; b = r.ci; } }
          cls[i] = b;
        }
        // 小さな島（ロゴ・柄・映り込み）を、周りでいちばん多い部位に混ぜる。detail の範囲の中の島（目・口など）は残す
        const islandPx = (opts.islands ?? (px ? 120 : 3)) / (s * s);
        if (islandPx >= 1) {
          const lab = new Int32Array(w * h).fill(-1), stack = [];
          const inDetail = (i) => { const X = ox + ((i % w) + 0.5) * s, Y = oy + (Math.floor(i / w) + 0.5) * s; return detail.some((d) => X >= d.x && X <= d.x + d.w && Y >= d.y && Y <= d.y + d.h); };
          for (let st = 0; st < w * h; st++) {
            if (lab[st] >= 0 || cls[st] < 0) continue;
            const c0 = cls[st], comp = [], nb = new Map();
            lab[st] = st; stack.push(st);
            while (stack.length) {
              const i = stack.pop(); comp.push(i);
              const x = i % w, y = (i - x) / w;
              for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
                if (j < 0) continue;
                if (cls[j] === c0) { if (lab[j] < 0) { lab[j] = st; stack.push(j); } }
                else nb.set(cls[j], (nb.get(cls[j]) || 0) + 1);
              }
            }
            if (comp.length >= islandPx || !nb.size || inDetail(comp[0])) continue;
            const into = [...nb].sort((a, b) => b[1] - a[1])[0][0];
            if (into >= 0) for (const i of comp) cls[i] = into;
          }
        }
        const softOf = (nm) => (typeof opts.soften === "object" ? opts.soften?.[nm] ?? defSoft : opts.soften ?? defSoft);
        // 部位ごと（＋写真の外＝背景）の 0/1 の面をぼかす。detail の範囲は別のぼかしで読み、縁でなめらかにつなぐ
        const masks = [...names.map((_, ci) => ci), -1].map((ci) => { const m = new Float32Array(w * h); for (let i = 0; i < w * h; i++) m[i] = cls[i] === ci ? 1 : 0; return m; });
        const soft = [...names.map(softOf), defSoft];
        const base = masks.map((m, i) => blur(m, w, h, radius(soft[i])));
        const fine = detail.map((d) => masks.map((m) => blur(m, w, h, radius(d.soften))));
        const weight = (d, x, y) => { const f = Math.max(0.5, Math.min(d.w, d.h) * 0.15); return clamp(Math.min(x - d.x, d.x + d.w - x, y - d.y, d.y + d.h - y) / f + 0.5); };
        const val = (k, x, y) => {
          let v = sample(base[k], x, y, k === masks.length - 1 ? 1 : 0);
          detail.forEach((d, di) => { const t = weight(d, x, y); if (t > 0) v = v * (1 - t) + sample(fine[di][k], x, y, k === masks.length - 1 ? 1 : 0) * t; });
          return v;
        };
        const o2 = { box: placed, step: opts.step, smooth: opts.smooth, minArea: opts.minArea };
        return Object.fromEntries(names.map((nm, k) => [nm, field.shape((x, y) => {
          const mine = val(k, x, y); let other = 0;
          for (let j = 0; j < masks.length; j++) if (j !== k) other = Math.max(other, val(j, x, y));
          return other - mine;
        }, o2)]));
      },
    };
    return photo;
  };
}
