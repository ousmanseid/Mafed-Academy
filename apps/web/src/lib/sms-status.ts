export type SmsState = 'NOT_SET_UP' | 'OFF' | 'ON';

export const smsStateLabel = (state?: SmsState) => (state === 'ON' ? 'On' : state === 'OFF' ? 'Switched off' : 'Not set up');

export const smsStateDetail = (state?: SmsState) =>
  state === 'ON' ? 'Sending to families.' : state === 'OFF' ? 'Set up. Nothing is sent until it is switched on.' : 'Nothing can be sent yet.';
