## Packages
recharts | Beautiful, responsive charts for Payoff and Equity curves
papaparse | For robust CSV parsing (if needed locally, though backend handles it)
@types/papaparse | Types for papaparse
clsx | Utility for conditional classes
tailwind-merge | Utility for merging tailwind classes safely

## Notes
- Relying on FileReader to send raw text content to `/api/data/upload` as `content` field.
- Dark mode professional UI with Recharts displaying complex financial data.
- The backtest route is a POST request, implemented as a mutation that updates local UI state upon completion.
