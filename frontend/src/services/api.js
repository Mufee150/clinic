// =============================================================
// src/services/api.js — Centralized API Communication
// =============================================================
//
// WHY centralize API calls here?
//   - If the backend URL changes, update ONE file, not every component
//   - Easy to add auth headers, error interceptors, logging later
//   - Components stay clean — they call functions, not fetch()
// =============================================================

import axios from 'axios';

// All backend requests go to this base URL
// When you deploy, you'd change this to your production URL
const API_BASE = 'http://localhost:5000/api';

// Create a configured axios instance
// All requests made with `api` automatically use BASE_URL
const api = axios.create({
  baseURL: API_BASE,
  headers: {
    'Content-Type': 'application/json',
  },
});

// -------------------------------------------------------------
// fetchDoctors()
// GET /api/doctors
// Returns array of doctor objects, each with their schedules
// -------------------------------------------------------------
export const fetchDoctors = async () => {
  // axios GET: api.get(path) → returns { data, status, headers, ... }
  // We destructure just `data` since that's the response body
  const { data } = await api.get('/doctors');
  return data;
};

// -------------------------------------------------------------
// bookAppointment(formData)
// POST /api/appointments
//
// formData shape:
//   { patient_name, patient_email, patient_phone,
//     doctor_id, appointment_date, appointment_time, reason }
//
// Returns the newly created appointment object
// -------------------------------------------------------------
export const bookAppointment = async (formData) => {
  const { data } = await api.post('/appointments', formData);
  return data;
};
