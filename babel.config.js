module.exports = function (api) {
    api.cache(true);
    return {
        presets: [
            ['babel-preset-expo', {
                // The React Compiler (on in app.json) is for the app's code. Jest turns it on
                // too, so tests run the app as built, but test files themselves stay as written.
                'react-compiler': { sources: (filename) => !/[\\/]__(tests|mocks)__[\\/]/.test(filename) },
            }],
        ],
        plugins: [
            ['inline-import', { extensions: ['.sql'] }]
        ]
    };
};
