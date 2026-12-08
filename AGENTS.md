# AI作業の入口

- 利用者は非エンジニアで、Illustrator を使ったことがない。自然言語の指示を受け、AIが編集・検査・インストール・書き出しを行う。
- Git・ターミナル・JSON編集を利用者に求めない。エラーと結果は日本語で説明し、専門用語は一言添える。AIにできないことだけ1つずつ頼む。
- 軽微な編集では components/・tools/・styles/ を読まない。作品の design.json と docs/edit.md だけを読む（README の記録・承認欄は該当箇所のみ）。
- design.json が正本。design.svg・index.html・review/ は `node tools/build.mjs <作品名>` で自動生成する。直接編集しない。利用者は index.html をダブルクリックして確認する。
- 画面に出す文言・価格は一字一句、利用者の確認を取ったものだけを使う。AIが言い換えたら必ず見せて確かめる。利用者が確かめたら `node tools/approve.mjs <作品名>` で控え（approved.json）を残す。控えと違う作品は検査がエラーにし、書き出せない。
- 新規制作は注文書を提示し「この内容で作って」の承認後のみ。
- 書き出し（PDF・PNG・JPG）は明示承認後のみ。「いいね」は承認ではない。修正後は再確認・再承認。書き出したファイルを直接編集しない。
- 検査（build.mjs）でエラー（✕）が残る作品は書き出さない。注意（△）は内容を利用者に伝えてから進める。
- 実物の商品の色は利用者に聞いて決め、イラストでは fixed にする（色合わせで変えない）。数字・効果・比較の表現には根拠を注意書きに書く。
- Windows/Mac共通。コピー・フォルダ作成は tools/ の道具かファイル操作機能。コマンドに`&&`・`$PWD`・`sed`を使わない。名前は英小文字のスネークケース。
- 制作では作品外・_project_template・styles・fonts・tools・components を勝手に変更しない。common_assets は追加のみ。素材の出典と使用許可を確認する。
- 直下 README と PROMPT_TEMPLATE.md は変更しない（作品の一覧は直下 README に書かず、works_index で作る。new_work・build・export・complete が作り直す。手で作り直すときは `node tools/works_index.mjs`）。
- 書体は fonts/ に入っているものだけ。未収録書体の追加前に確認する。
- 背景除去はしない。**絵の要素（質感のある背景・写実・絵画的な質感・イラストの主役や飾り）は、写真か、利用者が素材として作った生成画像で作る。コードが受け持つのは、配置・文字・平らな図形（帯・札・線・版）と、全体の質感の調整・エフェクト**。画像がないときは、すぐにコードで描かない。素材集め（docs/create_hearing.md）で AI が生成の指示文を作って利用者に頼むか、素材なしで成立する表現（線・地の色・文字・平らな版）に変える。背景を消した写真が要るときは利用者に用意を頼み、届くまでは仮画像（仮画像のままでは書き出せない）。
- 生成画像の使い道は2つ。**下絵（形の元）**は 作品/assets/draft/ に置き、生成スクリプトから場所で読んで形を取る（gen.photo）。下絵は完成品には置かない（images・svgFile に入れる、別の場所へ写して置く、のどれも検査がエラーにし、書き出せない）。書き方は docs/art_create.md の「下絵」。**素材**は、利用者が「紙面に置く素材として作った」と明言した生成画像だけで、写真と同じように 作品/assets/ に置いて images から使える。AI が自分の判断で生成画像を紙面に置くことはしない。背景は消さない（切り抜きが要るなら背景を透明にした PNG を頼む）。実在する商品を生成画像で見せるときは、形・文字・色が実物どおりかを利用者に確かめ、注意書き（例：「※画像はイメージです。」）を勧める。どちらも出典（生成に使った道具・指示文・日付と、下絵か素材か）を作品の README の素材欄に記録する。

## 配置と出力

- _project_template/：新規作品のひな形。`node tools/new_work.mjs <作品名> <形式id>` でコピーする。
- 作品/design.json：商品情報（product）・店（store）・素材（images）・形式（format）・取引先（client）・色・書体・配置（layers）。
- 作品/source/：アート作品などで custom の層を計算する生成スクリプト（Node の .mjs だけ）。design.json が正本のまま、作り方の記録として残す。`node tools/generate.mjs <作品名> [--build]` で実行する。作った中身は 作品/assets/gen/ に置かれ、design.json の要素には参照（svgFile）と作り方の条件（gen.params）だけが入る。条件を変えるときは gen.params の数を直して作り直す（書き方は docs/art_create.md）。
- 要素を探すときは `node tools/outline.mjs <作品名>`（名札・位置・中身・作り方の一覧）。design.json 全体を読まない。
- 作品/assets/：素材。作品/review/：確認画像（preview.png・preview_check.png・縮小の thumbnail.png・拡大の zoom_*.png・構図のラフ案を並べた roughs.png）と検査結果（check.json）。自由構成の検査には原則（階層・重心・図と地など。docs/principles.md）も入る。
- 作品/export/：承認後の書き出し。印刷用は PDF と 300dpi の PNG、SNS用は実寸の PNG と JPG、ほかに SVG。
- complete/作品/：書き出しまで終えた作品。初めて書き出したら `node tools/complete.mjs <作品名>` で移す。修正は complete/ の中で行い、道具には `complete/<作品名>` で渡す。
- 作品/approved.json：利用者が確かめた文言・価格（product・store と、各要素が何を出すか＝bind・text・items・joiner）の控え。tools/approve.mjs だけが書く。直接編集しない。
- 作品/README.md：AIが状態・作成日・注文書・商品の色・素材・確認・承認を記録。上の表（題・用途・形式・ユーザーなど）は注文書の承認のときに埋める（空のままだと検査が注意する）。状態と作成日は作品一覧（works_index）と配色・技法の偏りの判定が読むので必ず書く。状態は 注文書確認中／作成中／確認中／承認済み／書き出し済み のどれか。
- works_index.html・works_index.md：作品の一覧（自動生成。直接編集しない）。作品を探すときは works_index.md を読む。
- assets_index.html・assets_index.md：素材（common_assets・作品の assets）の一覧（`node tools/assets_index.mjs` で作る。素材を足したら作り直す）。素材を探すときは assets_index.md を読む。
- styles/：スタイル（styles.json）・型と形式（layouts.json）・表現の手法（techniques.json）・アートの作風（art_styles.json）・アートの描き方（art_methods.json）・KV の見立ての型（kv_patterns.json）・配色見本（palettes.json）・手描きの線のひな形（sketch.json）・見本帳（samples.html）。clients/：取引先の表示基準。

## 必要な作業だけ読む

- 文言・価格の修正：docs/edit.md。スキル：.claude/skills/edit_text/SKILL.md
- 位置・大きさの修正：docs/edit.md。スキル：.claude/skills/edit_layout/SKILL.md
- 色・書体・スタイル・型の変更：docs/edit.md。スキル：.claude/skills/edit_style/SKILL.md
- アート作品（鑑賞・表現が目的）：docs/art_hearing.md（聞き取り〜注文書）。承認後に docs/art_create.md。販促の聞き取り（商品・価格・店）を重ねない。スキルは create_design
- 新規作品：まず docs/create_hearing.md（聞き取り〜注文書）。承認後に docs/create.md。標準は自由構成（AI が構図から組む。部品は docs/parts.md）、型は近道。スキル：.claude/skills/create_design/SKILL.md
  - 自由構成の工程は、Illustrator で作るときと同じ4つ：**1. 下絵（構成ラフ）→ 2. 素材集め → 3. 組み立て → 4. 調整**。1・2 は注文書の前（docs/create_hearing.md）、3・4 は承認の後（docs/create.md）。工程1の「下絵」は紙面の構成のラフ（review/roughs.png）のこと。形の元にする生成画像の「下絵（assets/draft/）」とは別
- 商品の絵・アイコンを描く：docs/illustration.md（制作中に絵が必要になったときだけ）
- 書き出し：docs/export.md。スキル：.claude/skills/export_print/SKILL.md

スキルが自動で読まれない環境でも上の文書を使う。詳細を一括で読まない。

テンプレート自体（components/・tools/）を直したときは `node tools/test.mjs`（全組み合わせは `--all`）で回帰テストをする。描画にかかわる変更（components/・lib.mjs・gen.mjs など）は、直す前に `node tools/visual_diff.mjs save`、直した後に `node tools/test.mjs --visual`（または `node tools/visual_diff.mjs compare`）で代表作品の見た目が変わっていないことを確かめる。
