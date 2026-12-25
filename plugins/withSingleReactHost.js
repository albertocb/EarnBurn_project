const { withMainApplication } = require('expo/config-plugins');

/**
 * Makes Android start the app's JavaScript only once.
 *
 * A notification button pressed with the app closed starts it from two threads
 * at the same moment: one opens the screens and the other runs the task that
 * reads the answer (src/services/sessionCheckTask.ts). Expo's template asks
 * for the React host with a getter, which creates it without a lock. Both
 * threads could create one, and then the two copies of the app met in the
 * database ("database is locked"), or creating them failed and the answer was
 * lost. Kotlin's `lazy` creates it once, and the second thread waits for it.
 */

const GETTER = /override val reactHost: ReactHost\s+get\(\) = (ReactNativeHostWrapper\.createReactHost\(applicationContext, reactNativeHost\))/;
const LAZY = 'override val reactHost: ReactHost by lazy {';

function createReactHostOnce(mainApplication) {
    if (mainApplication.includes(LAZY)) return mainApplication;
    if (!GETTER.test(mainApplication)) {
        throw new Error('withSingleReactHost: reactHost in MainApplication.kt no longer looks as expected.');
    }
    return mainApplication.replace(GETTER, `${LAZY}\n    // See plugins/withSingleReactHost.js\n    $1\n  }`);
}

const withSingleReactHost = (config) =>
    withMainApplication(config, (mainApplication) => {
        mainApplication.modResults.contents = createReactHostOnce(mainApplication.modResults.contents);
        return mainApplication;
    });

module.exports = withSingleReactHost;
module.exports.createReactHostOnce = createReactHostOnce;
