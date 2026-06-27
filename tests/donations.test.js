/**
 * Donation route tests — DB pool and pool.getConnection are mocked.
 */

process.env.JWT_SECRET = 'test-secret-key-at-least-32-chars-long';
process.env.DB_HOST = 'localhost';
process.env.DB_USER = 'test';
process.env.DB_PASS = 'test';
process.env.DB_NAME = 'test';

const request = require('supertest');
const jwt     = require('jsonwebtoken');

// Mock the pool with getConnection support
const mockConn = {
  beginTransaction: jest.fn().mockResolvedValue(),
  query: jest.fn(),
  commit: jest.fn().mockResolvedValue(),
  rollback: jest.fn().mockResolvedValue(),
  release: jest.fn(),
};

jest.mock('../backend/db', () => ({
  query: jest.fn(),
  getConnection: jest.fn(),
}));

const pool = require('../backend/db');
const app  = require('../backend/app');

beforeEach(() => {
  jest.resetAllMocks(); // clears once-queue AND implementations, then re-setup below
  pool.getConnection.mockResolvedValue(mockConn);
  mockConn.beginTransaction.mockResolvedValue();
  mockConn.commit.mockResolvedValue();
  mockConn.rollback.mockResolvedValue();
});

function makeToken(payload = { user_id: 1, role: 'user' }) {
  return jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '1h' });
}

describe('POST /process-donation (guest)', () => {
  it('returns 400 when amount is 0', async () => {
    const res = await request(app).post('/process-donation').send({ amount: 0, email: 'a@b.com', cause_id: 1 });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/amount/i);
  });

  it('returns 400 when email is invalid', async () => {
    const res = await request(app).post('/process-donation').send({ amount: 100, email: 'bademail', cause_id: 1 });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/email/i);
  });

  it('returns 400 when cause is not approved', async () => {
    pool.query.mockResolvedValueOnce([[{ status: 'pending' }]]);
    const res = await request(app).post('/process-donation').send({ amount: 100, email: 'a@b.com', cause_id: 1 });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/approved/i);
  });

  it('records donation and returns 201', async () => {
    // cause exists & approved
    pool.query
      .mockResolvedValueOnce([[{ status: 'approved' }]])  // cause status
      .mockResolvedValueOnce([[{ user_id: 7 }]]);          // existing user lookup

    mockConn.query
      .mockResolvedValueOnce([{ insertId: 55 }])   // INSERT Donation
      .mockResolvedValueOnce([{}]);                // INSERT Donation_Cause

    const res = await request(app).post('/process-donation').send({
      amount: 250, email: 'donor@example.com', cause_id: 1, payment_method: 'online',
    });
    expect(res.status).toBe(201);
    expect(res.body.donationId).toBe(55);
  });
});

describe('GET /api/donations/history', () => {
  it('returns 401 without token', async () => {
    const res = await request(app).get('/api/donations/history');
    expect(res.status).toBe(401);
  });

  it('returns donation history for authenticated user', async () => {
    pool.query.mockResolvedValueOnce([[
      { id: 10, date: '2025-01-01', causeTitle: 'Help Kids', amount: 500, payment_method: 'online' },
    ]]);
    const res = await request(app)
      .get('/api/donations/history')
      .set('Authorization', `Bearer ${makeToken()}`);
    expect(res.status).toBe(200);
    expect(res.body[0].id).toBe(10);
  });
});
