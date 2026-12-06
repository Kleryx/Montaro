import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkLocales } from './check-locales';

const dir =
  process.argv[2] ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'locales');
const problems = checkLocales(dir);
for (const problem of problems) console.error(problem);
if (problems.length > 0) {
  console.error(`\n${problems.length} probleme în traduceri.`);
  process.exit(1);
}
console.log('Traducerile sunt în regulă.');
