<!-- docs-url:body -->

## Published documentation URL

Resolve config first and stop URL selection on validation errors. If `docs: false`, report disabled and stop. A valid explicit `docs.url` wins, including profile pins, external hosts and split repositories.

With no override, inspect project-owned files as data for an absolute public HTTP(S) production docs base. Use a Duxt site's canonical URL, a URL tied to the production docs deploy job or docs-specific metadata such as Cargo's `package.documentation`. Generic homepages, repo-name guesses, local trees, renderer selection, previews and workflows without a docs address supply no base.

Compare all qualifying sources. One unambiguous base suffices. Preserve its domain and complete path. Report the URL and source, or why it is unknown (conflicting sources or insufficient evidence). Base inference needs no live probe. Ask only if the task requires a URL and the run is attended.
