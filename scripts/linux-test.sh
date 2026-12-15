#!/bin/sh
# Run both packaged architectures on an isolated Docker bridge.
# A fixed ZeroTier network ID is injected via a listnetworks fixture.
# All discovery, neighbor checks, policy and file operations run unmodified.
set -eu
name="zerofile-test-$$"
a="$name-arm"
b="$name-x64"
id=8056c2e21c123452
cleanup() {
  docker rm -f "$a" "$b" >/dev/null 2>&1 || true
  docker network rm "$name" >/dev/null 2>&1 || true
}
docker network create --internal "$name" >/dev/null
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
start() {
  docker run -d --name "$1" --network "$name" --mac-address "$2" \
    --platform "$3" --user 1000:1000 --cap-drop ALL --security-opt=no-new-privileges \
    -v "$PWD/dist/ZeroFile-Linux-$4:/zf:ro" -e HOME=/tmp -e ZEROFILE_ZT_CLI=/tmp/zt-cli \
    -w /zf "$5" sleep 300 >/dev/null
  docker exec -i "$1" sh -ec 'cat > /tmp/zt-cli; chmod +x /tmp/zt-cli; mkdir /tmp/data' <<'FIXTURE'
#!/bin/sh
test "$*" = "-j listnetworks" || exit 1
exec /zf/bin/node -e '
const link=require("os").networkInterfaces().eth0.find(a=>a.family==="IPv4")
console.log(JSON.stringify([{nwid:"8056c2e21c123452",type:"PRIVATE",broadcastEnabled:true,status:"OK",mac:link.mac,assignedAddresses:[link.cidr],portDeviceName:"eth0"}]))'
FIXTURE
  docker exec "$1" ./zerofile networks
  docker exec "$1" ./zerofile policy "$id" whitelist
}
start "$a" 32:34:03:3e:d1:86 linux/arm64 arm64 node:22
start "$b" 32:34:03:3e:d1:87 linux/amd64 x64 debian:bookworm-slim
server_ip=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$a")
client_ip=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$b")
docker exec -d "$a" ./zerofile serve
docker exec -d "$b" ./zerofile serve
sleep 2
docker exec "$b" ./zerofile probe "$server_ip" --node 0011223344
if docker exec "$b" ./zerofile roots "$server_ip" > /dev/null; then exit 1; fi
docker exec "$a" ./zerofile device "$id" 0011223345 allow
docker exec "$b" ./zerofile device "$id" 0011223344 allow
peers=$(docker exec "$a" ./zerofile peers --wait 3500)
echo "$peers"
echo "$peers" | grep -q 0011223345
docker exec "$b" sh -ec 'mkdir -p "/tmp/source/empty" /tmp/back; dd if=/dev/urandom of="/tmp/source/文件 1.bin" bs=1M count=17 2>/dev/null; touch /tmp/source/zero'
docker exec "$b" ./zerofile put "$server_ip" /tmp/source /tmp/data --node 0011223344
docker exec "$b" ./zerofile get "$server_ip" /tmp/data/source /tmp/back
docker exec "$b" sh -ec 'test -d /tmp/back/source/empty; test -f /tmp/back/source/zero; test "$(sha256sum "/tmp/source/文件 1.bin"|cut -d" " -f1)" = "$(sha256sum "/tmp/back/source/文件 1.bin"|cut -d" " -f1)"'
docker exec "$a" ./zerofile ls "$client_ip" /tmp/back --node 0011223345
docker exec "$a" ./zerofile ls "$client_ip" /tmp/back/source --sort size --order desc | node -e '
const r=JSON.parse(require("node:fs").readFileSync(0))
require("node:assert/strict").deepEqual(r.result.items.map(x=>x.name),["empty","文件 1.bin","zero"])
console.log("Remote CLI size sort passed")'
# Exercise all three conflict modes against the receiving CLI.
docker exec "$b" sh -ec 'echo incoming > /tmp/source/zero'
rc=0
docker exec "$b" ./zerofile put "$server_ip" /tmp/source/zero /tmp/data/source --conflict skip || rc=$?
test "$rc" = 2
docker exec "$a" test ! -s /tmp/data/source/zero
docker exec "$b" ./zerofile put "$server_ip" /tmp/source/zero /tmp/data/source --conflict rename
docker exec "$a" sh -ec 'test ! -s /tmp/data/source/zero && test "$(cat "/tmp/data/source/zero (1)")" = incoming'
docker exec "$b" ./zerofile put "$server_ip" /tmp/source/zero /tmp/data/source --conflict overwrite
docker exec "$a" sh -ec 'test "$(cat /tmp/data/source/zero)" = incoming'
echo 'Remote CLI skip, rename and overwrite passed'
docker exec "$a" ./zerofile device "$id" 0011223345 deny
if docker exec "$b" ./zerofile roots "$server_ip"; then exit 1; fi
echo 'Linux x64 and ARM64 CLI round trip and access revocation passed'
