// Lets Node run the TypeScript sources, whose imports have no file extension.
import { register } from 'node:module';

register('./resolve-ts.mjs', import.meta.url);
