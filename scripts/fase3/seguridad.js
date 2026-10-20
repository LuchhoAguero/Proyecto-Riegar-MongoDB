load(process.env.RIEGAR_PROJECT_ROOT + '/scripts/fase3/common.js');
waitHealthy();
const results = [];
function denied(name, action) {
  let code;
  try { const result = action(); code = result && result.code; }
  catch (error) { code = error.code; }
  check(code === 13, name + ': se esperaba Unauthorized (13)');
  results.push({ test: name, code, passed: true });
}
// hello/ping pueden ser publicos; se prueba acceso REAL a los datos, no solo conexion.
for (const port of [27117, 27118]) {
  const anonymous = connect(`mongodb://localhost:${port}/riegar_db?directConnection=true&readPreference=secondaryPreferred&serverSelectionTimeoutMS=3000`);
  denied('lectura_anonima_' + port, () => anonymous.runCommand({ find: 'fincas', filter: {}, limit: 1 }));
  denied('escritura_anonima_' + port, () => anonymous.runCommand({ insert: 'riegos', documents: [{ _id: new ObjectId() }] }));
}
const app = connection();
check(app.fincas.countDocuments({}) === 10, 'La aplicacion debe poder leer su base');
const probe = new ObjectId().toHexString();
app.control_laboratorio.insertOne({ _id: probe, tipo: 'prueba-permisos' }, { writeConcern: { w: 'majority', wtimeout: 15000 } });
check(app.control_laboratorio.findOne({ _id: probe }) !== null, 'La aplicacion debe poder escribir su base');
app.control_laboratorio.deleteOne({ _id: probe });
results.push({ test: 'aplicacion_lectura_escritura_riegar_db', passed: true });
denied('aplicacion_lectura_admin', () => app.getSiblingDB('admin').runCommand({ find: 'system.users', filter: {} }));
denied('aplicacion_escritura_otra_base', () => app.getSiblingDB('otra_base').runCommand({ insert: 'prueba', documents: [{ _id: probe }] }));
// usersInfo demuestra que no posee administracion de usuarios; no se intenta crear cuentas reales.
denied('aplicacion_administracion_usuarios', () => app.runCommand({ usersInfo: 1 }));
const admin = connection('admin');
const roles = admin.getUser(secrets.app.user).roles;
check(roles.length === 1 && roles[0].role === 'readWrite' && roles[0].db === 'riegar_db', 'Rol excesivo');
results.push({ test: 'rol_exclusivo_readWrite_riegar_db', roles, passed: true });
let wrongPasswordRejected = false;
try {
  connect(uri().replace(encodeURIComponent(secrets.app.password), encodeURIComponent(secrets.app.password + '-incorrecta'))).fincas.countDocuments({});
} catch (error) { wrongPasswordRejected = error.code === 18; }
check(wrongPasswordRejected, 'Debe rechazarse una contrasena incorrecta');
results.push({ test: 'contrasena_incorrecta_rechazada', code: 18, passed: true });
const effectiveConfig = [];
for (const port of [27117, 27118]) {
  const node = connection('admin', port);
  const options = node.getSiblingDB('admin').runCommand({ getCmdLineOpts: 1 }).parsed;
  check(options.security.authorization === 'enabled' && options.security.keyFile &&
    options.net.bindIp === '127.0.0.1' && options.net.port === port &&
    options.replication.replSetName === 'riegarRS', 'Configuracion efectiva insegura');
  effectiveConfig.push({ port, bindIp: options.net.bindIp, authorization: options.security.authorization,
    keyFileConfigured: true, replicaSet: options.replication.replSetName });
  results.push({ test: 'configuracion_efectiva_' + port, passed: true });
}
save('configuracion-efectiva.json', { nodes: effectiveConfig,
  mongodb: admin.getSiblingDB('admin').runCommand({ buildInfo: 1 }).version,
  mongosh: version(), shellNode: process.version });
save('seguridad.json', { time: new Date().toISOString(), results });
for (const result of results) emit('seguridad_verificada', result);
