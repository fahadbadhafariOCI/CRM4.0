'use strict';

const { pool } = require('./db');

// ── Source data imported from "Abu Dhabi LandScape.xlsx" ──
// Columns: Account, Product, Priority, Use Case, External Contact(s).
// `ext` is the raw External Contact string; it's parsed into stakeholders
// below (splitting on "/" and " - ", with roles read from parentheses).
const ACCOUNTS = [
  { name: 'Abu Dhabi Executive Council', product: 'K2 Think', priority: 'High', useCase: 'Policy decision support; Arabic public communications', ext: 'Saeed Belhoul' },
  { name: 'Department of Government Enablement', product: 'K2 Think', priority: 'High', useCase: 'Shared gov services; process automation', ext: '' },
  { name: 'Abu Dhabi Digital Authority (TAMM)', product: 'Jais', priority: 'High', useCase: 'Sovereign AI platform owner; TAMM services', ext: '' },
  { name: 'Abu Dhabi Human Resources Authority', product: 'Jais', priority: 'Medium', useCase: 'Arabic HR self-service; policy Q&A', ext: '' },
  { name: 'Statistics Centre', product: 'K2 Think', priority: 'High', useCase: 'Statistical analysis; data interpretation', ext: 'Mariam Al Suwaidi' },
  { name: 'Abu Dhabi Competitiveness Office', product: 'K2 Think', priority: 'Medium', useCase: 'Economic benchmarking & analysis', ext: 'Easam Al Ali' },
  { name: 'General Secretariat of the Executive Council', product: 'Jais', priority: 'Medium', useCase: 'Arabic minutes, drafting, correspondence', ext: '' },
  { name: 'Department of Health', product: 'K2 Think', priority: 'High', useCase: 'Clinical decision support; Arabic patient engagement', ext: '' },
  { name: 'SEHA', product: 'K2 Think', priority: 'High', useCase: 'Hospital ops; patient services', ext: '' },
  { name: 'Department of Municipalities and Transport', product: 'K2 Think', priority: 'High', useCase: 'Urban planning; citizen permits', ext: '' },
  { name: 'Abu Dhabi Projects & Infrastructure Centre', product: 'K2 Think', priority: 'Medium', useCase: 'Project planning & cost reasoning', ext: '' },
  { name: 'Abu Dhabi Airports', product: 'K2 Think', priority: 'High', useCase: 'Ops optimization; passenger experience', ext: 'Eng . Abdulwahed Amiri / Wesam' },
  { name: 'Abu Dhabi Ports', product: 'K2 Think', priority: 'High', useCase: 'Logistics & supply-chain optimization', ext: 'Marwan - Mohammed Al Agha' },
  { name: 'Abu Dhabi Housing Authority', product: 'K2 Think', priority: 'Medium', useCase: 'Eligibility reasoning; Arabic applications', ext: 'Yousef - Tajamul - Adeel - Sultan' },
  { name: 'Department of Energy', product: 'K2 Think', priority: 'High', useCase: 'Demand forecasting; grid optimization', ext: 'Qutaiba Al Hammadi' },
  { name: 'TAQA', product: 'K2 Think', priority: 'High', useCase: 'Asset & portfolio optimization', ext: 'Rashed Mudhafar' },
  { name: 'Environment Agency', product: 'K2 Think', priority: 'Medium', useCase: 'Environmental modeling & monitoring', ext: '' },
  { name: 'Department of Finance', product: 'K2 Think', priority: 'High', useCase: 'Budget modeling; audit & fraud reasoning', ext: 'Eisa Al Hammadi (Head of Apps) - Waleed Al Masri' },
  { name: 'Abu Dhabi Global Market', product: 'K2 Think', priority: 'High', useCase: 'Regulatory & legal reasoning; compliance', ext: 'Obaid - Mohammed - Safta - Khaled Al Marzooqi' },
  { name: 'Department of Culture and Tourism', product: 'Jais', priority: 'High', useCase: 'Arabic cultural content; tourism', ext: 'Hessa Al Nahdi - Manish - Shahul Hamed' },
  { name: 'Abu Dhabi National Exhibition Centre', product: 'Jais', priority: 'High', useCase: 'Multilingual visitor services', ext: 'Ahmed Al Marzooqi (IT Director)' },
  { name: 'ADQ', product: 'K2 Think', priority: 'High', useCase: 'Portfolio & investment analysis', ext: 'Eida - Sameh - Thomas' },
];

const PARTNERS = [
  { name: 'Microsoft', offering: 'Azure & Copilot' },
  { name: 'Amazon Web Services', offering: 'Cloud & Bedrock' },
  { name: 'G42', offering: 'Sovereign AI & compute' },
  { name: 'UnifyApps', offering: 'Agentic AI platform' },
  { name: 'Dataiku', offering: 'Data science platform' },
  { name: 'Oracle', offering: 'OCI cloud & apps' },
  { name: 'NVIDIA', offering: 'GPU compute' },
  { name: 'Core42', offering: 'Sovereign cloud' },
  { name: 'Presight', offering: 'Data analytics & AI' },
  { name: 'UiPath', offering: 'Data science platform' },
];

// Split a raw External Contact cell into individual stakeholders.
// Handles "A / B", "A - B - C", roles in "(...)", and a leading "Eng ." title.
function parseStakeholders(raw) {
  if (!raw) return [];
  return raw
    .split(/\s*\/\s*|\s+-\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((part) => {
      let role = '';
      const pm = part.match(/\(([^)]+)\)/);
      if (pm) { role = pm[1].trim(); part = part.replace(/\([^)]*\)/, '').trim(); }
      part = part.replace(/^Eng\s*\.?\s*/i, '').trim(); // drop "Eng ." title
      const tokens = part.split(/\s+/).filter(Boolean);
      const firstName = tokens.shift() || '';
      const lastName = tokens.join(' ');
      return { firstName, lastName, role };
    })
    .filter((p) => p.firstName);
}

// Seeds the database the first time it runs (when accounts table is empty).
// Safe to call on every boot — it no-ops if data already exists.
async function seedIfEmpty() {
  const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM accounts');
  if (rows[0].n > 0) return false;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const a of ACCOUNTS) {
      const people = parseStakeholders(a.ext);
      const contactName = people.length ? (people[0].firstName + ' ' + people[0].lastName).trim() : '';
      const acc = await client.query(
        `INSERT INTO accounts (name, sector, product, priority, use_case, why, stage, next_steps, contact_name)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
        [a.name, a.sector || '', a.product, a.priority, a.useCase, '', 'Not Started', '', contactName]
      );
      const accountId = acc.rows[0].id;
      for (const p of people) {
        await client.query(
          `INSERT INTO contacts (first_name, last_name, role, account_id) VALUES ($1,$2,$3,$4)`,
          [p.firstName, p.lastName, p.role, accountId]
        );
      }
    }
    for (const p of PARTNERS) {
      await client.query(`INSERT INTO partners (name, offering) VALUES ($1,$2)`, [p.name, p.offering]);
    }
    await client.query('COMMIT');
    console.log('Seeded database with imported Abu Dhabi landscape data.');
    return true;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

module.exports = { seedIfEmpty };
