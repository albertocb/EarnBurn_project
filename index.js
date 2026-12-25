// Tasks have to be defined before the router starts: Android can run the app
// only to answer a notification, without opening any screen.
import './src/services/sessionCheckTask';
import 'expo-router/entry';
