# ZeroFile

[English](../README.md) · [简体中文](README.zh-Hans.md) · [繁體中文](README.zh-Hant.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · **Deutsch** · [Français](README.fr.md) · [Español](README.es.md) · [Português](README.pt.md) · [Русский](README.ru.md)

Mit ZeroFile durchsuchen Sie Laufwerke und kopieren Dateien zwischen Rechnern im selben IPv4-Subnetz von [ZeroTier](https://www.zerotier.com/download/). Die Oberfläche folgt der ersten Systemsprache. Bei nicht unterstützten Sprachen erscheint Englisch. Unter Linux gilt die Reihenfolge `LC_ALL`, `LC_MESSAGES`, `LANG`.

> **Zugelassene Geräte können alle für Ihr Konto lesbaren Dateien lesen und an beschreibbaren Orten Dateien und Ordner anlegen. Beginnen Sie mit der Zulassungsliste und starten Sie den Dienst ohne Administrator- oder Root-Rechte.**

## Installation

- macOS · `ZeroFile-macOS-arm64.zip` — Für Apple Silicon. Verschieben Sie `ZeroFile.app` nach „Programme“. Die CLI liegt unter `/Applications/ZeroFile.app/Contents/Resources/zerofile`.
- Windows · `ZeroFile-Windows-x64.zip` — Entpacken Sie den gesamten Ordner und öffnen Sie `ZeroFile.exe`. In PowerShell verwenden Sie `.\zerofile.cmd` anstelle von `./zerofile`.
- Linux · `ZeroFile-Linux-x64.tar.gz` / `ZeroFile-Linux-arm64.tar.gz` — Nur CLI für glibc, inklusive Laufzeitumgebung. Prüfen Sie `uname -m`. Bei `x86_64` gelten die folgenden Befehle, bei `aarch64` ersetzen Sie `x64` durch `arm64`.

```sh
tar -xzf ZeroFile-Linux-x64.tar.gz
cd ZeroFile-Linux-x64
./zerofile schema
./zerofile networks
```

In den Einstellungen oben rechts oder im Infobereich sind Autostart und Hintergrundstart getrennt schaltbar und standardmäßig aus. Beim Start und alle 12 Stunden lädt und prüft die Desktop-App stabile GitHub-Versionen. Installation manuell. Mac-Versionen mit Developer ID benötigen keine erneute Signatur. Prüfen mit `./zerofile update --check`, laden mit `./zerofile update`. Linux-Benutzerdienste sind in der englischen Anleitung beschrieben.

## Freigabe und Zugriff

Neue Netzwerke sind zunächst deaktiviert. Öffnen Sie „Zugriffsrechte“ auf dem Rechner, der Anfragen annimmt. Die Zulassungsliste erlaubt nur Geräte mit `allow`. Die Sperrliste erlaubt alle außer Geräten mit `deny`. `inherit` stellt den Netzwerkstandard wieder her. `off` deaktiviert die gesamte Freigabe für dieses Netz.

Ersetzen Sie die 16-stellige Netzwerk-ID, die 10-stellige Knoten-ID des anderen Rechners und die IP. Beide IDs sind hexadezimal. `serve` läuft bis Strg+C. Bei laufender Desktop-App oder reinem Clientbetrieb ist kein weiterer Dienst nötig.

```sh
./zerofile networks
./zerofile policy
./zerofile policy 0123456789abcdef whitelist
./zerofile device 0123456789abcdef a1b2c3d4e5 allow
./zerofile serve
```

Klicken Sie mit der rechten Maustaste auf ein geprüftes Gerät, um es zur Sperr- oder Zulassungsliste hinzuzufügen oder den Netzwerkstandard wiederherzustellen. Nur der eingehende Zugriff im angezeigten Netzwerk ändert sich. Bei ungeprüften Geräten unter macOS 27 verwenden Sie eine signierte Version mit Network Topology Observation.

## Desktop-App

Klicken Sie auf Name, Größe oder Geändert, um zu sortieren. Ein weiterer Klick kehrt die Reihenfolge um. Jede Seite speichert ihre Sortierung. Ordner bleiben oben. Nur Dateien werden nach Größe verglichen.

Wählen Sie ein Gerät oder geben Sie dessen ZeroTier-IP ein. Links sehen Sie den lokalen, rechts den entfernten Rechner. Öffnen Sie einen Ordner per Doppelklick oder absolutem Pfad. Externe Mac-Laufwerke liegen unter `/Volumes`.

Ziehen Sie eine Zeile in die andere Spalte, in einen markierten Ordner oder in den Finder bzw. Explorer. Mehrfachauswahl mit Command/Strg oder Umschalt. Windows benötigt für Exporte freien Platz unter `%TEMP%\ZeroFile-Drag`.

Beim Schließen des Fensters laufen Freigabe und Übertragungen weiter. Über die Menüleiste oder den Infobereich öffnen Sie das Fenster erneut oder wählen „ZeroFile beenden“.

## CLI und Automatisierung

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

Das letzte Argument von `get` und `put` ist ein vorhandener Zielordner. Geben Sie entfernte Pfade absolut an. `--dry-run` prüft nur Metadaten. Prüfen Sie die Gegenstelle mit `probe` und fixieren Sie die ID mit `--node`. Bei überlappenden Netzen ist `--network` erforderlich.

`schema` listet die Befehle auf. stdout liefert JSON, `--progress` schreibt NDJSON auf stderr. Exitcodes: 0 Erfolg, 1 Fehler, 2 teilweise abgeschlossen. Prüfen Sie `error.code` und `result.skipped`.

Ordner werden zusammengeführt, identische Dateien wiederverwendet. Bei abweichendem Inhalt wählen Sie Überspringen, Umbenennen (z. B. `Bericht (1).pdf`) oder Überschreiben. Das Kontrollkästchen gilt für alle weiteren Konflikte dieser Übertragung, auch in Unterordnern. Zum Überschreiben muss auf dem Zielgerät mindestens Version 0.1.9 laufen. CLI: `--conflict skip|rename|overwrite|error`. Links und Spezialdateien werden übersprungen. Wiederholen Sie denselben Befehl, um nach Prüfung von `.zerofile-*.part` fortzufahren. Große Dateien werden in 8-MiB-Blöcken mit SHA-256 geprüft. `--parallel` erlaubt 1–8, Standard 4.

## Fehlersuche und Konfiguration

Testen Sie `zerotier-cli -j listnetworks`. Unter Windows helfen `Get-Service ZeroTierOneService` und `.\zerofile.cmd networks`. ZeroFile prüft Standardpfade, PATH, den registrierten Dienst und virtuelle Adapter. `ZEROFILE_ZT_CLI` kann auf den absoluten Pfad einer vertrauenswürdigen CLI zeigen. Unter Linux kann der Administrator bei Bedarf einen Wrapper nur für die Netzwerkliste bereitstellen. Für die Nachbarprüfung wird `/proc/net/arp` oder `iproute2` benötigt.

Aktivieren Sie auf beiden Geräten dasselbe Netz. Erlauben Sie nur im virtuellen Subnetz TCP 43781 für Dateien und UDP 43781 für die Erkennung. Bei fehlender Erkennung verbinden Sie sich per IP.

ZeroTier schützt die Verbindung. Es gibt kein zusätzliches Passwort. ZeroFile prüft Adapter, Subnetz und MAC-Zuordnung der Nachbarn. Vermeiden Sie nicht vertrauenswürdige Bridges. Reine IPv6-Netze und über Gateways erreichbare Geräte werden nicht unterstützt. Die Regeln stehen hier:

- macOS · `~/Library/Application Support/ZeroFile/policy.json`
- Windows · `%APPDATA%\ZeroFile\policy.json`
- Linux · `$XDG_CONFIG_HOME/zerofile/policy.json` / `~/.config/zerofile/policy.json`

## Erstellen und testen

Start aus dem Quellcode mit Node.js 22.12+ und `node src/cli.js`. `npm run package:linux` benötigt curl, tar und xz. Für alle Pakete benötigen Sie einen Mac mit Xcode Command Line Tools und ImageMagick. Prüfsummen stehen in `dist/SHA256SUMS`.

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
