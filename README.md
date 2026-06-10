# 🏥 Clinic Appointment Management System

A full-stack appointment booking system built with **React**, **Node.js/Express**, and **PostgreSQL**.

## Tech Stack
| Layer | Technology |
|---|---|
| Frontend | React 18 + Vite |
| Backend | Node.js + Express |
| Database | PostgreSQL |
| HTTP Client | Axios |

## Project Structure
```
appointment/
├── backend/          # Express API server
│   ├── src/
│   │   ├── controllers/
│   │   ├── services/
│   │   ├── routes/
│   │   └── db/
│   └── server.js
├── frontend/         # React app
│   └── src/
│       ├── components/
│       └── services/
└── database/
    └── init.sql      # Schema + seed data
```

## Database Schema
- **patients** — who books
- **doctors** — who treats
- **slots** — doctor weekly availability
- **appointments** — actual bookings
- **appointment_history** — audit log

## Getting Started

### 1. Database
```bash
psql -U postgres -c "CREATE DATABASE clinic_db;"
psql -U postgres -d clinic_db -f database/init.sql
```

### 2. Backend
```bash
cd backend
npm install
# Create .env (see .env.example)
node server.js
```

### 3. Frontend
```bash
cd frontend
npm install
npm run dev
```

## Environment Variables
Create `backend/.env`:
```
DB_HOST=localhost
DB_PORT=5432
DB_NAME=clinic_db
DB_USER=postgres
DB_PASSWORD=your_password
PORT=5000
```

## API Endpoints
| Method | Endpoint | Description |
|---|---|---|
| GET | `/health` | Server health check |
| GET | `/api/doctors` | List all doctors with schedules |
| POST | `/api/appointments` | Book a new appointment |
| GET | `/api/appointments/:id` | Get appointment by ID |
