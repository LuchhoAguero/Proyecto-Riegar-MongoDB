// Verificacion externa de documentos completos, independiente de la consola UI.
// RIEGAR_FINAL_MODE=antes toma una referencia privada antes de las consultas.
// RIEGAR_FINAL_MODE=despues compara y publica solo resultados, sin datos privados.
load(process.env.RIEGAR_PROJECT_ROOT + '/scripts/fase3/common.js');
const database = connection('app');
check(database.getSiblingDB('admin').runCommand({ hello: 1 }).setName === 'riegarRS', 'Replica Set incorrecto');
const collections = ['fincas', 'usuarios', 'riegos'];
const current = {};
for (const name of collections) current[name] = EJSON.stringify(database[name].find({}).sort({ _id: 1 }).toArray(), { relaxed: false });
const reference = path.join(privateDir, 'referencia-consultas-final.json');
if (process.env.RIEGAR_FINAL_MODE === 'antes') {
  fs.writeFileSync(reference, JSON.stringify(current));
  print('Referencia privada guardada para fincas, usuarios y riegos.');
} else if (process.env.RIEGAR_FINAL_MODE === 'despues') {
  const previous = JSON.parse(fs.readFileSync(reference, 'utf8'));
  for (const name of collections) check(current[name] === previous[name], 'Cambio no esperado en ' + name);
  const run = process.env.RIEGAR_FINAL_RUN;
  check(/^[a-f0-9]{24}$/.test(run || ''), 'Falta RIEGAR_FINAL_RUN');
  const dir = path.join(root, 'evidencias', 'final', 'consultas', run);
  for (let n = 1; n <= 8; n++) {
    const result = JSON.parse(fs.readFileSync(path.join(dir, '0' + n + '.json'), 'utf8'));
    check(result.run === run && result.paso === n && result.resultado === 'PASS' && result.usuario === 'riegar_app', 'Resultado incorrecto');
  }
  const result = { run, resultado: 'PASS', origen: 'Mongosh externo: comparacion de documentos completos antes y despues',
    coleccionesIntactas: collections, consultasAprobadas: 8, temporalAusente: database.fincas.countDocuments({ finca_id: 'FINAL_PRUEBA_' + run }) === 0 };
  check(result.temporalAusente, 'Quedo la finca temporal');
  fs.writeFileSync(path.join(dir, 'verificacion-externa.json'), JSON.stringify(result, null, 2) + '\n');
  printjson(result);
} else throw new Error('Usar RIEGAR_FINAL_MODE=antes o despues');
