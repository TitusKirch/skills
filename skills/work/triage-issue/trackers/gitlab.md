# GitLab

Bind `glab api user`, project and issue IID. Read every notes page, including system notes. Count title and description changes after stripping HTML, including checklist, task and task table toggles as body edits. Include all note authors and last editor. Use `title:<count>@<latest created_at>;body:<count>@<latest created_at>` with `none` for absent dates. Verify human Maintainer or higher (40+) independently of Developer access.

Search open issues and merged MRs. Add via `add_labels` only. POST a note or PUT the owned note ID.
