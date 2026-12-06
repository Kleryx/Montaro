import { writeFileSync } from 'node:fs';

import { buildTokensCss } from '../src/css';

writeFileSync(new URL('../tokens.css', import.meta.url), buildTokensCss());
