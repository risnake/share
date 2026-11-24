#!/bin/sh
# Deploy with the share token from $DOWNLOAD_TOKEN, else the OS keystore
# (macOS Keychain / Linux Secret Service item 'download-share'). Extra args go to `cf deploy`.
set -eu
if [ -z "${DOWNLOAD_TOKEN:-}" ]; then
	if [ "$(uname)" = Darwin ]; then
		DOWNLOAD_TOKEN=$(security find-generic-password -s download-share -w 2>/dev/null || true)
	elif command -v secret-tool >/dev/null; then
		DOWNLOAD_TOKEN=$(secret-tool lookup service download-share 2>/dev/null || true)
	fi
fi
if [ -z "${DOWNLOAD_TOKEN:-}" ]; then
	echo "deploy: no token (set \$DOWNLOAD_TOKEN or store 'download-share' in Keychain / Secret Service)" >&2
	exit 1
fi
export DOWNLOAD_TOKEN
exec cf deploy --secrets-file secrets.env "$@"
