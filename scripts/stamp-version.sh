#!/usr/bin/env bash
# stamp-version.sh - Pone la versión del commit en los <script> y <link> de cada página.
#
# Cambia "?v=dev" por "?v=<8 primeros caracteres del commit>" para que el navegador descargue
# los .js y .css nuevos tras cada publicación en vez de usar los de caché.
#
# Solo se ejecuta en GitHub Actions (antes de publicar). En local no hace nada, para que tus
# archivos sigan con ?v=dev y no aparezcan como cambiados en Git.
set -euo pipefail

if [ -z "${CI:-}" ]; then
    echo "stamp-version.sh: solo se ejecuta en GitHub Actions (CI). No se ha cambiado nada."
    exit 0
fi

VERSION="${GITHUB_SHA:-$(git rev-parse HEAD)}"
VERSION="${VERSION:0:8}"
sed -i "s/?v=dev\"/?v=${VERSION}\"/g" *.html
echo "Versión publicada: ${VERSION}"
