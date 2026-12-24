#!/usr/bin/env node
// Build, install and open one app on one phone.
//
//   npm run android -- -dr                 driver app, the only connected phone
//   npm run android -- -rd                 rider app, the only connected phone
//   npm run android -- -dr -s bb95af4d     driver app on device bb95af4d
//   npm run android -- -rd -s bb95af4d     rider app on device bb95af4d
//   npm run android -- -ad                 admin app, the only connected phone
//
// -s <id> is the adb device id (see `adb devices`). Use -d for the same thing.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const androidDir = join(here, '..', 'android');

const APPS = {
  dr: { name: 'driver', pkg: 'app.routewell.driver' },
  rd: { name: 'rider', pkg: 'app.routewell.rider' },
  ad: { name: 'admin', pkg: 'app.routewell.admin' },
};

function fail(msg) {
  console.error(`\n✖ ${msg}\n`);
  console.error('Usage: npm run android -- -<dr|rd|ad> [-s <adb device id>]');
  process.exit(1);
}

function connectedDevices() {
  const out = execFileSync('adb', ['devices'], { encoding: 'utf8' });
  return out
    .split('\n')
    .slice(1)
    .map((line) => line.trim().split(/\s+/))
    .filter(([id, state]) => id && state === 'device')
    .map(([id]) => id);
}

const args = process.argv.slice(2);
let appKey = null;
let device = null;
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '-dr' || a === '-rd' || a === '-ad') appKey = a.slice(1);
  else if (a === '-s' || a === '-d') device = args[++i];
  else fail(`Unknown option: ${a}`);
}
if (!appKey) fail('Pick an app: -dr (driver), -rd (rider) or -ad (admin).');
const app = APPS[appKey];

const devices = connectedDevices();
if (!device) {
  if (devices.length === 0) fail('No phone connected. Plug one in with USB debugging on.');
  if (devices.length > 1) fail(`More than one phone connected (${devices.join(', ')}). Add -s <device id>.`);
  device = devices[0];
} else if (!devices.includes(device)) {
  fail(`Device ${device} is not connected. Connected: ${devices.join(', ') || 'none'}.`);
}

// The android folder is generated and belongs to one of the three apps. For another one it is made anew.
const env = { ...process.env, EXPO_PUBLIC_APP: app.name }, gradleFile = join(androidDir, 'app', 'build.gradle');
if (!existsSync(gradleFile) || !readFileSync(gradleFile, 'utf8').includes(`'${app.pkg}'`)) {
  const made = spawnSync('npx', ['expo', 'prebuild', '--platform', 'android', '--clean'], { cwd: join(here, '..'), stdio: 'inherit', env });
  if (made.status !== 0) process.exit(made.status ?? 1);
}

console.log(`\n▶ Building and installing ${app.name} app on ${device}\n`);
const gradle = spawnSync(
  join(androidDir, 'gradlew'),
  ['installDebug'],
  {
    cwd: androidDir,
    stdio: 'inherit',
    env: {
      ...env,
      ANDROID_HOME: process.env.ANDROID_HOME || join(homedir(), 'Android', 'Sdk'),
      ANDROID_SERIAL: device,
    },
  },
);
if (gradle.status !== 0) process.exit(gradle.status ?? 1);

console.log(`\n▶ Opening ${app.name} app (${app.pkg}) on ${device}\n`);
const launch = spawnSync(
  'adb',
  ['-s', device, 'shell', 'monkey', '-p', app.pkg, '-c', 'android.intent.category.LAUNCHER', '1'],
  { stdio: 'inherit' },
);
process.exit(launch.status ?? 0);
