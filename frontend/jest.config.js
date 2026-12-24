const path = require('path');

// Resolve shared packages wherever npm placed them (frontend/ or hoisted to the root)
const pkgDir = (name) => path.dirname(require.resolve(`${name}/package.json`, { paths: [__dirname] }));

module.exports = {
  preset: 'jest-expo',
  setupFiles: [require.resolve('react-native-gesture-handler/jestSetup')],
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  testPathIgnorePatterns: ['/node_modules/', '/build/'],
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@react-navigation/.*|react-navigation)',
  ],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    // Pin every import to a single React / React Native copy so hooks, the test
    // renderer and jest-expo's mocks all share them (see root package.json "overrides")
    '^react$': pkgDir('react'),
    '^react/(.*)$': `${pkgDir('react')}/$1`,
    '^react-native$': pkgDir('react-native'),
    '^react-native/(.*)$': `${pkgDir('react-native')}/$1`,
  },
  collectCoverageFrom: [
    'src/**/*.{ts,tsx}',
    '!src/**/*.d.ts',
    '!src/index.ts',
    '!src/**/index.tsx',
  ],
};
