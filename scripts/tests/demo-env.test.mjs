// C.9.3.7: the demonstration never inherits real credentials or integration switches from the shell.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoEnv, ignoredSettings } from '../demo-env.mjs';

const shell = {
  PATH: '/usr/bin', HOME: '/home/x', LANG: 'en_GB.UTF-8', HTTPS_PROXY: 'http://proxy:8080', npm_config_cache: '/c',
  DATABASE_URL: 'postgres://real-db.example.invalid/tropos', ANTHROPIC_API_KEY: 'sk-real', AI_PROVIDER: 'anthropic',
  AI_EXTERNAL_APPROVED: 'yes', SMTP_HOST: 'smtp.example.invalid', MAIL_PROVIDER: 'smtp', AWS_SECRET_ACCESS_KEY: 's',
  OBJECT_STORAGE: 's3', OIDC_ISSUER: 'https://idp.example.invalid', ENERGY_CONNECTORS: 'on', CHARGING_ADAPTER: 'citrineos',
  HUAWEI_PASSWORD: 'p', TROPOS_ENV: 'development',
};

test('only operating-system, locale, proxy and npm basics are inherited', () => {
  const e = demoEnv(shell);
  for (const k of ['PATH', 'HOME', 'LANG', 'HTTPS_PROXY', 'npm_config_cache']) assert.equal(e[k], shell[k]);
  for (const k of ['DATABASE_URL', 'ANTHROPIC_API_KEY', 'AI_EXTERNAL_APPROVED', 'SMTP_HOST', 'AWS_SECRET_ACCESS_KEY', 'OIDC_ISSUER', 'HUAWEI_PASSWORD']) assert.equal(e[k], undefined, k);
});

test('integration switches are forced to synthetic values whatever the shell says', () => {
  const e = demoEnv(shell);
  assert.equal(e.AI_PROVIDER, 'mock');
  assert.equal(e.MAIL_PROVIDER, 'log');
  assert.equal(e.OBJECT_STORAGE, 'local');
  assert.equal(e.ENERGY_CONNECTORS, 'off');
  assert.equal(e.CHARGING_ADAPTER, 'sim');
  assert.equal(e.AUTH_MODE, 'dev');
});

test('ignored settings are reported by name only (never by value)', () => {
  const names = ignoredSettings(shell);
  assert.ok(names.includes('DATABASE_URL') && names.includes('ANTHROPIC_API_KEY') && names.includes('SMTP_HOST'));
  assert.ok(!names.join(',').includes('sk-real'));
});

test('the documented synthetic reporting switch may be turned on; nothing else can', () => {
  assert.equal(demoEnv({ CROSS_PRODUCT_REPORTING: 'on' }).CROSS_PRODUCT_REPORTING, 'on');
  assert.equal(demoEnv({}).CROSS_PRODUCT_REPORTING, 'off');
  assert.equal(demoEnv({ CROSS_PRODUCT_REPORTING: 'yes' }).CROSS_PRODUCT_REPORTING, 'off');
});
