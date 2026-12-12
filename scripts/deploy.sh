#!/bin/bash
# stamp asset URLs so browsers fetch the new app.js/app.css, then deploy the staging app
set -eo pipefail
cd "$(dirname "$0")/.."
V=$(date +%s)
sed -i -E "s#/app\.(js|css)(\?v=[0-9]+)?\"#/app.\1?v=$V\"#g" public/index.html
hsec exec --only FLY_API_TOKEN -- fly deploy --remote-only 2>&1 | tail -1
