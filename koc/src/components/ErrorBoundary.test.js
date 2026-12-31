import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import ErrorBoundary from './ErrorBoundary';

function Boom() { throw new Error('boom'); }

test('renders fallback when a child throws', () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
  act(() => { root.render(<ErrorBoundary><Boom /></ErrorBoundary>); });
  expect(container.querySelector('[data-testid="error-boundary"]')).not.toBeNull();
  expect(container.textContent).toMatch(/Something went wrong/i);
  spy.mockRestore();
  act(() => { root.unmount(); });
  container.remove();
});

test('renders children when there is no error', () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => { root.render(<ErrorBoundary><p>hello world</p></ErrorBoundary>); });
  expect(container.textContent).toMatch(/hello world/);
  expect(container.querySelector('[data-testid="error-boundary"]')).toBeNull();
  act(() => { root.unmount(); });
  container.remove();
});
