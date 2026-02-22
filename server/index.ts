import express from 'express';
import { createServer as createViteServer } from 'vite';
import { spawn } from 'child_process';
import { createProxyMiddleware } from 'http-proxy-middleware';
import fs from 'fs';
import path from 'path';

async function start() {
  const uvicorn = spawn('uvicorn', ['backend.main:app', '--host', '0.0.0.0', '--port', '5001'], { 
    stdio: 'inherit',
    shell: true 
  });

  const app = express();
  
  const apiProxy = createProxyMiddleware({
    target: 'http://0.0.0.0:5001',
    changeOrigin: true,
    pathFilter: '/api/**'
  });
  app.use(apiProxy);
  
  const vite = await createViteServer({
    server: { middlewareMode: true, allowedHosts: true },
    appType: 'custom'
  });
  
  app.use(vite.middlewares);

  app.use(async (req, res, next) => {
    try {
      const url = req.originalUrl;
      const htmlPath = path.resolve(process.cwd(), 'client', 'index.html');
      let html = fs.readFileSync(htmlPath, 'utf-8');
      html = await vite.transformIndexHtml(url, html);
      res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
    } catch (e) {
      vite.ssrFixStacktrace(e as Error);
      next(e);
    }
  });
  
  app.listen(5000, '0.0.0.0', () => {
    console.log('Node proxy and Vite middleware running on port 5000');
  });

  process.on('SIGINT', () => {
    uvicorn.kill('SIGINT');
    process.exit();
  });
  
  process.on('SIGTERM', () => {
    uvicorn.kill('SIGTERM');
    process.exit();
  });
}

start();