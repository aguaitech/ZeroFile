# ZeroFile

[English](../README.md) · **简体中文** · [繁體中文](README.zh-Hant.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · [Português](README.pt.md) · [Русский](README.ru.md)

在同一 [ZeroTier](https://www.zerotier.com/download/) 网络内浏览磁盘、复制文件和文件夹。两台电脑需加入同一 IPv4 子网。界面自动跟随系统首选语言，在启动、恢复焦点时和运行期间每 5 秒检查一次。未支持的语言使用英语。Linux 依次读取 `LC_ALL`、`LC_MESSAGES`、`LANG`。

> **允许的设备可读取当前用户可读的全部文件，并能在可写位置创建文件和文件夹。建议先用白名单，不要以 root 或管理员身份运行文件服务。**

## 安装

- macOS · `ZeroFile-macOS-arm64.zip` — 适用于 Apple 芯片。把 `ZeroFile.app` 拖进“应用程序”。命令行入口是 `/Applications/ZeroFile.app/Contents/Resources/zerofile`。
- Windows · `ZeroFile-Windows-x64.zip` — 完整解压再打开 `ZeroFile.exe`。在 PowerShell 中，把示例中的 `./zerofile` 替换为 `.\zerofile.cmd`。
- Linux · `ZeroFile-Linux-x64.tar.gz` / `ZeroFile-Linux-arm64.tar.gz` — 仅提供 CLI，适用于 glibc 系统，已自带运行时。用 `uname -m` 确认架构。`x86_64` 按下方命令操作，`aarch64` 将 `x64` 换成 `arm64`。

```sh
tar -xzf ZeroFile-Linux-x64.tar.gz
cd ZeroFile-Linux-x64
./zerofile schema
./zerofile networks
```

从右上角或托盘菜单打开“设置”。“开机自启动”和“静默启动”默认关闭，可以分别开启。两项都打开后，登录时只显示菜单栏或托盘图标。静默启动也适用于手动打开。桌面版默认在启动时及之后每 12 小时检查 GitHub Releases，自动下载并校验正式版，由你决定何时安装。使用 Developer ID 签名的 Mac 正式版无需重新签名。CLI 可用 `./zerofile update --check` 检查，或 `./zerofile update` 下载。Linux 包提供可选的 systemd 用户服务和更新定时器，安装步骤见英文文档。

## 共享与访问权限

新网络默认不共享。在接受访问的电脑上打开“访问权限”。**白名单模式**默认拒绝，只允许标为 `allow` 的设备。**黑名单模式**默认允许，仅拒绝标为 `deny` 的设备。`inherit` 恢复网络默认规则。`off` 关闭整个网络，优先于单独允许。不同网络可分别设置。

替换示例中的 16 位网络 ID、对方的 10 位节点 ID 和 IP。两个 ID 都是十六进制。`serve` 在前台运行，按 Ctrl+C 停止。图形版已经在运行（包括后台）或本机只主动连接对方时，无需再启动 `serve`。

```sh
./zerofile networks
./zerofile policy
./zerofile policy 0123456789abcdef whitelist
./zerofile device 0123456789abcdef a1b2c3d4e5 allow
./zerofile serve
```

右键点击设备列表中已核验的设备，选择“加入黑名单”“加入白名单”或“跟随网络”。只改变这台设备在菜单所示网络中访问本机的权限，不切换网络模式。macOS 27 若显示“未核验”，请使用带网络拓扑观察权限的 Developer ID 正式版。v0.1.10 和本地临时签名包不含此权限。

## 桌面操作

点击任一栏的“名称”“大小”或“修改日期”即可排序，再点一次反转顺序。左右两栏分别记住排序。文件夹始终在前，按大小排序时只比较文件大小。

从左侧选择设备或通过 ZeroTier IP 连接。左栏本机，右栏远端。双击目录进入，点“磁盘”切换盘符，也可粘贴绝对路径。Mac 外置盘在 `/Volumes`。“隐藏文件”可显示以点开头的文件。

按住文件或文件夹所在行拖到另一侧的空白处或高亮目录。Command/Ctrl 或 Shift 多选。双击文件会复制到另一侧当前目录。支持与访达、资源管理器双向拖放。Windows 拖出时用 PowerShell 和 WinForms 暂存到 `%TEMP%\ZeroFile-Drag`，请预留空间。下次启动清理超过一天的缓存。

关闭窗口后继续传输和共享。从 Mac 菜单栏或 Windows 托盘恢复窗口。选择“退出 ZeroFile”会停止共享并中断传输。

## CLI 与 AI Agent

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

`get` 和 `put` 的最后一个参数是已存在的目标目录，远端使用绝对路径，例如 `'D:\资料'`。`--dry-run` 仅查询源与目标元数据，不递归检查冲突。用 `probe` 确认设备，再用 `--node` 固定目标节点。网段重叠时指定 `--network`。

`get` 和 `put` 可用 `--conflict skip|rename|overwrite|error` 指定本次冲突处理策略。交互终端默认逐项提示，输入 `s`、`r`、`o` 分别选择跳过、重命名、覆盖，加 `a`（如 `ra`）可用于本次剩余冲突。非交互调用默认返回 `EEXIST`，不会自动覆盖。结果包含 `skipped`、`renamed`、`overwritten`。

`schema` 列出命令。stdout 是 JSON，读取 `ok` 和 `result` 或 `error.code`。退出码 0 表示成功，1 出错，2 有跳过项，见 `result.skipped`。`--progress` 向 stderr 输出逐行 JSON。`bytes` 包含复用的 `reused` 字节。按 `EACCES`、`EIDENTITY`、`EEXIST`、`ESTALE` 等错误码判断失败原因。

同名目录合并，相同文件复用，同名但内容不同时可选“跳过”“重命名”或“覆盖”。重命名自动编号，例如 `报告 (1).pdf`，保留原文件。批量传输时勾选复选框，选择仅对本次任务剩余的同名冲突生效，包括子目录。接收端需升级到 0.1.9 或以上才能覆盖。新文件校验完成后才替换原件，如果原件已变化则停止覆盖。跳过链接和特殊文件，不复制 ACL、扩展属性和资源叉。点“重试”或重复执行命令可续传。清除记录不会删除文件。确定不再续传后再清理 `.zerofile-*.part`。

1 MiB 以内的小文件一次写入，大文件按 8 MiB 分块校验 SHA-256，单块最多额外重试 3 次。`--parallel` 取值 1 到 8，默认 4。完成后优先以硬链接发布，不支持时用排他复制。

## 排查和配置

先用当前账号执行 `zerotier-cli -j listnetworks`。Windows 检查 `Get-Service ZeroTierOneService` 和 `.\zerofile.cmd networks`。程序查找常规目录、`bin`、PATH、已注册的服务和活动网卡。回退到网卡识别时可能显示网络 ID。可将 `ZEROFILE_ZT_CLI` 设为可信 CLI 的绝对路径并重启。Linux 如无权限，请管理员提供仅允许 `-j listnetworks` 的只读包装程序。邻居校验需要 `/proc/net/arp` 或 `iproute2`。

确认对端已启动并启用同一网络。发现失败时可直接连接虚拟 IP。防火墙只需允许虚拟子网内 TCP 43781（文件）和 UDP 43781（发现）。允许广播的私有网络会在组播之外补发子网广播。Mac 请检查“本地网络”权限，确实要共享受保护位置时再授予“完全磁盘访问权限”并重启。

同一网络的成员可发现主机名和节点 ID。双方依据虚拟网卡、子网和邻居表中的 [ZeroTier MAC 映射](https://github.com/zerotier/ZeroTierOne/blob/dev/node/MAC.hpp) 核对身份，失败时拒绝访问。通信保护依赖 ZeroTier，无额外密码或证书。避免不可信网桥、可伪造二层地址和路由冲突的环境。不支持纯 IPv6、经网关转发和非标准 MAC 的设备。获准的设备可以主动覆盖可写文件。ZeroFile 不提供远端删除和命令执行。策略文件位置如下。

- macOS · `~/Library/Application Support/ZeroFile/policy.json`
- Windows · `%APPDATA%\ZeroFile\policy.json`
- Linux · `$XDG_CONFIG_HOME/zerofile/policy.json` / `~/.config/zerofile/policy.json`

## 开发与构建

从源码运行 CLI 只需 Node.js 22.12+ 和 `node src/cli.js`。`npm run package:linux` 使用 curl、tar 和 xz 构建两个 Linux 包。全平台构建需要 Mac、Xcode Command Line Tools 和 ImageMagick。本地构建的 Mac 版使用临时签名，未经公证，Windows 版未做发行商签名。`scripts/linux-test.sh` 在隔离的 Docker 网络中模拟 ZeroTier 网络列表，验证跨架构传输。校验值见 `dist/SHA256SUMS`。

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
