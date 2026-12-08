import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, inject, vi } from 'vitest';

vi.stubEnv('VITE_API_URL', inject('apiURL'));

// runs a clean after each test case (e.g. clearing jsdom)
afterEach(() => {
  cleanup();
})
