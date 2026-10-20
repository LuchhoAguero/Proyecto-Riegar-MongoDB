// Reporte de texto de la corrida externa. Las capturas principales son de Compass.
// No genera paginas HTML ni recrea imagenes de una consola.
load(process.env.RIEGAR_PROJECT_ROOT + '/scripts/fase3/common.js');
function read(name) {
  return JSON.parse(fs.readFileSync(path.join(evidenceDir, name), 'utf8').replace(/^\uFEFF/, ''));
}
const failover = read('failover-resumen.json');
const transactions = read('transacciones.json');
const security = read('seguridad.json');
const config = read('configuracion-efectiva.json');
check(failover.passed && transactions.results.length === 2 &&
  transactions.results.every(r => r.passed) && security.results.every(r => r.passed),
  'No se puede generar un reporte aprobado con pruebas fallidas');
const md = `# Registro complementario de pruebas externas

La evidencia principal de la entrega es la [bitácora con capturas directas de Compass](compass/README.md).
Este documento conserva los resultados de otra corrida, ejecutada con Mongosh
externo. No contiene capturas recreadas ni un visor HTML. Los totales de las
dos corridas son independientes y no se suman.

## Entorno y ejecución

- Identificador de corrida: \`${failover.run}\`.
- MongoDB: **${config.mongodb}**; Mongosh: **${config.mongosh}**.
- Fecha de verificación de la corrida: ${failover.time}.
- Replica Set: \`riegarRS\`; puertos 27117–27119.

## Failover

| Comprobación | Resultado |
| --- | --- |
| Primario original | ${failover.originalPrimary} |
| Nuevo primario | ${failover.newPrimary} |
| Inserciones confirmadas | ${failover.confirmed} |
| Confirmadas conservadas en ambos nodos | ${failover.persisted} |
| Confirmadas durante la caída | ${failover.writesDuringOutage} |
| Operaciones interrumpidas y reconciliadas | ${failover.interrupted} |
| Resultado | PASS |

Fuentes: [control del proceso](failover-control.json), [escritor](failover-escritor.jsonl),
[observaciones de elección](failover-eleccion.json), [votos del motor](failover-votos.json)
y [reconciliación](failover-resumen.json).

## Transacciones

| Escenario | Control | Contador antes → después | Eventos antes → después | Resultado |
| --- | --- | --- | --- | --- |
${transactions.results.map(r => `| ${r.scenario} | ${r.outcome} | ${r.counterBefore} → ${r.counterAfter} | ${r.recordsBefore} → ${r.recordsAfter} | PASS |`).join('\n')}

El fallo se provoca después de ambas escrituras; se comprueban la finca completa
intacta, el número de eventos y la ausencia del ID abortado.
Fuentes: [resultados](transacciones.json) y [consola](transacciones-consola.jsonl).

## Seguridad

${security.results.length}/${security.results.length} comprobaciones aprobadas.

| Prueba | Código de rechazo cuando corresponde | Resultado |
| --- | --- | --- |
${security.results.map(r => `| ${r.test} | ${r.code || 'No corresponde'} | PASS |`).join('\n')}

Fuentes: [resultados](seguridad.json), [consola](seguridad-consola.jsonl) y
[configuración efectiva](configuracion-efectiva.json).

## Alcance y reproducción

El árbitro vota pero no confirma almacenamiento. La continuidad durante la caída
usa w:1,j:true; las transacciones con mayoría se prueban con ambos nodos con datos
sanos. El laboratorio no certifica producción ni inmunidad absoluta; no incorpora
TLS o backups. La instancia original 27017 queda fuera de estas escrituras.

La ejecución externa se repite con \`scripts/laboratorio.ps1 -Accion Todo\`.
\`-Accion Informe\` regenera únicamente este reporte de texto desde los registros.
Guías: [laboratorio](../../docs/FASE3.md) y [demostración en Compass](../../docs/COMPASS_FASE3.md).
`;
fs.writeFileSync(path.join(evidenceDir, 'RESULTADOS.md'), md);
emit('informe_texto_generado', {
  run: failover.run, transactionScenarios: transactions.results.length,
  securityChecks: security.results.length,
});
