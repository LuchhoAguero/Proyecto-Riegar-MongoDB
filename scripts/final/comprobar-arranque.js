// Aceptacion externa para una copia recien preparada, antes de transacciones.
// Reutiliza las consultas de Compass; esta ejecucion no produce capturas UI.
load(process.env.RIEGAR_PROJECT_ROOT + '/scripts/fase3/common.js');
waitHealthy();
globalThis.db = connection('app');
const initialCounts = { fincas: db.fincas.countDocuments({}), usuarios: db.usuarios.countDocuments({}), riegos: db.riegos.countDocuments({}) };
check(Object.values(initialCounts).every(n => n === 10), 'Usar una copia limpia con diez documentos por coleccion de negocio');
check(db.riegos.countDocuments({ fecha: { $type: 'date' }, origen: 'semilla-historica' }) === 10, 'Fechas o semillas incorrectas');
check(db.riegos.countDocuments({ finca_id: { $nin: db.fincas.distinct('finca_id') } }) === 0, 'Riego sin finca');
check(db.usuarios.countDocuments({ fincas_asignadas: { $elemMatch: { $nin: db.fincas.distinct('finca_id') } } }) === 0, 'Usuario con referencia inexistente');
const before = {};
for (const name of ['fincas', 'usuarios', 'riegos']) before[name] = EJSON.stringify(db[name].find({}).sort({ _id: 1 }).toArray(), { relaxed: false });
globalThis.RIEGAR_ROOT = root;
load(root + '/scripts/final/consultas-compass.js');
for (let n = 1; n <= 8; n++) FINAL.consulta(n);
for (const name of ['fincas', 'usuarios', 'riegos']) {
  check(EJSON.stringify(db[name].find({}).sort({ _id: 1 }).toArray(), { relaxed: false }) === before[name], 'Cambios residuales en ' + name);
}
const result = { resultado: 'PASS', origen: 'Mongosh externo sobre copia limpia, sin capturas de Compass',
  runConsultas: FINAL.run, documentosIniciales: initialCounts, semillasConFechaBson: 10,
  referenciasValidas: true, consultasAprobadas: 8, documentosOriginalesIntactos: true };
fs.mkdirSync(path.join(root, 'evidencias', 'final', 'arranque-limpio'), { recursive: true });
fs.writeFileSync(path.join(root, 'evidencias', 'final', 'arranque-limpio', 'aceptacion.json'), JSON.stringify(result, null, 2) + '\n');
printjson(result);
