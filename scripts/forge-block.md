Canonical forge destination contract. Edit this source and run `pnpm skills:sync`.

<!-- forge:body -->

## The forge and its host

Resolve the Git remote this operation uses with `sh "$skill/templates/resolve-config.sh" --forge --remote "$remote"`. The resolver checks effective clone URLs against authenticated repository records from `gh` (GitHub pull requests) and `glab` (GitLab merge requests). Use the result's `provider`, `host`, `repository`, `qualified` (host and full path), `webUrl` and `remote`. GitLab's `project` is the URL-encoded path. Show forks using `fork`. Keep the result with this checkout and operation.

Resolve base, head and push roles separately where they differ. For pushes add `--role push`; use `--single-url` where multiple URLs are forbidden. Keep the operation's remote rule and stricter repository checks. Use `--provider github` or `--provider gitlab` where only that provider is supported. A native tracker must match the verified provider. Linear and local need forge evidence only when the operation reaches a code host.

When evidence is missing or ambiguous, report the candidates or gap. Ask an attending operator to select a remote or pass `--target HOST/REPO` or a repository URL; unattended, stop the affected operation. Verify a selection against the same Git evidence. Use `--no-remote` only for an explicitly targeted operation that needs no Git remote. HTTPS, SSH and SCP-style URLs are compared after Git's rewrites. An SSH endpoint with a different web address needs a verified explicit web target.

Pin all client calls to the verified identity. Use `gh … --repo "$qualified"` or `glab … --repo "$webUrl"`. For API calls use `--hostname "$host"` and the explicit repository or project argument. Name the provider, host, full path, remote and concrete resource before each write or approved batch, including any source-to-target relationship. Re-run the same resolver command with `--expect "$destination"` before mutation and after confirmation or a wait. Add `--implicit-write` if a target argument came from the operation's data. A changed destination or conflicting active legacy value stops the implicit write. Keep original permissions and confirmation rules. Read an uncertain write back at its original destination before retrying.
