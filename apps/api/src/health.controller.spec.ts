import { describe, expect, it } from 'vitest';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  it('reports an OK status', () => {
    expect(new HealthController().getHealth()).toEqual({ status: 'ok' });
  });
});
