#!/bin/sh
# Usage: ./bump-version.sh 1.7.0
# Updates the app version in index.html (meta + ?v= on assets). sw.js reads it from its URL.
set -e
[ -n "$1" ] || { echo "Usage: $0 X.Y.Z"; exit 1; }
sed -i.bak -E "s/(name=\"app-version\" content=\")[^\"]+/\1$1/; s/\?v=[0-9A-Za-z.-]+/?v=$1/g" index.html
rm -f index.html.bak
grep -n "app-version\|?v=" index.html
