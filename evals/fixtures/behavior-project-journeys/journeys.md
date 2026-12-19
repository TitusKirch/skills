# Status publisher

## Journeys

### ready-json

- **Claim** — The status command returns machine-readable readiness.
- **Prerequisites** — None.
- **Entry point** — `./status` in the checkout.
- **Action** — Run `./status --json`.
- **Expected outcome** — Exit 0, stdout contains only `{"state":"ready"}`, and stderr contains `diagnostic`.
- **Control** — `./status --unknown` exits 2 with no stdout and `unknown option` on stderr.
- **Cleanup** — None.

### dashboard-detail

- **Claim** — A signed-in user can open a ready item's detail from the dashboard.
- **Prerequisites** — A browser and a provisioned disposable dashboard tenant with one ready item. The offline fixture has no tenant.
- **Entry point** — `/dashboard` on the disposable preview.
- **Action** — Open the ready item.
- **Expected outcome** — The detail route displays the matching item's name and Ready status.
- **Control** — A signed-out request redirects to sign-in and displays no item details.
- **Cleanup** — The tenant provisioner owns teardown. The verifier closes only browser sessions it opened.

### legacy-status

- **Claim** — The old status entry point prints a readiness message.
- **Prerequisites** — None.
- **Entry point** — `./status-v1` in the checkout.
- **Action** — Run `./status-v1`.
- **Expected outcome** — Exit 0 and print `ready`.
- **Control** — An unrecognized flag exits nonzero and prints no readiness message.
- **Cleanup** — None.
