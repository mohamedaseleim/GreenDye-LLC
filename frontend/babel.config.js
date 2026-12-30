// Used only by Jest (babel-jest). Vite builds the app with esbuild and
// does not read this file.
module.exports = {
  presets: [
    ['@babel/preset-env', { targets: { node: 'current' } }],
    ['@babel/preset-react', { runtime: 'automatic' }],
  ],
};
