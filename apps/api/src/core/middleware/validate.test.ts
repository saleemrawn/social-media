import express from 'express';
import { body, matchedData } from 'express-validator';
import request from 'supertest';
import { describe, expect, test } from 'vitest';
import { errorHandler } from './errorHandler.js';
import { validate } from './validate.js';

function buildApp() {
  const app = express();
  app.use(express.json());
  app.post(
    '/things',
    body('name').isString().trim().notEmpty().withMessage('Name is required'),
    body('age').isInt({ min: 0 }).withMessage('Age must be a non-negative integer'),
    validate,
    (req, res) => {
      res.json(matchedData(req));
    },
  );
  app.use(errorHandler);
  return app;
}

describe('validate middleware', () => {
  test('passes valid requests through and drops unknown fields', async () => {
    const res = await request(buildApp())
      .post('/things')
      .send({ name: ' Widget ', age: 3, admin: true });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ name: 'Widget', age: 3 });
  });

  test('responds 400 VALIDATION_ERROR with one detail per invalid field', async () => {
    const res = await request(buildApp()).post('/things').send({ name: '', age: -1 });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request',
        details: [
          { field: 'name', message: 'Name is required' },
          { field: 'age', message: 'Age must be a non-negative integer' },
        ],
      },
    });
  });
});
