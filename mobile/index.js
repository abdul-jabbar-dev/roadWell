import { registerRootComponent } from 'expo';
import { isRider } from './src/which.js';

// The driver app must define its background task before anything else. The rider app has none.
if (!isRider) require('./src/tracking.js');
const App = require('./src/App.jsx').default;

registerRootComponent(App);
