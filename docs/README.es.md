# ZeroFile

[English](../README.md) · [简体中文](README.zh-Hans.md) · [繁體中文](README.zh-Hant.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · **Español** · [Português](README.pt.md) · [Русский](README.ru.md)

Explora discos y copia archivos o carpetas entre equipos de la misma subred IPv4 de [ZeroTier](https://www.zerotier.com/download/). La interfaz sigue el idioma principal del sistema. Si no está disponible, usa inglés. En Linux se consultan `LC_ALL`, `LC_MESSAGES` y `LANG`, en ese orden.

> **Los dispositivos autorizados pueden leer todos los archivos accesibles a tu cuenta y crear archivos y carpetas donde tengas permiso de escritura. Empieza con la lista de permitidos y evita ejecutar el servicio como administrador o root.**

## Instalación

- macOS · `ZeroFile-macOS-arm64.zip` — Para equipos con chip de Apple. Mueve `ZeroFile.app` a Aplicaciones. La CLI está en `/Applications/ZeroFile.app/Contents/Resources/zerofile`.
- Windows · `ZeroFile-Windows-x64.zip` — Extrae toda la carpeta y abre `ZeroFile.exe`. En PowerShell sustituye `./zerofile` por `.\zerofile.cmd`.
- Linux · `ZeroFile-Linux-x64.tar.gz` / `ZeroFile-Linux-arm64.tar.gz` — Solo CLI para sistemas con glibc. Incluye el entorno de ejecución. Consulta `uname -m`. Si indica `x86_64`, usa este ejemplo. Para `aarch64`, sustituye `x64` por `arm64`.

```sh
tar -xzf ZeroFile-Linux-x64.tar.gz
cd ZeroFile-Linux-x64
./zerofile schema
./zerofile networks
```

En Ajustes, arriba a la derecha o en la bandeja, activa por separado el inicio de sesión y el inicio en segundo plano. Ambos están desactivados por defecto. Al abrir y cada 12 h, la aplicación descarga y verifica versiones estables de GitHub. La instalación es manual. Vuelve a firmar las versiones locales de Mac antes de sustituirlas. Usa `./zerofile update --check` para consultar o `./zerofile update` para descargar. Consulta los servicios de Linux en la guía en inglés.

## Compartir y controlar el acceso

Las redes nuevas empiezan desactivadas. Abre «Permisos» en el equipo que recibirá las solicitudes. La lista de permitidos acepta solo dispositivos con `allow`. La lista de bloqueo acepta todos salvo los marcados con `deny`. `inherit` recupera la regla de la red y `off` anula todos los permisos de esa red.

Sustituye el ID de la red (16 dígitos hexadecimales), el del nodo remoto (10 dígitos hexadecimales) y la IP. `serve` se ejecuta hasta pulsar Ctrl+C. No hace falta si la aplicación gráfica está abierta o si el equipo solo inicia transferencias.

```sh
./zerofile networks
./zerofile policy
./zerofile policy 0123456789abcdef whitelist
./zerofile device 0123456789abcdef a1b2c3d4e5 allow
./zerofile serve
```

Haz clic derecho en un dispositivo verificado para bloquearlo, permitirlo o restaurar la regla de red. Solo cambia el acceso entrante en la red indicada. Si macOS 27 no puede verificar el nodo, usa una versión firmada con Network Topology Observation.

## Aplicación de escritorio

Haz clic en Nombre, Tamaño o Modificado para ordenar. Otro clic invierte el orden. Cada panel recuerda su orden. Las carpetas van primero y solo se compara el tamaño de los archivos.

Selecciona el dispositivo o introduce su IP de ZeroTier. A la izquierda está el equipo local y a la derecha el remoto. Abre carpetas con doble clic o escribe una ruta absoluta. Los discos externos de macOS están en `/Volumes`.

Arrastra una fila al otro panel, a una carpeta resaltada, al Finder o al Explorador de archivos. Selecciona varios elementos con Comando/Ctrl o Mayús. En Windows, deja espacio para los archivos temporales en `%TEMP%\ZeroFile-Drag`.

Cerrar la ventana mantiene el servicio y las transferencias en marcha. Usa la barra de menús o la bandeja del sistema para volver a abrirla o elegir «Salir de ZeroFile».

## CLI y automatización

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

El último argumento de `get` y `put` es una carpeta de destino existente. Las rutas remotas deben ser absolutas. `--dry-run` solo consulta metadatos. Verifica el equipo con `probe` y fija su ID con `--node`. Si se solapan las subredes, especifica `--network`.

`schema` muestra los comandos. stdout devuelve JSON. `--progress` escribe NDJSON en stderr. Códigos de salida: 0 éxito, 1 error, 2 copia parcial. Consulta `error.code` y `result.skipped`.

Las carpetas se combinan y los archivos idénticos se reutilizan. Si el contenido difiere, elige Omitir, Renombrar (por ejemplo, `Informe (1).pdf`) o Sobrescribir. La casilla aplica la opción a los demás conflictos de esta transferencia, incluidas las subcarpetas. Sobrescribir requiere la versión 0.1.9 o posterior en el destino. CLI: `--conflict skip|rename|overwrite|error`. Se omiten enlaces y archivos especiales. Repite el comando para verificar `.zerofile-*.part` y reanudar. Los archivos grandes se verifican con SHA-256 en bloques de 8 MiB. `--parallel` admite de 1 a 8, con 4 por defecto.

## Diagnóstico y configuración

Prueba `zerotier-cli -j listnetworks`. En Windows, usa `Get-Service ZeroTierOneService` y `.\zerofile.cmd networks`. ZeroFile comprueba las carpetas habituales, PATH, el servicio registrado y los adaptadores virtuales. Puedes definir `ZEROFILE_ZT_CLI` con la ruta absoluta de una CLI de confianza. En Linux, solicita al administrador un programa limitado a consultar redes si lo necesitas. La tabla de vecinos requiere `/proc/net/arp` o `iproute2`.

Activa la misma red en ambos extremos. Permite TCP 43781 para archivos y UDP 43781 para detección solo en la subred virtual. Si no aparece el equipo, conecta por IP.

ZeroTier protege el tráfico. No hay contraseña adicional. ZeroFile verifica el adaptador, la subred y la MAC del vecino. Evita puentes no fiables. No se admiten redes exclusivamente IPv6 ni conexiones a través de una puerta de enlace. Ubicación de las reglas:

- macOS · `~/Library/Application Support/ZeroFile/policy.json`
- Windows · `%APPDATA%\ZeroFile\policy.json`
- Linux · `$XDG_CONFIG_HOME/zerofile/policy.json` / `~/.config/zerofile/policy.json`

## Compilación y pruebas

Con Node.js 22.12 o posterior ejecuta `node src/cli.js`. `npm run package:linux` usa curl, tar y xz. Para compilar todas las versiones necesitas un Mac con Xcode Command Line Tools e ImageMagick. Las sumas de verificación están en `dist/SHA256SUMS`.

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
