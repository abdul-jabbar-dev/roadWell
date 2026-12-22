// Makes a self-signed HTTPS certificate for this computer's network address, then prints the phone URL.
// Phones only share GPS with pages served over HTTPS.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';

const ips = Object.entries(os.networkInterfaces())
  .filter(([name]) => !/^(docker|br-|veth|virbr|tun|tailscale)/.test(name))
  .flatMap(([, list]) => list)
  .filter((n) => n.family === 'IPv4' && !n.internal)
  .map((n) => n.address);

const san = ['DNS:localhost', 'IP:127.0.0.1', ...ips.map((ip) => `IP:${ip}`)].join(',');
fs.mkdirSync('.cert', { recursive: true });
if (!fs.existsSync('.cert/san') || fs.readFileSync('.cert/san', 'utf8') !== san) {
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '365',
    '-keyout', '.cert/key.pem', '-out', '.cert/cert.pem', '-subj', '/CN=routewell.local',
    '-addext', `subjectAltName=${san}`], { stdio: 'ignore' });
  fs.writeFileSync('.cert/san', san);
}
console.log('\nOn your phone (same Wi-Fi), open:');
ips.forEach((ip) => console.log(`  https://${ip}:5174`));
