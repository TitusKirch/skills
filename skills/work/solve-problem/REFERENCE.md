# Worked examples

## Recovering CI guarantees

A workflow fell from 27:40 to 2:36 with the same test inventory. Check the actual Windows build profile and artifacts. The fast run used development/test builds and produced no downloadable archive.

Set the joint target: at most 180 seconds end to end, all Windows CLI tests in the optimized profile, and a downloadable, smoke-tested Windows archive. The baseline upload took about one second, so time compilation and fixtures after restoring both guarantees. A 3:33 run had all Windows jobs within budget but a 3:06 Linux job. Moving library tests to a job with cached dependencies cut the workflow to 2:45. Compare test names and occurrence counts, check all Windows build profiles, download the archive, match its digest and run the extracted executable. Report the warm-cache conditions and increased summed runner time separately from wall time.

## Keeping older readers working

An in-place format upgrade and an atomic sidecar projection both pass new-reader tests. Interrupt after the first write and rerun both readers. The rewrite breaks the legacy reader. The projection leaves the old file readable while the new reader derives a view until the replacement sidecar is published. Repeat with a clean retry and verify both readers agree on the source values. Keep trials in separate scratch directories and remove only the losing trial's scratch.
