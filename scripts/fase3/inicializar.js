load(process.env.RIEGAR_PROJECT_ROOT + '/scripts/fase3/common.js');
// El servidor nace con autorizacion y keyFile. Solo el primer usuario utiliza
// la excepcion localhost; esta se cierra automaticamente al crear ese usuario.
const initial = connect('mongodb://localhost:27117/admin?directConnection=true&serverSelectionTimeoutMS=5000');
let authenticated = false;
try {
  authenticated = initial.auth(secrets.admin.user, secrets.admin.password).ok === 1;
} catch (_) { /* Primer arranque: todavia no hay usuarios. */ }
if (!authenticated) {
  const initiated = initial.runCommand({ replSetInitiate: {
    _id: 'riegarRS',
    members: [
      { _id: 0, host: 'localhost:27117', priority: 1 },
      { _id: 1, host: 'localhost:27118', priority: 1 },
      { _id: 2, host: 'localhost:27119', arbiterOnly: true },
    ],
  } });
  check(initiated.ok === 1 || initiated.code === 23, 'No se pudo iniciar el conjunto');
  const deadline = Date.now() + 90000;
  while (!initial.hello().isWritablePrimary && Date.now() < deadline) sleep(500);
  check(initial.hello().isWritablePrimary, 'No se eligio el primario inicial esperado');
  initial.createUser({ user: secrets.admin.user, pwd: secrets.admin.password,
    roles: [{ role: 'root', db: 'admin' }] }, { w: 'majority', wtimeout: 15000 });
  emit('administrador_creado', { user: secrets.admin.user, role: 'root', authSource: 'admin' });
}
const state = waitHealthy();
const database = connection('admin');
if (!database.getUser(secrets.app.user)) {
  database.createUser({ user: secrets.app.user, pwd: secrets.app.password,
    roles: [{ role: 'readWrite', db: 'riegar_db' }] }, { w: 'majority', wtimeout: 15000 });
}
// Semillas del repositorio; no se copia ni se modifica la instancia de 27017.
// La importacion solo inserta faltantes, para no sobreescribir pruebas anteriores.
for (const [collection, id] of [['fincas', 'finca_id'], ['usuarios', 'usuario_id']]) {
  const docs = JSON.parse(fs.readFileSync(path.join(root, 'scripts', collection + '.json'), 'utf8'));
  database[collection].createIndex({ [id]: 1 }, { unique: true });
  for (const doc of docs.filter(d => !d.registro_prueba)) {
    database[collection].updateOne({ [id]: doc[id] }, { $setOnInsert: doc },
      { upsert: true, writeConcern: { w: 'majority', wtimeout: 15000 } });
  }
}
for (const name of ['riegos', 'resiliencia', 'control_laboratorio']) {
  if (!database.getCollectionNames().includes(name)) database.createCollection(name);
}
save('inicializacion.json', { ...state, fincas: database.fincas.countDocuments({}),
  usuarios: database.usuarios.countDocuments({}),
  roles: [{ user: secrets.admin.user, db: 'admin', role: 'root' },
    { user: secrets.app.user, db: 'riegar_db', role: 'readWrite' }] });
emit('laboratorio_inicializado', { fincas: database.fincas.countDocuments({}), usuarios: database.usuarios.countDocuments({}) });
