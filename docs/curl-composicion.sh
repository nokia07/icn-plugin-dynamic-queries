#!/usr/bin/env bash
# Prueba aislada del servicio de composición (S3Composer): pide el token de Azure AD y hace el mismo POST que el plug-in.
# Las credenciales van por variables de entorno; no las escribas en este archivo (el repo es público):
#   export TOKEN_URL='https://login.microsoftonline.com/<tenant>/oauth2/token'
#   export CLIENT_ID='…' CLIENT_SECRET='…' RESOURCE='https://…/gestor-documental-pruebas'
#   export COMPOSE_URL='https://…/gce-alm/documentos/s3descarga'   # el composeUrl de la configuración del plug-in
#   export API_KEY='…'                                              # composeApiKey
# Uso:
#   ./curl-composicion.sh               # envía las variantes de abajo, una tras otra
#   ./curl-composicion.sh body.json     # envía solo ese body
set -euo pipefail

token=$(curl -sS -X POST "$TOKEN_URL" \
  --data-urlencode grant_type=client_credentials \
  --data-urlencode "client_id=$CLIENT_ID" \
  --data-urlencode "client_secret=$CLIENT_SECRET" \
  --data-urlencode "resource=$RESOURCE" | sed -n 's/.*"access_token":"\([^"]*\)".*/\1/p')
[ -n "$token" ] || { echo "Sin access_token: revisa las credenciales de Azure" >&2; exit 1; }

send() { # $1 = nombre, $2 = body
  echo "=== $1"; echo "$2"
  # Mismas cabeceras que Http.post: Content-Type y Accept application/json, Authorization y x-api-key.
  curl -sS -i -X POST "$COMPOSE_URL" --max-time 30 \
    -H 'Content-Type: application/json' -H 'Accept: application/json' \
    -H "Authorization: Bearer $token" -H "x-api-key: $API_KEY" \
    --data-binary "$2"
  echo; echo
}

if [ $# -gt 0 ]; then send "$1" "$(cat "$1")"; exit; fi

# 1. Byte a byte lo que envía el plug-in (com.ibm.json.java escapa "/" como "\/"), con el documento del error del 23/11.
send "plug-in (barras escapadas)" \
  '{"idDocumento":"{80BE12A1-0000-CE16-B2B8-DE56F7D88EF2}","objetos":["D001-test\/Doc_Prueba_1.tiff","D002-test\/Doc_Prueba_2.tiff","D003-test\/Doc_Prueba_3.tiff"],"storageName":"gce-alm-extractosfilenet-pruebas"}'
# 2. Barras sin escapar: si esta pasa y la 1 no, el servicio no está parseando JSON estándar.
send "barras sin escapar" \
  '{"idDocumento":"{80BE12A1-0000-CE16-B2B8-DE56F7D88EF2}","objetos":["D001-test/Doc_Prueba_1.tiff","D002-test/Doc_Prueba_2.tiff","D003-test/Doc_Prueba_3.tiff"],"storageName":"gce-alm-extractosfilenet-pruebas"}'
# 3. Id sin llaves.
send "id sin llaves" \
  '{"idDocumento":"80BE12A1-0000-CE16-B2B8-DE56F7D88EF2","objetos":["D001-test/Doc_Prueba_1.tiff","D002-test/Doc_Prueba_2.tiff","D003-test/Doc_Prueba_3.tiff"],"storageName":"gce-alm-extractosfilenet-pruebas"}'
