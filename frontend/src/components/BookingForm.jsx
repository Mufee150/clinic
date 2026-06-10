// =============================================================
// src/components/BookingForm.jsx
// The main appointment booking form
// =============================================================
//
// CONCEPTS COVERED:
//   - useState: stores form values and component state
//   - useEffect: fetches doctors when component mounts
//   - Controlled inputs: form values live in React state
//   - Derived state: time slots computed from selected doctor + date
//   - Error and success handling
// =============================================================

import { useState, useEffect } from 'react';
import { fetchDoctors, bookAppointment } from '../services/api';

// Day names array — index matches JS getDay() and our DB day_of_week
const DAY_NAMES = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];

// =============================================================
// generateTimeSlots(startTime, endTime, durationMinutes)
// Generates an array of time strings for the time picker.
//
// Example: start="09:00", end="17:00", duration=30
// → ["09:00", "09:30", "10:00", ..., "16:30"]
// =============================================================
const generateTimeSlots = (startTime, endTime, durationMinutes) => {
  const slots = [];

  // Convert "HH:MM:SS" or "HH:MM" to total minutes since midnight
  const toMinutes = (timeStr) => {
    const [h, m] = timeStr.split(':').map(Number);
    return h * 60 + m;
  };

  // Convert minutes back to "HH:MM" string
  const toTimeStr = (minutes) => {
    const h = Math.floor(minutes / 60).toString().padStart(2, '0');
    const m = (minutes % 60).toString().padStart(2, '0');
    return `${h}:${m}`;
  };

  let current = toMinutes(startTime);
  const end = toMinutes(endTime);

  // Walk from start to end, stepping by durationMinutes each time
  while (current < end) {
    slots.push(toTimeStr(current));
    current += durationMinutes;
  }

  return slots;
};

// =============================================================
// BookingForm Component
// =============================================================
export default function BookingForm() {

  // ----------------------------------------------------------
  // STATE
  // useState(initialValue) returns [currentValue, setterFunction]
  // ----------------------------------------------------------

  // List of all doctors from the API
  const [doctors, setDoctors] = useState([]);

  // The currently selected doctor object (not just the ID)
  // We store the full object so we can access their schedule
  const [selectedDoctor, setSelectedDoctor] = useState(null);

  // Available time slots for the selected day (derived from schedule)
  const [availableSlots, setAvailableSlots] = useState([]);

  // Form field values — all in one object for simplicity
  const [form, setForm] = useState({
    patient_name:     '',
    patient_email:    '',
    patient_phone:    '',
    date_of_birth:    '',   // ← added: wires the DOB field to state
    doctor_id:        '',
    appointment_date: '',
    appointment_time: '',
    reason:           '',
  });

  // UI state: loading, error, success
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);

  // ----------------------------------------------------------
  // EFFECT: Fetch doctors when component first renders
  //
  // useEffect(fn, []) — the empty [] means:
  //   "run fn ONCE, when this component mounts (appears on screen)"
  //   This is equivalent to componentDidMount in class components.
  //
  // Without the [], it would run after EVERY render — infinite loop!
  // ----------------------------------------------------------
  useEffect(() => {
    const loadDoctors = async () => {
      try {
        const data = await fetchDoctors();
        setDoctors(data);
      } catch (err) {
        setError('Failed to load doctors. Is the backend running?');
      }
    };
    loadDoctors();
  }, []); // ← empty dependency array = run once on mount

  // ----------------------------------------------------------
  // EFFECT: Regenerate time slots whenever doctor or date changes
  //
  // [form.doctor_id, form.appointment_date] = dependency array:
  //   "Re-run this effect whenever either of these values changes"
  // ----------------------------------------------------------
  useEffect(() => {
    // Reset time slot selection whenever doctor or date changes
    setForm(prev => ({ ...prev, appointment_time: '' }));
    setAvailableSlots([]);

    if (!selectedDoctor || !form.appointment_date) return;

    // Get day of week for the selected date (0=Sun … 6=Sat)
    const dayOfWeek = new Date(`${form.appointment_date}T00:00:00`).getDay();

    // Find the doctor's schedule for that day
    // selectedDoctor.schedules is the array returned by json_agg() in our SQL
    const schedule = selectedDoctor.schedules?.find(
      s => s.day_of_week === dayOfWeek
    );

    if (!schedule) {
      // Doctor doesn't work on that day
      setAvailableSlots([]);
      return;
    }

    // Generate time options from the schedule
    const slots = generateTimeSlots(
      schedule.start_time,
      schedule.end_time,
      schedule.slot_duration_minutes
    );
    setAvailableSlots(slots);

  }, [form.doctor_id, form.appointment_date]); // re-run when these change

  // ----------------------------------------------------------
  // HANDLERS
  // ----------------------------------------------------------

  // Generic handler for all text/select inputs
  // Uses the input's `name` attribute to update the right field
  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm(prev => ({ ...prev, [name]: value }));

    // Special case: when doctor changes, update selectedDoctor too
    if (name === 'doctor_id') {
      const doctor = doctors.find(d => d.id === parseInt(value));
      setSelectedDoctor(doctor || null);
    }
  };

  // Form submission handler
  const handleSubmit = async (e) => {
    // Prevent the browser's default form behavior (page reload)
    e.preventDefault();

    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      const result = await bookAppointment({
        ...form,
        doctor_id: parseInt(form.doctor_id),
      });

      setSuccess(result);

      // Reset the form after success
      setForm({
        patient_name: '', patient_email: '', patient_phone: '',
        date_of_birth: '',
        doctor_id: '', appointment_date: '', appointment_time: '', reason: '',
      });
      setSelectedDoctor(null);
      setAvailableSlots([]);

    } catch (err) {
      // axios wraps the server error in err.response.data
      const message = err.response?.data?.error || 'Something went wrong. Please try again.';
      setError(message);
    } finally {
      // Always runs — whether success or error
      setLoading(false);
    }
  };

  // ----------------------------------------------------------
  // Compute today's date string for the min date attribute
  // Prevents selecting past dates in the date input
  // ----------------------------------------------------------
  const todayStr = new Date().toISOString().split('T')[0]; // "2026-06-10"

  // ----------------------------------------------------------
  // RENDER
  // ----------------------------------------------------------
  return (
    <div className="form-wrapper">
      <div className="form-card">
        {/* Header */}
        <div className="form-header">
          <div className="form-icon">🏥</div>
          <h1>Book an Appointment</h1>
          <p>Fill in your details and choose a convenient time</p>
        </div>

        {/* Success Message */}
        {success && (
          <div className="alert alert-success">
            <span className="alert-icon">✅</span>
            <div>
              <strong>Appointment Confirmed!</strong>
              <p>
                <strong>{success.appointment.patient_name}</strong> with{' '}
                <strong>{success.appointment.doctor_name}</strong>
              </p>
              <p>
                📅 {success.appointment.appointment_date} &nbsp;|&nbsp;
                {/* appointment_time comes as "HH:MM:SS" — slice to "HH:MM" */}
                🕐 {String(success.appointment.appointment_time).slice(0, 5)}
              </p>
              <p>🏥 {success.appointment.doctor_specialty}</p>
              <p className="booking-id">Booking ID: #{success.appointment.id} · Status: {success.appointment.status}</p>
            </div>
          </div>
        )}

        {/* Error Message */}
        {error && (
          <div className="alert alert-error">
            <span className="alert-icon">⚠️</span>
            <div>
              <strong>Booking Failed</strong>
              <p>{error}</p>
            </div>
          </div>
        )}

        {/* Booking Form */}
        <form onSubmit={handleSubmit} noValidate>

          {/* ---- SECTION: Patient Info ---- */}
          <div className="form-section">
            <h2 className="section-title">
              <span>👤</span> Your Information
            </h2>

            <div className="field-group">
              <div className="field">
                <label htmlFor="patient_name">Full Name *</label>
                <input
                  id="patient_name"
                  name="patient_name"
                  type="text"
                  placeholder="e.g. Alice Thompson"
                  value={form.patient_name}
                  onChange={handleChange}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="patient_email">Email Address *</label>
                <input
                  id="patient_email"
                  name="patient_email"
                  type="email"
                  placeholder="alice@example.com"
                  value={form.patient_email}
                  onChange={handleChange}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="patient_phone">Phone Number</label>
                <input
                  id="patient_phone"
                  name="patient_phone"
                  type="tel"
                  placeholder="555-0101 (optional)"
                  value={form.patient_phone}
                  onChange={handleChange}
                />
              </div>

              <div className="field">
                <label htmlFor="date_of_birth">Date of Birth</label>
                {/*
                  name="date_of_birth" MUST match the key in form state.
                  handleChange uses e.target.name to update the right field.
                  So this input automatically updates form.date_of_birth.
                */}
                <input
                  id="date_of_birth"
                  name="date_of_birth"
                  type="date"
                  value={form.date_of_birth}
                  onChange={handleChange}
                />
              </div>
            </div>
          </div>

          {/* ---- SECTION: Appointment Details ---- */}
          <div className="form-section">
            <h2 className="section-title">
              <span>📅</span> Appointment Details
            </h2>

            {/* Doctor selection */}
            <div className="field">
              <label htmlFor="doctor_id">Select Doctor *</label>
              <select
                id="doctor_id"
                name="doctor_id"
                value={form.doctor_id}
                onChange={handleChange}
                required
              >
                <option value="">— Choose a doctor —</option>
                {doctors.map(doctor => (
                  <option key={doctor.id} value={doctor.id}>
                    {doctor.full_name} — {doctor.specialty}
                  </option>
                ))}
              </select>

              {/* Show doctor's working days as a hint */}
              {selectedDoctor?.schedules && (
                <span className="field-hint">
                  Works on:{' '}
                  {selectedDoctor.schedules
                    .map(s => DAY_NAMES[s.day_of_week])
                    .join(', ')}
                </span>
              )}
            </div>

            <div className="field-row">
              {/* Date picker */}
              <div className="field">
                <label htmlFor="appointment_date">Date *</label>
                <input
                  id="appointment_date"
                  name="appointment_date"
                  type="date"
                  min={todayStr}
                  value={form.appointment_date}
                  onChange={handleChange}
                  required
                />
              </div>

              {/* Time picker — shows slots or message */}
              <div className="field">
                <label htmlFor="appointment_time">Time *</label>
                <select
                  id="appointment_time"
                  name="appointment_time"
                  value={form.appointment_time}
                  onChange={handleChange}
                  required
                  disabled={availableSlots.length === 0}
                >
                  <option value="">
                    {!form.doctor_id || !form.appointment_date
                      ? '— Select doctor & date first —'
                      : availableSlots.length === 0
                      ? '— Doctor unavailable on this day —'
                      : '— Choose a time —'}
                  </option>
                  {availableSlots.map(slot => (
                    <option key={slot} value={slot}>{slot}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Reason */}
            <div className="field">
              <label htmlFor="reason">Reason for Visit</label>
              <textarea
                id="reason"
                name="reason"
                placeholder="Briefly describe your symptoms or reason for the visit..."
                value={form.reason}
                onChange={handleChange}
                rows={3}
              />
            </div>
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            className={`btn-submit ${loading ? 'loading' : ''}`}
            disabled={loading}
          >
            {loading ? (
              <><span className="spinner" /> Booking...</>
            ) : (
              'Book Appointment'
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
