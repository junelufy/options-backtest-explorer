import type { Express, Request, Response } from "express";
import type { Server } from "http";
import { storage } from "./storage";
import { api } from "@shared/routes";
import { z } from "zod";
import { randomUUID } from "crypto";
import fs from "fs";
import path from "path";
import express from "express";

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  
  // Increase payload size limit for large CSVs sent as JSON
  app.use(express.json({ limit: '100mb' }));
  
  app.post(api.data.upload.path, async (req: Request, res: Response) => {
    try {
      const input = api.data.upload.input.parse(req.body);
      const lines = input.content.split('\n');
      if (lines.length === 0) {
        return res.status(400).json({ message: "Empty file", field: "content" });
      }
      
      const headers = lines[0].split(',').map(h => h.trim()).filter(h => h.length > 0);
      const fileId = randomUUID();
      await storage.saveFile(fileId, input.content);
      
      res.status(200).json({ fileId, headers, rowCount: lines.length - 1 });
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({
          message: err.errors[0].message,
          field: err.errors[0].path.join('.'),
        });
      }
      res.status(400).json({ message: "Error processing file", field: "content" });
    }
  });

  app.post(api.data.loadSample.path, async (req: Request, res: Response) => {
    try {
      const samplePath = path.join(process.cwd(), 'attached_assets', 'spy_30x_202201_sample_1771749532620.txt');
      const content = fs.readFileSync(samplePath, 'utf-8');
      const lines = content.split('\n');
      const headers = lines[0].split(',').map(h => h.trim());
      const fileId = randomUUID();
      await storage.saveFile(fileId, content);
      
      res.status(200).json({ fileId, headers, rowCount: lines.length - 1 });
    } catch (err) {
      res.status(400).json({ message: "Failed to load sample data" });
    }
  });

  app.post(api.data.validate.path, async (req: Request, res: Response) => {
    try {
      const { fileId } = req.params;
      const content = await storage.getFile(fileId);
      if (!content) {
        return res.status(404).json({ message: "File not found" });
      }

      const input = api.data.validate.input.parse(req.body);
      const mapping = input.mapping;
      
      // Basic mock validation for MVP skeleton
      // In the next step, we will implement the actual CSV validation logic
      const lines = content.split('\n');
      
      res.status(200).json({
        totalRows: lines.length - 1,
        validRows: lines.length - 1,
        warningRows: 0,
        errorRows: 0,
        issues: [],
        previewData: [],
        isReady: true
      });
      
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({
          message: err.errors[0].message,
          field: err.errors[0].path.join('.'),
        });
      }
      res.status(400).json({ message: "Validation failed" });
    }
  });

  app.post(api.backtest.run.path, async (req: Request, res: Response) => {
    try {
      const { fileId } = req.params;
      const content = await storage.getFile(fileId);
      if (!content) {
        return res.status(404).json({ message: "File not found" });
      }

      const input = api.backtest.run.input.parse(req.body);
      
      // Mock backtest response to unblock frontend generator
      // In the next step, we will implement the actual backtest engine
      res.status(200).json({
        summary: {
          netPnl: 0,
          totalReturnPct: 0,
          numberOfTrades: 0,
          winRate: 0,
          avgWin: 0,
          avgLoss: 0,
          maxDrawdown: 0,
          avgHoldingDays: 0
        },
        trades: [],
        equityCurve: []
      });

    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({
          message: err.errors[0].message,
          field: err.errors[0].path.join('.'),
        });
      }
      res.status(400).json({ message: "Backtest failed" });
    }
  });

  return httpServer;
}