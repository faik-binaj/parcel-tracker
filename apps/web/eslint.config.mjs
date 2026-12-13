import nx from '@nx/eslint-plugin';
import baseConfig from '../../eslint.config.mjs';

const eslintConfig = [
  ...nx.configs['flat/angular'],
  ...nx.configs['flat/angular-template'],
  ...baseConfig,
  {
    files: ['**/*.ts'],
    rules: {
      '@angular-eslint/directive-selector': [
        'error',
        {
          type: 'attribute',
          prefix: 'app',
          style: 'camelCase',
        },
      ],
      '@angular-eslint/component-selector': [
        'error',
        {
          type: 'element',
          prefix: ['app', 'ui'],
          style: 'kebab-case',
        },
      ],
    },
  },
  {
    // Also covers the inline templates in .ts files, which the Angular processor lints as HTML.
    files: ['**/*.html'],
    rules: {
      // <ui-spinner /> not <ui-spinner></ui-spinner>: an empty component has nothing to close around.
      '@angular-eslint/template/prefer-self-closing-tags': 'error',
    },
  },
];

export default eslintConfig;
