import { buildCcSwitchProvider } from '../src/ccswitch.js';

console.log(JSON.stringify(buildCcSwitchProvider({
  baseUrl: process.env.ATOMCODE2API_BASE_URL ?? 'http://127.0.0.1:15739',
  apiKey: process.env.API_KEY ?? 'atomcode-local'
}), null, 2));
