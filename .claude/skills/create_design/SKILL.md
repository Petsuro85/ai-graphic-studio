---
name: create_design
description: 新しいPOP・フリップ・SNS画像・アート作品を作るときに使う。
---

最初に、売るための1枚（POP・フリップ・販促のSNS画像）か、見て感じてもらう1枚（アート作品）かを判断する。迷うときはその1問だけ聞く。「クリエイティブに」だけではアートにしない。
アート作品なら：docs/art_hearing.md だけを読み、販促の聞き取り（商品・価格・店）をしない。作品フォルダは node tools/new_work.mjs <作品名> <形式id> --intent art で作る。作風の手がかりは node tools/catalog.mjs artstyles（おまかせは node tools/style_choice.mjs artstyle で抽選）。描き方（技法）は node tools/catalog.mjs artmethods から選び、node tools/art_recent.mjs で直近と続いていないか確かめる。承認後にdocs/art_create.mdを読む。以下はアートには使わない。
販促なら：まずdocs/create_hearing.mdだけを読み、基本の聞き取り（用途・商品情報・取引先・素材・商品の実物の色）→作品フォルダ作成（node tools/new_work.mjs）→作り方→色→注文書の順に進める。
標準は自由構成。工程は 1.下絵（構成ラフ）→2.素材集め→3.組み立て→4.調整。注文書の前に1・2を行う：構図を3案（ありきたりな案は外し、見立ての違いで出す。KV は node tools/catalog.mjs kvpatterns の見立ての型を手がかりに）→芯のアイデア→表現の手法（node tools/catalog.mjs techniques）→載せる項目を決め、毎回 roughs.json を書いて node tools/rough.mjs でラフを画で見せる。次に、ラフの要素（地・主役・脇役・飾り）ごとに素材を決め、足りない背景・要素の画像は AI が生成の指示文を書いて利用者に頼む（create_hearing.md の「素材集め」）。注文書を見せる前に、create_hearing.md の「言葉にならないときの支え」で空欄とぶつかりを点検する。注文書の先頭に決まった一文を入れる。承認後、3・4 は docs/create.md：docs/parts.mdを読んでlayersを一から書き、素材を置いて文字と平らな図形を組み、最後にコードで全体の質感とエフェクトを整える。
型を使うとき：型→スタイル（カテゴリ→候補3〜4件）。おまかせはtools/style_choice.mjsで抽選し、結果は固定する。型の表にある項目だけを聞く。
画面に出す文言は一字一句、注文書で確かめる。生成画像は、利用者が「紙面に置く素材として作った」と明言したものだけ写真と同じように紙面に置ける（出典を README に記録。実在する商品なら実物どおりかを確かめる）。それ以外は紙面に置かず、下絵（形の元。作品/assets/draft/）にだけ使う。背景除去はしない。画像がないときは、すぐにコードで描かず、素材集めで生成の指示文を作って頼むか、素材なしで成立する表現（線・地の色・文字・平らな版）に変える（人物は下絵からも描ける：docs/art_create.md の「下絵から人物を描く」）。背景を消した写真が要るなら利用者に頼む（届くまで仮画像）。
型・スタイルの候補はnode tools/catalog.mjsで出す（styles/のJSONは読まない）。
「この内容で作って」の承認後に初めてdocs/create.mdを読み、制作に入る。見せる前と、感想だけの指摘を受けたときはdocs/principles.mdを読む。compose の後、文言が注文書と同じかを見比べてnode tools/approve.mjs <作品名>で文言の控えを残す。絵が要るときだけdocs/illustration.mdを読む。
利用者の操作を増やさない。記録を更新し、書き出しは現在の内容への明示承認後のみ。
