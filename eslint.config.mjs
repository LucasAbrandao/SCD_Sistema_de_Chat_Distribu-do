import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

export default [
  { ignores: ['**/node_modules/**', '**/dist/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: [
      'services/*/src/**/*.ts',
      'packages/*/src/**/*.ts',
      'scripts/*.mjs',
      'tests/*.mjs',
      'eslint.config.mjs',
    ],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
  },
  // Express requires the fourth argument; these bindings are deliberately unused.
  {
    files: ['services/{auth,chat}/src/transport/app.ts'],
    rules: { '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }] },
  },
  // Empty inter-server event map and LoginInput extension express the public contract.
  {
    files: ['packages/contracts/src/index.ts', 'services/chat/src/transport/socket-types.ts'],
    rules: { '@typescript-eslint/no-empty-object-type': 'off' },
  },
  // Initialization order and timer capture are intentional.
  {
    files: ['services/chat/src/index.ts', 'services/chat/src/transport/identity.ts'],
    rules: { 'prefer-const': 'off' },
  },
  // Browser callbacks are evaluated by Playwright in these test files.
  {
    files: ['tests/{web-chat,web-groups-compose,web-session,r4-i2-browser-failover}.mjs'],
    languageOptions: { globals: globals.browser },
  },
];
