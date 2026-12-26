import { resetAndSeed } from './seed.js';

const result = await resetAndSeed();
console.log(
  `Banco de demonstração recriado com ${result.clients} pacientes, ${result.foods} alimentos e ${result.plans} cardápios.`,
);
