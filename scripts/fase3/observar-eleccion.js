load(process.env.RIEGAR_PROJECT_ROOT + '/scripts/fase3/common.js');
const database = connection('admin', Number(process.env.RIEGAR_SURVIVOR));
const observations = [];
const deadline = Date.now() + 60000;
let elected = false;
while (Date.now() < deadline) {
  // hello evita decodificar mensajes de error de sockets de Windows que algunos
  // servidores serializan con UTF-8 invalido en replSetGetStatus durante la caida.
  // Los estados completos se guardan antes y despues; aqui observamos al candidato.
  const hello = database.runCommand({ hello: 1 });
  check(hello.ok === 1, 'No se pudo observar al candidato');
  const state = { time: new Date().toISOString(), set: hello.setName,
    candidate: `localhost:${process.env.RIEGAR_SURVIVOR}`,
    state: hello.isWritablePrimary ? 'PRIMARY' : (hello.secondary ? 'SECONDARY' : 'OTHER'),
    primary: hello.primary || null, electionId: hello.electionId || null,
    arbiters: hello.arbiters || [] };
  observations.push(state);
  emit('observacion_eleccion', state);
  if (state.state === 'PRIMARY') { elected = true; break; }
  sleep(1000);
}
save('failover-eleccion.json', observations);
check(elected, 'El secundario no fue promovido dentro del plazo');
