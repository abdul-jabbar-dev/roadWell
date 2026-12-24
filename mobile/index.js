// Two apps from one project: the driver app, and the rider app when it is built with EXPO_PUBLIC_APP=rider.
// The name is written out here, so that only the code of one of them ends up in the bundle.
if (process.env.EXPO_PUBLIC_APP === 'rider') require('./src/rider/start.js');
else require('./src/driver/start.js');
