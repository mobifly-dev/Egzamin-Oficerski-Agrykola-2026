#!/bin/sh
# Usage: ./bump-version.sh 1.7.0
# Sets the version in: app.js (APP_VERSION), index.html (?v= on assets), version.json.
# The update banner appears when version.json on the server != APP_VERSION of the running code.
set -e
[ -n "$1" ] || { echo "Usage: $0 X.Y.Z"; exit 1; }
sed -i.bak -E "s/(const APP_VERSION = ')[^']+'/\1$1'/" app.js
sed -i.bak -E "s/\?v=[0-9A-Za-z.-]+/?v=$1/g" index.html
rm -f app.js.bak index.html.bak
printf '{ "version": "%s" }\n' "$1" > version.json
grep -n "const APP_VERSION" app.js; grep -n "?v=" index.html; cat version.json
