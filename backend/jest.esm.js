// sanitize-html 2.18+ depends on htmlparser2 and its helpers, which are now
// published as ES modules only. Node loads them with require(), but Jest's
// module runtime does not, so the tests convert just those packages to
// CommonJS. Our own files keep the default transform.
const ESM_PACKAGES = ['htmlparser2', 'domutils', 'domhandler', 'domelementtype', 'dom-serializer', 'entities'];
const names = ESM_PACKAGES.join('|');

module.exports = {
  transform: {
    [`[\\\\/]node_modules[\\\\/](?:.+[\\\\/])?(?:${names})[\\\\/].+\\.js$`]: ['babel-jest', {
      babelrc: false,
      configFile: false,
      sourceType: 'module',
      plugins: ['@babel/plugin-transform-export-namespace-from', '@babel/plugin-transform-modules-commonjs']
    }],
    '^.+\\.[cm]?js$': 'babel-jest'
  },
  transformIgnorePatterns: [`[\\\\/]node_modules[\\\\/](?!(?:.+[\\\\/])?(?:${names})[\\\\/])`]
};
