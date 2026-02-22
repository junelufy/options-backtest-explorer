import express from 'express';
import { createServer as createViteServer } from 'vite';
import { spawn } from 'child_process';
import { createProxyMiddleware } from 'http-proxy-middleware';

async function start() {
  // Start the Python backend on port 5001
  const uvicorn = spawn('uvicorn', ['backend.main:app', '--host', '0.0.0.0', '--port', '5001'], { 
    stdio: 'inherit',
    shell: true 
  });

  const app = express();
  
  // Proxy all /api requests to the Python backend
  app.use('/api', createProxyMiddleware({ 
    target: 'http://0.0.0.0:5001', 
    changeOrigin: true 
  }));
  
  // Use Vite in middleware mode
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'custom'
  });
  
  app.use(vite.middlewares);
  
  // Start the Node server on port 5000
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