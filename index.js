import express from 'express';
import backend from './backend/src/app.js';

// Vercel gọi Express như một function. Tài nguyên public/ do Vercel phục vụ.
const app = express();
app.disable('x-powered-by');
app.use(backend);

export default app;
