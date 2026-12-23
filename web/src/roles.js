// What each role may do. The server decides (server/src/scope.js); this is the same matrix in words.
export const LEVEL = { company: 'Company admin', branch: 'Branch admin', dispatcher: 'Dispatcher', vendor: 'Vendor' };
export const ABOUT = {
  company: ['Everything, in every branch, with billing'],
  branch: ['Everything inside the branches you choose', 'Routes, buses, drivers and riders', 'Starts and ends trips', 'No billing, no new branches, no team'],
  dispatcher: ['Runs the day in the branches you choose', 'Starts and ends trips, loads parcels, posts notices, lets riders in', 'Cannot change routes, buses or people'],
  vendor: ['Sees only its own buses, drivers and trips', 'Chooses which of its drivers takes which of its buses', 'Writes down new drivers; the office lets them in'],
};
export const COLUMNS = ['Company admin', 'Branch admin', 'Dispatcher', 'Vendor', 'Driver', 'Rider'];
export const MATRIX = [
  ['Create or delete a branch', 'Yes', 'No', 'No', 'No', 'No', 'No'],
  ['Billing and plan', 'Yes', 'No', 'No', 'No', 'No', 'No'],
  ['Choose the team and its access', 'Yes', 'No', 'No', 'No', 'No', 'No'],
  ['Branch settings', 'Yes', 'Own branch', 'No', 'No', 'No', 'No'],
  ['Create and edit routes', 'Yes', 'Own branch', 'View', 'No', 'View', 'View'],
  ['Add and edit buses', 'Yes', 'Own branch', 'No', 'No', 'No', 'No'],
  ['Add drivers, change people', 'Yes', 'Own branch', 'No', 'Own drivers', 'No', 'No'],
  ['Let riders in', 'Yes', 'Own branch', 'Own branch', 'No', 'No', 'No'],
  ['Start and end a trip', 'Yes', 'Own branch', 'Own branch', 'No', 'Own trip', 'No'],
  ['Transport types', 'Yes', 'View', 'View', 'No', 'No', 'No'],
  ['Write down and load parcels', 'Yes', 'Own branch', 'Own branch', 'No', 'Hands over', 'No'],
  ['Change who has which seat', 'Yes', 'Own branch', 'Own branch', 'No', 'Own trip', 'Books own seat'],
  ['Post a notice', 'Yes', 'Own branch', 'Own branch', 'No', 'No', 'No'],
  ['Report a breakdown', 'Yes', 'Own branch', 'No', 'No', 'Own bus', 'No'],
  ['See trip history', 'Yes', 'Own branch', 'Own branch', 'Own trips', 'Own trips', 'No'],
  ['Follow the buses of other branches', 'Yes', 'If allowed', 'If allowed', 'No', 'No', 'No'],
  ['Make schedules', 'Yes', 'Own branch', 'Own branch', 'No', 'No', 'No'],
  ['Holidays and shifts', 'Yes', 'Own branch', 'No', 'No', 'No', 'No'],
  ['Write down fuel', 'Yes', 'Own branch', 'No', 'No', 'Own bus', 'No'],
  ['Trip costs, fuel check and papers', 'Yes', 'Own branch', 'No', 'No', 'No', 'No'],
  ['Add vendors and their prices', 'Yes', 'View', 'No', 'Own bill', 'No', 'No'],
];
