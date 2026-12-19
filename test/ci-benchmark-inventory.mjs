import { relative } from 'node:path';

export default async function* (events) {
  let cases = [];
  for await (const event of events) {
    if (event.type === 'test:summary') {
      // Node attributes registrations inside the farm to the wrapper. The
      // per-file summary identifies the declaring test file for those cases.
      for (const entry of cases) {
        const file = event.data.file ?? entry.file;
        yield (
          'CI_TEST_INVENTORY ' +
          JSON.stringify({
            ...entry,
            file: file ? relative(process.cwd(), file) : ''
          }) +
          '\n'
        );
      }
      cases = [];
      continue;
    }
    if (event.type !== 'test:pass' && event.type !== 'test:fail') continue;
    const { file, details, name, skip, todo } = event.data;
    if (details.type !== 'test') continue;
    cases.push({
      platform: process.platform + '-' + process.arch,
      file,
      suite: details.classname ?? '',
      name,
      outcome: skip ? 'skip' : todo ? 'todo' : event.type.slice(5),
      seconds: details.duration_ms / 1000
    });
  }
}
