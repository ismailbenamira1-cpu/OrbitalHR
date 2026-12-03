import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// Public browser credentials only; never embed privileged secrets.
export default defineConfig(() => {
 const staging = process.env.CF_PAGES === '1' && process.env.CF_PAGES_BRANCH === 'gate5/transactional-checkout-integration';
 return {plugins:[react()], ...(staging ? {define:{
 'import.meta.env.VITE_SUPABASE_URL':JSON.stringify('https://clijflnmtyqjexocbjqq.supabase.co'),
 'import.meta.env.VITE_SUPABASE_ANON_KEY':JSON.stringify("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNsaWpmbG5tdHlxamV4b2NianFxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ3NzQ0NTQsImV4cCI6MjExMDM1MDQ1NH0.SkLfChEZmsYbe_uYFRl_uyBDciCWj2_r8TbRRNBOKy4"),
 'import.meta.env.VITE_BILLING_PREVIEW_ENABLED':JSON.stringify('true'),
 'import.meta.env.VITE_BILLING_LIVE_ENABLED':JSON.stringify('false')
 }} : {})};
});
