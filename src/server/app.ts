// Express server exposing operator trigger APIs, real-time SSE progress streams, and spreadsheet report downloads.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { Express, Response } from 'express';
import { TutlyWorkflowVerifier } from '../automation/tutlyWorkflow.js';
import { hasGoogleCredentialsConfigured } from '../integrations/googleAuth.js';
import { createDefaultWorkflowRequest } from '../shared/defaults.js';
import {
  WorkflowRunRequest,
  WorkflowRunRequestSchema,
  WorkflowRunState,
} from '../shared/types.js';

export interface ServerOptions {
  port?: number;
  uiDistDir?: string;
}

class WorkflowManager {
  private activeVerifier: TutlyWorkflowVerifier | null = null;
  private latestRun: WorkflowRunState = {
    runId: 'idle',
    status: 'idle',
    triggerSource: 'ui-button',
    startedAtIso: null,
    completedAtIso: null,
    progress: {
      totalAssignments: 0,
      processedAssignments: 0,
      totalSubmissions: 0,
      processedSubmissions: 0,
      verifiedCount: 0,
      flaggedCount: 0,
      failedCount: 0,
      uploadedCount: 0,
    },
    logs: [],
    results: [],
    reportPaths: {},
  };
  private readonly runs = new Map<string, WorkflowRunState>();
  private readonly sseClients = new Set<Response>();

  getState(): WorkflowRunState {
    return this.latestRun;
  }

  getRunById(runId: string): WorkflowRunState | undefined {
    return this.runs.get(runId);
  }

  addClient(res: Response): void {
    this.sseClients.add(res);
    res.write(`data: ${JSON.stringify({ type: 'snapshot', state: this.latestRun })}\n\n`);
  }

  removeClient(res: Response): void {
    this.sseClients.delete(res);
  }

  private broadcast(event: Record<string, unknown>): void {
    const serialized = `data: ${JSON.stringify(event)}\n\n`;
    for (const client of this.sseClients) {
      client.write(serialized);
    }
  }

  startRun(request: WorkflowRunRequest): WorkflowRunState {
    if (this.latestRun.status === 'running') {
      throw new Error('A verification workflow run is already in progress');
    }

    const runId = `run-${new Date().toISOString().replace(/[:.]/g, '-')}-${crypto
      .randomBytes(3)
      .toString('hex')}`;

    const initialState: WorkflowRunState = {
      runId,
      status: 'running',
      triggerSource: request.triggerSource,
      startedAtIso: new Date().toISOString(),
      completedAtIso: null,
      progress: {
        totalAssignments: 0,
        processedAssignments: 0,
        totalSubmissions: 0,
        processedSubmissions: 0,
        verifiedCount: 0,
        flaggedCount: 0,
        failedCount: 0,
        uploadedCount: 0,
      },
      logs: [],
      results: [],
      reportPaths: {},
    };

    this.latestRun = initialState;
    this.runs.set(runId, initialState);
    this.broadcast({ type: 'snapshot', state: initialState });

    const verifier = new TutlyWorkflowVerifier();
    this.activeVerifier = verifier;

    void verifier
      .run(runId, request, {
        onLog: (entry) => {
          initialState.logs.push(entry);
          this.broadcast({ type: 'log', entry });
        },
        onProgress: (progress) => {
          initialState.progress = progress;
          this.broadcast({ type: 'progress', progress });
        },
        onRecord: (record) => {
          initialState.results.push(record);
          this.broadcast({ type: 'record', record });
        },
      })
      .then((finalState) => {
        this.latestRun = finalState;
        this.runs.set(runId, finalState);
        this.activeVerifier = null;
        this.broadcast({ type: 'snapshot', state: finalState });
      })
      .catch((err) => {
        initialState.status = 'failed';
        initialState.completedAtIso = new Date().toISOString();
        initialState.errorMessage = err instanceof Error ? err.message : String(err);
        this.activeVerifier = null;
        this.broadcast({ type: 'snapshot', state: initialState });
      });

    return initialState;
  }

  cancelActiveRun(): boolean {
    if (!this.activeVerifier || this.latestRun.status !== 'running') {
      return false;
    }
    this.activeVerifier.cancel();
    return true;
  }
}

export function createServerApp(options: ServerOptions = {}): Express {
  const app = express();
  const manager = new WorkflowManager();

  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'tutly-workflow-verifier' });
  });

  app.get('/api/config/defaults', (_req, res) => {
    const defaults = createDefaultWorkflowRequest();
    defaults.portal.baseUrl = process.env.TUTLY_BASE_URL || defaults.portal.baseUrl;
    defaults.portal.email = process.env.TUTLY_EMAIL || '';
    defaults.portal.password = '';
    defaults.portal.headless = process.env.HEADLESS !== 'false';
    defaults.portal.applyPortalActions = process.env.APPLY_PORTAL_ACTIONS === 'true';
    defaults.integrations.googleDrive.enabled = process.env.GOOGLE_DRIVE_ENABLED !== 'false';
    defaults.integrations.googleDrive.folderId = process.env.GOOGLE_DRIVE_FOLDER_ID || '';
    defaults.integrations.spreadsheet.googleSheetsId =
      process.env.GOOGLE_SHEETS_SPREADSHEET_ID || '';

    res.json({
      defaults,
      envConfigured: {
        hasPortalCredentials: Boolean(process.env.TUTLY_EMAIL && process.env.TUTLY_PASSWORD),
        hasGoogleCredentials: hasGoogleCredentialsConfigured(),
      },
    });
  });

  app.post('/api/workflow/run', (req, res) => {
    const parsed = WorkflowRunRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid workflow configuration', issues: parsed.error.issues });
      return;
    }

    try {
      const state = manager.startRun(parsed.data);
      res.status(202).json({ runId: state.runId, status: state.status });
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/workflow/cancel', (_req, res) => {
    const cancelled = manager.cancelActiveRun();
    res.json({ cancelled });
  });

  app.get('/api/workflow/status', (_req, res) => {
    res.json(manager.getState());
  });

  app.get('/api/workflow/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    manager.addClient(res);
    req.on('close', () => {
      manager.removeClient(res);
    });
  });

  app.get('/api/reports/:runId/:format', (req, res) => {
    const run = manager.getRunById(req.params.runId) ?? manager.getState();
    if (run.runId !== req.params.runId) {
      res.status(404).json({ error: 'Run not found' });
      return;
    }

    const filePath =
      req.params.format === 'xlsx'
        ? run.reportPaths.xlsxPath
        : req.params.format === 'csv'
          ? run.reportPaths.csvPath
          : undefined;

    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Requested report artifact not found' });
      return;
    }

    res.download(path.resolve(filePath));
  });

  const uiDistDir = options.uiDistDir ?? path.resolve(process.cwd(), 'dist/ui');
  if (fs.existsSync(uiDistDir)) {
    app.use(express.static(uiDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(uiDistDir, 'index.html'));
    });
  }

  return app;
}
