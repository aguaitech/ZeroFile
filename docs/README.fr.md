# ZeroFile

[English](../README.md) · [简体中文](README.zh-Hans.md) · [繁體中文](README.zh-Hant.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · **Français** · [Español](README.es.md) · [Português](README.pt.md) · [Русский](README.ru.md)

Parcourez les disques et copiez des fichiers ou des dossiers entre ordinateurs sur le même sous-réseau IPv4 [ZeroTier](https://www.zerotier.com/download/). ZeroFile suit la première langue du système et utilise l’anglais si elle n’est pas prise en charge. Sous Linux, l’ordre est `LC_ALL`, `LC_MESSAGES`, puis `LANG`.

> **Un appareil autorisé peut lire tous les fichiers accessibles à votre compte et créer des fichiers et dossiers là où vous pouvez écrire. Commencez par la liste d’autorisation et évitez de lancer le service en tant que root ou administrateur.**

## Installation

- macOS · `ZeroFile-macOS-arm64.zip` — Pour les Mac avec puce Apple. Placez `ZeroFile.app` dans Applications. La CLI se trouve dans `/Applications/ZeroFile.app/Contents/Resources/zerofile`.
- Windows · `ZeroFile-Windows-x64.zip` — Décompressez tout le dossier puis ouvrez `ZeroFile.exe`. Dans PowerShell, remplacez `./zerofile` par `.\zerofile.cmd`.
- Linux · `ZeroFile-Linux-x64.tar.gz` / `ZeroFile-Linux-arm64.tar.gz` — CLI uniquement, pour glibc, avec environnement d’exécution intégré. Vérifiez `uname -m`. Pour `x86_64`, suivez cet exemple. Pour `aarch64`, remplacez `x64` par `arm64`.

```sh
tar -xzf ZeroFile-Linux-x64.tar.gz
cd ZeroFile-Linux-x64
./zerofile schema
./zerofile networks
```

Les réglages en haut à droite ou dans la zone de notification permettent de démarrer à la connexion et en arrière-plan. Les deux options sont désactivées par défaut. Au démarrage et toutes les 12 h, l’application télécharge et vérifie les versions stables de GitHub. Installation manuelle. Les versions Mac signées avec Developer ID ne nécessitent pas de nouvelle signature. Vérifiez avec `./zerofile update --check` ou téléchargez avec `./zerofile update`. Les services Linux sont décrits dans la version anglaise.

## Partage et droits d’accès

Le partage est désactivé sur les nouveaux réseaux. Ouvrez « Droits d’accès » sur l’ordinateur qui reçoit les requêtes. La liste d’autorisation accepte uniquement les appareils marqués `allow`. La liste de blocage accepte tous les appareils sauf ceux marqués `deny`. `inherit` rétablit la règle du réseau et `off` désactive tout accès sur ce réseau.

Remplacez les identifiants hexadécimaux du réseau (16 caractères) et du nœud distant (10 caractères), ainsi que l’IP. `serve` reste au premier plan jusqu’à Ctrl+C. Inutile de le lancer si l’application de bureau fonctionne déjà ou si vous ne faites qu’initier des transferts.

```sh
./zerofile networks
./zerofile policy
./zerofile policy 0123456789abcdef whitelist
./zerofile device 0123456789abcdef a1b2c3d4e5 allow
./zerofile serve
```

Un clic droit sur un appareil vérifié permet de le bloquer, de l’autoriser ou de rétablir la règle du réseau. Seul son accès à cet ordinateur sur le réseau indiqué change. Si macOS 27 ne peut pas vérifier le nœud, utilisez une version signée avec Network Topology Observation.

## Application de bureau

Cliquez sur Nom, Taille ou Modifié le pour trier. Un second clic inverse l’ordre. Chaque volet mémorise son tri. Les dossiers restent en tête et seuls les fichiers sont comparés par taille.

Choisissez un appareil ou indiquez son IP ZeroTier. Le volet gauche affiche cet ordinateur, le droit affiche l’appareil distant. Double-cliquez sur un dossier ou saisissez un chemin absolu. Les disques externes du Mac se trouvent dans `/Volumes`.

Faites glisser une ligne vers l’autre volet, un dossier en surbrillance, le Finder ou l’Explorateur de fichiers. Utilisez Commande/Ctrl ou Maj pour une sélection multiple. Prévoyez de l’espace dans `%TEMP%\ZeroFile-Drag` pour les exports sous Windows.

Fermer la fenêtre laisse les transferts et le partage actifs. Utilisez la barre des menus ou la zone de notification pour rouvrir la fenêtre ou choisir « Quitter ZeroFile ».

## CLI et automatisation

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

Le dernier argument de `get` et `put` est un dossier de destination existant. Utilisez des chemins distants absolus. `--dry-run` vérifie seulement les métadonnées. Vérifiez l’appareil avec `probe` et fixez son ID avec `--node`. Si les sous-réseaux se chevauchent, indiquez `--network`.

`schema` liste les commandes. stdout renvoie du JSON et `--progress` écrit du NDJSON sur stderr. Codes de sortie : 0 succès, 1 erreur, 2 copie partielle. Consultez `error.code` et `result.skipped`.

Les dossiers fusionnent et les fichiers identiques sont réutilisés. En cas de contenu différent, choisissez Ignorer, Renommer (par exemple `Rapport (1).pdf`) ou Remplacer. Cochez la case pour appliquer ce choix aux autres conflits de ce transfert, y compris dans les sous-dossiers. Le remplacement nécessite la version 0.1.9 ou ultérieure sur la destination. CLI: `--conflict skip|rename|overwrite|error`. Les liens et fichiers spéciaux sont ignorés. Relancez la même commande pour vérifier `.zerofile-*.part` et reprendre. Les grands fichiers sont vérifiés par blocs de 8 MiB avec SHA-256. `--parallel` accepte de 1 à 8, avec 4 par défaut.

## Dépannage et configuration

Vérifiez `zerotier-cli -j listnetworks`. Sous Windows, essayez `Get-Service ZeroTierOneService` et `.\zerofile.cmd networks`. ZeroFile vérifie les dossiers habituels, PATH, le service enregistré et les cartes virtuelles. `ZEROFILE_ZT_CLI` peut indiquer le chemin absolu d’une CLI fiable. Sous Linux, demandez au besoin un script limité à la lecture de la liste des réseaux. La vérification des voisins requiert `/proc/net/arp` ou `iproute2`.

Activez le même réseau sur les deux appareils. Limitez TCP 43781 (fichiers) et UDP 43781 (découverte) au sous-réseau virtuel. À défaut de détection, connectez-vous par IP.

La protection des échanges repose sur ZeroTier, sans mot de passe supplémentaire. ZeroFile vérifie l’interface, le sous-réseau et l’adresse MAC du voisin. Évitez les ponts non fiables. Les réseaux uniquement IPv6 et les appareils derrière une passerelle ne sont pas pris en charge. Emplacements des règles :

- macOS · `~/Library/Application Support/ZeroFile/policy.json`
- Windows · `%APPDATA%\ZeroFile\policy.json`
- Linux · `$XDG_CONFIG_HOME/zerofile/policy.json` / `~/.config/zerofile/policy.json`

## Compilation et tests

Avec Node.js 22.12 ou ultérieur, lancez `node src/cli.js`. `npm run package:linux` utilise curl, tar et xz. La compilation de toutes les versions nécessite un Mac, Xcode Command Line Tools et ImageMagick. Les sommes de contrôle sont dans `dist/SHA256SUMS`.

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
