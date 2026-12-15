# ZeroFile

[English](../README.md) · [简体中文](README.zh-Hans.md) · [繁體中文](README.zh-Hant.md) · [日本語](README.ja.md) · **한국어** · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · [Português](README.pt.md) · [Русский](README.ru.md)

같은 [ZeroTier](https://www.zerotier.com/download/) IPv4 서브넷에 연결된 컴퓨터에서 드라이브를 탐색하고 파일과 폴더를 복사합니다. 시스템의 첫 번째 기본 언어를 자동으로 사용하며 지원하지 않으면 영어로 표시합니다. Linux에서는 `LC_ALL`, `LC_MESSAGES`, `LANG` 순으로 확인합니다.

> **허용된 기기는 현재 계정이 읽을 수 있는 모든 파일을 읽고 쓰기 권한이 있는 곳에 파일과 폴더를 만들 수 있습니다. 먼저 허용 목록을 사용하고 관리자나 root로 서비스하지 마세요.**

## 설치

- macOS · `ZeroFile-macOS-arm64.zip` — Apple Silicon용입니다. `ZeroFile.app`을 응용 프로그램으로 옮기세요. CLI 경로는 `/Applications/ZeroFile.app/Contents/Resources/zerofile`입니다.
- Windows · `ZeroFile-Windows-x64.zip` — 전체 압축을 풀고 `ZeroFile.exe`를 실행하세요. PowerShell에서는 `./zerofile` 대신 `.\zerofile.cmd`를 사용합니다.
- Linux · `ZeroFile-Linux-x64.tar.gz` / `ZeroFile-Linux-arm64.tar.gz` — glibc 기반 CLI 전용이며 런타임이 포함됩니다. `uname -m` 결과가 `x86_64`이면 아래 명령을 사용하고 `aarch64`이면 `x64`를 `arm64`로 바꾸세요.

```sh
tar -xzf ZeroFile-Linux-x64.tar.gz
cd ZeroFile-Linux-x64
./zerofile schema
./zerofile networks
```

오른쪽 위 또는 트레이의 설정에서 로그인 시 자동 시작과 조용히 시작을 따로 켤 수 있습니다. 둘 다 기본값은 꺼짐입니다. 데스크톱 앱은 시작할 때와 12시간마다 GitHub 안정 버전을 다운로드하고 검증합니다. 설치는 수동입니다. Developer ID로 서명된 Mac 버전은 다시 서명할 필요가 없습니다. `./zerofile update --check`로 확인하고 `./zerofile update`로 다운로드합니다. Linux 사용자 서비스는 영문 안내를 참고하세요.

## 공유 및 접근 권한

새 네트워크는 공유가 꺼져 있습니다. 연결을 받는 기기에서 ‘접근 권한’을 여세요. 허용 목록 모드는 `allow` 기기만 허용하고, 차단 목록 모드는 `deny` 기기 외에는 모두 허용합니다. `inherit`는 네트워크 기본값을 복원하고 `off`는 개별 허용을 포함한 모든 공유를 끕니다.

예시의 16자리 네트워크 ID, 상대 기기의 10자리 노드 ID와 IP를 바꾸세요. 두 ID 모두 16진수입니다. `serve`는 Ctrl+C로 종료합니다. 데스크톱 앱이 이미 실행 중이거나 연결을 시작하기만 하는 기기에서는 필요하지 않습니다.

```sh
./zerofile networks
./zerofile policy
./zerofile policy 0123456789abcdef whitelist
./zerofile device 0123456789abcdef a1b2c3d4e5 allow
./zerofile serve
```

확인된 기기를 오른쪽 클릭해 차단 목록이나 허용 목록에 추가하거나 네트워크 기본값을 복원합니다. 표시된 네트워크에서 이 컴퓨터로 들어오는 접근 규칙만 바뀝니다. macOS 27에서 미확인으로 표시되면 네트워크 토폴로지 관찰 권한으로 서명된 빌드를 사용하세요.

## 데스크톱 사용법

이름, 크기 또는 수정일을 클릭하여 정렬합니다. 다시 클릭하면 순서가 바뀝니다. 각 창은 정렬 순서를 따로 기억합니다. 폴더는 항상 먼저 표시되며 크기는 파일끼리만 비교합니다.

왼쪽에서 기기를 고르거나 ZeroTier IP를 입력하세요. 왼쪽 창은 로컬, 오른쪽은 원격입니다. 폴더를 두 번 클릭하거나 절대 경로를 입력합니다. Mac 외장 드라이브는 `/Volumes`에 있습니다.

행의 아무 곳이나 잡고 반대편 창이나 강조된 폴더로 끕니다. Command/Ctrl 또는 Shift로 여러 항목을 선택합니다. Finder와 파일 탐색기에서도 끌어놓을 수 있습니다. Windows는 내보낼 때 `%TEMP%\ZeroFile-Drag`에 임시 저장하므로 여유 공간이 필요합니다.

창을 닫아도 공유와 전송은 계속됩니다. 메뉴 막대나 시스템 트레이에서 다시 열거나 ‘ZeroFile 종료’를 선택해 중지합니다.

## CLI 및 자동화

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

`get`과 `put`의 마지막 인수는 기존 대상 폴더입니다. 원격 경로는 절대 경로로 지정하세요. `--dry-run`은 메타데이터만 확인합니다. `probe`로 기기를 확인하고 `--node`로 ID를 고정합니다. 서브넷이 겹치면 `--network`를 지정하세요.

`schema`는 명령 목록을 표시합니다. 표준 출력은 JSON이며 `--progress`는 표준 오류로 진행률을 한 줄씩 보냅니다. 종료 코드는 성공 0, 오류 1, 일부 건너뜀 2입니다. `error.code`와 `result.skipped`를 확인하세요.

동일한 폴더는 병합하고 내용이 같은 파일은 재사용합니다. 이름이 같고 내용이 다르면 건너뛰기, 이름 변경(예: `보고서 (1).pdf`), 덮어쓰기 중 하나를 선택합니다. 체크하면 하위 폴더를 포함해 이번 전송의 나머지 충돌에만 적용됩니다. 덮어쓰려면 대상 기기에 0.1.9 이상이 필요합니다. CLI: `--conflict skip|rename|overwrite|error`. 링크와 특수 파일은 건너뜁니다. 같은 명령을 반복하면 `.zerofile-*.part`를 검증하고 이어서 전송합니다. 큰 파일은 8 MiB 단위로 SHA-256 검증을 거칩니다. `--parallel`은 1~8이며 기본값은 4입니다.

## 연결 문제와 설정

`zerotier-cli -j listnetworks`를 확인하세요. Windows에서는 `Get-Service ZeroTierOneService`와 `.\zerofile.cmd networks`로 확인합니다. 표준 경로, PATH, 서비스 및 가상 어댑터를 검색합니다. `ZEROFILE_ZT_CLI`에 신뢰할 수 있는 CLI의 절대 경로를 지정할 수 있습니다. Linux에서는 필요한 경우 관리자에게 목록 조회 전용 래퍼를 요청하세요. `/proc/net/arp` 또는 `iproute2`가 필요합니다.

양쪽에서 같은 네트워크를 켜고 가상 서브넷 안에서만 전송용 TCP 43781과 검색용 UDP 43781을 허용하세요. 검색되지 않으면 IP로 연결합니다.

통신 보호는 ZeroTier에 의존하며 별도 암호는 없습니다. 가상 어댑터와 이웃 테이블의 MAC 주소로 노드를 검증합니다. 신뢰할 수 없는 브리지, IPv6 전용 네트워크, 게이트웨이 경유 연결은 지원하지 않습니다. 정책은 다음 위치에 저장됩니다.

- macOS · `~/Library/Application Support/ZeroFile/policy.json`
- Windows · `%APPDATA%\ZeroFile\policy.json`
- Linux · `$XDG_CONFIG_HOME/zerofile/policy.json` / `~/.config/zerofile/policy.json`

## 빌드 및 테스트

Node.js 22.12 이상에서 `node src/cli.js`를 실행하세요. Linux 패키지는 curl, tar, xz와 `npm run package:linux`로 만듭니다. 전체 빌드에는 Mac, Xcode Command Line Tools, ImageMagick이 필요합니다. 체크섬은 `dist/SHA256SUMS`에 있습니다.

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
