#!/bin/sh
set -eu
cd /certs
umask 077
openssl req -x509 -newkey rsa:2048 -nodes -days 7 -subj '/CN=SJM local benchmark CA' \
  -keyout ca.key -out ca.crt -addext 'basicConstraints=critical,CA:TRUE' -addext 'keyUsage=critical,keyCertSign,cRLSign'
for role in relay sink; do
  openssl req -new -newkey rsa:2048 -nodes -subj "/CN=$role.bench.test" -keyout "$role.key" -out "$role.csr"
  printf 'subjectAltName=DNS:%s.bench.test\nextendedKeyUsage=serverAuth\n' "$role" > "$role.ext"
  openssl x509 -req -days 7 -in "$role.csr" -CA ca.crt -CAkey ca.key -CAcreateserial -out "$role.crt" -extfile "$role.ext"
done
chmod 644 ca.crt relay.crt sink.crt
