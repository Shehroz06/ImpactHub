/**
 * Auth route tests — DB pool is mocked, no real database required.
 * Run: npm test
 */

// Set required env vars before importing app
process.env.JWT_SECRET = 'test-secret-key-at-least-32-chars-long';
process.env.DB_HOST = 'localhost';
process.env.DB_USER = 'test';
process.env.DB_PASS = 'test';
process.env.DB_NAME = 'test';

const request = require('supertest');

// Mock the DB pool before importing app
jest.mock('../backend/db', () => ({
  query: jest.fn(),
}));

const pool = require('../backend/db');
const app  = require('../backend/app');

beforeEach(() => jest.resetAllMocks());

// ---- /api/auth/signup ----
describe('POST /api/auth/signup', () => {
  it('returns 400 when name is missing', async () => {
    const res = await request(app).post('/api/auth/signup').send({ email: 'a@b.com', password: '12345678' });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/name/i);
  });

  it('returns 400 when email is invalid', async () => {
    const res = await request(app).post('/api/auth/signup').send({ name: 'Test', email: 'notanemail', password: '12345678' });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/email/i);
  });

  it('returns 400 when password is too short', async () => {
    const res = await request(app).post('/api/auth/signup').send({ name: 'Test', email: 'a@b.com', password: '1234' });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/password/i);
  });

  it('returns 409 when email already registered', async () => {
    pool.query.mockResolvedValueOnce([[{ user_id: 1 }]]);
    const res = await request(app).post('/api/auth/signup').send({ name: 'Test', email: 'a@b.com', password: '12345678' });
    expect(res.status).toBe(409);
  });

  it('creates user and returns 201', async () => {
    pool.query
      .mockResolvedValueOnce([[]])                       // email exists check -> empty
      .mockResolvedValueOnce([{ insertId: 42 }]);        // INSERT

    const res = await request(app).post('/api/auth/signup').send({ name: 'Test User', email: 'new@example.com', password: 'securepass' });
    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('user_id', 42);
  });

  it('does not allow self-registration as admin', async () => {
    pool.query
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([{ insertId: 99 }]);

    const res = await request(app).post('/api/auth/signup').send({
      name: 'Hacker', email: 'h@x.com', password: 'password123', role: 'admin',
    });
    expect(res.status).toBe(201);
    // role should have been downgraded; we can't inspect what was inserted directly,
    // but the second query call args reveal the role used
    const insertCall = pool.query.mock.calls[1];
    expect(insertCall[1][3]).toBe('user'); // role arg = 'user' (not 'admin')
  });
});

// ---- /api/auth/login ----
describe('POST /api/auth/login', () => {
  it('returns 401 when user not found', async () => {
    pool.query.mockResolvedValueOnce([[]]);
    const res = await request(app).post('/api/auth/login').send({ email: 'x@y.com', password: 'pass' });
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Invalid credentials');
  });

  it('returns 401 when password is wrong', async () => {
    // bcrypt hash of 'correct' won't match 'wrong'
    const bcrypt = require('bcrypt');
    const hash = await bcrypt.hash('correct', 10);
    pool.query.mockResolvedValueOnce([[{ user_id: 1, name: 'Test', password: hash, role: 'user', email_verified: 1 }]]);

    const res = await request(app).post('/api/auth/login').send({ email: 'x@y.com', password: 'wrong' });
    expect(res.status).toBe(401);
  });

  it('returns 403 when email is not verified', async () => {
    const bcrypt = require('bcrypt');
    const hash = await bcrypt.hash('mypassword', 10);
    pool.query.mockResolvedValueOnce([[{ user_id: 7, name: 'Bob', password: hash, role: 'user', email_verified: 0 }]]);

    const res = await request(app).post('/api/auth/login').send({ email: 'bob@example.com', password: 'mypassword' });
    expect(res.status).toBe(403);
    expect(res.body.unverified).toBe(true);
  });

  it('returns 200 with token on valid credentials', async () => {
    const bcrypt = require('bcrypt');
    const hash = await bcrypt.hash('mypassword', 10);
    pool.query.mockResolvedValueOnce([[{ user_id: 5, name: 'Alice', password: hash, role: 'user', email_verified: 1 }]]);

    const res = await request(app).post('/api/auth/login').send({ email: 'alice@example.com', password: 'mypassword' });
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('token');
    expect(res.body.role).toBe('user');
    expect(res.body.name).toBe('Alice');
  });
});
