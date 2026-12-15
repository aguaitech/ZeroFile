# ZeroFile

[English](../README.md) · [简体中文](README.zh-Hans.md) · [繁體中文](README.zh-Hant.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · **Português** · [Русский](README.ru.md)

Explore discos e copie arquivos ou pastas entre computadores da mesma sub-rede IPv4 do [ZeroTier](https://www.zerotier.com/download/). O ZeroFile segue o primeiro idioma do sistema e usa inglês quando o idioma não está disponível. No Linux, a ordem é `LC_ALL`, `LC_MESSAGES` e `LANG`.

> **Dispositivos autorizados podem ler todos os arquivos acessíveis à sua conta e criar arquivos e pastas onde houver permissão de gravação. Comece pela lista de permissão. Evite executar o serviço como administrador ou root.**

## Instalação

- macOS · `ZeroFile-macOS-arm64.zip` — Para Mac com chip da Apple. Mova `ZeroFile.app` para Aplicativos. A CLI está em `/Applications/ZeroFile.app/Contents/Resources/zerofile`.
- Windows · `ZeroFile-Windows-x64.zip` — Extraia a pasta inteira e abra `ZeroFile.exe`. No PowerShell, use `.\zerofile.cmd` no lugar de `./zerofile`.
- Linux · `ZeroFile-Linux-x64.tar.gz` / `ZeroFile-Linux-arm64.tar.gz` — Apenas CLI para glibc, com o ambiente de execução incluído. Verifique `uname -m`. Se aparecer `x86_64`, siga o exemplo. Para `aarch64`, troque `x64` por `arm64`.

```sh
tar -xzf ZeroFile-Linux-x64.tar.gz
cd ZeroFile-Linux-x64
./zerofile schema
./zerofile networks
```

Nas configurações no canto superior direito ou na bandeja, ative separadamente o início ao entrar e em segundo plano. Ambos vêm desativados. Ao iniciar e a cada 12 h o aplicativo baixa e verifica versões estáveis do GitHub. Instale manualmente. Versões do Mac assinadas com Developer ID dispensam nova assinatura. Consulte com `./zerofile update --check` e baixe com `./zerofile update`. Veja os serviços Linux no guia em inglês.

## Compartilhamento e permissões

Novas redes começam desativadas. Abra “Permissões” no computador que recebe solicitações. A lista de permissão aceita apenas dispositivos com `allow`. A lista de bloqueio aceita todos, exceto os marcados com `deny`. `inherit` restaura o padrão da rede. `off` desativa o acesso até para dispositivos autorizados.

Substitua o ID da rede de 16 dígitos hexadecimais, o ID do nó remoto de 10 dígitos hexadecimais e o IP. `serve` fica ativo até Ctrl+C. Não é necessário quando o aplicativo já está em execução ou quando o computador apenas inicia transferências.

```sh
./zerofile networks
./zerofile policy
./zerofile policy 0123456789abcdef whitelist
./zerofile device 0123456789abcdef a1b2c3d4e5 allow
./zerofile serve
```

Clique com o botão direito em um dispositivo verificado para bloquear, permitir ou restaurar a regra da rede. Só muda o acesso de entrada na rede indicada. Se o macOS 27 não verificar o nó, use uma versão assinada com Network Topology Observation.

## Aplicativo para computador

Clique em Nome, Tamanho ou Modificado para ordenar. Clique novamente para inverter. Cada painel mantém sua ordem. As pastas aparecem primeiro e o tamanho é comparado apenas entre arquivos.

Escolha um dispositivo ou digite o IP do ZeroTier. O painel esquerdo mostra o computador local e o direito mostra o remoto. Clique duas vezes em uma pasta ou informe um caminho absoluto. No Mac, os discos externos ficam em `/Volumes`.

Arraste uma linha para o outro painel, uma pasta destacada, o Finder ou o Explorador de Arquivos. Selecione vários itens com Command/Ctrl ou Shift. No Windows, reserve espaço para o cache em `%TEMP%\ZeroFile-Drag`.

Fechar a janela mantém o compartilhamento e as transferências ativos. Use a barra de menus ou a bandeja do sistema para reabrir ou escolher “Sair do ZeroFile”.

## CLI e automação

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

O último argumento de `get` e `put` é uma pasta de destino existente. Use caminhos absolutos no computador remoto. `--dry-run` consulta apenas os metadados. Verifique o nó com `probe` e fixe o ID com `--node`. Se as sub-redes se sobrepuserem, informe `--network`.

`schema` lista os comandos. A saída padrão é JSON. `--progress` envia NDJSON para stderr. Códigos de saída: 0 sucesso, 1 erro, 2 cópia parcial. Confira `error.code` e `result.skipped`.

As pastas são mescladas e arquivos idênticos são reutilizados. Se o conteúdo for diferente, escolha Ignorar, Renomear (por exemplo, `Relatório (1).pdf`) ou Substituir. Marque a caixa para aplicar a opção aos demais conflitos desta transferência, incluindo subpastas. Substituir requer a versão 0.1.9 ou superior no destino. CLI: `--conflict skip|rename|overwrite|error`. Links e arquivos especiais são ignorados. Repita o comando para validar `.zerofile-*.part` e retomar. Arquivos grandes usam blocos de 8 MiB com SHA-256. `--parallel` aceita de 1 a 8, com padrão 4.

## Diagnóstico e configuração

Confira `zerotier-cli -j listnetworks`. No Windows, use `Get-Service ZeroTierOneService` e `.\zerofile.cmd networks`. O ZeroFile verifica diretórios padrão, PATH, serviço registrado e adaptadores virtuais. `ZEROFILE_ZT_CLI` aceita o caminho absoluto de uma CLI confiável. No Linux, solicite ao administrador um script restrito à consulta das redes, se necessário. A consulta de vizinhos precisa de `/proc/net/arp` ou `iproute2`.

Ative a mesma rede nos dois computadores. Permita TCP 43781 para arquivos e UDP 43781 para descoberta apenas na sub-rede virtual. Se não localizar o outro dispositivo, conecte pelo IP.

A proteção do tráfego depende do ZeroTier, sem senha adicional. O ZeroFile verifica o adaptador, a sub-rede e o endereço MAC do vizinho. Evite pontes não confiáveis. Redes somente IPv6 e conexões via gateway não são compatíveis. Os arquivos de regras ficam em:

- macOS · `~/Library/Application Support/ZeroFile/policy.json`
- Windows · `%APPDATA%\ZeroFile\policy.json`
- Linux · `$XDG_CONFIG_HOME/zerofile/policy.json` / `~/.config/zerofile/policy.json`

## Compilação e testes

Execute `node src/cli.js` com Node.js 22.12 ou posterior. `npm run package:linux` usa curl, tar e xz. Para compilar todas as versões, use um Mac com Xcode Command Line Tools e ImageMagick. Consulte as somas de verificação em `dist/SHA256SUMS`.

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
