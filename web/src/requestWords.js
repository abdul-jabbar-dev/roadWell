// The words of trip requests (TripRequest.jsx for the rider, Requests.jsx for the office).
export const fmtDay = (ms) => new Date(ms).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const STATE = { waiting: ['warn', 'Waiting'], yes: ['ok', 'Yes'], no: ['bad', 'No'], cancelled: ['', 'Taken back'] };
export const W = {
  title: 'Request a trip', places: 'Where to', when: 'From when', vehicle: 'Kind of vehicle', route: 'Route', noRoute: 'The office chooses', note: 'Note', send: 'Send request', sending: 'Sending…', cancel: 'Take back',
  office: 'Trip requests', yes: 'Yes', no: 'No', make: 'Make the trip', bus: 'Vehicle', driver: 'Driver', choose: 'Choose', direction: 'Direction', incoming: 'To the base', outgoing: 'From the base',
  reason: 'Why not', refuse: 'Say no', history: (r) => `${r.rider}: asked ${r.asked}, granted ${r.granted}`,
};
