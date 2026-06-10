-- =============================================================
-- Clinic Appointment Management System
-- Database Schema v2 — Production-Grade Design
-- =============================================================
--
-- TABLE ORDER (dependencies first — you must create a table
-- before another table can REFERENCE it):
--
--   1. patients             (no dependencies)
--   2. doctors              (no dependencies)
--   3. slots                (depends on: doctors)
--   4. appointments         (depends on: patients, doctors, slots)
--   5. appointment_history  (depends on: appointments)
--
-- ERD (Entity Relationship Diagram):
--
--   patients ──────────────────────────────────┐
--                                              │
--   doctors ──── slots                         │
--     │            │                           │
--     └────────────┴──── appointments ─────────┘
--                              │
--                              └──── appointment_history
-- =============================================================


-- =============================================================
-- SAFETY: Drop tables in REVERSE order of creation
-- (can't drop a table that another table references)
-- This lets you re-run this file cleanly during development.
-- =============================================================
DROP TABLE IF EXISTS appointment_history CASCADE;
DROP TABLE IF EXISTS appointments         CASCADE;
DROP TABLE IF EXISTS slots                CASCADE;
DROP TABLE IF EXISTS doctors              CASCADE;
DROP TABLE IF EXISTS patients             CASCADE;


-- =============================================================
-- TABLE 1: patients
-- Who visits the clinic.
--
-- Design decisions:
--   - email is UNIQUE: one account per person
--   - date_of_birth: useful for medical records, age verification
--   - phone is optional (NULL allowed)
-- =============================================================
CREATE TABLE patients (
    id            SERIAL       PRIMARY KEY,
    full_name     VARCHAR(100) NOT NULL,
    email         VARCHAR(150) UNIQUE NOT NULL,
    phone         VARCHAR(20),                    -- optional
    date_of_birth DATE,                           -- optional but medically useful
    created_at    TIMESTAMP    DEFAULT NOW()
);


-- =============================================================
-- TABLE 2: doctors
-- Who works at the clinic.
--
-- Design decisions:
--   - Intentionally lean: no availability columns here.
--     Availability lives in the `slots` table (separation of concerns).
--   - email is UNIQUE: each doctor has one login/contact
-- =============================================================
CREATE TABLE doctors (
    id          SERIAL       PRIMARY KEY,
    full_name   VARCHAR(100) NOT NULL,
    specialty   VARCHAR(100) NOT NULL,   -- e.g. 'Cardiology', 'Dermatology'
    email       VARCHAR(150) UNIQUE,
    phone       VARCHAR(20),
    created_at  TIMESTAMP    DEFAULT NOW()
);


-- =============================================================
-- TABLE 3: slots
-- A doctor's recurring weekly availability.
-- One row = "this doctor works THIS day of the week,
--            during THESE hours, for THIS long per appointment"
--
-- Design decisions:
--   - day_of_week uses integers (0–6) matching JavaScript's getDay():
--       0=Sunday, 1=Monday, 2=Tuesday, 3=Wednesday,
--       4=Thursday, 5=Friday, 6=Saturday
--     Storing integers (not text like "Monday") makes queries fast
--     and eliminates typo bugs like "monday" vs "Monday".
--
--   - slot_duration_minutes: how long each appointment lasts.
--     The React frontend uses this to generate the time dropdown.
--     e.g. duration=30, start=09:00, end=17:00 → options: 09:00, 09:30, 10:00...
--
--   - is_active: lets us "pause" a doctor's schedule (vacation, leave)
--     without deleting the row. Soft-disable is always safer than hard-delete.
--
--   - UNIQUE(doctor_id, day_of_week): one schedule entry per doctor per day.
--     If a doctor needs TWO shifts on the same day, consider adding a
--     shift_number column (an enhancement for later).
-- =============================================================
CREATE TABLE slots (
    id                    SERIAL   PRIMARY KEY,

    -- Foreign key: must reference an existing doctor
    doctor_id             INT      NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,

    -- 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat
    day_of_week           SMALLINT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),

    start_time            TIME     NOT NULL,   -- e.g. '09:00'
    end_time              TIME     NOT NULL,   -- e.g. '17:00'

    -- How long each booked appointment lasts (30, 45, or 60 minutes)
    -- The frontend generates time options based on this value
    slot_duration_minutes INT      NOT NULL DEFAULT 30
                          CHECK (slot_duration_minutes IN (15, 30, 45, 60)),

    -- Soft disable: FALSE = doctor is on leave / slot temporarily unavailable
    is_active             BOOLEAN  DEFAULT TRUE,

    -- Ensure times are logically valid (end must be after start)
    CONSTRAINT valid_time_range CHECK (end_time > start_time),

    -- One schedule entry per doctor per day
    CONSTRAINT unique_doctor_day UNIQUE (doctor_id, day_of_week)
);


-- =============================================================
-- TABLE 4: appointments
-- A specific, confirmed booking on a specific date and time.
-- This is the heart of the system.
--
-- Design decisions:
--   - slot_id: links to which recurring schedule was used.
--     ON DELETE SET NULL: if a slot is deleted, the appointment
--     history is preserved (the appointment itself isn't deleted).
--
--   - status lifecycle:
--       pending   → patient booked, awaiting confirmation
--       confirmed → clinic confirmed the appointment
--       completed → appointment happened, doctor saw patient
--       cancelled → appointment was cancelled by either party
--
--   - notes: filled in by doctor AFTER the visit (diagnosis notes,
--     follow-up instructions, etc.)
--
--   - UNIQUE(doctor_id, appointment_date, appointment_time):
--     Database-level guarantee — a doctor CANNOT be double-booked.
--     Even if our application code has a bug, the DB will reject it.
-- =============================================================
CREATE TABLE appointments (
    id               SERIAL      PRIMARY KEY,

    patient_id       INT         NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    doctor_id        INT         NOT NULL REFERENCES doctors(id)  ON DELETE CASCADE,

    -- Which recurring slot pattern this booking came from
    -- SET NULL: preserve appointment record even if the slot is later deleted
    slot_id          INT         REFERENCES slots(id) ON DELETE SET NULL,

    appointment_date DATE        NOT NULL,
    appointment_time TIME        NOT NULL,

    -- Why is the patient coming?
    reason           TEXT,

    -- Full appointment lifecycle
    status           VARCHAR(20) NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending', 'confirmed', 'completed', 'cancelled')),

    -- Doctor fills this in AFTER the visit
    notes            TEXT,

    created_at       TIMESTAMP   DEFAULT NOW(),
    updated_at       TIMESTAMP   DEFAULT NOW(),

    -- Hard guarantee against double-booking at the database level
    CONSTRAINT unique_doctor_slot UNIQUE (doctor_id, appointment_date, appointment_time)
);


-- =============================================================
-- TABLE 5: appointment_history
-- An immutable audit log of every status change on every appointment.
-- We chose Approach A (status change log) over Approach B (archive):
--
--   WHY?
--   - You never lose data (appointments table always has all records)
--   - You can answer: "Who cancelled? When? Why?"
--   - Useful for disputes, medical compliance, and debugging
--   - The appointments table can still be filtered by status easily
--
-- Think of this as a paper trail — once written, never edited.
--
-- Every time appointment.status changes (in our backend service),
-- we INSERT a row here. This happens automatically in our code.
-- =============================================================
CREATE TABLE appointment_history (
    id             SERIAL      PRIMARY KEY,

    -- Which appointment this log entry belongs to
    appointment_id INT         NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,

    -- What the status WAS before the change
    -- NULL is valid for the very first status ('pending') — there was no previous status
    old_status     VARCHAR(20) CHECK (old_status IN ('pending', 'confirmed', 'completed', 'cancelled')),

    -- What the status BECAME after the change
    new_status     VARCHAR(20) NOT NULL
                   CHECK (new_status IN ('pending', 'confirmed', 'completed', 'cancelled')),

    -- Who triggered the change
    changed_by     VARCHAR(50) NOT NULL DEFAULT 'system'
                   CHECK (changed_by IN ('patient', 'doctor', 'admin', 'system')),

    -- Optional: reason for the change (especially useful for cancellations)
    notes          TEXT,

    changed_at     TIMESTAMP   DEFAULT NOW()
);


-- =============================================================
-- INDEXES
-- An index is like the index at the back of a book —
-- it lets the database jump to the right rows without scanning
-- every row in the table. Essential for performance.
--
-- Rule of thumb: add an index on columns you frequently
-- use in WHERE clauses or JOINs.
-- =============================================================

-- "Find all slots for a given doctor"
CREATE INDEX idx_slots_doctor_id
    ON slots(doctor_id);

-- "Find all appointments for a given patient"
CREATE INDEX idx_appointments_patient_id
    ON appointments(patient_id);

-- "Find all appointments for a given doctor"
CREATE INDEX idx_appointments_doctor_id
    ON appointments(doctor_id);

-- "Find appointments on a specific date" (very common query)
CREATE INDEX idx_appointments_date
    ON appointments(appointment_date);

-- "Find all history entries for a given appointment"
CREATE INDEX idx_history_appointment_id
    ON appointment_history(appointment_id);


-- =============================================================
-- SAMPLE DATA
-- Inserted in the correct order:
--   doctors → slots → patients → appointments → appointment_history
-- =============================================================

-- ---------------------------------------------------------------
-- Doctors (3 doctors, 3 specialties)
-- ---------------------------------------------------------------
INSERT INTO doctors (full_name, specialty, email, phone) VALUES
    ('Dr. Sarah Johnson',   'Cardiology',      'sarah.johnson@clinic.com',   '555-1001'),
    ('Dr. Michael Chen',    'Dermatology',     'michael.chen@clinic.com',    '555-1002'),
    ('Dr. Emily Rodriguez', 'General Practice','emily.rodriguez@clinic.com', '555-1003');

-- ---------------------------------------------------------------
-- Slots — each row is one working day for one doctor
-- Recall: 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri
--
-- Dr. Sarah Johnson (id=1): Mon, Wed, Fri — 9am to 5pm, 30min slots
-- Dr. Michael Chen  (id=2): Tue, Thu      — 10am to 4pm, 30min slots
-- Dr. Emily Rodriguez(id=3): Mon–Fri      — 8am to 6pm, 30min slots
-- ---------------------------------------------------------------
INSERT INTO slots (doctor_id, day_of_week, start_time, end_time, slot_duration_minutes) VALUES
    -- Dr. Sarah Johnson
    (1, 1, '09:00', '17:00', 30),   -- Monday
    (1, 3, '09:00', '17:00', 30),   -- Wednesday
    (1, 5, '09:00', '13:00', 30),   -- Friday (half day)

    -- Dr. Michael Chen
    (2, 2, '10:00', '16:00', 30),   -- Tuesday
    (2, 4, '10:00', '16:00', 30),   -- Thursday

    -- Dr. Emily Rodriguez
    (3, 1, '08:00', '18:00', 30),   -- Monday
    (3, 2, '08:00', '18:00', 30),   -- Tuesday
    (3, 3, '08:00', '18:00', 30),   -- Wednesday
    (3, 4, '08:00', '18:00', 30),   -- Thursday
    (3, 5, '08:00', '18:00', 30);   -- Friday

-- ---------------------------------------------------------------
-- Patients (3 patients)
-- ---------------------------------------------------------------
INSERT INTO patients (full_name, email, phone, date_of_birth) VALUES
    ('Alice Thompson', 'alice@example.com', '555-0101', '1990-03-15'),
    ('Bob Martinez',   'bob@example.com',   '555-0102', '1985-07-22'),
    ('Carol White',    'carol@example.com', NULL,       '1978-11-30');

-- ---------------------------------------------------------------
-- Appointments (2 sample bookings)
--
-- We need the slot_id for each booking.
-- Slot IDs assigned above:
--   slot id 1 = Dr. Johnson, Monday
--   slot id 6 = Dr. Rodriguez, Monday
-- June 16 2026 is a Monday (day_of_week = 1)
-- ---------------------------------------------------------------
INSERT INTO appointments
    (patient_id, doctor_id, slot_id, appointment_date, appointment_time, reason, status)
VALUES
    (1, 1, 1, '2026-06-15', '10:00', 'Annual heart checkup', 'confirmed'),
    (2, 3, 6, '2026-06-16', '09:00', 'Persistent cough',     'pending');

-- ---------------------------------------------------------------
-- Appointment History
-- Log the initial status for both appointments.
-- old_status = NULL because they were just created (no previous state).
-- ---------------------------------------------------------------
INSERT INTO appointment_history (appointment_id, old_status, new_status, changed_by, notes)
VALUES
    (1, NULL, 'confirmed', 'admin',  'Appointment confirmed at booking'),
    (2, NULL, 'pending',   'system', 'Appointment created by patient');


-- =============================================================
-- VERIFICATION QUERIES
-- Run these after executing this file to verify everything worked.
-- =============================================================

-- 1. List all tables
-- \dt

-- 2. Full appointment view (joining all 3 core tables)
-- SELECT
--     a.id,
--     a.appointment_date,
--     a.appointment_time,
--     a.status,
--     a.reason,
--     p.full_name  AS patient,
--     d.full_name  AS doctor,
--     d.specialty
-- FROM appointments a
-- JOIN patients p ON p.id = a.patient_id
-- JOIN doctors  d ON d.id = a.doctor_id
-- ORDER BY a.appointment_date, a.appointment_time;

-- 3. Doctor schedule overview
-- SELECT
--     d.full_name,
--     CASE s.day_of_week
--         WHEN 0 THEN 'Sunday'    WHEN 1 THEN 'Monday'
--         WHEN 2 THEN 'Tuesday'   WHEN 3 THEN 'Wednesday'
--         WHEN 4 THEN 'Thursday'  WHEN 5 THEN 'Friday'
--         WHEN 6 THEN 'Saturday'
--     END AS day,
--     s.start_time,
--     s.end_time,
--     s.slot_duration_minutes
-- FROM slots s
-- JOIN doctors d ON d.id = s.doctor_id
-- ORDER BY d.full_name, s.day_of_week;
