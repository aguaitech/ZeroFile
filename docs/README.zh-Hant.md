# ZeroFile

[English](../README.md) · [简体中文](README.zh-Hans.md) · **繁體中文** · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · [Português](README.pt.md) · [Русский](README.ru.md)

在同一 [ZeroTier](https://www.zerotier.com/download/) 網路內瀏覽磁碟、拷貝檔案和檔案夾。兩台電腦需加入同一 IPv4 子網路。介面自動跟隨系統首選語言，在啟動、恢復焦點時和執行期間每 5 秒檢查一次。未支援的語言使用英語。Linux 依次讀取 `LC_ALL`、`LC_MESSAGES`、`LANG`。

> **允許的裝置可讀取目前使用者可讀的全部檔案，並能在可寫入的位置建立檔案和檔案夾。建議先用白名單，不要以 root 或管理員身分執行檔案服務。**

## 安裝

- macOS · `ZeroFile-macOS-arm64.zip` — 適用於 Apple 晶片。把 `ZeroFile.app` 拖進「應用程式」。指令列入口是 `/Applications/ZeroFile.app/Contents/Resources/zerofile`。
- Windows · `ZeroFile-Windows-x64.zip` — 完整解壓縮再開啟 `ZeroFile.exe`。在 PowerShell 中，把範例中的 `./zerofile` 替換為 `.\zerofile.cmd`。
- Linux · `ZeroFile-Linux-x64.tar.gz` / `ZeroFile-Linux-arm64.tar.gz` — 僅提供 CLI，適用於 glibc 系統，已內含執行環境。用 `uname -m` 確認架構。`x86_64` 按下方指令操作，`aarch64` 將 `x64` 換成 `arm64`。

```sh
tar -xzf ZeroFile-Linux-x64.tar.gz
cd ZeroFile-Linux-x64
./zerofile schema
./zerofile networks
```

從右上角或系統匣開啟「設定」。登入時自動啟動與靜默啟動預設關閉，可分別啟用。兩者皆啟用時，登入後只顯示選單列或系統匣圖示。桌面版預設於啟動時及每 12 小時自動下載並驗證 GitHub 正式版，安裝需手動進行。以 Developer ID 簽署的 Mac 正式版無須重新簽署。用 `./zerofile update --check` 檢查或 `./zerofile update` 下載。Linux 使用者服務請參閱英文說明。

## 共享與存取權限

新網路預設不共享。在接受存取的電腦上開啟「存取權限」。**白名單模式**預設拒絕，只允許標為 `allow` 的裝置。**黑名單模式**預設允許，僅拒絕標為 `deny` 的裝置。`inherit` 恢復網路預設規則。`off` 關閉整個網路，優先於單獨允許。不同網路可分別設定。

替換範例中的 16 位網路 ID、對方的 10 位節點 ID 和 IP。兩個 ID 都是十六進位。`serve` 在前台執行，按 Ctrl+C 停止。圖形版已經在執行（包括背景）或本機只主動連接對方時，無需再啟動 `serve`。

```sh
./zerofile networks
./zerofile policy
./zerofile policy 0123456789abcdef whitelist
./zerofile device 0123456789abcdef a1b2c3d4e5 allow
./zerofile serve
```

在裝置清單中按右鍵，對已驗證的裝置選擇「加入黑名單」、「加入白名單」或「依網路設定」。只變更該裝置透過所選網路存取本機的權限。若 macOS 27 顯示「未驗證」，請使用具備網路拓撲觀察權限的 Developer ID 正式版。

## 桌面操作

點選任一欄的「名稱」、「大小」或「修改日期」排序，再點一次即可反轉順序。左右兩欄會分別記住排序。檔案夾固定在前，按大小排序時只比較檔案。

從左側選擇裝置或透過 ZeroTier IP 連接。左欄本機，右欄遠端。按兩下目錄進入，點「磁碟」切換磁碟機，也可貼上絕對路徑。Mac 外接磁碟在 `/Volumes`。「隱藏檔案」可顯示以點開頭的檔案。

按住檔案或檔案夾所在行拖到另一側的空白處或反白的目錄。Command/Ctrl 或 Shift 多選。按兩下檔案會拷貝到另一側目前目錄。支援與 Finder、檔案總管雙向拖放。Windows 拖出時用 PowerShell 和 WinForms 暫存到 `%TEMP%\ZeroFile-Drag`，請預留空間。下次啟動清理超過一天的快取。

關閉視窗後繼續傳輸和共享。從 Mac 選單列或 Windows 系統匣恢復視窗。選擇「結束 ZeroFile」會停止共享並中斷傳輸。

## CLI 與 AI Agent

```sh
./zerofile peers --wait 3000
./zerofile probe 10.10.20.3
./zerofile roots 10.10.20.3
./zerofile ls 10.10.20.3 /home/alex
./zerofile ls 10.10.20.3 /home/alex --sort mtime --order desc
./zerofile stat 10.10.20.3 /home/alex/report.pdf
./zerofile get 10.10.20.3 /home/alex/report.pdf . --dry-run
./zerofile get 10.10.20.3 /home/alex/report.pdf . --node a1b2c3d4e5 --parallel 4 --progress
./zerofile put 10.10.20.3 ./README.md /home/alex --network 0123456789abcdef --conflict rename
```

`get` 和 `put` 的最後一個參數是已存在的目標目錄，遠端使用絕對路徑，例如 `'D:\資料'`。`--dry-run` 僅查詢源與目標中繼資料，不遞迴檢查衝突。用 `probe` 確認裝置，再用 `--node` 固定目標節點。網段重疊時指定 `--network`。

`schema` 列出指令。stdout 是 JSON，讀取 `ok` 和 `result` 或 `error.code`。結束碼 0 表示成功，1 出錯，2 有略過項，見 `result.skipped`。`--progress` 向 stderr 輸出逐行 JSON。`bytes` 包含重複使用的 `reused` 位元組。按 `EACCES`、`EIDENTITY`、`EEXIST`、`ESTALE` 等錯誤代碼判斷失敗原因。

同名目錄會合併，內容相同的檔案不必重傳，同名但內容不同時可選「略過」、「重新命名」或「覆寫」。重新命名會自動編號，例如 `報告 (1).pdf`，並保留原檔。勾選核取方塊後，所選動作僅套用到這次傳輸剩餘的衝突，包含子目錄。覆寫需要接收端使用 0.1.9 以上版本。 CLI: `--conflict skip|rename|overwrite|error`。略過連結和特殊檔案，不拷貝 ACL、延伸屬性和資源分支。點「重試」或重複執行指令可續傳。清除記錄不會刪除檔案。確定不再續傳後再清理 `.zerofile-*.part`。

1 MiB 以內的小檔案一次寫入，大檔案按 8 MiB 分塊驗證 SHA-256，單塊最多額外重試 3 次。`--parallel` 取值 1 到 8，預設 4。完成後優先以硬連結建立目標檔案，不支援時用排他拷貝。

## 排查和設定

先用目前帳號執行 `zerotier-cli -j listnetworks`。Windows 檢查 `Get-Service ZeroTierOneService` 和 `.\zerofile.cmd networks`。程式會檢查預設目錄、`bin`、PATH、已註冊的服務和活動網路介面卡。改用網路介面卡辨識時可能顯示網路 ID。可將 `ZEROFILE_ZT_CLI` 設為可信 CLI 的絕對路徑並重啟。Linux 如無權限，請管理員提供僅允許 `-j listnetworks` 的唯讀包裝程式。鄰居驗證需要 `/proc/net/arp` 或 `iproute2`。

確認對端已啟動並啟用同一網路。發現失敗時可直接連接虛擬 IP。防火牆只需允許虛擬子網路內 TCP 43781（檔案）和 UDP 43781（發現）。允許廣播的私有網路會在多點傳送之外補發子網路廣播。Mac 請檢查「區域網路」權限，確實要共享受保護位置時再授予「完整磁碟存取權」並重啟。

同一網路的成員可發現主機名稱和節點 ID。雙方依據虛擬網路介面卡、子網路和鄰居表中的 [ZeroTier MAC 映射](https://github.com/zerotier/ZeroTierOne/blob/dev/node/MAC.hpp) 核對身分，失敗時拒絕存取。通信保護依賴 ZeroTier，無額外密碼或證書。避免不可信網橋、可偽造二層位址和路由衝突的環境。不支援純 IPv6、經閘道轉發和非標準 MAC 的裝置。獲准的裝置可覆寫可寫入的檔案。ZeroFile 不提供遠端刪除和指令執行。規則檔案位置如下。

- macOS · `~/Library/Application Support/ZeroFile/policy.json`
- Windows · `%APPDATA%\ZeroFile\policy.json`
- Linux · `$XDG_CONFIG_HOME/zerofile/policy.json` / `~/.config/zerofile/policy.json`

## 開發與建置

從原始碼執行 CLI 只需 Node.js 22.12+ 和 `node src/cli.js`。`npm run package:linux` 使用 curl、tar 和 xz 建置兩個 Linux 套件。全平台建置需要 Mac、Xcode Command Line Tools 和 ImageMagick。Mac 版使用本機簽名，未公證，Windows 版未做發行商簽名。`scripts/linux-test.sh` 在隔離的 Docker 網路中模擬 ZeroTier 網路列表，驗證跨架構傳輸。驗證值見 `dist/SHA256SUMS`。

```sh
npm ci
node node_modules/electron/install.js
npm run native
npm test
npm run test:i18n
npm run test:tray
npm run test:startup
npm run test:drag
npm run test:sort
npm start
npm run package
```
