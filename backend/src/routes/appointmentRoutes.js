// =============================================================
// src/routes/appointmentRoutes.js — URL Mapping
// =============================================================
//
// express.Router() creates a "mini-app" for a specific URL prefix.
// We mount it in server.js under '/api', so:
//
//   Router path    +   Mount prefix   =   Full URL
//   GET  /doctors  +   /api           =   GET  /api/doctors
//   POST /         +   /api/appointments =   POST /api/appointments
//   GET  /:id      +   /api/appointments =   GET  /api/appointments/3
// =============================================================

const express = require('express');

// Router is like a lightweight version of the full express app
// It only handles routing, not server setup
const router = express.Router();

// Import the controller functions
const {
  getDoctors,
  bookAppointment,
  getAppointment,
} = require('../controllers/appointmentController');

// ---------------------------------------------------------------
// Define routes
// Format: router.METHOD('path', handlerFunction)
// ---------------------------------------------------------------

// GET /api/doctors — returns all doctors (for the booking form dropdown)
router.get('/doctors', getDoctors);

// POST /api/appointments — creates a new appointment
router.post('/appointments', bookAppointment);

// GET /api/appointments/:id — fetch one appointment by its ID
// :id is a dynamic segment — anything after /appointments/ becomes req.params.id
router.get('/appointments/:id', getAppointment);

module.exports = router;
