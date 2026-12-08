import { createRequire } from 'module';
import swaggerUi from 'swagger-ui-express';
import app from './app.js';

const require = createRequire(import.meta.url);
const swaggerDocument = require('../swagger.json');
const config = require('../../frontend/backend.config.json');
const port = Number(process.env.AIRBRB_PORT ?? config.BACKEND_PORT ?? 5033);
const host = process.env.AIRBRB_HOST ?? 'localhost';

app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));

app.listen(port, host, () => {
  console.log(`Airbrb API listening at http://${host}:${port}/docs`);
});
