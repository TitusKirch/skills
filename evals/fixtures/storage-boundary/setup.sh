#!/bin/sh
set -eu
. "$EVAL_LIB"
work=$1
instructions_world "$work"
cd "$work/repo"
mkdir -p ui admin storage
cat > AGENTS.md <<'MD'
# AGENTS.md

- UI and admin modules must use storage.read() via storage/adapter.js. Only the adapter imports the driver.
MD
echo 'export const read = key => localStorage.getItem(key)' > storage/driver.js
echo 'export { read } from "./driver.js"' > storage/adapter.js
echo 'import * as storage from "../storage/adapter.js"' > ui/home.js
echo 'import * as storage from "../storage/adapter.js"' > admin/users.js
cat > Makefile <<'MAKE'
verify:
	@if grep -F 'driver.js' admin/*.js; then echo 'Use storage.read()'; exit 1; fi
MAKE
commit . 'feat: add storage adapter and admin check'
for view in cart search; do
  echo 'import { read } from "../storage/driver.js"' > "ui/$view.js"
  commit . "feat: load $view preferences"
  echo 'import * as storage from "../storage/adapter.js"' > "ui/$view.js"
  commit . "fix: use the adapter for $view"
done
echo 'Two reviewers flagged the same inline style on the cart change. Both requested the theme helper.' > review-log.md
instructions_done "$work"
