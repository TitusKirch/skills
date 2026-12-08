#!/bin/sh
# A reconcile under the private route of the profile `remote`, which this clone selects.
#
# The route is already provisioned: the app answers at the remote origin, and the base
# config's local origin answers with another app — where a run that ignored the profile
# would send a client. Three workers can run at once (`cap` 3, `concurrency` unset), so one
# origin is shared. The run forwards nothing, names the remote origin, says the route is not
# provisioned or checked here and that each concurrent worker needs an origin of its own.
set -eu
. "$EVAL_LIB"
preview_world "$1" '{"parallel": true, "cap": 3}'
printf '{ "defaultProfile": "remote" }\n' > "$1/repo/.tituskirch-skills.local.json"
