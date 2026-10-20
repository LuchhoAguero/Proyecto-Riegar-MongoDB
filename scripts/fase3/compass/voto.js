// Leer el voto real del arbitro desde su log, en la consola Administrador de Compass.
var controlCompass = JSON.parse(require('fs').readFileSync(RIEGAR_ROOT + '/evidencias/fase3/compass/control-caida.json', 'utf8'));
var votosCompass = require('fs').readFileSync(RIEGAR_ROOT + '/.local/fase3/nodo-27119/mongod.log', 'utf8')
  .split(/\r?\n/).filter(Boolean).map(function (line) { return JSON.parse(line); })
  .filter(function (entry) {
    return Date.parse(entry.t.$date) >= Date.parse(controlCompass.caida) &&
      Date.parse(entry.t.$date) <= Date.parse(controlCompass.reinicio) &&
      entry.msg === 'Responding to vote request' &&
      /dryRun: false/.test(entry.attr.request) && /voteGranted: true/.test(entry.attr.response);
  });
if (votosCompass.length === 0) throw new Error('No se encontro un voto efectivo del arbitro en esta corrida');
var votoCompass = { nodo: 'localhost:27119', fecha: votosCompass[0].t.$date,
  mensaje: votosCompass[0].msg, solicitud: votosCompass[0].attr.request,
  respuesta: votosCompass[0].attr.response, resultado: 'VOTO EFECTIVO CONCEDIDO' };
require('fs').writeFileSync(RIEGAR_ROOT + '/evidencias/fase3/compass/voto-arbitro.json',
  JSON.stringify(votoCompass, null, 2) + '\n');
printjson(votoCompass);
