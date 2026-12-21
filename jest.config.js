module.exports = {
    preset: 'react-native',
    transform: {
        // The app is built with the React Compiler (app.json), so tests compile the same way.
        '^.+\\.[jt]sx?$': ['babel-jest', { configFile: './babel.config.js', caller: { supportsReactCompiler: true } }],
    },
    transformIgnorePatterns: [
        'node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|native-base|react-native-svg|shared-health-contract)',
    ],
    moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json'],
    testPathIgnorePatterns: ['/node_modules/', '/tests/'],
    setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
    // Screen tests render whole screens. With a cold transform cache and every suite running at
    // once (the first run of a release), one can take longer than Jest's 5 s default.
    testTimeout: 30_000,
    moduleNameMapper: {
        '\\.(png|jpg|jpeg|gif|webp|svg)$': '<rootDir>/__mocks__/fileMock.js',
    },
};
