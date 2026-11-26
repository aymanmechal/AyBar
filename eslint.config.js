// Garde-fou de l'architecture : variables inconnues, imports oubliés, code mort.
// `npm run lint` doit rester à zéro erreur.
const globals = require('globals');

module.exports = [
  { ignores: ['dist/**', 'node_modules/**', '.snap/**'] },
  {
    files: ['src/main/**/*.js', 'scripts/**/*.js', 'eslint.config.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'commonjs', globals: { ...globals.node } },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none' }],
      'no-empty': 'off',
    },
  },
  {
    files: ['src/renderer/**/*.js'],
    languageOptions: {
      ecmaVersion: 2023, sourceType: 'script',
      globals: { ...globals.browser, AY: 'writable', Icons: 'writable' },
    },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none', vars: 'local' }],
      'no-empty': 'off',
    },
  },
];
