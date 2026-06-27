/**
 * Public route tests — no auth required, DB pool is mocked.
 */

process.env.JWT_SECRET = 'test-secret-key-at-least-32-chars-long';
process.env.DB_HOST = 'localhost';
process.env.DB_USER = 'test';
process.env.DB_PASS = 'test';
process.env.DB_NAME = 'test';

const request = require('supertest');

jest.mock('../backend/db', () => ({ query: jest.fn() }));

const pool = require('../backend/db');
const app  = require('../backend/app');

beforeEach(() => jest.resetAllMocks());

describe('GET /api/ngos', () => {
  it('returns array of NGOs', async () => {
    pool.query.mockResolvedValueOnce([[{ id: 1, name: 'NGO Alpha' }]]);
    const res = await request(app).get('/api/ngos');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body[0].name).toBe('NGO Alpha');
  });

  it('returns 500 on DB error', async () => {
    pool.query.mockRejectedValueOnce(new Error('DB down'));
    const res = await request(app).get('/api/ngos');
    expect(res.status).toBe(500);
    expect(res.body.message).toBe('Internal server error');
    // DB error details must NOT leak
    expect(JSON.stringify(res.body)).not.toMatch(/DB down/);
  });
});

describe('GET /api/causes', () => {
  it('returns only approved causes', async () => {
    pool.query.mockResolvedValueOnce([[
      { id: 1, title: 'Clean Water', status: 'approved', collected: 500 },
    ]]);
    const res = await request(app).get('/api/causes');
    expect(res.status).toBe(200);
    expect(res.body[0].status).toBe('approved');
  });
});

describe('GET /health', () => {
  it('returns ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });
});

describe('404 handler', () => {
  it('returns 404 for unknown routes', async () => {
    const res = await request(app).get('/api/does-not-exist-xyz');
    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Not found');
  });
});
