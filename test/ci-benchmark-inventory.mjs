import { relative } from 'node:path';

export default async function* (events) {
  for await (const event of events) {
    if (event.type !== 'test:pass' && event.type !== 'test:fail') continue;
    const { file, details, name, skip, todo } = event.data;
    if (details.type !== 'test') continue;
    yield (
      'CI_TEST_INVENTORY ' +
      JSON.stringify({
        platform: process.platform + '-' + process.arch,
        file: file ? relative(process.cwd(), file) : '',
        suite: details.classname ?? '',
        name,
        outcome: skip ? 'skip' : todo ? 'todo' : event.type.slice(5),
        seconds: details.duration_ms / 1000
      }) +
      '\n'
    );
  }
}
