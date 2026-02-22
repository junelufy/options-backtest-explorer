import express from 'express';
import { createServer as createViteServer, createLogger } from 'vite';
import { createServer } from 'http';
import { spawn } from 'child_process';
import { createProxyMiddleware } from 'http-proxy-middleware';
import fs from 'fs';
import path from 'path';
import { nanoid } from 'nanoid';
import viteConfig from '../vite.config';

const viteLogger = createLogger();

async function start() {
  const uvicorn = spawn('uvicorn', ['backend.main:app', '--host', '0.0.0.0', '--port', '5001'], {
    stdio: 'inherit',
    shell: true
  });

  const app = express();
  const httpServer = createServer(app);

  const apiProxy = createProxyMiddleware({
    target: 'http://0.0.0.0:5001',
    changeOrigin: true,
    pathFilter: '/api/**'
  });
  app.use(apiProxy);

  const vite = await createViteServer({
    ...viteConfig,
    configFile: false,
    customLogger: {
      ...viteLogger,
      error: (msg, options) => {
        viteLogger.error(msg, options);
        process.exit(1);
      },
    },
    server: {
      middlewareMode: true,
      hmr: { server: httpServer, path: "/vite-hmr" },
      allowedHosts: true as const,
    },
    appType: 'custom'
  });

  app.use(vite.middlewares);

  app.use("/{*path}", async (req, res, next) => {
    const url = req.originalUrl;

    try {
      const clientTemplate = path.resolve(
        import.meta.dirname,
        "..",
        "client",
        "index.html",
      );

      let template = await fs.promises.readFile(clientTemplate, "utf-8");
      template = template.replace(
        `src="/src/main.tsx"`,
        `src="/src/main.tsx?v=${nanoid()}"`,
      );
      const page = await vite.transformIndexHtml(url, template);
      res.status(200).set({ 'Content-Type': 'text/html' }).end(page);
    } catch (e) {
      vite.ssrFixStacktrace(e as Error);
      next(e);
    }
  });

  const port = parseInt(process.env.PORT || '5000', 10);
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Server running on port ${port}`);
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
