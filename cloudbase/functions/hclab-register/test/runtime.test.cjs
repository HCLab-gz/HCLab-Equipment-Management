const { test } = require('node:test');
const assert = require('node:assert/strict');
const { registrationCredentials } = require('../runtime.cjs');

const envId = 'hclab-test-env';
const env = { HCLAB_ENV_ID: envId, TCB_ENV: envId, CLOUDBASE_APIKEY: 'test-only' };
const temporary = {
  envId,
  secretId: 'test-id',
  secretKey: 'test-secret',
  token: 'test-token',
  accessTokenExpired: Date.now() + 1800000,
};

test('V2 exchanges its own environment key at its fixed regional endpoint', async () => {
  const credentials = await registrationCredentials(env, async (options) => {
    assert.deepEqual(options, {
      envId,
      region: 'ap-shanghai',
      apiKey: env.CLOUDBASE_APIKEY,
      timeout: 8000,
      endpoint: 'https://hclab-test-env.ap-shanghai.tcb-api.tencentcloudapi.com',
    });
    return temporary;
  });
  assert.deepEqual(credentials, {
    envId,
    region: 'ap-shanghai',
    secretId: 'test-id',
    secretKey: 'test-secret',
    token: 'test-token',
  });
});

test('missing API keys and mismatched function environments stop before any exchange', async () => {
  let exchanges = 0;
  for (const changes of [
    { CLOUDBASE_APIKEY: '' },
    { HCLAB_ENV_ID: 'another-project' },
    { TCB_ENV: '' },
    { HCLAB_ENV_ID: 'nested.example.org/', TCB_ENV: 'nested.example.org/' },
  ]) {
    await assert.rejects(registrationCredentials({ ...env, ...changes }, () => exchanges++));
  }
  assert.equal(exchanges, 0);
});

test('V2 refuses missing, expired or wrong-environment temporary credentials', async () => {
  for (const changes of [
    { envId: 'another-project' },
    { secretId: '' },
    { secretKey: '' },
    { token: '' },
    { accessTokenExpired: Date.now() },
    { accessTokenExpired: undefined },
  ]) {
    await assert.rejects(registrationCredentials(env, async () => ({ ...temporary, ...changes })));
  }
});
