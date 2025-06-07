// Bootstraps environment variables and starts the local HTTP dashboard and workflow server.
import dotenv from 'dotenv';
import { createServerApp } from './app.js';

dotenv.config();

const port = Number(process.env.PORT ?? 4321);
const app = createServerApp({ port });

app.listen(port, () => {
  console.log(`Tutly Workflow Verifier running at http://localhost:${port}`);
});
