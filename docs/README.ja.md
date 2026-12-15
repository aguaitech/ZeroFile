# ZeroFile

[English](../README.md) · [简体中文](README.zh-Hans.md) · [繁體中文](README.zh-Hant.md) · **日本語** · [한국어](README.ko.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · [Português](README.pt.md) · [Русский](README.ru.md)

同じ [ZeroTier](https://www.zerotier.com/download/) IPv4 サブネットに参加したコンピュータ間で、ドライブを参照し、ファイルやフォルダをコピーできます。表示言語はシステムの最優先言語に従い、未対応なら英語になります。Linux では `LC_ALL`、`LC_MESSAGES`、`LANG` の順で参照します。

> **許可した端末は、このアカウントで読めるすべてのファイルを読み、書き込み可能な場所にファイルやフォルダを作成できます。まず許可リストを使い、管理者や root での常駐は避けてください。**

## インストール

- macOS · `ZeroFile-macOS-arm64.zip` — Apple シリコン用です。`ZeroFile.app` を「アプリケーション」に移動します。CLI は `/Applications/ZeroFile.app/Contents/Resources/zerofile` にあります。
- Windows · `ZeroFile-Windows-x64.zip` — フォルダ全体を展開し `ZeroFile.exe` を起動します。PowerShell では `./zerofile` の代わりに `.\zerofile.cmd` を使います。
- Linux · `ZeroFile-Linux-x64.tar.gz` / `ZeroFile-Linux-arm64.tar.gz` — glibc 用の CLI のみで、ランタイムを同梱しています。`uname -m` が `x86_64` なら以下の例を使い、`aarch64` なら `x64` を `arm64` に置き換えます。

```sh
tar -xzf ZeroFile-Linux-x64.tar.gz
cd ZeroFile-Linux-x64
./zerofile schema
./zerofile networks
```

右上またはトレイの設定で、ログイン時の起動とバックグラウンド起動を個別に有効にできます。両方とも既定ではオフです。デスクトップ版は起動時と 12 時間ごとに GitHub の安定版をダウンロードし検証します。インストールは手動です。Developer ID で署名された Mac 版の再署名は不要です。確認は `./zerofile update --check`、取得は `./zerofile update` です。Linux のユーザーサービスは英語版を参照してください。

## アクセス権

新しいネットワークでは共有は無効です。アクセスを受ける側で「アクセス権」を開きます。許可リストでは `allow` の端末だけが接続でき、ブロックリストでは `deny` 以外の端末が接続できます。`inherit` でネットワークの既定値に戻り、`off` で端末別の許可も無効になります。

ネットワーク ID は 16 桁、相手のノード ID は 10 桁の 16 進数です。例の ID と IP を実際の値に変更してください。`serve` は Ctrl+C で停止します。デスクトップ版が起動中の場合や接続するだけの端末では不要です。

```sh
./zerofile networks
./zerofile policy
./zerofile policy 0123456789abcdef whitelist
./zerofile device 0123456789abcdef a1b2c3d4e5 allow
./zerofile serve
```

確認済みデバイスを右クリックして、ブロックリストへの追加、許可リストへの追加、ネットワーク設定への復帰を選びます。表示中のネットワークでこの端末に接続する権限だけが変わります。macOS 27 で未確認と表示される場合は、ネットワークトポロジー観測権限付きの署名済みビルドを使用してください。

## デスクトップ版

名前、サイズ、変更日をクリックして並べ替えます。再度クリックすると逆順になります。左右のペインで並び順を個別に記憶します。フォルダは常に先頭で、サイズ比較はファイルのみが対象です。

左側から端末を選ぶか ZeroTier IP を入力します。左ペインは手元の端末、右は接続先です。フォルダをダブルクリックするか絶対パスを入力します。Mac の外付けドライブは `/Volumes` にあります。

行のどこからでも反対側のペイン、強調されたフォルダ、Finder、エクスプローラーにドラッグできます。複数選択には Command/Ctrl または Shift を使います。Windows では `%TEMP%\ZeroFile-Drag` に一時保存するため空き容量が必要です。

ウィンドウを閉じても共有と転送は続きます。メニューバーまたはタスクトレイから再度開くか、「ZeroFile を終了」を選んで停止します。

## CLI と自動化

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

`get` と `put` の最後の引数は既存の転送先フォルダです。リモート側は絶対パスで指定します。`--dry-run` はメタデータのみを確認します。`probe` で端末を確認し、`--node` で ID を指定します。サブネットが重なる場合は `--network` を指定してください。

`schema` でコマンドを一覧できます。標準出力は JSON、`--progress` では標準エラーに進捗を 1 行ずつ出力します。終了コードは成功が 0、エラーが 1、一部スキップが 2 です。`error.code` と `result.skipped` を確認してください。

同名のフォルダは統合し、同一ファイルは再利用します。同名で内容が異なる場合は、スキップ、名前を変更（例 `報告 (1).pdf`）、上書きから選択できます。チェックを入れるとサブフォルダを含めて今回の転送の残りの競合にも適用されます。上書きには転送先で 0.1.9 以降が必要です。 CLI: `--conflict skip|rename|overwrite|error`。リンクと特殊ファイルはスキップします。同じコマンドを再実行すると `.zerofile-*.part` を検証して再開します。大きなファイルは 8 MiB ごとに SHA-256 で検証します。`--parallel` は 1～8、既定値は 4 です。

## 接続の確認

`zerotier-cli -j listnetworks` を確認します。Windows では `Get-Service ZeroTierOneService` と `.\zerofile.cmd networks` を実行します。標準フォルダ、PATH、サービス、仮想アダプタから検出します。`ZEROFILE_ZT_CLI` で信頼できる CLI の絶対パスを指定できます。Linux では必要に応じて管理者に一覧取得専用のラッパーを依頼し、`/proc/net/arp` または `iproute2` を利用可能にしてください。

同じネットワークを双方で有効にします。転送は TCP 43781、検出は UDP 43781 です。仮想サブネット内だけで許可してください。検出できない場合は IP で接続します。

通信の保護は ZeroTier に依存します。独自のパスワードはありません。仮想アダプタと近隣テーブルの MAC アドレスからノードを検証します。信頼できないブリッジ、IPv6 のみの環境、ゲートウェイ経由の接続は対象外です。規則の保存先は次のとおりです。

- macOS · `~/Library/Application Support/ZeroFile/policy.json`
- Windows · `%APPDATA%\ZeroFile\policy.json`
- Linux · `$XDG_CONFIG_HOME/zerofile/policy.json` / `~/.config/zerofile/policy.json`

## ビルドとテスト

Node.js 22.12 以降で `node src/cli.js` を実行できます。Linux 版のみなら curl、tar、xz を用意し `npm run package:linux` を実行します。全プラットフォームのビルドには Mac、Xcode Command Line Tools、ImageMagick が必要です。チェックサムは `dist/SHA256SUMS` にあります。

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
