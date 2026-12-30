import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// Environment variables the app reads as process.env.* (kept from Create
// React App so .env files on the server keep working unchanged). Each one
// is replaced at build time; a missing one becomes undefined instead of
// failing at runtime with "process is not defined".
const APP_ENV_KEYS = [
  'REACT_APP_API_URL',
  'REACT_APP_MOODLE_URL',
  'REACT_APP_DEFAULT_LANGUAGE',
  'REACT_APP_SUPPORTED_LANGUAGES',
];

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'REACT_APP_');
  const keys = [...new Set([...APP_ENV_KEYS, ...Object.keys(env)])];
  const define = Object.fromEntries(
    keys.map((key) => [
      `process.env.${key}`,
      env[key] === undefined ? 'undefined' : JSON.stringify(env[key]),
    ])
  );

  return {
    plugins: [react({ include: /\.(js|jsx)$/ })],
    define: {
      ...define,
      'process.env.PUBLIC_URL': JSON.stringify(''),
      'process.env.NODE_ENV': JSON.stringify(
        mode === 'production' ? 'production' : 'development'
      ),
    },
    // The source keeps JSX in .js files, as Create React App allowed.
    esbuild: {
      loader: 'jsx',
      include: /src\/.*\.jsx?$/,
      exclude: [],
    },
    optimizeDeps: {
      esbuildOptions: {
        loader: { '.js': 'jsx' },
      },
    },
    build: {
      // Same folder as before, so the deploy commands do not change.
      outDir: 'build',
      emptyOutDir: true,
      sourcemap: false,
      chunkSizeWarningLimit: 800,
    },
    server: {
      port: 3000,
      proxy: {
        '/api': 'http://localhost:5000',
      },
    },
    preview: {
      port: 3000,
    },
  };
});
