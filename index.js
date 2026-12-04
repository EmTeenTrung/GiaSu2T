import express from 'express';
import backend from './backend/src/app.js';

// Vercel gọi Express như một function. Tài nguyên public/ do Vercel phục vụ.
const app = express();
app.disable('x-powered-by');
// Trên Vercel, đường dẫn / có thể vào Express trước khi tệp tĩnh được xử lý.
app.get('/', (_req, res) => res.redirect(302, '/index.html'));
app.use(backend);

export default app;
