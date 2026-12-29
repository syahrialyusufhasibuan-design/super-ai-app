import nextVitals from 'eslint-config-next/core-web-vitals';

const config = [
  {
    ignores: ['nexus-100-source/**', '.next/**', 'test-results/**', 'playwright-report/**'],
  },
  ...nextVitals,
  {
    rules: {
      '@next/next/no-img-element': 'off',
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/immutability': 'off',
      'react-hooks/refs': 'off',
      'react-hooks/purity': 'off',
    },
  },
];

export default config;
