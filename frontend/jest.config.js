module.exports = {
  preset: 'jest-expo',
  setupFiles: [require.resolve('react-native-gesture-handler/jestSetup')],
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  // Whole-screen tests (file browser, arrange) take ~3s each under React 19; parallel runs need headroom
  testTimeout: 15000,
  testPathIgnorePatterns: ['/node_modules/', '/build/'],
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@react-navigation/.*|react-navigation)',
  ],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  collectCoverageFrom: [
    'src/**/*.{ts,tsx}',
    '!src/**/*.d.ts',
    '!src/index.ts',
    '!src/**/index.tsx',
  ],
};
