/*
 * Polyfills for kernels as old as Chrome 86. Must be installed before
 * hydrateRoot(): react-router already calls `.at()` etc. on its first pass.
 */
import { startTransition } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { HydratedRouter } from 'react-router/dom';
import { persistenceReady } from '~/lib/persistence/db';
import { installLegacyApiPolyfills } from '~/polyfills/legacy-api';
import '~/utils/clearLocks';

installLegacyApiPolyfills();

/*
 * IndexedDB opens asynchronously and `db` (lib/persistence/db.ts) is a live
 * binding - a module-level `await` for it would need Chrome 89. Waiting here
 * keeps every consumer of `db` synchronous: by the time components render, the
 * database is open (or `undefined` when persistence is disabled/unavailable).
 * The promise never rejects, so hydration always happens.
 */
persistenceReady.then(() => {
  startTransition(() => {
    hydrateRoot(document, <HydratedRouter />);
  });
});
