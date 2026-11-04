# Moto Spec — Car Specification Management System

[![Node.js Version](https://img.shields.io/badge/node-%3E%3D20.0.0-brightgreen.svg)](https://nodejs.org/)
[![React Version](https://img.shields.io/badge/react-18.3.1-blue.svg)](https://react.dev/)
[![Express Version](https://img.shields.io/badge/express-4.21.2-lightgrey.svg)](https://expressjs.com/)
[![SQLite Version](https://img.shields.io/badge/sqlite-better--sqlite3-orange.svg)](https://github.com/WiseLibs/better-sqlite3)
[![License](https://img.shields.io/badge/license-Proprietary-red.svg)](#)

**Moto Spec** is an enterprise-grade automotive specification management system designed for car dealerships, vehicle distributors, re-exporters, and fleet managers. It centralizes vehicle technical specifications, standardizes automotive option dictionaries, manages multi-angle vehicle color photography, and produces print-ready, customer-facing PDF specification sheets.

---

## 🚀 Actual Use & Business Workflows

Moto Spec streamlines the entire automotive sales engineering and marketing workflow:

### 1. Vehicle Models Catalog & Completion Tracking
- **Catalog Management**: Organize inventory and catalog by **Model Year**, **Katashiki** (e.g. `GDJ76L-RKMNYV`), **SFX** (suffix code), and **Material Number**.
- **Commercial Identification**: Assign marketing-friendly Car Names and commercial descriptions.
- **Specification Completion Indicator**: Visual progress tracking (% completion) indicating which models have complete technical specifications.
- **Cascading Filters**: Filter thousands of vehicle variants by Year, Base Model prefix, Katashiki, SFX, and Material Number.

### 2. Model Spec Master & Comparative Matrix
- **Side-by-Side Comparison**: Compare 2 to 4 vehicle variants that share the same base model (e.g., comparing different trim levels of Land Cruiser 70 or 300 series).
- **Matrix Grid View**: Grouped by technical categories (Engine & Performance, Exterior, Interior, Safety, Comfort & Convenience).
- **Batch Editing & Live Sync**: Edit option codes, standard values, and descriptions across multiple variants simultaneously with immediate database commits.

### 3. Specification Dictionary Engine
- **Automotive Nomenclature Standardization**: Standardize terminology across manufacturers and distributors (e.g., standardizing "Differential Lock", "Leather Seats", "Sunroof").
- **Category Grouping**: Categorize hundreds of features with assigned display order.
- **Auto-Sync to Specifications**: Push standardized terms and definitions directly into existing vehicle specification records across the fleet.

### 4. Vehicle Colour & Multi-Image Gallery Manager
- **Multi-Color Variant Management**: Create vehicle-specific color codes and marketing names (e.g., "Attitude Black", "Pearl White", "Sandy Taupe").
- **High-Resolution Photography Gallery**: Upload exterior angles, interior finishes, dashboard, wheels, and trunk photography for each color.
- **Drag-and-Drop Image Ordering**: Easily arrange primary thumbnail angles and secondary photos.

### 5. Customer Specification PDF Generator
- **Professional Client-Facing Sheets**: Generate branded, vector-sharp PDF specification brochures in seconds.
- **Customizable Inclusions**: Toggle technical sections, select exterior and interior photos, pick highlighted features, and include dealer contact branding.
- **Dual Output**: Instant in-browser PDF preview and direct download as high-resolution print documents.

### 6. Excel Matrix Import & Onboarding
- **Bulk Vehicle Import**: Onboard entire model line-ups and manufacturer specification matrices via Microsoft Excel (`.xlsx`).
- **Smart Column Mapping**: Automatically map Katashiki, SFX, Option Codes, and specification values.

### 7. Automated Backup Engine & Daily Tracking
- **Target Folder Selection**: Configure backup destination to any local disk, external drive, or shared network drive.
- **Nightly Midnight Scheduler**: Automatically triggers at 12:00 AM daily to sync the active SQLite database and mirror all upload photos.
- **Incremental Upload Mirroring**: Copies newly uploaded photos and automatically purges removed files from the backup directory.
- **Strict 10-Run History Retention**: Keeps an audit log of the latest 10 backup runs and automatically purges older records.
- **One-Click ZIP Export**: Instant download of `moto_spec_backup.zip` containing the root database and all vehicle media.

### 8. Role-Based Access Control (RBAC) & Security
- **Admin**: Full authority including system settings, database compacting, user management, and vehicle deletion. Single-admin enforcement strictly prevents unauthorized duplicate root accounts.
- **Marketing**: Full creation and editing rights for vehicle models, specifications, colors, images, and PDF generation.
- **Sales**: Read-only access optimized for customer quotes and PDF specification sheet exports.

### 9. Real-Time LAN & Multi-Device Synchronization
- Built-in **WebSocket (Socket.IO)** layer broadcasts data updates in real-time across all connected desktop and mobile browsers on the local network without requiring manual page reloads.

---

## 🛠️ Technology Stack

### Frontend Client
| Technology | Description |
| :--- | :--- |
| **React 18** (`react`, `react-dom`) | Modern component architecture with hooks and context state management |
| **Vite 5** (`vite`) | Next-generation frontend tooling with lightning-fast HMR |
| **Tailwind CSS 3** (`tailwindcss`) | Utility-first CSS framework with custom glassmorphism and modern dark/light mode |
| **React Router v7** (`react-router-dom`) | Client-side declarative routing and protected route guards |
| **Lucide React** (`lucide-react`) | Clean, modern iconography system |
| **Socket.IO Client** (`socket.io-client`) | Real-time WebSocket connection to backend event bus |
| **Plus Jakarta Sans & JetBrains Mono** | Modern enterprise typography loaded via Google Fonts |

### Backend Server
| Technology | Description |
| :--- | :--- |
| **Node.js (v20+)** | High-performance asynchronous JavaScript runtime using ES Modules (`"type": "module"`) |
| **Express.js 4** (`express`) | Fast, unopinionated REST API framework with middleware pipeline |
| **SQLite3 via `better-sqlite3`** | Native C++ embedded database engine providing zero-latency synchronous queries |
| **Puppeteer** (`puppeteer`) | Headless Chromium instance used for pixel-perfect PDF rendering |
| **Socket.IO** (`socket.io`) | WebSocket server handling real-time push events to all connected clients |
| **Archiver** (`archiver`) | Streaming zip compression engine for full system backup packaging |
| **Multer** (`multer`) | Multipart form-data parser for vehicle image uploads |
| **SheetJS / XLSX** (`xlsx`) | High-speed spreadsheet parsing and matrix generation engine |
| **JWT & Bcrypt** (`jsonwebtoken`, `bcryptjs`) | Stateless Bearer token authentication and salted password hashing |
| **CORS** (`cors`) | Cross-Origin Resource Sharing handling for network-wide LAN access |

### Desktop Runtime & Packaging
| Technology | Description |
| :--- | :--- |
| **Electron 41** (`electron`) | Cross-platform desktop application runtime |
| **Electron Builder 26** (`electron-builder`) | Desktop packaging pipeline generating Windows NSIS installers (`.exe`) |
| **Concurrently & Wait-On** | Orchestrates simultaneous server, client, and Electron execution |

---

## 📁 Repository & Monorepo Architecture

```
motospec One Car Spec Builder / Moto Spec
├── client/                         # React SPA Frontend
│   ├── src/
│   │   ├── api/                    # Native fetch API client & Socket.IO consumer
│   │   ├── assets/                 # Brand logos, icons, and static assets
│   │   ├── components/             # Reusable UI (Navbar, Sidebar, Modals, AutoBackup)
│   │   ├── context/                # AuthContext (motospec_token & RBAC state)
│   │   ├── pages/                  # Dashboard, VehicleModels, ModelSpecMaster,
│   │   │                           # SpecDictionary, VehicleColorImages, PdfGenerator,
│   │   │                           # UserManagement, Settings, Login
│   │   ├── index.css               # Global Tailwind CSS and glassmorphism styling
│   │   └── App.jsx                 # Application layout, routes, and error boundaries
│   ├── index.html                  # HTML entry point with zero-margin critical preloader
│   ├── package.json                # Frontend dependencies & Vite build scripts
│   └── vite.config.js              # Vite server configuration (proxying /api to 4000)
│
├── server/                         # Express.js REST API & Database Server
│   ├── src/
│   │   ├── config.js               # Dynamic storage paths & environment configuration
│   │   ├── db/                     # SQLite database initialization & migrations
│   │   ├── middleware/             # JWT auth (Bearer + query token) & RBAC guards
│   │   ├── routes/                 # Express routers:
│   │   │   ├── auth.js             # Authentication & password management
│   │   │   ├── backup.js           # Auto backup, system stats, zip downloads
│   │   │   ├── colors.js           # Vehicle colors & multi-image gallery
│   │   │   ├── dashboard.js        # KPI counters & recent activity
│   │   │   ├── dictionary.js       # Specification dictionary engine
│   │   │   ├── excel.js            # Excel matrix import & preview
│   │   │   ├── pdf.js              # PDF generation & preview streaming
│   │   │   ├── specifications.js   # Specifications & comparison engine
│   │   │   ├── users.js            # User management (Admin only)
│   │   │   └── vehicles.js         # Vehicle models & filtering
│   │   ├── services/
│   │   │   ├── autoBackupService.js# Daily 12 AM sync, folder mirroring, 10-log prune
│   │   │   └── pdfService.js       # HTML template builder & Puppeteer PDF generation
│   │   ├── socket.js               # WebSocket broadcaster
│   │   └── index.js                # Express & HTTP server bootstrap
│   └── package.json                # Backend dependencies (better-sqlite3, puppeteer, etc.)
│
├── main.js                         # Electron desktop main process & native folder dialogs
├── preload.cjs                     # Electron context bridge
├── storage-config.json             # Persistent storage locations (dbPath, uploadsDir, backupDir)
└── package.json                    # Root orchestration & desktop packaging scripts
```

---

## ⚡ Quick Start & Development

### Prerequisites
- **Node.js**: Version `20.x` or newer recommended
- **npm**: Version `10.x` or newer

### 1. Installation
Clone repository and install dependencies across all three layers:
```bash
# 1. Install root orchestrator & Electron dependencies
npm install

# 2. Install backend dependencies
cd server && npm install && cd ..

# 3. Install frontend dependencies
cd client && npm install && cd ..
```

### 2. Run Both Server & Client Concurrently
From the project root:
```bash
npm run dev
```
* **Frontend Application**: `http://localhost:3000`
* **Backend REST API**: `http://localhost:4000`
* **Health Check**: `http://localhost:4000/api/health`

### 3. Expose to Local Network (LAN Access for Mobile/Tablets)
```bash
npm run dev:host
```
Allows testing from any device connected to the same office Wi-Fi / LAN by navigating to `http://<YOUR_LAN_IP>:3000`.

### 4. Launch Desktop Electron Application
```bash
npm run electron:dev
```

---

## 📦 Production Deployment & Desktop Build

### Production Web Build
Build the client application:
```bash
npm run build:client
```
The compiled assets will be placed in `client/dist/`. When the backend runs (`node server/src/index.js`), Express will automatically serve the production frontend from `client/dist/`.

### Standalone Windows Desktop Installer (`.exe`)
To package Moto Spec as a standalone Windows installer:
```bash
npm run dist
```
The output installer will be generated in `dist_electron/` (e.g. `Moto Spec Setup 1.0.0.exe`).

---

## 🔒 Default Administrator Credentials

On first run, the database automatically seeds a primary administrator account:
- **Username**: `admin`
- **Password**: `admin123`

*(Password can be updated immediately in Settings or via User Management).*

---

## 📄 License & Credits
**Moto Spec** is developed by **Harris - Bright Solution Computer** ([https://bright-uae.com](https://bright-uae.com)) ([https://harrisunseen.vercel.app](https://harrisunseen.vercel.app)). All rights reserved.
