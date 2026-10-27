# Arabia One — Car Specification Management System

Enterprise Car Specification Management System for automotive technical data, automatic specification dictionaries, vehicle colour image ordering, and PDF generation.

---

## Quick Start (Single Command)

From the root project directory (`c:\Arabia One Car Spec Builder`), run:

```bash
npm run dev
```

This single command starts both:
- **Backend API**: `http://localhost:5000` (Node.js + Express with auto-reload)
- **Frontend App**: `http://localhost:3000` (React + Vite with hot module replacement)

Open your browser to: **[http://localhost:3000](http://localhost:3000)**

---

## Running in Separate Terminals (Alternative)

If you prefer viewing server and client logs in separate terminal windows:

### Terminal 1: Backend Server (Port 5000)
```bash
cd server
npm run dev
```

### Terminal 2: Frontend Client (Port 3000)
```bash
cd client
npm run dev
```

---

## Other Useful Commands

### 1. Re-seed Database with Sample Automotive Data
```bash
npm run seed
```
Creates sample Land Cruiser 300 (GR-Sport and VX-R), Prado 250, and Hilux vehicles with EURO 3/4/5 dictionary rules and paint renders.

### 2. Run Automated Business Rule Tests
```bash
npm test
```

---

## Project Structure

```
Arabia One Car Spec Builder/
├── client/                     # React 18 + Vite + Tailwind CSS
│   ├── src/
│   │   ├── pages/              # Dashboard, ExcelImport, VehicleModels, etc.
│   │   ├── components/         # Sidebar, Navbar, Toast, Modals
│   │   └── api/                # Native fetch client
│   └── vite.config.js          # Proxies /api to http://localhost:5000
├── server/                     # Node.js Express Backend ("type": "module")
│   ├── src/
│   │   ├── routes/             # vehicles, excel, dashboard, etc.
│   │   ├── services/           # excelService (Matrix & Tabular parser)
│   │   ├── db/                 # schema.sql, database.js, seed.js
│   │   └── config.js           # Configurable app paths (Electron-ready)
├── data/                       # Persistent SQLite database (car_spec.sqlite)
└── uploads/                    # Uploaded colour images & generated PDFs
```

---

## Ports & Endpoints
- **Frontend**: `http://localhost:3000`
- **Backend API**: `http://localhost:5000`
- **Health Check**: `http://localhost:5000/api/health`
- **Dashboard Stats**: `http://localhost:5000/api/dashboard/stats`
- **Sample Excel Template**: `http://localhost:5000/api/excel/sample`
