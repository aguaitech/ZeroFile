# ZeroFile

[English](../README.md) · [简体中文](README.zh-Hans.md) · [繁體中文](README.zh-Hant.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · [Português](README.pt.md) · **Русский**

Просматривайте диски и копируйте файлы и папки между компьютерами в общей подсети IPv4 [ZeroTier](https://www.zerotier.com/download/). ZeroFile использует основной язык системы. Если он не поддерживается, интерфейс будет на английском. В Linux приоритет имеют `LC_ALL`, затем `LC_MESSAGES` и `LANG`.

> **Разрешённые устройства могут читать все доступные вашей учётной записи файлы и создавать файлы и папки там, где есть право записи. Начните с белого списка и не запускайте службу от имени root или администратора.**

## Установка

- macOS · `ZeroFile-macOS-arm64.zip` — Для Mac с процессором Apple. Переместите `ZeroFile.app` в «Программы». Путь к CLI — `/Applications/ZeroFile.app/Contents/Resources/zerofile`.
- Windows · `ZeroFile-Windows-x64.zip` — Распакуйте всю папку и запустите `ZeroFile.exe`. В PowerShell замените `./zerofile` на `.\zerofile.cmd`.
- Linux · `ZeroFile-Linux-x64.tar.gz` / `ZeroFile-Linux-arm64.tar.gz` — Только CLI для систем с glibc. Среда выполнения включена. Проверьте `uname -m`. Для `x86_64` используйте команды ниже, для `aarch64` замените `x64` на `arm64`.

```sh
tar -xzf ZeroFile-Linux-x64.tar.gz
cd ZeroFile-Linux-x64
./zerofile schema
./zerofile networks
```

В настройках справа вверху или в трее можно включить запуск при входе и фоновый запуск. По умолчанию обе опции отключены. При старте и каждые 12 часов приложение загружает и проверяет стабильные версии GitHub. Установка вручную. Локальную сборку Mac перед заменой нужно подписать заново. Проверка — `./zerofile update --check`, загрузка — `./zerofile update`. Службы Linux описаны в английской версии.

## Общий доступ

Для новых сетей доступ выключен. Откройте «Права доступа» на компьютере, который будет принимать запросы. Белый список разрешает доступ только узлам с правилом `allow`. Чёрный список разрешает доступ всем, кроме узлов с правилом `deny`. `inherit` восстанавливает правило сети, `off` отключает доступ для всех.

Замените 16-значный ID сети, 10-значный ID другого узла и IP-адрес. Оба ID шестнадцатеричные. `serve` работает до нажатия Ctrl+C. Если приложение уже запущено или компьютер только инициирует передачи, запускать `serve` не нужно.

```sh
./zerofile networks
./zerofile policy
./zerofile policy 0123456789abcdef whitelist
./zerofile device 0123456789abcdef a1b2c3d4e5 allow
./zerofile serve
```

Щёлкните правой кнопкой по проверенному устройству, чтобы добавить его в чёрный или белый список либо вернуть правило сети. Меняется только входящий доступ в указанной сети. Если macOS 27 не может проверить узел, используйте сборку, подписанную с разрешением Network Topology Observation.

## Графический интерфейс

Нажмите на заголовок «Имя», «Размер» или «Изменено» для сортировки. Повторное нажатие меняет порядок. Панели запоминают его отдельно. Папки всегда идут первыми, размер сравнивается только у файлов.

Выберите устройство или введите его IP в ZeroTier. Слева показаны локальные файлы, справа — удалённые. Дважды щёлкните папку или введите полный путь. Внешние диски Mac находятся в `/Volumes`.

Перетащите строку в соседнюю панель, выделенную папку, Finder или Проводник. Для выбора нескольких объектов используйте Command/Ctrl или Shift. В Windows нужен запас места для временных файлов в `%TEMP%\ZeroFile-Drag`.

При закрытии окна обмен продолжается. В строке меню или системном трее можно снова открыть окно или выбрать «Выйти из ZeroFile».

## CLI и автоматизация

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

Последний аргумент `get` и `put` — существующая папка назначения. Для удалённых файлов укажите полный путь. `--dry-run` проверяет только метаданные. Проверьте узел командой `probe` и закрепите ID через `--node`. При пересечении подсетей задайте `--network`.

`schema` выводит список команд. В stdout поступает JSON, а с `--progress` в stderr поступает NDJSON. Код выхода 0 означает успех, 1 — ошибку, 2 — частичное копирование. Проверяйте `error.code` и `result.skipped`.

Папки объединяются, одинаковые файлы используются повторно. Если содержимое отличается, выберите «Пропустить», «Переименовать» (например, `Отчёт (1).pdf`) или «Заменить». Флажок распространяет выбор на оставшиеся конфликты этой передачи, включая подпапки. Для замены на принимающем устройстве нужна версия 0.1.9 или новее. CLI: `--conflict skip|rename|overwrite|error`. Ссылки и специальные файлы пропускаются. Для проверки `.zerofile-*.part` и продолжения повторите команду. Большие файлы проверяются по SHA-256 блоками по 8 МиБ. `--parallel` принимает значения 1–8, по умолчанию 4.

## Диагностика и настройка

Проверьте `zerotier-cli -j listnetworks`. В Windows выполните `Get-Service ZeroTierOneService` и `.\zerofile.cmd networks`. Программа проверяет стандартные папки, PATH, зарегистрированную службу и виртуальные адаптеры. В `ZEROFILE_ZT_CLI` можно задать полный путь к доверенной CLI. В Linux при необходимости попросите администратора предоставить скрипт только для чтения списка сетей. Для проверки соседей нужен `/proc/net/arp` или `iproute2`.

Включите одну и ту же сеть с обеих сторон. Разрешите TCP 43781 для файлов и UDP 43781 для обнаружения только в виртуальной подсети. При необходимости подключитесь по IP.

За защиту соединения отвечает ZeroTier. Отдельного пароля нет. ZeroFile проверяет адаптер, подсеть и MAC-адрес соседа. Избегайте недоверенных мостов. Сети только с IPv6 и узлы за шлюзом не поддерживаются. Файлы правил:

- macOS · `~/Library/Application Support/ZeroFile/policy.json`
- Windows · `%APPDATA%\ZeroFile\policy.json`
- Linux · `$XDG_CONFIG_HOME/zerofile/policy.json` / `~/.config/zerofile/policy.json`

## Сборка и тестирование

С Node.js 22.12 и выше запустите `node src/cli.js`. Для `npm run package:linux` нужны curl, tar и xz. Для сборки всех пакетов нужен Mac с Xcode Command Line Tools и ImageMagick. Контрольные суммы находятся в `dist/SHA256SUMS`.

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
