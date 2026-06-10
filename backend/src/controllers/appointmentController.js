// =============================================================
// src/controllers/appointmentController.js — HTTP Layer
// Updated for v2: accepts patient info instead of patient_id
// =============================================================

const appointmentService = require('../services/appointmentService');

// -------------------------------------------------------------
// getDoctors — GET /api/doctors
// Returns all doctors WITH their weekly schedule embedded.
// React uses this to populate the doctor dropdown AND
// generate available time slots dynamically.
// -------------------------------------------------------------
const getDoctors = async (req, res) => {
  try {
    const doctors = await appointmentService.getAllDoctors();
    res.status(200).json(doctors);
  } catch (error) {
    console.error('getDoctors error:', error.message);
    res.status(500).json({ error: 'Failed to fetch doctors' });
  }
};

// -------------------------------------------------------------
// bookAppointment — POST /api/appointments
//
// Updated request body (v2): patient info instead of patient_id
//   {
//     "patient_name":  "Alice Thompson",
//     "patient_email": "alice@example.com",
//     "patient_phone": "555-0101",       ← optional
//     "doctor_id":     1,
//     "appointment_date": "2026-06-16",
//     "appointment_time": "10:00",
//     "reason": "Annual checkup"         ← optional
//   }
// -------------------------------------------------------------
const bookAppointment = async (req, res) => {
  try {
    const {
      patient_name,
      patient_email,
      patient_phone,
      date_of_birth,    // ← was missing here — req.body had it but we never read it
      doctor_id,
      appointment_date,
      appointment_time,
      reason,
    } = req.body;

    // Validate required fields
    if (!patient_name || !patient_email || !doctor_id || !appointment_date || !appointment_time) {
      return res.status(400).json({
        error: 'Missing required fields: patient_name, patient_email, doctor_id, appointment_date, appointment_time'
      });
    }

    // Basic email format check
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(patient_email)) {
      return res.status(400).json({ error: 'Invalid email format' });
    }

    // Validate date is not in the past
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const requestedDate = new Date(`${appointment_date}T00:00:00`);
    if (requestedDate < today) {
      return res.status(400).json({ error: 'Appointment date cannot be in the past' });
    }

    const appointment = await appointmentService.createAppointment({
      patient_name,
      patient_email,
      patient_phone,
      date_of_birth: date_of_birth || null,  // pass null if user left it blank
      doctor_id: parseInt(doctor_id),
      appointment_date,
      appointment_time,
      reason,
    });

    res.status(201).json({
      message: 'Appointment booked successfully!',
      appointment,
    });

  } catch (error) {
    console.error('bookAppointment error:', error.message);

    if (error.message.includes('not found')) {
      return res.status(404).json({ error: error.message });
    }
    if (error.message.includes('already has an appointment')) {
      return res.status(409).json({ error: error.message });
    }
    if (error.message.includes('does not work on') ||
        error.message.includes('only available between')) {
      return res.status(422).json({ error: error.message });
    }

    res.status(500).json({ error: 'Internal server error' });
  }
};

// -------------------------------------------------------------
// getAppointment — GET /api/appointments/:id
// -------------------------------------------------------------
const getAppointment = async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    if (isNaN(id)) {
      return res.status(400).json({ error: 'Invalid appointment ID' });
    }
    const appointment = await appointmentService.getAppointmentById(id);
    res.status(200).json(appointment);
  } catch (error) {
    if (error.message === 'Appointment not found') {
      return res.status(404).json({ error: error.message });
    }
    res.status(500).json({ error: 'Internal server error' });
  }
};

module.exports = { getDoctors, bookAppointment, getAppointment };
