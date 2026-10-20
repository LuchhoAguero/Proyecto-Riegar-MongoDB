// Utilidades para Mongosh. Ninguna URI con credenciales se imprime ni se guarda en Git.
const fs = require('fs');
const path = require('path');
const root = process.env.RIEGAR_PROJECT_ROOT;
if (!root) throw new Error('Ejecutar mediante scripts/laboratorio.ps1');
const privateDir = path.join(root, '.local', 'fase3');
const secrets = JSON.parse(fs.readFileSync(path.join(privateDir, 'credenciales.json'), 'utf8'));
// La orquestacion externa de la demostracion de Compass conserva sus registros aparte.
const compassMode = process.env.RIEGAR_EVIDENCE_MODE === 'compass';
const evidenceDir = path.join(root, 'evidencias', 'fase3', compassMode ? 'compass' : '');
fs.mkdirSync(evidenceDir, { recursive: true });
function uri(role = 'app', directPort = null) {
  const account = secrets[role];
  const hosts = directPort ? `localhost:${directPort}` : 'localhost:27117,localhost:27118';
  const topology = directPort ? 'directConnection=true' : 'replicaSet=riegarRS';
  return `mongodb://${encodeURIComponent(account.user)}:${encodeURIComponent(account.password)}@${hosts}/riegar_db?authSource=${account.authSource}&${topology}&serverSelectionTimeoutMS=3000&connectTimeoutMS=3000&retryWrites=false`;
}
function connection(role = 'app', port = null) { return connect(uri(role, port)); }
function check(condition, message) { if (!condition) throw new Error(message); }
function emit(event, details = {}) {
  print(JSON.stringify({ time: new Date().toISOString(), event, ...details }));
}
function save(name, data) {
  fs.writeFileSync(path.join(evidenceDir, name), JSON.stringify(data, null, 2) + '\n');
}
function snapshot(database) {
  const status = database.getSiblingDB('admin').runCommand({ replSetGetStatus: 1 });
  check(status.ok === 1, 'No se pudo leer el estado del Replica Set');
  return {
    time: new Date().toISOString(), set: status.set, term: Number(status.term),
    members: status.members.map(m => ({ name: m.name, state: m.stateStr, health: m.health })),
    election: status.electionCandidateMetrics || null,
  };
}
function waitHealthy(timeout = 90000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const s = snapshot(connection('admin'));
      if (s.members.filter(m => m.state === 'PRIMARY').length === 1 &&
          s.members.filter(m => m.state === 'SECONDARY').length === 1 &&
          s.members.filter(m => m.state === 'ARBITER').length === 1 &&
          s.members.every(m => m.health === 1)) return s;
    } catch (_) { /* El arranque y la recuperacion pueden requerir otra seleccion. */ }
    sleep(1000);
  }
  throw new Error('El Replica Set no recupero sus tres miembros dentro del plazo');
}
