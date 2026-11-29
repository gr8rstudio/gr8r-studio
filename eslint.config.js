import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/', '.opencode/**'] },
  js.configs.recommended,
  {
    files: ['**/*.js', '**/*.mjs'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...globals.browser } },
  },
  {
    files: ['vite.config.js', 'eslint.config.js', 'server/**/*.js', 'tests/**/*.js', 'tests/**/*.mjs'],
    languageOptions: { globals: { ...globals.node } },
  },
];
