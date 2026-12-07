import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Git-connected Pages builds may read their environment before syncing Wrangler bindings.
if (process.env.CF_PAGES_BRANCH === 'gate5-restricted-db-runtime') {
  process.env.VITE_BILLING_PREVIEW_ENABLED ??= 'true';
  process.env.VITE_LEGAL_ACCEPTANCE_TEST_ENABLED ??= 'true';
}

export default defineConfig({
  plugins: [react()],
});
