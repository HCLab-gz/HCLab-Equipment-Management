const CloudBase = require('@cloudbase/manager-node');
const { exchangeApiKeyForCredential } = require('@cloudbase/toolbox');
const { registrationCredentials } = require('./runtime.cjs');
const { createRegistrationHandler, sqlLiteral, parseSqlJson } = require('./register.cjs');

exports.main = async event => {
  let app;
  const handler = createRegistrationHandler({
    reportError: error => console.error(JSON.stringify({ event: 'registration_failed', code: error.code || 'BACKEND_ERROR', requestId: error.requestId || null })),
    claim: async data => {
      app = new CloudBase(await registrationCredentials(process.env, exchangeApiKeyForCredential));
      return parseSqlJson(await app.database.executePGSql({
        Sql: `select private.claim_registration(${sqlLiteral(JSON.stringify(data))}::jsonb)`,
      }));
    },
    createUser: data => app.user.createUser(data),
    finish: async token => parseSqlJson(await app.database.executePGSql({
      Sql: `select private.finish_registration(${sqlLiteral(token)}::uuid)`,
    })),
  });
  return handler(event);
};
