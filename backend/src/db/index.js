// =============================================================
// src/db/index.js — Database Connection Pool
// =============================================================
//
// WHY A POOL?
// -----------
// Opening a new database connection for EVERY request is slow
// and expensive (like hiring a new employee for each customer).
//
// A "pool" keeps a set of connections OPEN and REUSES them.
// When a request comes in, it borrows a connection, uses it,
// and returns it to the pool when done.
//
// pg (node-postgres) gives us Pool out of the box.
// =============================================================

// Import Pool AND types from the 'pg' package
const { Pool, types } = require('pg');

require('dotenv').config();

// =============================================================
// TYPE PARSERS — Fix date/time serialization
// =============================================================
//
// By default, pg converts PostgreSQL types to JavaScript types:
//   DATE → JavaScript Date object → JSON → "2026-06-10T18:30:00.000Z" ❌
//   TIME → JavaScript string      → JSON → "14:00:00"                 ❌
//
// The problem:
//   DATE gets parsed as UTC midnight. In IST (UTC+5:30),
//   2026-06-10 midnight local = 2026-06-09T18:30:00Z in UTC.
//   So the JSON shows the WRONG date!
//
// The fix:
//   Tell pg to return these columns as raw strings instead of
//   converting them. We get "2026-06-10" and "14:00:00" as-is.
//
// How do we identify column types?
//   PostgreSQL assigns a numeric OID (Object Identifier) to each type.
//   pg uses these OIDs to decide how to parse each column.
//
//   OID 1082 = DATE
//   OID 1083 = TIME WITHOUT TIME ZONE
//
// You can find all OIDs in PostgreSQL with:
//   SELECT oid, typname FROM pg_type WHERE typname IN ('date','time');
// =============================================================

// Return DATE columns as plain strings ("2026-06-10") ✅
types.setTypeParser(1082, (val) => val);

// Return TIME columns as plain strings ("14:00:00")
// We'll slice to "14:00" where we display it
types.setTypeParser(1083, (val) => val);

// Create a new connection pool using our .env variables
const pool = new Pool({
  host:     process.env.DB_HOST,
  port:     process.env.DB_PORT,
  database: process.env.DB_NAME,
  user:     process.env.DB_USER,
  password: process.env.DB_PASSWORD,
});

// Test the connection when this module is first loaded.
pool.connect((err, client, release) => {
  if (err) {
    console.error('❌ Failed to connect to the database:', err.message);
  } else {
    console.log('✅ Successfully connected to PostgreSQL!');
    release();
  }
});

module.exports = pool;
