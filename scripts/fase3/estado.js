load(process.env.RIEGAR_PROJECT_ROOT + '/scripts/fase3/common.js');
const state = waitHealthy();
save('estado-final.json', state);
print(JSON.stringify(state));
