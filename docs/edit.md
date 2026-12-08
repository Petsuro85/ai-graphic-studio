# 既存作品の修正

1. まず `node tools/outline.mjs <作品名>` で要素の一覧（名札・種類・位置・中身・作り方）を見て、直す要素を決める。design.json は、その要素と先頭（`product`・`store`・`images`）だけを読む。components/・tools/・styles/ を読まない。custom の中身（`svgFile` の SVG）は開かない。
   - 作り方（`gen.params`）がある要素の「線を減らして」「主役だけ大きく」「質感を弱めて」は、design.json のその要素の `gen.params` の数を変えて `node tools/generate.mjs <作品名> --build` で作り直す（中身を手で直さない）。どの数が何を変えるかは、作品の source/generate.mjs の `gen.params(…)` の初期値の名前と、作品 README の記録で確かめる。
2. 指示に合う値を直す（下の表）。文言・価格を直したら、直した文を利用者に見せて確かめ、`node tools/approve.mjs <作品名>` で承認の控えを更新する（しないと検査が「承認した文言・価格と違います」のエラーを出す）。
3. `node tools/build.mjs <作品名>` を実行する（complete/ の作品は `complete/<作品名>`）。✕ は直す。△ は内容を確かめる。
4. `review/preview.png`（配置は `review/preview_check.png`）を見て、直した所と、まわりが崩れていないことを確かめる。
5. 作品 README の「確認の記録」と状態の該当箇所だけを読み、更新する。直した後は「確認中」に戻し、前の承認を引き継がない。
6. index.html をダブルクリックで見てもらう。書き出しは明示承認の後だけ。

## どこを直すか

| 指示 | 直す所 |
|---|---|
| 文言（商品名・キャッチ・特徴など） | `product` の該当する項目。項目の名前は docs/create_hearing.md の「design.json の product での書き方」 |
| 価格・単位・税込 | `product.price`（`amount`・`unit`・`taxIncluded`） |
| 注意書き | `product.notes` |
| 下の帯の文言 | `store.message`・`store.seller` |
| 型にない固定の文字（番号など） | `layers` の要素の `text`（承認の控えの対象。直したら確かめて approve する） |
| 位置・大きさ | `layers` の要素（名札の名前＝`id`）の `box` |
| 傾き・透明度・切り抜き | 要素の `rotate`（度）・`opacity`・`clip`（docs/parts.md） |
| 手描き風にする・やめる | 要素の `sketch`（例：`"sketch": "marker"`。やめるときは消す）。rect・circle・arrow・ribbon・badge と台紙だけ。「もっと手描きっぽく」は `roughness` を上げる（初期 0.5〜1.6）、「線を太く」は `strokeWidth`（mm）、「中に斜線を」は `hatch` に色、「形を変えて」は `seed` に別の数（docs/parts.md） |
| 仮画像を本物に | 届いた画像を `assets/` に置き、`images` の該当する名前にパスを書く |
| 文字の大きさ | 要素の `size`（入りきらなければ box も広げる） |
| 色 | `colors`（main＝いちばん目立つ色、accent＝帯などの色、text＝地の上の文字、panelText＝台紙の上の文字、background＝地、name・catch＝商品名・キャッチ） |
| 絵の一部の色 | 絵の要素の `colors`（例：`{ "布1": "#2B6CB0" }`）。部品と色の名前は絵の SVG の `data-roles` |
| 絵をスタイルの色に合わせない | 絵の要素に `"tone": "original"` |
| 書体 | `fonts` の役割（headline・catch・body・strong）。fonts/ にある書体だけ |
| スタイル・型を変える | `node tools/compose.mjs <作品名> <スタイルid> <型id>`（下の注意） |

## 位置の伝え方とマス目

- 名札：index.html の「名札」で要素の名前が出る。「価格表示をもう少し大きく」のように伝えてもらう。
- 方眼：「方眼」でマス目が出る。横が A・B・C…、縦が 1・2・3…。
  - A4縦は 6×8、A4横は 8×6 マス（1マス 約35mm）。SNS は 6×6（正方形）・6×8（縦）マス（1マス 180px）。
  - 例：A4縦の「C6」は x 70〜105mm、y 185.6〜222.8mm あたり。マスの幅＝紙の幅÷横のマス数、高さ＝紙の高さ÷縦のマス数。
- 「もう少し」は A4 で 3〜5mm、SNS で 15〜30px を目安に動かし、見てもらって調整する。

## スタイル・型を変えるとき

- compose は `colors`・`fonts`・`layers` を作り直す。**手で直した配置・色は消える**ので、先に利用者に伝える。作品 README の確認の記録を見て、必要な直しを入れ直す。
- 作り直す前の design.json は `review/design_before_compose.json` に残る。
- 型を変えると、型に入っている固定の文字（番号のバッジなど）も変わり、検査が「承認した文言・価格と違います」を出す。変わった文字を利用者に見せて確かめ、`node tools/approve.mjs <作品名>` で控えを更新する。
- 形式（A4縦・A4横・SNS）を変えるときは、新しい作品フォルダを作る（`node tools/new_work.mjs`）。商品情報（product・store・images）はコピーしてよい。

## 守ること

- 利用者に JSON 編集・コマンド・Git 操作を求めない。検査の結果は日本語で説明し、AI が直す。
- 文言・価格・数字は、利用者の指示どおりに変える。言い換えたら見せて確かめる。
- 商品の実物の色（fixed）は、利用者の指示がなければ変えない。
- 書体は fonts/ にあるものだけ。未収録の書体を足す前に確認する。
- 設定で表せない変更（新しい部品・新しい型）は、できないことを伝え、近い方法を提案する。
