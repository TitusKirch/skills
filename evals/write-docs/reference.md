# Preview an archive

Use `trailpack preview` to see which paths an archive would contain. The preview prints paths without creating an archive.

```sh
trailpack preview ./photos
```

The command prints one relative path per line, such as `2026/coast.jpg`.

## Exclude temporary files

Pass `--exclude` with a quoted pattern so your shell passes the pattern to Trailpack.

```sh
trailpack preview ./photos --exclude '*.tmp'
```

Repeat `--exclude` to apply another pattern. For the other options, run `trailpack preview --help`.

## Save the preview

Use the redirection for your shell to keep the list.

**POSIX shell**

```sh
trailpack preview ./photos > preview.txt
```

**PowerShell**

```powershell
trailpack preview ./photos | Set-Content preview.txt
```

> [!NOTE]
> Save the list outside `./photos` so a later preview does not include it.
