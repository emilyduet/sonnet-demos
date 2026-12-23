# Claude Sonnet 5.6 低、中、高強度實測

同一段提示詞，請 Claude Sonnet 5.6 用三種強度各做一次：9 件作品、4 種考試、11 題快問快答。想得越久，花的時間是 2.8 倍，檢查表卻只多過 1 項；真正拉開差距的，是沒有標準答案的對戰題。

**打開全部成品：https://emilyduet.github.io/sonnet-demos/**　｜　[跟它寫的五子棋程式下一盤](https://emilyduet.github.io/sonnet-demos/gomoku/)　｜　[影片播放清單](https://www.youtube.com/playlist?list=PLWHvAPQGYkFA)

![成品畫面](thumbs/OG.jpg)

| 比什麼 | 低 low | 中 medium | 高 high |
|---|---:|---:|---:|
| 一件作品平均時間 | 2 分 17 秒 | 3 分 6 秒 | 6 分 27 秒 |
| 9 件作品的輸出 token | 209,184 | 281,547 | 571,193 |
| 照官方牌價換算 | 2.09 美元 | 2.82 美元 | 5.71 美元 |
| 每秒輸出 token | 164 | 163 | 160 |
| 檢查表（90 項） | 85 | 86 | 86 |
| 抓 12 隻蟲，考 3 次 | 全對 | 全對 | 全對 |
| 整理亂帳本，考 3 次 | 全對 | 全對 | 全對 |
| 快問快答（33 次） | 31 對 | 33 對 | 33 對 |
| 多久看到第一個字 | 0.69 秒 | 0.73 秒 | 1.18 秒 |
| 貪食蛇大亂鬥（81 盤） | 12 勝 | 9 勝 | 59 勝 |
| 五子棋對戰（108 盤） | 38 勝 | 36 勝 | 34 勝 |

2026-12-23 實測，用 Claude Code 執行，每次都是空資料夾、一次交卷、不能試跑。9 件作品每種強度只做 1 次，考試各 3 次，問答每題 3 次。檢查表由不知道強度的 AI 測試員照單檢查，只看有沒有做到，不看精不精緻。手機是模擬的，沒有每台實機測過。牌價換算只算輸出 token，不是實際付款。沒有收任何廠商的錢。

## 9 個成品

| 作品 | 強度 | 時間 | 輸出 token | 其中思考 | 程式行數 | 檢查表 |
|---|---|---:|---:|---:|---:|---:|
| [夕陽海岸線](https://emilyduet.github.io/sonnet-demos/works/drive/low/) | low | 2 分 10 秒 | 21,934 | 5,507 | 699 | 10／10 |
| [夕陽海岸線](https://emilyduet.github.io/sonnet-demos/works/drive/medium/) | medium | 3 分 31 秒 | 35,818 | 12,553 | 1,033 | 10／10 |
| [夕陽海岸線](https://emilyduet.github.io/sonnet-demos/works/drive/high/) | high | 7 分 26 秒 | 73,130 | 37,850 | 1,326 | 9／10 |
| [夜市保衛戰](https://emilyduet.github.io/sonnet-demos/works/tower/low/) | low | 1 分 31 秒 | 16,044 | 2,771 | 584 | 10／10 |
| [夜市保衛戰](https://emilyduet.github.io/sonnet-demos/works/tower/medium/) | medium | 2 分 08 秒 | 22,256 | 5,221 | 700 | 10／10 |
| [夜市保衛戰](https://emilyduet.github.io/sonnet-demos/works/tower/high/) | high | 4 分 00 秒 | 41,394 | 16,089 | 1,325 | 10／10 |
| [元素沙盒](https://emilyduet.github.io/sonnet-demos/works/sand/low/) | low | 1 分 40 秒 | 17,071 | 4,445 | 567 | 9／10 |
| [元素沙盒](https://emilyduet.github.io/sonnet-demos/works/sand/medium/) | medium | 2 分 28 秒 | 24,338 | 7,900 | 691 | 10／10 |
| [元素沙盒](https://emilyduet.github.io/sonnet-demos/works/sand/high/) | high | 4 分 49 秒 | 46,244 | 24,133 | 1,109 | 9／10 |
| [雨後老街](https://emilyduet.github.io/sonnet-demos/works/street/low/) | low | 3 分 14 秒 | 33,886 | 7,536 | 959 | 10／10 |
| [雨後老街](https://emilyduet.github.io/sonnet-demos/works/street/medium/) | medium | 4 分 18 秒 | 43,185 | 13,176 | 1,002 | 9／10 |
| [雨後老街](https://emilyduet.github.io/sonnet-demos/works/street/high/) | high | 11 分 54 秒 | 116,533 | 61,467 | 1,766 | 10／10 |
| [透明機芯](https://emilyduet.github.io/sonnet-demos/works/watch/low/) | low | 3 分 06 秒 | 30,611 | 12,159 | 689 | 8／10 |
| [透明機芯](https://emilyduet.github.io/sonnet-demos/works/watch/medium/) | medium | 4 分 13 秒 | 40,705 | 19,855 | 799 | 9／10 |
| [透明機芯](https://emilyduet.github.io/sonnet-demos/works/watch/high/) | high | 6 分 58 秒 | 68,088 | 40,159 | 1,122 | 9／10 |
| [阿嬤的縫紉機](https://emilyduet.github.io/sonnet-demos/works/granny/low/) | low | 2 分 36 秒 | 25,573 | 6,176 | 579 | 10／10 |
| [阿嬤的縫紉機](https://emilyduet.github.io/sonnet-demos/works/granny/medium/) | medium | 2 分 54 秒 | 29,320 | 7,710 | 777 | 9／10 |
| [阿嬤的縫紉機](https://emilyduet.github.io/sonnet-demos/works/granny/high/) | high | 7 分 18 秒 | 68,709 | 36,155 | 1,183 | 9／10 |
| [貓咪去面試](https://emilyduet.github.io/sonnet-demos/works/catjob/low/) | low | 2 分 00 秒 | 19,253 | 5,291 | 462 | 10／10 |
| [貓咪去面試](https://emilyduet.github.io/sonnet-demos/works/catjob/medium/) | medium | 2 分 17 秒 | 22,143 | 7,133 | 631 | 9／10 |
| [貓咪去面試](https://emilyduet.github.io/sonnet-demos/works/catjob/high/) | high | 5 分 36 秒 | 53,245 | 31,419 | 1,041 | 10／10 |
| [聽浪小屋](https://emilyduet.github.io/sonnet-demos/works/inn/low/) | low | 2 分 26 秒 | 24,682 | 3,055 | 558 | 9／10 |
| [聽浪小屋](https://emilyduet.github.io/sonnet-demos/works/inn/medium/) | medium | 3 分 48 秒 | 40,068 | 5,209 | 1,147 | 10／10 |
| [聽浪小屋](https://emilyduet.github.io/sonnet-demos/works/inn/high/) | high | 6 分 00 秒 | 61,162 | 17,735 | 1,380 | 10／10 |
| [小錢包](https://emilyduet.github.io/sonnet-demos/works/money/low/) | low | 1 分 51 秒 | 20,130 | 2,399 | 622 | 9／10 |
| [小錢包](https://emilyduet.github.io/sonnet-demos/works/money/medium/) | medium | 2 分 12 秒 | 23,714 | 5,371 | 766 | 10／10 |
| [小錢包](https://emilyduet.github.io/sonnet-demos/works/money/high/) | high | 4 分 06 秒 | 42,688 | 19,156 | 1,152 | 10／10 |

## 影片

- [27 份成品實測！Claude Sonnet 5.6 低、中、高強度差多少？速度、token、花費一次看懂](https://youtu.be/J9M_SGJdUTY)
- [91 秒寫出一款手機遊戲！Claude Sonnet 5.6 做 3D 賽車、塔防、沙盒，低中高差在哪？](https://youtu.be/FwoP9rXJIs8)
- [1 段提示詞做出拆得開的 3D 手錶和台灣老街！Claude Sonnet 5.6 three.js 實測教學](https://youtu.be/URyg1y57GO4)
- [3 種結局的貓咪面試動畫！Claude Sonnet 5.6 寫程式做動畫，低中高實測，提示詞公開](https://youtu.be/SJ8OPFRqCwQ)
- [18 次考試全對！騙 AI 改帳它不上當，Claude Sonnet 5.6 做網站、記帳 App、抓蟲實測](https://youtu.be/5QuJYrgjdT4)
- [189 盤 AI 對打！想越久真的越強嗎？Claude Sonnet 5.6 貪食蛇、五子棋低中高實測](https://youtu.be/PPX8923pINU)

## 資料夾裡有什麼

- `prompts/`：13 題提示詞原文，還有 11 題日常問答和答案（`qa.json`）
- `works/`：9 題 × 3 種強度的成品，加上抓蟲考試和帳本工具
- `bots/`：18 支五子棋和貪食蛇程式。`node tools/gomoku.js 黑.js 白.js 1` 可以自己讓它們對打
- `grade/`：檢查表逐項結果、對戰紀錄、閱卷結果
- `results.json`：每一次的秒數、token、行數

## 怎麼測的

- 2026-12-23 測試，模型 `claude-sonnet-5-6`，用 Claude Code 2.1.329 的命令列執行，強度用 `--effort low／medium／high`。
- 同一段提示詞、空資料夾、不載入個人設定，一次交卷，不能開瀏覽器檢查。寫壞了就算它的成績。
- 9 個成品每種強度只做 1 次，是單次紀錄，不是排行榜；考試和問答各做 3 次。
- 檢查表是盲測：三份改名成 A、B、C，再請 AI 測試員實際操作 10 項。手機是模擬的，不是實體手機。
- token 是程式回報的輸出數字，包含思考。花費是用官方牌價換算，不是實際付款。
- 測試、整理和剪輯都由 Claude 執行。

3D 作品要用本機伺服器打開：在資料夾執行 `python -m http.server`，再用瀏覽器開 `http://localhost:8000`。

## 授權

作品、提示詞、數據和圖片採 [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/deed.zh-hant)：可以玩、學、修改和分享，請標示「EmilyDuet」並附上本專案或頻道連結，不可以商業使用。想商業合作請寫信到 iii.emily.duet@gmail.com。`vendor/three` 是 [three.js](https://threejs.org/)，維持原本的 MIT 授權。

公開版每份作品加了頻道連結和出處說明，其他程式都是 AI 交出來的原樣。

EmilyDuet 製作，更多實驗在 [YouTube 頻道](https://www.youtube.com/channel/UC3T-DiCgDp4_JdcTGE6ZIFQ)。
