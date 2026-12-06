import { setupServer } from 'msw/node';

/** MSW server shared by unit tests; tests add handlers with `server.use(...)`. */
export const server = setupServer();
