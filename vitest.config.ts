import { defineConfig } from 'vitest/config';

/* A test may take 5 s, and what makes Aven slower shows on Linux. GitHub's Windows machine has a disk on which one
   write waits 7 ms, and that stands still for up to a second now and then, also for a program that has nothing to do
   with Aven (measured in the review of phase 05). Tests that write some hundred times need 3 to 6 s there. Stopped
   in the middle, one leaves a file open, and its folder cannot be removed. What sets a test up (`beforeAll`) writes
   as much as a test does, whole Drive copies too, so it has as long: left at its 10 s it was once stopped there. */
const windows = process.platform === 'win32';
const testTimeout = windows ? 30_000 : 5000;
const hookTimeout = windows ? 30_000 : 10_000;

export default defineConfig({
  test: { root: '.', include: ['test/*.test.ts'], environment: 'node', testTimeout, hookTimeout },
});
