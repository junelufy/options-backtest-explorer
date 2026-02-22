# Options Backtest Explorer (MVP)

## Overview

This is a full-stack web application called "Options Backtest Explorer" for personal use. It allows users to upload options chain CSV data (paired-row format where Call and Put data share the same row), map columns, validate data, run backtests (Long Straddle strategy for MVP), and visualize results through payoff charts and equity curves. The UX is inspired by professional options analysis tools like OptionNetExplorer.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Dual-Backend Architecture (Node.js Proxy + Python FastAPI)

**Problem:** The app needs a React frontend served via Vite, but the core data processing and backtesting logic must use Python (pandas for CSV handling, NumPy for calculations).

**Solution:** A Node.js/Express server (`server/index.ts`) runs on port 5000 and acts as both a Vite dev middleware host and a reverse proxy. It spawns a Python FastAPI backend (via `uvicorn`) on port 5001. All `/api/**` requests are proxied to the Python backend. Everything else is handled by Vite for the React SPA.

**Key detail:** The `server/index.ts` spawns `uvicorn backend.main:app` as a child process. Both processes must be running for the app to work. The Python backend requires `uvicorn`, `fastapi`, `pandas`, and `pydantic` to be installed.

### Frontend (React + TypeScript + Tailwind)

- **Location:** `client/src/`
- **Framework:** React with TypeScript, bundled by Vite
- **Styling:** Tailwind CSS with shadcn/ui component library (new-york style)
- **State Management:** React local state + TanStack React Query for server state
- **Routing:** wouter (lightweight client-side router)
- **Charts:** Recharts for payoff diagrams and equity curves
- **Path aliases:** `@/` maps to `client/src/`, `@shared/` maps to `shared/`

**Key components:**
- `SetupPanel` - File upload, column mapping, backtest configuration
- `ResultsDashboard` - Tabbed view with Summary, Payoff Chart, Equity Curve, Trade Log, Data Preview, Validation
- `PayoffChart` - Long Straddle payoff visualization with expiration and T+0 curves
- `EquityCurve` - Cumulative equity over time
- `PositionBuilder` (page at `/position`) - Generic multi-leg position builder with leg add/remove, entry/eval timestamp selectors, separate entry fill/eval mark pricing configs, payoff chart with expiry+eval curves, position JSON import/export

### Backend (Python FastAPI)

- **Location:** `backend/`
- **Framework:** FastAPI with Pydantic models
- **Data Processing:** pandas for CSV parsing and data manipulation
- **Storage:** In-memory only (no database needed for MVP) — `backend/core/storage.py` holds uploaded file content in a dict

**Module structure:**
- `backend/api/routes.py` — API endpoints (upload, validate, backtest, payoff)
- `backend/api/models.py` — Pydantic request/response schemas
- `backend/core/data_loader.py` — CSV parsing (headers extraction, full DataFrame load)
- `backend/core/validator.py` — Column mapping validation, row-level checks
- `backend/core/storage.py` — In-memory file storage by UUID with metadata tracking; optional disk persistence to `tmp_uploads/` with auto-restore on startup
- `backend/engine/strategy_long_straddle.py` — Full Long Straddle backtest engine with entry/exit logic
- `backend/engine/payoff.py` — Payoff curve calculation for Long Straddle
- `backend/engine/execution_pricing.py` — Fill pricing logic (Mid, BidAskRealistic, MidSlippage methods)
- `backend/engine/metrics.py` — Summary statistics (win rate, avg P/L, max drawdown) and equity curve
- `backend/tests/smoke_test.py` — 7 smoke tests covering validation, exit modes, timestamps, payloads
- `backend/tests/generate_test_data.py` — Synthetic test dataset generator (60 rows, 3 dates)

### API Endpoints

All API routes are prefixed with `/api/`:
- `POST /api/data/upload` — Upload CSV content, returns file ID and headers
- `POST /api/data/load-sample` — Load bundled sample data file
- `GET /api/data/files` — List all in-memory uploaded files with metadata (fileId, filename, rowCount, persisted)
- `GET /api/data/{file_id}/headers` — Get CSV column headers for a file
- `POST /api/data/{file_id}/persist` — Save uploaded file to disk for dev reuse (survives restarts)
- `POST /api/data/{file_id}/validate` — Validate column mapping against uploaded data
- `POST /api/backtest/{file_id}/run` — Execute backtest with configuration
- `POST /api/backtest/{file_id}/payoff` — Calculate payoff data for a specific trade
- `POST /api/position/timestamps` — Get available quote timestamps (unique snapshots)
- `POST /api/position/chain-info` — Get available expiries and strikes from loaded data
- `POST /api/position/entry` — Build position with entry fills
- `POST /api/position/eval` — Mark-to-market evaluation at a given timestamp
- `POST /api/position/payoff` — Calculate expiry + eval payoff curves
- `POST /api/position/export` — Server-validated position export with entry data
- `POST /api/position/import` — Server-validated position import

### Shared Types

- **Location:** `shared/routes.ts` and `shared/schema.ts`
- Contains TypeScript interfaces for API contracts (ValidationResponse, BacktestConfig, BacktestResponse, Trade, PayoffResponse)
- The shared schema re-exports types from routes for compatibility

### Backtest Engine

The Long Straddle backtest engine (`strategy_long_straddle.py`) supports:
- **Entry logic:** Finds ATM strike (closest to underlying price) within DTE-filtered candidates at specified entry time
- **Exit modes:** HoldDays, TakeProfitPct, StopLossPct, DteThreshold — daily forward scan with forced close at end of data
- **Fill methods:** Mid (midpoint of bid/ask), BidAskRealistic (buy at ask, sell at bid), MidSlippage (midpoint + configurable slippage)
- **Timestamp parsing:** Supports QUOTE_READTIME (local market time), auto-detects QUOTE_TIME_HOURS + QUOTE_DATE for Unix epoch fallback; handles ISO formats, Unix epochs, readable date strings
- **Immutability:** All engine functions copy DataFrames before mutation to prevent side effects
- **Validation readiness:** Requires critical fields (timestamp, expiry, strike) with zero errors; warns if >50% rows missing pricing data

### Data Format

The primary CSV format is **paired-row** — each row contains both Call and Put data for the same strike/timestamp. Columns include prefixed fields like `C_BID`, `C_ASK`, `P_BID`, `P_ASK`, etc. The app supports configurable column mapping so users can match their CSV headers to expected fields.

### Database (Drizzle + PostgreSQL)

There is a `drizzle.config.ts` configured for PostgreSQL, but the app currently does **not use a database**. The MVP uses in-memory storage only. The Drizzle/PostgreSQL setup exists as scaffolding from the project template and may be used later. The `shared/schema.ts` file currently just re-exports types rather than defining database tables. Do not add database dependencies unless explicitly requested.

### Build Process

- **Dev:** `npm run dev` runs `tsx server/index.ts` which starts both the Node proxy and the Python backend
- **Build:** `npm run build` uses a custom script (`script/build.ts`) that runs Vite build for the client and esbuild for the server
- **DB:** `npm run db:push` runs Drizzle Kit push (not currently needed)

## External Dependencies

### Python Packages (Backend)
- **FastAPI** — Web framework for the API
- **uvicorn** — ASGI server to run FastAPI
- **pandas** — CSV parsing and data manipulation
- **pydantic** — Request/response model validation (included with FastAPI)
- **numpy** — Numerical calculations for payoff curves

### Node.js Key Packages (Frontend/Proxy)
- **express** — Node.js proxy server
- **http-proxy-middleware** — Proxies `/api/**` requests to FastAPI
- **vite** — Frontend dev server and bundler
- **@vitejs/plugin-react** — React support for Vite
- **@tanstack/react-query** — Server state management
- **recharts** — Chart library for payoff and equity visualizations
- **wouter** — Lightweight client-side routing
- **shadcn/ui** (Radix primitives + Tailwind) — UI component library
- **papaparse** — CSV parsing (available for client-side use)
- **drizzle-orm / drizzle-kit** — ORM scaffolding (not actively used in MVP)

### Sample Data
- Located at `attached_assets/spy_30x_202201_sample_1771749532620.txt`
- SPY options chain data in paired-row format
- Used by the `/api/data/load-sample` endpoint for quick testing