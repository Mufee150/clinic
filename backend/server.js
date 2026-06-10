// =============================================================
// server.js — The Entry Point of Our Express Application
// =============================================================
//
// ARCHITECTURE:
//   [React :3000] → HTTP → [Express :5000] → SQL → [PostgreSQL :5432]
//
// This file wires everything together:
//   - Loads config (.env)
//   - Applies middleware
//   - Mounts route handlers
//   - Starts the server
// =============================================================

require('dotenv').config();

const express = require('express');
const app = express();

// Import our database pool (triggers connection test on startup)
require('./src/db/index');

// Import our route definitions
const appointmentRoutes = require('./src/routes/appointmentRoutes');

// =============================================================
// MIDDLEWARE
// =============================================================

// Parse incoming JSON request bodies → populates req.body
app.use(express.json());

// CORS — Cross-Origin Resource Sharing
// When React (port 3000) calls Express (port 5000), the browser
// treats them as DIFFERENT origins and blocks the request by default.
// This middleware adds the header: "Access-Control-Allow-Origin: *"
// which tells the browser: "it's OK, allow this cross-origin request."
//
// We install it with: npm install cors
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', 'http://localhost:3000');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  // next() passes control to the next middleware/route handler
  next();
});

// =============================================================
// ROUTES
// =============================================================

// Health check — browser/Postman can hit this to confirm server is up
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    message: 'Clinic API is running 🏥',
    timestamp: new Date().toISOString()
  });
});

// Mount our appointment router under the '/api' prefix.
// So router.get('/doctors') becomes GET /api/doctors
// And router.post('/appointments') becomes POST /api/appointments
app.use('/api', appointmentRoutes);

// =============================================================
// 404 HANDLER — Catches any URL that didn't match a route above
// This must be registered LAST, after all other routes.
// =============================================================
app.use((req, res) => {
  res.status(404).json({ error: `Route ${req.method} ${req.url} not found` });
});

// =============================================================
// START THE SERVER
// =============================================================
const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`🚀 Server running → http://localhost:${PORT}`);
  console.log(`   GET  http://localhost:${PORT}/health`);
  console.log(`   GET  http://localhost:${PORT}/api/doctors`);
  console.log(`   POST http://localhost:${PORT}/api/appointments`);
});
