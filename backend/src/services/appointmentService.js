// =============================================================
// src/services/appointmentService.js — Business Logic Layer
// Updated for 5-table schema (v2)
// =============================================================

const pool = require('../db/index');

// =============================================================
// HELPER: getDayOfWeek(dateString)
// Converts "2026-06-16" → integer day (0=Sun … 6=Sat)
// Matches the day_of_week column in our slots table.
// =============================================================
const getDayOfWeek = (dateString) => {
  // Append T00:00:00 to force LOCAL time parsing.
  // Without it, JS treats the date as UTC midnight and
  // getDay() can return the wrong day in non-UTC timezones.
  return new Date(`${dateString}T00:00:00`).getDay();
};

// Readable day names — index matches getDay() output
const DAY_NAMES = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];

// =============================================================
// getAllDoctors()
// Returns all doctors with their weekly schedules embedded.
// Uses json_agg() to build the schedules array inside PostgreSQL
// so we get everything in ONE query instead of N+1 queries.
//
// N+1 problem example (what we avoid):
//   SELECT * FROM doctors;                    ← 1 query
//   SELECT * FROM slots WHERE doctor_id = 1;  ← 1 per doctor!
//   SELECT * FROM slots WHERE doctor_id = 2;
//   ...
// =============================================================
const getAllDoctors = async () => {
  const result = await pool.query(`
    SELECT
      d.id,
      d.full_name,
      d.specialty,
      d.email,
      -- json_agg() collects multiple slot rows into one JSON array
      -- FILTER (WHERE s.id IS NOT NULL) excludes NULLs if doctor has no slots
      json_agg(
        json_build_object(
          'id',                    s.id,
          'day_of_week',           s.day_of_week,
          'start_time',            s.start_time,
          'end_time',              s.end_time,
          'slot_duration_minutes', s.slot_duration_minutes
        )
        ORDER BY s.day_of_week
      ) FILTER (WHERE s.id IS NOT NULL) AS schedules
    FROM doctors d
    LEFT JOIN slots s ON s.doctor_id = d.id AND s.is_active = TRUE
    GROUP BY d.id
    ORDER BY d.full_name
  `);
  return result.rows;
};

// =============================================================
// findOrCreatePatient(patientData)
// Looks up a patient by email. If not found, creates them.
//
// WHY?
// The booking form collects name/email/phone — patients shouldn't
// need to "register" before booking. We handle it transparently.
//
// This pattern is called "upsert" (update or insert).
// PostgreSQL has ON CONFLICT for this, but we use two queries
// here so the logic is easier to follow while learning.
// =============================================================
const findOrCreatePatient = async ({ full_name, email, phone, date_of_birth }) => {
  // =============================================================
  // PostgreSQL ON CONFLICT — "Upsert" pattern
  // =============================================================
  //
  // OLD approach (two queries):
  //   1. SELECT → does patient exist?
  //   2. If yes: return. If no: INSERT.
  //   Problem: if DOB is provided on a return visit, it's never saved.
  //
  // NEW approach (one query):
  //   INSERT ... ON CONFLICT (email) DO UPDATE SET ...
  //
  //   - If email doesn't exist → INSERT the new row  (create)
  //   - If email already exists → UPDATE the columns we specify (update)
  //   - RETURNING * → gives us the final row either way
  //
  // This is called an "upsert" (update + insert combined).
  // It's atomic — happens in a single DB operation, no race conditions.
  //
  // EXCLUDED refers to the row that WOULD have been inserted:
  //   EXCLUDED.phone = the phone value we tried to insert
  //   We use COALESCE so we only overwrite if the new value is not null:
  //     COALESCE(EXCLUDED.phone, patients.phone)
  //     → if new phone is provided: use it
  //     → if new phone is null: keep the existing one
  // =============================================================
  const result = await pool.query(
    `INSERT INTO patients (full_name, email, phone, date_of_birth)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (email) DO UPDATE SET
       -- Only overwrite if the incoming value is not null
       phone         = COALESCE(EXCLUDED.phone,         patients.phone),
       date_of_birth = COALESCE(EXCLUDED.date_of_birth, patients.date_of_birth)
       -- We intentionally do NOT update full_name:
       -- a returning patient shouldn't accidentally change their name
       -- if they typed it slightly differently
     RETURNING *`,
    [full_name, email, phone || null, date_of_birth || null]
  );

  return result.rows[0];
};

// =============================================================
// checkDoctorAvailability(doctorId, doctorName, appointmentDate, appointmentTime)
//
// Now uses the slots TABLE instead of string parsing.
// The database does the validation — more reliable and faster.
//
// Returns: the matched slot row (we need slot.id for the appointment)
// Throws:  descriptive Error if doctor is unavailable
// =============================================================
const checkDoctorAvailability = async (doctorId, doctorName, appointmentDate, appointmentTime) => {
  const dayOfWeek = getDayOfWeek(appointmentDate);

  // ONE query to check both:
  //   - does the doctor work on this day? (day_of_week match)
  //   - is the time within their hours? (start_time <= time < end_time)
  //   - is the slot active? (not paused)
  //
  // $3::TIME casts the "10:00" string to PostgreSQL TIME for comparison
  const slotResult = await pool.query(
    `SELECT * FROM slots
     WHERE doctor_id   = $1
       AND day_of_week = $2
       AND start_time  <= $3::TIME
       AND end_time    >  $3::TIME
       AND is_active   = TRUE`,
    [doctorId, dayOfWeek, appointmentTime]
  );

  if (slotResult.rows.length > 0) {
    // Found a valid slot — doctor is available ✅
    return slotResult.rows[0];
  }

  // No matching slot found — figure out WHY and give a helpful error
  // Check: does this doctor work on this day at all?
  const dayCheck = await pool.query(
    'SELECT * FROM slots WHERE doctor_id = $1 AND day_of_week = $2 AND is_active = TRUE',
    [doctorId, dayOfWeek]
  );

  if (dayCheck.rows.length === 0) {
    // Doctor doesn't work on this day at all
    // Fetch which days they DO work to include in the error message
    const workingDaysResult = await pool.query(
      'SELECT day_of_week FROM slots WHERE doctor_id = $1 AND is_active = TRUE ORDER BY day_of_week',
      [doctorId]
    );
    const workingDays = workingDaysResult.rows
      .map(r => DAY_NAMES[r.day_of_week])
      .join(', ');

    throw new Error(
      `Dr. ${doctorName} does not work on ${DAY_NAMES[dayOfWeek]}s. ` +
      `Working days: ${workingDays || 'No active schedule found'}`
    );
  }

  // Doctor works that day, but the requested time is outside their hours
  const slot = dayCheck.rows[0];
  const start = slot.start_time.slice(0, 5); // "09:00:00" → "09:00"
  const end   = slot.end_time.slice(0, 5);

  throw new Error(
    `Dr. ${doctorName} is only available between ${start} and ${end} ` +
    `on ${DAY_NAMES[dayOfWeek]}s. You requested ${appointmentTime}.`
  );
};

// =============================================================
// createAppointment(data)
// Full validation + insert pipeline.
//
// Accepts patient info (name/email/phone) instead of patient_id,
// so the React form doesn't need to know about internal IDs.
//
// Validation order (fail fast — most specific error first):
//   1. Doctor exists?
//   2. Patient find-or-create
//   3. Doctor works on that day AND time? (slots table)
//   4. Slot already taken? (double-booking check)
//   5. INSERT appointment
//   6. Log to appointment_history
// =============================================================
const createAppointment = async (data) => {
  const {
    patient_name,
    patient_email,
    patient_phone,
    date_of_birth,    // ← now received from the controller
    doctor_id,
    appointment_date,
    appointment_time,
    reason,
  } = data;

  // STEP 1: Verify doctor exists
  const doctorResult = await pool.query(
    'SELECT * FROM doctors WHERE id = $1',
    [doctor_id]
  );
  if (doctorResult.rows.length === 0) {
    throw new Error('Doctor not found');
  }
  const doctor = doctorResult.rows[0];

  // STEP 2: Find or create patient from form data
  const patient = await findOrCreatePatient({
    full_name:     patient_name,
    email:         patient_email,
    phone:         patient_phone,
    date_of_birth: date_of_birth,  // ← now passed through to the INSERT
  });

  // STEP 3: Check doctor availability using slots table (async now)
  // Returns the matched slot row — we'll store slot_id in the appointment
  const slot = await checkDoctorAvailability(
    doctor_id,
    doctor.full_name,
    appointment_date,
    appointment_time
  );

  // STEP 4: Check for double-booking
  // Note: we exclude 'cancelled' appointments — a cancelled slot can be rebooked
  const conflictResult = await pool.query(
    `SELECT id FROM appointments
     WHERE doctor_id        = $1
       AND appointment_date = $2
       AND appointment_time = $3
       AND status NOT IN ('cancelled')`,
    [doctor_id, appointment_date, appointment_time]
  );

  if (conflictResult.rows.length > 0) {
    throw new Error(
      `Dr. ${doctor.full_name} already has an appointment at ` +
      `${appointment_time} on ${appointment_date}`
    );
  }

  // STEP 5: Insert the new appointment
  // We now store slot_id (links to the recurring schedule used)
  const insertResult = await pool.query(
    `INSERT INTO appointments
       (patient_id, doctor_id, slot_id, appointment_date, appointment_time, reason, status)
     VALUES ($1, $2, $3, $4, $5, $6, 'pending')
     RETURNING *`,
    [patient.id, doctor_id, slot.id, appointment_date, appointment_time, reason]
  );
  const newAppointment = insertResult.rows[0];

  // STEP 6: Write to appointment_history (audit log)
  // old_status = NULL because this is the initial state (no previous status)
  await pool.query(
    `INSERT INTO appointment_history
       (appointment_id, old_status, new_status, changed_by, notes)
     VALUES ($1, NULL, 'pending', 'system', 'Appointment created via booking form')`,
    [newAppointment.id]
  );

  // Return the full appointment with patient + doctor details
  return getAppointmentById(newAppointment.id);
};

// =============================================================
// getAppointmentById(id)
// Fetches one appointment with all related data joined in.
// =============================================================
const getAppointmentById = async (id) => {
  const result = await pool.query(
    `SELECT
       a.id,
       a.appointment_date,
       a.appointment_time,
       a.reason,
       a.status,
       a.notes,
       a.created_at,
       p.full_name   AS patient_name,
       p.email       AS patient_email,
       p.phone       AS patient_phone,
       d.full_name   AS doctor_name,
       d.specialty   AS doctor_specialty
     FROM appointments a
     JOIN patients p ON p.id = a.patient_id
     JOIN doctors  d ON d.id = a.doctor_id
     WHERE a.id = $1`,
    [id]
  );

  if (result.rows.length === 0) throw new Error('Appointment not found');
  return result.rows[0];
};

module.exports = {
  getAllDoctors,
  createAppointment,
  getAppointmentById,
};
