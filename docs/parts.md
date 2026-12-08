# 部品の早見表（自由構成で layers を書くとき）

自由構成で design.json の `layers` を一から書くときに読む。components/engine.js は読まなくてよい。単位は A4 などの印刷用が mm（文字の大きさだけ pt）、SNS 用が px。

## layers の形

```json
"layers": [
  { "id": "文字", "elements": [ … ] },
  { "id": "装飾", "elements": [ … ] },
  { "id": "絵", "elements": [ … ] },
  { "id": "フッター", "elements": [ … ] },
  { "id": "背景", "elements": [ … ] }
]
```

- **上に書いたものが手前**（層の並びも、層の中の要素の並びも）。層は「文字・装飾・絵・フッター・背景」を基本にし、要るときは足す。層は SVG で、レイヤーとして開ける。
- 要素の `id` は日本語の名前にする（名札に出る。利用者が「価格表示を大きく」と言える名前）。同じ名前は使えない。
- `colors` に色の名前と値（`#RRGGBB`）、`fonts` に役割と書体（`{ "family": "Noto Sans JP", "weight": 900 }`）を書き、要素からは名前で呼ぶ。太さは書体に入っているものだけ（入っていない太さは画面では近い太さで出るが、くり抜き・画像入りの文字は輪郭が取れない。build が △ で知らせる。入っている太さは fonts/fonts.css）。書体は fonts/ にあるものだけ：Noto Sans JP・Zen Maru Gothic・Zen Old Mincho・Mochiy Pop One・Dela Gothic One・Klee One・Montserrat・Bebas Neue・Bangers（アメコミ風）・Teko・Playfair Display・Space Mono（欧文の書体は日本語を表示できない）。
- 店の情報とロゴのフッターは、形式の決まった形を使ってよい（`node tools/catalog.mjs footer <形式id>` で出る）。使うときは colors に `footer`（帯の地）・`footerMain`（店の名前）・`footerText`（販売元）を入れる。会社のロゴは黒いので、帯の地は明るい色にする。

## どの部品にも使える指定

| 指定 | 意味 |
|---|---|
| `rotate` | 傾き（度。＋で時計回り）。box の中心で回る。検査は傾けた後の範囲で行う |
| `opacity` | 透明度（0〜1）。文字の要素は 0.05 以下で検査のエラー、0.4 未満で注意（承認した文言を見えなくしない） |
| `clip` | 切り抜き。`{ "x", "y", "w", "h", "radius" }`（角丸の四角）・`{ "cx", "cy", "r" }`（円）・`{ "d": "M…Z" }`（SVG の path。斜め・曲線の境目に）。座標は紙面の座標。`rotate` を付けると切り抜きの形も一緒に回る。文字の要素がすべて隠れるとエラー、1割を超えて隠れると注意（同じ文言の要素を2つに分けて見せるときは、合わせて見えていればよい） |
| `panel` | 台紙。文字の後ろに角丸の四角を敷く：`{ "fill", "radius", "pad"（box からの余白）, "stroke", "strokeWidth", "shadow": true }`。同じ要素の中に描くので、`rotate` で一緒に傾く。ステッカー風・絵の上の文字に |
| `on` | 文字の下にある色の名前。読みやすさの検査は、文字を除いた紙面を実際に描いて下の色と比べるので、ふつうは書かなくてよい（描けないときと、縁取りのある文字だけ on・縁の色で比べる） |
| `allowOverlap` | 文字どうし・絵との重なりを、意図したものとして許す |
| `sketch` | 手描き風。`rect`・`circle`・`arrow`・`ribbon`・`badge` の形と、台紙（`panel`）の縁を手描きの線で描き直す。`"marker"` のようにひな形の名前だけ書くか、`{ "preset", "outline"（縁の線の色）, "hatch"（形の中の斜線の色）, "seed", "strokeWidth", "roughness", "hachureGap", … }`。ひな形は `pencil-soft`（やわらかい鉛筆）・`marker`（太いマーカー）・`chalk`（黒板のチョーク）・`crosshatch`（細い線の網掛け）・`stipple`（点描。hatch には使えない）。長さは mm。形の正確な塗りは残るので、文字の読みやすさの検査は今までどおり。縁の線の色は、初期は元の線の色（線がなければ塗りの色）。白い台紙は `outline` を書かないと手描きの縁がほとんど見えない。形を変えたいときだけ `seed` を書く（初期は要素の名前から決まり、毎回同じ） |

## 文字の部品（商品情報は必ず bind）

画面に出す商品情報は、`bind` で `product.〜`・`store.〜` を指す。`text` に書き写さない。`custom` の中には文字（text）を一切書かない（検査がエラーにする）。商品情報にない言葉は画面に足さない。

- 入れ子の項目も指せる（例：`product.compare.before`・`product.features.0`）。
- **product の項目は足してよい**：決まった項目（docs/create_hearing.md の「design.json の product での書き方」）にない言葉は、英小文字の名前で足す（例：期間 `period`、2つ目のバッジ `badge2`、割引 `discount`）。商品を売るもの以外（セール・催しの告知など）もこれで書く。
- 載せない項目は product から消す（例：価格を載せないなら `price` を消し、price 部品も置かない）。
- 改行の位置（`\n`）は文言の変更ではないが、注文書には改行の位置も見せる。

| 部品 | 主な指定 | メモ |
|---|---|---|
| `text` | `bind`・`box`・`font`・`size`・`color`・`align`（left/center/right）・`valign`（top/middle/bottom）・`lineHeight`・`letterSpacing`・`outline`（`{ width, color }`）・`shadow`（`{ color, dx, dy }`）・`wrap`・`minSize` | box に入るまで自動で縮む。一覧（features・notes）は `joiner` でつなぐ（初期は全角の空き。`"\n"` で1項目1行。画面の文言になるので承認の照合に入る）。`wrap: true` で言葉の切れ目で2行に |
| `price` | `bind: "product.price"`・`box`・`font`・`size`・`color`・`subFont`・`subColor`・`subSize`・`inline` | 単位・金額・税込を組む。`subSize` は金額の大きさに対する**割合**（初期 0.3）。`minSize` は「（税込）」の行に効くので、ふつうは書かない |
| `number` | `bind: "product.highlight"`・`box`・`font`・`size`・`color`・`subSize`・`subColor`・`subFont` | 前の言葉 `pre`／数字 `value`＋単位 `unit`／後の言葉 `post`。pre・unit・post は省いてよい。`subSize` は割合（初期 0.22）。根拠を注意書きに |
| `badge` | `bind`・`box`・`shape`（`burst` か丸）・`points`（ギザギザの数）・`fill`・`stroke`・`ring`（点線の輪の色）・`font`・`size`・`color` | 丸・ギザギザの中に言葉。2つ目のバッジは product に `badge2` などを足して bind する |
| `ribbon` | `bind`・`box`・`fill`・`stroke`・`notch`（切れ込みの深さ。初期は高さの 0.4）・`font`・`size`・`color` | 両端が切れ込んだ帯 |

`outline`・`shadow`・`lineHeight`・`letterSpacing` は、text・price・number・badge・ribbon・list のどれにも使える。

見出しの文字加工（text。文字は承認した文言のまま。文字そのものも SVG に残るので、検索・承認の照合は今までどおり）：

| 指定 | 書き方 | メモ |
|---|---|---|
| `outline`（多重フチ） | `[{ "width": 1.3, "color": "#D72D2D" }, { "width": 2.8, "color": "#FFFFFF" }, { "width": 3.6, "color": "#1E3A6B" }]` | 並べると、太い順に外から重ねる（袋文字の二重・三重）。width は文字の輪郭から外へ広がる幅。読みやすさは文字にいちばん近い縁と比べる |
| `extrude`（立体） | `{ "dx": 2.2, "dy": 2.2, "color": "#7A1B12", "steps": 10 }` | いちばん外の縁の形を、奥（右下など）へ押し出す。steps は省けば長さから決まる。`shadow` を一緒に書くと、立体の後ろに影 |
| `fill.gradient` | `{ "gradient": ["#FFD34E", "#F08A24", "#D7262B"], "angle": 90 }` | 文字の範囲に合わせたグラデーション。angle は度（90 で上から下） |
| `fill.image`（文字の中に写真） | `{ "image": "water", "focus": [0.5, 0.4] }` | images の写真（PNG・JPG・WebP）を文字の形で切り抜く。focus は写真のどこを合わせるか。写真の明るい所・暗い所で読みにくくなるので、`outline` を付ける（ないと注意） |
| `arc`（弧に沿う） | `0.16`（＋で中央が上がる ⌒、－で ⌣） | 行の幅に対する反りの割合。1文字ずつ傾けて並べ、縁・立体も同じに並ぶ。0.1〜0.2 くらいがめやす |
| `knockout`（くり抜き） | `true` か `{ "behind": "#3A3F4A" }`。`panel` と一緒に書く | 台紙（panel）から文字の形を抜き、下にあるもの（写真・地）を文字として見せる。読みやすさは台紙の色と behind（抜けて見えるものの色。初期は background）で比べる。写真の上なら写真の主な色を書く |

- 文字の形で切り抜く所（fill.image・knockout）は、書体から取り出した文字の輪郭（opentype.js）で切り抜く。Chrome が作る PDF で文字そのものを切り抜きに使うと、Mac のプレビューで一部が四角のまま出るため。この2つは詰め（palt）を使わずに組む（輪郭と位置をそろえるため。かなの間が少し広くなるので、気になれば `letterSpacing` を負にする）。
- 例（POP の定番）：黄の文字に赤・白・紺の多重フチ `{ …, "color": "#FFE14D", "outline": [{ "width": 1.3, "color": "#D72D2D" }, { "width": 2.8, "color": "#FFFFFF" }, { "width": 3.6, "color": "#1E3A6B" }] }`／立体の「半額」 `{ …, "fill": { "gradient": ["#FFD34E", "#D7262B"] }, "outline": { "width": 1, "color": "#FFFFFF" }, "extrude": { "dx": 2.2, "dy": 2.2, "color": "#7A1B12" } }`。
| `list` | `bind`（一覧）・`box`・`font`・`size`・`color`・`bullet`・`bulletMark` | チェックの印つきの行 |

縦組み（text）：

| 指定 | 書き方 | メモ |
|---|---|---|
| `vertical` | `true` | 縦組み。句読点・括弧・長音は書体の縦書き用の字形になる。改行（`\n`）は右から左への列の区切り。列の中の寄せは `valign`（top＝上から・middle・bottom）、列のまとまりの左右は `align`。`lineHeight`（列の間。初期 1.5）・`letterSpacing`・`runs`・`outline`・`shadow` も使える。欧文は横に寝る |
| `tcy` | `true`（1〜3 桁）か桁数（`2` など。4 まで） | 縦中横。半角の数字の並びを横に並べて1字分に収める（例：「10月31日」の 10・31）。桁区切り・小数点のある数（2,980・1.5）は寝かせたまま（縦組みの価格は、利用者に漢数字・全角数字の文言にするかを聞く）。文言はそのまま（数字は透明な元の文字と、重ねて描いた横組みの数字の2つになる） |

- 縦組みでは、くり抜き（knockout）・文字の中に写真（fill.image）・弧（arc）は使えない（エラー）。
- SVG ファイルを Illustrator など一部のソフトで開くと横組みになることがある（検査が1回注意する）。確認画面・PDF・PNG は縦組み。

文字の一部だけを変える（text の `runs`）：

| 指定 | 書き方 | メモ |
|---|---|---|
| `runs` | `[{ "match": "Air", "size": 22, "font": "latin", "color": "ink", "letterSpacing": 0.35, "dx": 0.2 }]` | match は文言の中にある文字の並び（すべての出てきた所に効く）。size（要素の size と同じ単位）・font（fonts の名前）・color・letterSpacing（その区間の文字の大きさに対する em）・dx（前との空き。em）は、書いたものだけ変わる。文言そのものは bind のまま（承認の照合は変わらない）。同じ行の文字は下端（ベースライン）で揃う。区間のすぐ隣の空白は区間の大きさで組む（大きな字の空白で間が開きすぎない）。match が文言にないと注意。枠に入るまでの縮みは全体に同じ割合でかかる |

### 文字組みのめやす（自由構成・KV）

初期設定のまま組むと「素人っぽい」と言われやすい。大きな文字ほど、次を確かめる。

- **大きな見出しは細めにする**：明朝・ゴシックとも、紙面の主役になる大きさ（A4 で 60pt 以上が目安）は太さ 400〜700。極太（800〜900）は POP の元気な型のほかでは使わない。
- **和欧を混ぜるときは主従を決める**：同じ大きさで並べない。例：大きな和文1字＋小さな欧文の添え（欧文は Montserrat などの欧文書体で、字間を 0.2〜0.35em 広げ、下端を揃える）／欧文を主にするなら、和文書体のおまけの欧文ではなく欧文書体を使い、和文に対して 105〜110% の大きさにして下端を揃える。
- **空きを空白文字で作らない**：全角・半角の空白で間を空けると、書体によって幅が変わり揃わない。間は要素を分けて box の位置で作るか、`letterSpacing` で作る。文言は承認したとおりに保つ（空白を足すのは文言の変更になる）。
- **商品に印字された文字と張り合わせない**：写真の商品にロゴ・銘がある字を見出しにも使うときは、色（灰・地に近い色）か大きさで役割を分け、写真の中の文字を主役のままにする。
- **欧文の大文字の見出しは字間を広げる**：0.05〜0.2em。小文字の本文は詰めない。
- **文字の一部だけ大きさ・書体・色・字間を変える**：text に `runs` を書く（下の表）。例：大きな明朝の「雅」に、小さく字間を広げた欧文の「Air」を下端（ベースライン）で揃えて添える `"runs": [{ "match": "Neo", "size": 22, "font": "latin", "letterSpacing": 0.35 }]`。縦組みは text の `vertical`（下の表）。


## 絵・画像

| 部品 | 主な指定 | メモ |
|---|---|---|
| `illustration` | `src`（images の名前）・`box`・`tone`・`colors`・`hide`・`show` | SVG の絵。下の表 |
| `image` | `src`・`box`・`fit`・`focus`・`frame`・`outline`・`shadow` | 写真（PNG・JPG・WebP）。初期は縦横比を保って box に入る。見せ方は下の「写真の見せ方」 |

写真の見せ方（image。どれも書かなければ今までどおり）：

| 指定 | 書き方 | メモ |
|---|---|---|
| `fit` | `"contain"`（初期。全体を枠に収める）／`"cover"`（枠いっぱいに入れ、はみ出しを切る） | 背景・写真カード・丸い写真は cover |
| `focus` | `[横, 縦]`（0〜1。初期 `[0.5, 0.5]`） | 写真のどこを枠に合わせるか。cover では見せたい所（顔・商品）、contain では寄せる向き（例：`[0.5, 1]` で下にそろえる） |
| `frame` | `"rect"`・`"rounded"`（角丸）・`"circle"`（枠に内接する円・楕円）・`"arch"`（上が半円）・`"blob"`（有機的な形）・`{ "shape": "rounded", "radius": 3 }`・`{ "shape": "blob", "seed": 7 }`・`{ "d": "M0,0 L1,0 L0.5,1 Z" }`（枠を 0〜1 とした path） | 枠と一緒に動き・伸びる（紙面の座標で書く `clip` と違い、box を直すだけでよい）。blob の形は要素の名前から決まり、毎回同じ。変えたいときだけ seed |
| `outline` | `true`（白）・`{ "color": "#FFFFFF", "width": 1.8 }` | フチ。背景を消した PNG なら商品の形に沿い、frame を付けた写真なら枠の形に付く。背景のある写真に frame なしで付けると注意（△） |
| `shadow` | `"drop"`（落ち影）・`"ground"`（足元の影）・`{ "type", "color", "opacity", "blur", "offset": [x, y], "spread" }` | drop は形に沿った影（outline があればフチごと）。ground は中身の下端に置く楕円のぼかし（透明な余白は数えない）。rotate しても足元の影は水平のまま |

- 長さ（width・blur・offset・radius）は紙面の単位（印刷用は mm、SNS は px）。初期値：フチ 1.8mm、落ち影は右下へ 0.8・1.6mm・ぼかし 1.4mm・濃さ 0.35、足元の影は濃さ 0.5・広がり 0.55。
- フチと落ち影は、組み立てるときに画像（300dpi 相当の PNG）として作り、写真の後ろに置く。PDF・PNG・Mac のプレビューで同じに見える（custom に SVG のフィルターで書くと、PDF で写真ごと粗くなる）。
- 名札・はみ出し・重なりの検査は、見えている範囲（frame があれば枠、なければ写真の四角）で行う。背景が透明な写真（切り抜き商品・人物）と文字の重なりは、写っている所（不透明な画素）で調べる。透明な余白に文字が乗っても注意しないので、そのために allowOverlap を付けなくてよい（傾けた写真も同じ）。解像度の注意は、cover で拡大した後の大きさで数える。
- 同じ写真を何度使っても、元の画像は1回だけ埋め込まれる（確認画面・SVG が重くならない）。
- 背景を消した写真（切り抜き）を大きく置いたら、**最初に** `node tools/photo_clip.mjs <作品名> <要素名>` で外形を整える（`--apply` で、その要素の `clip` に書く）。ふちのにじみ・半透明の段差・小さなくぼみを切り落とす。0.2 秒ほどで終わり、気に入らなければ clip を外せば元に戻る。利用者が「ギザギザのままでいい」と言っても、この道具があることを一言伝えてから決めてもらう。
  - 写真の不透明度 245 以上を境に外形を取り、大きくならした芯（`--fair`。A4 で初期 1.5mm）に沿わせる。まっすぐな辺はまっすぐ、ゆるい曲線は曲線のまま。芯より内側へ食い込んだくぼみは、その深さの分だけなめらかに内側へ寄せて切り落とす（段差を作らない）。
  - 角（切っ先・箱の角・刃と柄のつなぎ目）は、ならさずに尖らせたまま残す。小さな丸みまで消えるなら `--fair 1`、縁が波打つなら `--fair 2`。
  - 写真の中の透明な穴（取っ手の穴など）は clip にしない（いちばん大きな外形だけ）。写真は PNG だけ。
  - 前に手で作った clip があるときは、置き換える前に両方を拡大して見比べる（どちらを使うかは見た目で決める）。
  - 書いたら build し、**ふちを一周すべて**拡大画像（`node tools/zoom.mjs`）で確かめる。一か所だけ見て終わらせない（峰を直して刃先を見落とす、など）。
- 例（POP の定番）：切り抜き商品に白フチと足元の影 `{ "type": "image", "src": "product_photo", "box": {…}, "outline": true, "shadow": "ground" }`／傾けた写真カード `{ …, "fit": "cover", "frame": "rounded", "outline": true, "shadow": "drop", "rotate": -4 }`。

illustration の指定：

| 指定 | 書き方 |
|---|---|
| `colors` | 絵の色の名前（SVG の `data-roles` にある名前）ごとに色を上書きする。例：`{ "影": "#CFE6F3", "キラ": "accent" }`。作品の colors の名前も使える |
| `hide` | 消したい部品の id（SVG の `<g id>`）の一覧。例：`["影"]` |
| `show` | `"before"`／`"after"`。ビフォーアフターの絵で、使う前・後の部品だけを出す |
| `tone` | `"original"` で絵の初期の色のまま。書かなければ作品の `illustrationTone` に従う。自由構成では `illustrationTone` を書かないことが多いので、絵は初期の色のまま出る。場に合わない色（影など）は `colors` で上書きする |

- `illustrationTone` を書くと、絵の色の役割（slot）を作品の色に合わせられる：`{ "mode": "palette", "primary": "main", "secondary": "accent", "accent": "#FFC83D", "light": "#FFFFFF", "shadow": "#D6E8F3" }`。slot の名前は絵の SVG の data-roles に書かれている。実物の色（fixed）は変わらない。作品の `colors` に絵の色と同じ名前（例：`影`）があると、その色が使われる（強い順：要素の colors → 作品の colors → illustrationTone → 絵の初期の色）。
- どちらに写真・SVG を渡しても、自動で正しく置かれる。
- 画像がまだないとき（images が空・ファイルがない）は**仮画像**が出る。届く予定があるなら、先にファイル名を書いておいてよい（例：`"mascot": "assets/mascot.png"`）。届いたらそのファイル名で置くだけで差し替わる。書き出しは画像がそろうまで止まる。背景を消した写真が要るときは、利用者に消したものを用意してもらう（このテンプレートでは背景を消さない）。
- 利用者が画像を出さないときは、平らなアイコン・記号なら AI が SVG で描く（docs/illustration.md）。背景・主役の絵・質感のある絵は、描かずに素材集めへ戻る（docs/create_hearing.md）。

## 図形・背景

| 部品 | 主な指定 |
|---|---|
| `rect` | `box`（`"full"` で紙面全体）・`radius`・`fill`・`stroke`・`strokeWidth`・`dash` |
| `circle` | `cx`・`cy`・`r`・`fill`・`stroke`・`strokeWidth` |
| `arrow` | `box`・`direction`（right/down）・`fill`・`stroke` |
| `gradient` | `box`・`from`・`to`（上から下へ） |
| `rays` | `cx`・`cy`・`count`・`fill`・`offset`（筋の向き。ラジアン） |
| `dots` | `spacing`・`r`・`fill`・`fade`（`{ cx, cy, power }` で網点） |
| `stripes` | `width`・`gap`・`y`・`height`・`fill`・`base` |
| `waves` | `r`・`rings`・`fill`・`base`・`strokeWidth`（青海波） |
| `scatter` | `shape`（petal/leaf/confetti/snow）・`colors`・`count`・`size`・`seed`・`edges` |
| `blobs` | `colors`・`count`・`size`（半径の [最小, 最大]）・`seed`・`place`（`"edges"` でふちに）・`stretch`・`wobble`・`points`・`box` |
| `custom` | `svg`（SVG の中身を文字で）か `svgFile`（作品から見た SVG の場所。生成スクリプトが作った中身は `assets/gen/` に置かれ、ここに場所が入る） |

`custom` で使える書き方：g・path・rect・circle・ellipse・polygon・polyline・line・image・use・defs・linearGradient・radialGradient・stop・clipPath・mask・pattern・filter と fe〜（feGaussianBlur・feOffset・feFlood・feComposite・feMerge・feMergeNode・feColorMatrix・feTurbulence・feDisplacementMap・feBlend・feDropShadow・feMorphology）。

pattern は、Chrome で作った PDF を Mac のプレビューなど一部の閲覧ソフトで開くと模様の大きさがずれる（検査が注意を出す）。繰り返しの模様は円や線を直接並べて描く。

使えないもの：script・style・foreignObject・feImage・`on〜` の属性・外のファイルへの参照（`href` は `#名前` か画像（PNG・JPEG・WebP）の data: だけ）。custom の中に文字（text・tspan）は書けない（文字は text 部品で出す）。id は取り込むときに要素ごとに自動で付け直すので、別の素材と同じ名前でもぶつからない（ほかの要素の中の id は参照できない。グラデーション・切り抜きなどの定義は、使う custom の中に入れる。参照すると検査が注意を出す）。

## 検査で止まること（自由構成でも同じ）

文字のはみ出し・最小の文字の大きさ・紙の端から5mm（SNS は 40px）・文字どうしの重なり・商品情報の空欄・価格の書き方・custom に書いた文字・承認の控えとの違い（一覧のつなぎ方 joiner も含む）・取引先の基準。注意として、文字の下に実際に描かれた色との明るさの差（絵・模様・グラデーションの上でも確かめる。足りなければ outline か panel を付ける）。
