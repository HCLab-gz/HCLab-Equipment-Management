// The CloudBase V2 runtime binds TCB_ENV and the selected server API key to the function.
async function registrationCredentials(env, exchange) {
  const envId = env.TCB_ENV;
  if (!envId || envId !== env.HCLAB_ENV_ID || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(envId)) {
    throw new Error('Invalid registration environment');
  }
  const apiKey = env.CLOUDBASE_APIKEY;
  if (!apiKey) throw new Error('Missing function API key');
  const region = 'ap-shanghai';
  const endpoint = `https://${envId}.${region}.tcb-api.tencentcloudapi.com`;

  // The environment's HTTPS service authenticates the key and issues short-lived credentials.
  const credential = await exchange({ envId, region, apiKey, endpoint, timeout: 8000 });
  if (
    credential.envId !== envId ||
    !credential.secretId ||
    !credential.secretKey ||
    !credential.token ||
    !Number.isFinite(credential.accessTokenExpired) ||
    credential.accessTokenExpired <= Date.now() + 30000
  ) {
    throw new Error('Invalid temporary registration credential');
  }
  return {
    envId,
    region,
    secretId: credential.secretId,
    secretKey: credential.secretKey,
    token: credential.token,
  };
}
module.exports = { registrationCredentials };
