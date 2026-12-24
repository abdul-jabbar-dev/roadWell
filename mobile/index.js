// Three apps from one project: the driver app, the rider app (EXPO_PUBLIC_APP=rider) and the admin app (EXPO_PUBLIC_APP=admin).
// The name is written out here, so that only the code of one of them ends up in the bundle.
if (process.env.EXPO_PUBLIC_APP === 'rider') require('./src/rider/start.js');
else if (process.env.EXPO_PUBLIC_APP === 'admin') require('./src/admin/start.js');
else require('./src/driver/start.js');
