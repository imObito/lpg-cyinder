import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateRemainingPercentage,
  classifyGasLevel,
  computeAnalyticsSummary,
  convertPressure,
  estimateConsumption,
} from './calculations';
import { canOpenValve, canPerformReset, sanitizeCsvCell, validateLanIpv4 } from './safety';

test('remaining percentage clamps cleanly to [0, 100] and handles zero span', () => {
  assert.equal(Math.round(calculateRemainingPercentage(24980, 15300, 29500)), 68);
  assert.equal(calculateRemainingPercentage(10000, 15300, 29500), 0);
  assert.equal(calculateRemainingPercentage(40000, 15300, 29500), 100);
  assert.equal(calculateRemainingPercentage(20000, 15300, 15300), 0);
  assert.equal(calculateRemainingPercentage(NaN, 15300, 29500), 0);
});

test('classifyGasLevel respects warning and alert thresholds', () => {
  assert.equal(classifyGasLevel(420, 1200, 1800), 'safe');
  assert.equal(classifyGasLevel(1200, 1200, 1800), 'warning');
  assert.equal(classifyGasLevel(1799, 1200, 1800), 'warning');
  assert.equal(classifyGasLevel(1800, 1200, 1800), 'danger');
  assert.equal(classifyGasLevel(2500, 1200, 1800), 'danger');
});

test('estimateConsumption never invents predictions with insufficient history', () => {
  assert.equal(estimateConsumption([], 22000, 15300).daysLeft, null);
  assert.equal(estimateConsumption([], 22000, 15300).label, 'INSUFFICIENT HISTORY');

  const shortHistory = Array.from({ length: 12 }, (_, i) => ({
    timestamp: new Date(Date.now() - (12 - i) * 60_000).toISOString(),
    weight: 25000 - i * 2,
  }));
  assert.equal(estimateConsumption(shortHistory, 24976, 15300).label, 'INSUFFICIENT HISTORY');

  const fullHistory = Array.from({ length: 24 }, (_, i) => ({
    timestamp: new Date(Date.now() - (24 - i) * 3_600_000).toISOString(),
    weight: 26000 - i * 25,
  }));
  const est = estimateConsumption(fullHistory, 25425, 15300);
  assert.ok(est.daysLeft !== null && est.daysLeft > 0);
  assert.match(est.label, /^ESTIMATED \d+ DAYS? LEFT$/);
});

test('pressure unit conversions handle hPa, kPa, and psi', () => {
  assert.equal(convertPressure(126, 'hPa'), 126);
  assert.equal(convertPressure(1013.2, 'kPa'), 101.32);
  assert.ok(Math.abs(convertPressure(1013.2, 'psi') - 14.7) < 0.1);
});

test('safety interlocks block reset and valve open during unsafe conditions', () => {
  assert.equal(canPerformReset(true, 400, 1800).allowed, false);
  assert.equal(canPerformReset(false, 1850, 1800).allowed, false);
  assert.equal(canPerformReset(false, 420, 1800).allowed, true);

  assert.equal(canOpenValve(true, false, 'CLOSED').allowed, false);
  assert.equal(canOpenValve(false, true, 'CLOSED').allowed, false);
  assert.equal(canOpenValve(false, false, 'MOVING').allowed, false);
  assert.equal(canOpenValve(false, false, 'CLOSED').allowed, true);
});

test('validateLanIpv4 blocks loopback, metadata, multicast, and invalid hosts', () => {
  assert.equal(validateLanIpv4('192.168.1.40').valid, true);
  assert.equal(validateLanIpv4('10.39.143.128').valid, true);
  assert.equal(validateLanIpv4('127.0.0.1').valid, false);
  assert.equal(validateLanIpv4('169.254.169.254').valid, false);
  assert.equal(validateLanIpv4('224.0.0.1').valid, false);
  assert.equal(validateLanIpv4('localhost').valid, false);
  assert.equal(validateLanIpv4('999.1.1.1').valid, false);
});

test('sanitizeCsvCell neutralizes spreadsheet formula prefixes', () => {
  assert.equal(sanitizeCsvCell('=CMD()'), "'=CMD()");
  assert.equal(sanitizeCsvCell('+1+1'), "'+1+1");
  assert.equal(sanitizeCsvCell('hello,world'), '"hello,world"');
  assert.equal(sanitizeCsvCell(420), '420');
});

test('computeAnalyticsSummary computes averages and peaks accurately', () => {
  const summary = computeAnalyticsSummary([
    { id: 1, timestamp: '', mode: 'demo', temp: 26, hum: 50, pressure: 126, pressureSource: 'AVG_NOMINAL', weight: 25000, gas: 400, alert: false, tripped: false, gasAlert: false, valve: 'OPEN' },
    { id: 2, timestamp: '', mode: 'demo', temp: 30, hum: 60, pressure: 126, pressureSource: 'AVG_NOMINAL', weight: 24000, gas: 800, alert: false, tripped: false, gasAlert: false, valve: 'OPEN' },
  ]);
  assert.equal(summary.avgGas, 600);
  assert.equal(summary.peakGas, 800);
  assert.equal(summary.avgWeightG, 24500);
  assert.equal(summary.avgTemp, 28);
  assert.equal(summary.avgHum, 55);
  assert.equal(summary.count, 2);
});
