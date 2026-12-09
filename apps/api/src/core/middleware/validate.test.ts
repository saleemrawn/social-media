import express from 'express';
import { body, matchedData } from 'express-validator';
import request from 'supertest';
import { describe, expect, test } from 'vitest';
import { errorHandler } from './errorHandler.js';
import { sharedRule, validate } from './validate.js';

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

describe('sharedRule', () => {
  const noDigits = (value: string) => (/\d/.test(value) ? 'No digits allowed' : null);

  function appWithRule() {
    const app = express();
    app.use(express.json());
    app.post('/rule', body('word').custom(sharedRule(noDigits)), validate, (_req, res) => {
      res.sendStatus(204);
    });
    app.use(errorHandler);
    return app;
  }

  test('passes values the shared check accepts', async () => {
    const res = await request(appWithRule()).post('/rule').send({ word: 'odin' });

    expect(res.status).toBe(204);
  });

  test('uses the shared check message as the field error', async () => {
    const res = await request(appWithRule()).post('/rule').send({ word: 'odin2' });

    expect(res.status).toBe(400);
    expect((res.body as { error: { details: unknown } }).error.details).toEqual([
      { field: 'word', message: 'No digits allowed' },
    ]);
  });
});
