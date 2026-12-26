import bcrypt from 'bcryptjs';
import { SLOT_META, isoWeekday } from './mealSlots.js';
import { formatISODate } from './calc.js';
import { DEFAULT_SUPERADMIN } from './superadmin.js';
import { C, ALL_COLLECTIONS } from './repo.js';
import { clearCollections, commitWrites, queryCollection, setCounter } from './store.js';

function dateOffset(days) {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + days);
  return formatISODate(date);
}

function timestampOffset(days, hour = 9, minute = 0) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
}

function hoursAgo(hours) {
  return new Date(Date.now() - hours * 3600 * 1000).toISOString();
}

// ---------------------------------------------------------------------------
// Alimentos (valores por 100 g/ml de alimento pronto; fatores de cocção e correção)
// ---------------------------------------------------------------------------
const FOODS = [
  // Grãos e cereais
  ['Arroz branco cozido', 'Grãos e cereais', 'g', null, 2.5, 1.0, 128, 2.5, 28.1, 0.2, 1.6, 8.9, 0, '100 g de arroz cru rendem cerca de 250 g cozidos.'],
  ['Arroz integral cozido', 'Grãos e cereais', 'g', null, 2.3, 1.0, 124, 2.6, 25.8, 1.0, 2.7, 11.9, 0, '100 g de arroz integral cru rendem cerca de 230 g cozidos.'],
  ['Macarrão cozido', 'Grãos e cereais', 'g', null, 2.3, 1.0, 158, 5.8, 30.9, 0.9, 1.8, 9.5, 0, '100 g de macarrão seco rendem cerca de 230 g cozidos.'],
  ['Cuscuz de milho cozido', 'Grãos e cereais', 'g', null, 2.5, 1.0, 113, 2.2, 23.7, 0.5, 1.5, 7.5, 0, 'Flocos de milho hidratados e cozidos no vapor.'],
  ['Aveia em flocos', 'Grãos e cereais', 'g', null, 1.0, 1.0, 400, 14.0, 67.0, 8.0, 9.0, 18.9, 0, 'Porção indicada em flocos secos; fator de cocção 1,0.'],
  ['Granola', 'Grãos e cereais', 'g', null, 1.0, 1.0, 421, 10.0, 65.0, 12.0, 8.0, 32.0, 0, 'Pronta para consumo.'],
  ['Tapioca (goma hidratada)', 'Grãos e cereais', 'g', null, 1.5, 1.0, 150, 0.2, 37.0, 0.1, 0.5, 16.9, 0, '120 g de tapioca pronta equivalem a cerca de 80 g de goma.'],
  // Leguminosas
  ['Feijão carioca cozido', 'Leguminosas', 'g', null, 2.3, 1.02, 76, 4.8, 13.6, 0.5, 8.5, 9.9, 0, '100 g de feijão cru rendem cerca de 230 g cozidos.'],
  ['Lentilha cozida', 'Leguminosas', 'g', null, 2.4, 1.01, 93, 6.3, 16.3, 0.5, 7.9, 12.9, 0, '100 g de lentilha crua rendem cerca de 240 g cozidas.'],
  ['Grão-de-bico cozido', 'Leguminosas', 'g', null, 2.2, 1.01, 130, 7.2, 21.9, 2.1, 6.4, 14.9, 0, '100 g de grão-de-bico cru rendem cerca de 220 g cozidos.'],
  // Proteínas
  ['Peito de frango grelhado', 'Proteínas', 'g', null, 0.75, 1.1, 165, 31.0, 0.0, 3.6, 0.0, 22.9, 0, '100 g crus limpos rendem cerca de 75 g grelhados.'],
  ['Coxa de frango assada sem pele', 'Proteínas', 'g', null, 0.7, 1.12, 180, 26.0, 0.0, 8.0, 0.0, 16.9, 0, 'Porção comestível após assar, sem pele.'],
  ['Carne bovina (patinho) grelhada', 'Proteínas', 'g', null, 0.68, 1.08, 219, 32.0, 0.0, 9.0, 0.0, 49.9, 0, '100 g crus limpos rendem cerca de 68 g grelhados.'],
  ['Carne moída cozida', 'Proteínas', 'g', null, 0.72, 1.05, 212, 26.0, 0.0, 11.5, 0.0, 37.9, 0, 'Patinho moído, refogado sem óleo.'],
  ['Tilápia grelhada', 'Proteínas', 'g', null, 0.8, 1.15, 128, 26.0, 0.0, 2.7, 0.0, 39.9, 0, 'Filé sem pele; 100 g crus limpos rendem cerca de 80 g grelhados.'],
  ['Ovo de galinha cozido', 'Proteínas', 'un', 55, 1.0, 1.1, 146, 13.3, 0.6, 9.5, 0.0, 0, 0.9, '1 ovo bruto ≈ 55 g; parte comestível ≈ 50 g.'],
  ['Atum em água (lata escorrida)', 'Proteínas', 'un', 120, 1.0, 1.0, 116, 26.0, 0.0, 1.0, 0.0, 0, 8.9, 'Lata de 120 g de peso escorrido.'],
  // Laticínios
  ['Iogurte natural integral', 'Laticínios', 'g', null, 1.0, 1.0, 61, 3.5, 4.7, 3.3, 0.0, 18.9, 0, 'Pronto para consumo.'],
  ['Leite desnatado', 'Laticínios', 'ml', null, 1.0, 1.0, 35, 3.4, 4.9, 0.2, 0.0, 5.49, 0, 'Pronto para consumo.'],
  ['Queijo minas frescal', 'Laticínios', 'g', null, 1.0, 1.0, 264, 17.4, 3.2, 20.2, 0.0, 39.9, 0, 'Pronto para consumo.'],
  ['Queijo muçarela', 'Laticínios', 'g', null, 1.0, 1.0, 280, 22.0, 3.0, 20.0, 0.0, 49.9, 0, 'Pronto para consumo.'],
  ['Requeijão light', 'Laticínios', 'g', null, 1.0, 1.0, 174, 10.0, 4.0, 13.0, 0.0, 39.9, 0, 'Pronto para consumo.'],
  // Hortaliças
  ['Cenoura crua', 'Hortaliças', 'g', null, 1.0, 1.39, 34, 0.7, 7.8, 0.2, 3.2, 6.9, 0, 'Fator de correção considera casca e aparas.'],
  ['Cenoura cozida', 'Hortaliças', 'g', null, 0.92, 1.39, 30, 0.6, 6.5, 0.2, 2.6, 6.9, 0, '100 g cruas limpas rendem cerca de 92 g cozidas.'],
  ['Brócolis cozido', 'Hortaliças', 'g', null, 0.92, 1.4, 25, 2.1, 4.4, 0.5, 3.0, 12.9, 0, 'Fator de correção considera talos e aparas.'],
  ['Tomate cru', 'Hortaliças', 'g', null, 1.0, 1.1, 15, 0.9, 3.1, 0.2, 1.2, 9.9, 0, 'Fator de correção considera retirada do cabo e partes danificadas.'],
  ['Alface crespa', 'Hortaliças', 'g', null, 1.0, 1.2, 11, 1.3, 1.7, 0.2, 1.8, 7.9, 0, 'Fator de correção considera talos e folhas externas.'],
  ['Couve manteiga refogada', 'Hortaliças', 'g', null, 0.85, 1.3, 65, 3.0, 8.0, 2.5, 4.0, 9.9, 0, 'Refogada com pouco óleo; fator de correção para talos e nervuras.'],
  ['Abobrinha refogada', 'Hortaliças', 'g', null, 0.9, 1.12, 26, 1.1, 5.1, 0.4, 1.6, 7.5, 0, 'Fator de correção para extremidades e aparas.'],
  ['Batata-doce cozida', 'Hortaliças', 'g', null, 0.95, 1.15, 77, 0.6, 18.4, 0.1, 2.2, 7.9, 0, 'Fator de correção para casca e partes danificadas.'],
  ['Batata inglesa cozida', 'Hortaliças', 'g', null, 0.95, 1.18, 86, 1.7, 19.7, 0.1, 1.8, 6.5, 0, 'Fator de correção para casca e olhos.'],
  // Frutas
  ['Banana prata', 'Frutas', 'un', 135, 1.0, 1.3, 98, 1.3, 26.0, 0.1, 2.0, 0, 0.75, '1 banana ≈ 135 g bruta; ≈ 100 g de polpa.'],
  ['Mamão papaia', 'Frutas', 'g', null, 1.0, 1.3, 40, 0.5, 10.4, 0.1, 1.8, 8.9, 0, 'Fator de correção para casca e sementes.'],
  ['Laranja pera', 'Frutas', 'un', 150, 1.0, 1.35, 46, 0.9, 11.5, 0.1, 2.0, 0, 0.8, '1 laranja ≈ 150 g bruta; ≈ 110 g de polpa.'],
  ['Morango', 'Frutas', 'g', null, 1.0, 1.05, 30, 0.9, 6.8, 0.3, 2.0, 24.9, 0, 'Fator de correção para folhas e cabinhos.'],
  ['Abacaxi', 'Frutas', 'g', null, 1.0, 1.45, 48, 0.9, 12.3, 0.1, 1.8, 7.9, 0, 'Fator de correção para casca e miolo.'],
  ['Maçã fuji', 'Frutas', 'un', 150, 1.0, 1.15, 52, 0.3, 13.8, 0.2, 2.4, 0, 0.9, '1 maçã ≈ 150 g bruta; ≈ 130 g comestíveis.'],
  ['Açaí (polpa)', 'Frutas', 'g', null, 1.0, 1.0, 58, 0.8, 6.2, 3.9, 2.6, 29.9, 0, 'Polpa industrializada pronta para consumo.'],
  // Padaria
  ['Pão francês', 'Padaria', 'un', 50, 1.0, 1.0, 300, 8.0, 58.0, 3.1, 2.3, 0, 0.75, '1 unidade ≈ 50 g.'],
  ['Pão de forma integral', 'Padaria', 'g', null, 1.0, 1.0, 253, 13.0, 43.0, 3.5, 7.0, 18.9, 0, '1 fatia ≈ 25 g.'],
  // Gorduras e oleaginosas
  ['Azeite de oliva extravirgem', 'Gorduras e oleaginosas', 'ml', null, 1.0, 1.0, 884, 0.0, 0.0, 100.0, 0.0, 59.9, 0, 'Use em finalização ou refogados leves.'],
  ['Pasta de amendoim integral', 'Gorduras e oleaginosas', 'g', null, 1.0, 1.0, 588, 25.0, 20.0, 50.0, 8.0, 39.9, 0, 'Pronta para consumo.'],
  ['Castanha-do-pará', 'Gorduras e oleaginosas', 'g', null, 1.0, 1.0, 656, 14.0, 12.0, 66.0, 7.5, 69.9, 0, 'Pronta para consumo.'],
  ['Mel de abelha', 'Outros', 'g', null, 1.0, 1.0, 304, 0.3, 82.4, 0.0, 0.2, 39.9, 0, 'Pronto para consumo.'],
  ['Café preto (infusão)', 'Bebidas', 'ml', null, 1.0, 1.0, 3, 0.2, 0.0, 0.0, 0.0, 29.9, 0, 'Infusão sem açúcar.'],
];

// ---------------------------------------------------------------------------
// Cardápios semanais (0 = segunda ... 6 = domingo)
// ---------------------------------------------------------------------------
const ANA_DAYS = [
  {
    breakfast: [['Tapioca (goma hidratada)', 120], ['Ovo de galinha cozido', 100], ['Banana prata', 80], ['Pasta de amendoim integral', 10]],
    morning_snack: [['Maçã fuji', 130], ['Castanha-do-pará', 15]],
    lunch: [['Peito de frango grelhado', 120], ['Arroz branco cozido', 130], ['Feijão carioca cozido', 90], ['Brócolis cozido', 120], ['Azeite de oliva extravirgem', 8]],
    afternoon_snack: [['Mamão papaia', 150], ['Pasta de amendoim integral', 15]],
    dinner: [['Tilápia grelhada', 140], ['Batata-doce cozida', 150], ['Abobrinha refogada', 120], ['Azeite de oliva extravirgem', 6]],
  },
  {
    breakfast: [['Aveia em flocos', 40], ['Banana prata', 100], ['Ovo de galinha cozido', 100], ['Pasta de amendoim integral', 10]],
    morning_snack: [['Laranja pera', 130], ['Castanha-do-pará', 15]],
    lunch: [['Carne bovina (patinho) grelhada', 110], ['Arroz integral cozido', 140], ['Feijão carioca cozido', 90], ['Cenoura crua', 80], ['Alface crespa', 50], ['Azeite de oliva extravirgem', 8]],
    afternoon_snack: [['Morango', 150], ['Castanha-do-pará', 10], ['Pasta de amendoim integral', 10]],
    dinner: [['Peito de frango grelhado', 90], ['Cuscuz de milho cozido', 180], ['Couve manteiga refogada', 80], ['Tomate cru', 60]],
  },
  {
    breakfast: [['Cuscuz de milho cozido', 200], ['Ovo de galinha cozido', 100], ['Mamão papaia', 120], ['Pasta de amendoim integral', 10]],
    morning_snack: [['Banana prata', 80], ['Castanha-do-pará', 15]],
    lunch: [['Tilápia grelhada', 160], ['Arroz branco cozido', 130], ['Feijão carioca cozido', 90], ['Abobrinha refogada', 120], ['Azeite de oliva extravirgem', 8]],
    afternoon_snack: [['Maçã fuji', 130], ['Pasta de amendoim integral', 15]],
    dinner: [['Carne moída cozida', 100], ['Batata inglesa cozida', 150], ['Brócolis cozido', 120], ['Azeite de oliva extravirgem', 5]],
  },
  {
    breakfast: [['Pão de forma integral', 50], ['Ovo de galinha cozido', 100], ['Mamão papaia', 150], ['Pasta de amendoim integral', 15]],
    morning_snack: [['Laranja pera', 130], ['Castanha-do-pará', 15]],
    lunch: [['Coxa de frango assada sem pele', 130], ['Arroz integral cozido', 130], ['Feijão carioca cozido', 90], ['Alface crespa', 60], ['Tomate cru', 60], ['Azeite de oliva extravirgem', 8]],
    afternoon_snack: [['Banana prata', 90], ['Pasta de amendoim integral', 15]],
    dinner: [['Ovo de galinha cozido', 100], ['Tapioca (goma hidratada)', 100], ['Couve manteiga refogada', 80], ['Tomate cru', 60], ['Azeite de oliva extravirgem', 5]],
  },
  {
    breakfast: [['Tapioca (goma hidratada)', 120], ['Ovo de galinha cozido', 100], ['Pasta de amendoim integral', 15], ['Banana prata', 80]],
    morning_snack: [['Mamão papaia', 150], ['Castanha-do-pará', 15]],
    lunch: [['Peito de frango grelhado', 120], ['Cuscuz de milho cozido', 200], ['Feijão carioca cozido', 80], ['Brócolis cozido', 120], ['Azeite de oliva extravirgem', 8]],
    afternoon_snack: [['Morango', 180], ['Castanha-do-pará', 15]],
    dinner: [['Tilápia grelhada', 160], ['Batata-doce cozida', 130], ['Abobrinha refogada', 120], ['Azeite de oliva extravirgem', 6]],
  },
  {
    breakfast: [['Aveia em flocos', 45], ['Mamão papaia', 150], ['Ovo de galinha cozido', 100], ['Castanha-do-pará', 10]],
    morning_snack: [['Maçã fuji', 130], ['Pasta de amendoim integral', 15]],
    lunch: [['Carne bovina (patinho) grelhada', 110], ['Arroz branco cozido', 140], ['Feijão carioca cozido', 90], ['Couve manteiga refogada', 80], ['Azeite de oliva extravirgem', 8]],
    afternoon_snack: [['Laranja pera', 130], ['Castanha-do-pará', 15]],
    dinner: [['Peito de frango grelhado', 100], ['Cuscuz de milho cozido', 180], ['Tomate cru', 80], ['Abobrinha refogada', 100]],
  },
  {
    breakfast: [['Pão de forma integral', 50], ['Ovo de galinha cozido', 100], ['Banana prata', 100], ['Pasta de amendoim integral', 15]],
    morning_snack: [['Mamão papaia', 150], ['Castanha-do-pará', 15]],
    lunch: [['Peito de frango grelhado', 130], ['Arroz integral cozido', 140], ['Feijão carioca cozido', 90], ['Brócolis cozido', 130], ['Azeite de oliva extravirgem', 8]],
    afternoon_snack: [['Banana prata', 80], ['Castanha-do-pará', 15]],
    dinner: [['Carne moída cozida', 100], ['Batata-doce cozida', 150], ['Abobrinha refogada', 120], ['Azeite de oliva extravirgem', 5]],
  },
];

const CARLOS_DAYS = [
  {
    breakfast: [['Pão de forma integral', 75], ['Ovo de galinha cozido', 100], ['Banana prata', 90], ['Pasta de amendoim integral', 15], ['Leite desnatado', 200]],
    morning_snack: [['Leite desnatado', 200], ['Aveia em flocos', 30], ['Banana prata', 80], ['Pasta de amendoim integral', 15]],
    lunch: [['Peito de frango grelhado', 180], ['Arroz branco cozido', 180], ['Feijão carioca cozido', 120], ['Brócolis cozido', 150], ['Azeite de oliva extravirgem', 10]],
    afternoon_snack: [['Iogurte natural integral', 200], ['Granola', 35], ['Banana prata', 80]],
    dinner: [['Carne bovina (patinho) grelhada', 150], ['Batata-doce cozida', 200], ['Abobrinha refogada', 150], ['Azeite de oliva extravirgem', 8]],
    supper: [['Leite desnatado', 250], ['Castanha-do-pará', 15]],
  },
  {
    breakfast: [['Cuscuz de milho cozido', 250], ['Ovo de galinha cozido', 150], ['Queijo muçarela', 30], ['Mamão papaia', 100], ['Leite desnatado', 200]],
    morning_snack: [['Iogurte natural integral', 200], ['Granola', 30], ['Mamão papaia', 100]],
    lunch: [['Tilápia grelhada', 200], ['Arroz integral cozido', 180], ['Feijão carioca cozido', 120], ['Cenoura crua', 100], ['Alface crespa', 60], ['Azeite de oliva extravirgem', 10]],
    afternoon_snack: [['Pão de forma integral', 50], ['Queijo minas frescal', 40], ['Maçã fuji', 130], ['Pasta de amendoim integral', 10]],
    dinner: [['Peito de frango grelhado', 160], ['Macarrão cozido', 200], ['Tomate cru', 80], ['Abobrinha refogada', 100], ['Azeite de oliva extravirgem', 8]],
    supper: [['Iogurte natural integral', 200], ['Castanha-do-pará', 15]],
  },
  {
    breakfast: [['Tapioca (goma hidratada)', 150], ['Ovo de galinha cozido', 100], ['Queijo minas frescal', 40], ['Banana prata', 100], ['Pasta de amendoim integral', 15], ['Leite desnatado', 200]],
    morning_snack: [['Leite desnatado', 200], ['Aveia em flocos', 40], ['Morango', 150], ['Pasta de amendoim integral', 15]],
    lunch: [['Coxa de frango assada sem pele', 180], ['Arroz branco cozido', 180], ['Feijão carioca cozido', 120], ['Brócolis cozido', 150], ['Azeite de oliva extravirgem', 10]],
    afternoon_snack: [['Iogurte natural integral', 200], ['Granola', 35], ['Banana prata', 80]],
    dinner: [['Carne moída cozida', 150], ['Batata inglesa cozida', 200], ['Cenoura crua', 100], ['Azeite de oliva extravirgem', 8]],
    supper: [['Leite desnatado', 250], ['Castanha-do-pará', 15]],
  },
  {
    breakfast: [['Pão de forma integral', 100], ['Ovo de galinha cozido', 150], ['Queijo minas frescal', 40], ['Mamão papaia', 100], ['Leite desnatado', 200]],
    morning_snack: [['Leite desnatado', 200], ['Aveia em flocos', 35], ['Banana prata', 90], ['Pasta de amendoim integral', 15]],
    lunch: [['Peito de frango grelhado', 180], ['Arroz integral cozido', 180], ['Feijão carioca cozido', 120], ['Abobrinha refogada', 150], ['Azeite de oliva extravirgem', 10]],
    afternoon_snack: [['Iogurte natural integral', 200], ['Granola', 30], ['Mamão papaia', 150]],
    dinner: [['Tilápia grelhada', 200], ['Batata-doce cozida', 200], ['Brócolis cozido', 150], ['Azeite de oliva extravirgem', 8]],
    supper: [['Iogurte natural integral', 200], ['Castanha-do-pará', 15]],
  },
  {
    breakfast: [['Aveia em flocos', 60], ['Leite desnatado', 250], ['Banana prata', 120], ['Pasta de amendoim integral', 20], ['Ovo de galinha cozido', 100]],
    morning_snack: [['Pão de forma integral', 50], ['Queijo minas frescal', 40], ['Maçã fuji', 130]],
    lunch: [['Carne bovina (patinho) grelhada', 160], ['Arroz branco cozido', 180], ['Feijão carioca cozido', 120], ['Cenoura crua', 100], ['Alface crespa', 60], ['Azeite de oliva extravirgem', 10]],
    afternoon_snack: [['Iogurte natural integral', 200], ['Granola', 35], ['Morango', 150]],
    dinner: [['Peito de frango grelhado', 160], ['Macarrão cozido', 180], ['Tomate cru', 100], ['Abobrinha refogada', 100], ['Azeite de oliva extravirgem', 8]],
    supper: [['Leite desnatado', 250], ['Castanha-do-pará', 15]],
  },
  {
    breakfast: [['Cuscuz de milho cozido', 250], ['Ovo de galinha cozido', 150], ['Queijo muçarela', 40], ['Banana prata', 90], ['Leite desnatado', 200]],
    morning_snack: [['Leite desnatado', 200], ['Aveia em flocos', 30], ['Pasta de amendoim integral', 15], ['Mamão papaia', 100]],
    lunch: [['Peito de frango grelhado', 180], ['Arroz branco cozido', 180], ['Feijão carioca cozido', 120], ['Brócolis cozido', 150], ['Azeite de oliva extravirgem', 10]],
    afternoon_snack: [['Pão de forma integral', 50], ['Ovo de galinha cozido', 50], ['Queijo minas frescal', 30], ['Laranja pera', 130]],
    dinner: [['Tilápia grelhada', 200], ['Batata-doce cozida', 180], ['Abobrinha refogada', 150], ['Azeite de oliva extravirgem', 8]],
    supper: [['Iogurte natural integral', 200], ['Castanha-do-pará', 15]],
  },
  {
    breakfast: [['Pão de forma integral', 75], ['Ovo de galinha cozido', 150], ['Queijo minas frescal', 40], ['Mamão papaia', 150], ['Leite desnatado', 200]],
    morning_snack: [['Iogurte natural integral', 200], ['Granola', 35], ['Banana prata', 80]],
    lunch: [['Carne bovina (patinho) grelhada', 160], ['Arroz integral cozido', 180], ['Feijão carioca cozido', 120], ['Couve manteiga refogada', 100], ['Azeite de oliva extravirgem', 10]],
    afternoon_snack: [['Tapioca (goma hidratada)', 100], ['Ovo de galinha cozido', 100], ['Queijo minas frescal', 30]],
    dinner: [['Peito de frango grelhado', 160], ['Cuscuz de milho cozido', 200], ['Tomate cru', 100], ['Abobrinha refogada', 100], ['Azeite de oliva extravirgem', 8]],
    supper: [['Leite desnatado', 250], ['Castanha-do-pará', 15]],
  },
];

const JULIANA_DAYS = [
  {
    breakfast: [['Aveia em flocos', 40], ['Iogurte natural integral', 180], ['Mamão papaia', 150], ['Granola', 20], ['Pasta de amendoim integral', 10]],
    lunch: [['Peito de frango grelhado', 100], ['Arroz integral cozido', 130], ['Grão-de-bico cozido', 100], ['Brócolis cozido', 150], ['Azeite de oliva extravirgem', 10]],
    afternoon_snack: [['Iogurte natural integral', 180], ['Granola', 30], ['Morango', 150]],
    dinner: [['Tilápia grelhada', 140], ['Batata-doce cozida', 160], ['Abobrinha refogada', 150], ['Azeite de oliva extravirgem', 8]],
  },
  {
    breakfast: [['Tapioca (goma hidratada)', 100], ['Ovo de galinha cozido', 100], ['Mamão papaia', 120], ['Leite desnatado', 200], ['Pasta de amendoim integral', 10]],
    lunch: [['Grão-de-bico cozido', 130], ['Arroz integral cozido', 130], ['Ovo de galinha cozido', 100], ['Cenoura crua', 100], ['Alface crespa', 60], ['Azeite de oliva extravirgem', 10]],
    afternoon_snack: [['Banana prata', 100], ['Pasta de amendoim integral', 20], ['Castanha-do-pará', 10]],
    dinner: [['Peito de frango grelhado', 120], ['Cuscuz de milho cozido', 180], ['Couve manteiga refogada', 80], ['Tomate cru', 80], ['Azeite de oliva extravirgem', 6]],
  },
  {
    breakfast: [['Cuscuz de milho cozido', 180], ['Ovo de galinha cozido', 100], ['Queijo minas frescal', 30], ['Mamão papaia', 150]],
    lunch: [['Lentilha cozida', 150], ['Arroz branco cozido', 130], ['Peito de frango grelhado', 100], ['Brócolis cozido', 150], ['Azeite de oliva extravirgem', 10]],
    afternoon_snack: [['Iogurte natural integral', 180], ['Granola', 25], ['Maçã fuji', 130]],
    dinner: [['Ovo de galinha cozido', 100], ['Tapioca (goma hidratada)', 100], ['Couve manteiga refogada', 80], ['Tomate cru', 80], ['Queijo minas frescal', 40], ['Azeite de oliva extravirgem', 6]],
  },
  {
    breakfast: [['Pão de forma integral', 50], ['Ovo de galinha cozido', 100], ['Queijo minas frescal', 40], ['Mamão papaia', 150]],
    lunch: [['Tilápia grelhada', 160], ['Arroz integral cozido', 140], ['Grão-de-bico cozido', 100], ['Abobrinha refogada', 150], ['Azeite de oliva extravirgem', 10]],
    afternoon_snack: [['Iogurte natural integral', 180], ['Granola', 30], ['Morango', 150]],
    dinner: [['Peito de frango grelhado', 100], ['Batata-doce cozida', 180], ['Brócolis cozido', 150], ['Azeite de oliva extravirgem', 8]],
  },
  {
    breakfast: [['Aveia em flocos', 45], ['Leite desnatado', 200], ['Banana prata', 100], ['Pasta de amendoim integral', 15], ['Castanha-do-pará', 10]],
    lunch: [['Carne bovina (patinho) grelhada', 100], ['Arroz branco cozido', 130], ['Feijão carioca cozido', 100], ['Couve manteiga refogada', 80], ['Azeite de oliva extravirgem', 10]],
    afternoon_snack: [['Tapioca (goma hidratada)', 80], ['Queijo minas frescal', 40], ['Morango', 150]],
    dinner: [['Tilápia grelhada', 140], ['Cuscuz de milho cozido', 180], ['Abobrinha refogada', 150], ['Azeite de oliva extravirgem', 6]],
  },
  {
    breakfast: [['Tapioca (goma hidratada)', 100], ['Ovo de galinha cozido', 100], ['Queijo minas frescal', 30], ['Banana prata', 90], ['Pasta de amendoim integral', 10]],
    lunch: [['Grão-de-bico cozido', 130], ['Arroz integral cozido', 130], ['Coxa de frango assada sem pele', 100], ['Brócolis cozido', 150], ['Azeite de oliva extravirgem', 8]],
    afternoon_snack: [['Iogurte natural integral', 180], ['Granola', 30], ['Mamão papaia', 150]],
    dinner: [['Ovo de galinha cozido', 100], ['Macarrão cozido', 150], ['Tomate cru', 100], ['Abobrinha refogada', 100], ['Azeite de oliva extravirgem', 6]],
  },
  {
    breakfast: [['Pão de forma integral', 75], ['Ovo de galinha cozido', 100], ['Queijo minas frescal', 30], ['Mamão papaia', 150], ['Leite desnatado', 150]],
    lunch: [['Peito de frango grelhado', 120], ['Arroz integral cozido', 140], ['Feijão carioca cozido', 100], ['Cenoura crua', 100], ['Alface crespa', 60], ['Azeite de oliva extravirgem', 10]],
    afternoon_snack: [['Iogurte natural integral', 180], ['Granola', 30], ['Morango', 150]],
    dinner: [['Tilápia grelhada', 160], ['Batata-doce cozida', 160], ['Abobrinha refogada', 150], ['Azeite de oliva extravirgem', 6]],
  },
];

const RAFAEL_DAYS = [
  {
    breakfast: [['Pão de forma integral', 50], ['Ovo de galinha cozido', 100], ['Mamão papaia', 120]],
    morning_snack: [['Maçã fuji', 130], ['Castanha-do-pará', 10]],
    lunch: [['Peito de frango grelhado', 120], ['Arroz integral cozido', 140], ['Feijão carioca cozido', 100], ['Alface crespa', 60], ['Tomate cru', 60], ['Azeite de oliva extravirgem', 8]],
    afternoon_snack: [['Iogurte natural integral', 150], ['Granola', 20]],
    dinner: [['Tilápia grelhada', 140], ['Brócolis cozido', 150], ['Abobrinha refogada', 120], ['Azeite de oliva extravirgem', 6]],
  },
  {
    breakfast: [['Tapioca (goma hidratada)', 100], ['Ovo de galinha cozido', 100], ['Queijo minas frescal', 30], ['Mamão papaia', 100]],
    morning_snack: [['Laranja pera', 130], ['Castanha-do-pará', 10]],
    lunch: [['Carne bovina (patinho) grelhada', 100], ['Arroz integral cozido', 130], ['Feijão carioca cozido', 90], ['Cenoura crua', 80], ['Alface crespa', 60], ['Azeite de oliva extravirgem', 8]],
    afternoon_snack: [['Iogurte natural integral', 150], ['Granola', 20], ['Morango', 100]],
    dinner: [['Peito de frango grelhado', 120], ['Cuscuz de milho cozido', 160], ['Couve manteiga refogada', 80], ['Tomate cru', 60], ['Azeite de oliva extravirgem', 6]],
  },
  {
    breakfast: [['Aveia em flocos', 35], ['Leite desnatado', 150], ['Banana prata', 80], ['Pasta de amendoim integral', 10]],
    morning_snack: [['Mamão papaia', 120], ['Castanha-do-pará', 10]],
    lunch: [['Tilápia grelhada', 150], ['Arroz integral cozido', 130], ['Feijão carioca cozido', 90], ['Brócolis cozido', 150], ['Azeite de oliva extravirgem', 8]],
    afternoon_snack: [['Iogurte natural integral', 150], ['Granola', 20]],
    dinner: [['Ovo de galinha cozido', 100], ['Batata-doce cozida', 150], ['Abobrinha refogada', 150], ['Azeite de oliva extravirgem', 6]],
  },
];

const GUIDANCE = {
  ana: {
    breakfast: 'Comece o dia com calma e mastigue bem. Você pode trocar a fruta por outra de mesma porção.',
    morning_snack: 'Lanche leve para manter a energia estável até o almoço.',
    lunch: 'Monte o prato: metade de vegetais, um quarto de proteína e um quarto de carboidrato.',
    afternoon_snack: 'Boa hora para uma fruta com uma fonte de gordura boa.',
    dinner: 'Jantar leve e nutritivo. Evite telas enquanto come para perceber melhor a saciedade.',
  },
  carlos: {
    breakfast: 'Café da manhã reforçado: proteína + carboidrato para sustentar o treino e o dia.',
    morning_snack: 'Lanche intermediário para bater a meta de proteína sem pesar.',
    lunch: 'Almoço completo. Se treinar à noite, mantenha o carboidrato nesta refeição.',
    afternoon_snack: 'Pré ou pós-treino: capriche na proteína e nos carboidratos de boa qualidade.',
    dinner: 'Jantar rico em proteína para recuperação muscular. Hidrate-se bem.',
    supper: 'Ceia leve e proteica para atravessar a noite sem fome.',
  },
  juliana: {
    breakfast: 'Inclua fibras e proteína já pela manhã para começar bem o dia.',
    lunch: 'Metade do prato com vegetais e leguminosas: fibras para o intestino funcionar melhor.',
    afternoon_snack: 'Lanche com fibras e proteína. Experimente comer a fruta com casca quando possível.',
    dinner: 'Jantar leve, colorido e rico em fibras. Mastigue devagar.',
  },
  rafael: {
    breakfast: 'Proteína e fibras no café da manhã ajudam a controlar a glicemia ao longo do dia.',
    morning_snack: 'Evite ficar muitas horas sem comer. Este lanche ajuda a estabilizar a glicemia.',
    lunch: 'Monte o prato com vegetais, proteína e carboidrato integral em porções moderadas.',
    afternoon_snack: 'Lanche com proteína e fibra para chegar ao jantar sem exageros.',
    dinner: 'Jantar leve e sem açúcares simples. Caminhe alguns minutos após a refeição.',
  },
};

const CLIENT_SEEDS = [
  {
    key: 'ana',
    name: 'Ana Beatriz Souza',
    email: 'ana@nutriplano.app',
    avatarColor: 'rose',
    phone: '(11) 98888-1010',
    birthDate: '1997-04-12',
    sex: 'Feminino',
    heightCm: 165,
    goal: 'Emagrecimento saudável',
    activityLevel: 'Moderadamente ativa',
    mealsPerDay: 5,
    restrictions: 'Intolerância à lactose',
    notes: 'Prefere preparações simples e práticas para levar ao trabalho. Rotina de treino 3x por semana.',
    status: 'active',
    weights: [
      [-64, 73.4, 86], [-56, 72.8, 85], [-48, 72.1, 84], [-41, 71.5, 83], [-34, 70.6, 82],
      [-27, 70.1, 81], [-20, 69.3, 80], [-12, 68.9, 79], [-2, 68.4, 78],
    ],
    plan: {
      name: 'Equilíbrio diário',
      startOffset: -42,
      status: 'active',
      mealsPerDay: 5,
      notes: 'Plano focado em emagrecimento sustentável, com refeições simples e horários regulares. Reavaliar em 8 semanas.',
      days: ANA_DAYS,
      options: {
        breakfast: [
          {
            title: 'Pão com ovo',
            time: '07:30',
            guidance: 'Opção proteica para começar o dia. Se quiser, troque o mamão por outra fruta de mesma porção.',
            items: [
              ['Pão de forma integral', 50],
              ['Ovo de galinha cozido', 100],
              ['Mamão papaia', 100],
              ['Café preto (infusão)', 150],
            ],
          },
          {
            title: 'Pão com mel e café preto',
            time: '07:30',
            guidance: 'Opção mais leve e doce. Use o mel em porção moderada e mantenha a fruta.',
            items: [
              ['Pão de forma integral', 50],
              ['Mel de abelha', 20],
              ['Mamão papaia', 100],
              ['Café preto (infusão)', 150],
            ],
          },
        ],
      },
      choices: {
        // Semana A: seg = pão com ovo, ter = pão com mel, alternando até domingo.
        // Semana B: escolhas invertidas em relação à Semana A.
        breakfast: [
          [0, 1, 0, 1, 0, 1, 0],
          [1, 0, 1, 0, 1, 0, 1],
        ],
      },
    },
    adherence: [0.9, 1.0, 0.8, 1.0, 0.9, 0.8, 0.6],
  },
  {
    key: 'carlos',
    name: 'Carlos Eduardo Lima',
    email: 'carlos@nutriplano.app',
    avatarColor: 'sky',
    phone: '(11) 97777-2020',
    birthDate: '1985-08-23',
    sex: 'Masculino',
    heightCm: 178,
    goal: 'Recomposição corporal',
    activityLevel: 'Muito ativo',
    mealsPerDay: 6,
    restrictions: 'Nenhuma',
    notes: 'Treina musculação 5x por semana e joga futebol nos fins de semana. Objetivo: ganhar massa magra com controle de gordura.',
    status: 'active',
    weights: [
      [-56, 88.0, 98], [-49, 88.6, 98], [-42, 89.2, 97], [-35, 89.8, 97],
      [-28, 90.4, 96], [-21, 91.2, 96], [-14, 91.9, 95], [-3, 92.5, 95],
    ],
    plan: {
      name: 'Performance e massa magra',
      startOffset: -35,
      status: 'active',
      mealsPerDay: 6,
      notes: 'Distribuição de proteína ao longo do dia para hipertrofia. Ajustar carboidratos conforme evolução do treino.',
      days: CARLOS_DAYS,
    },
    adherence: [0.84, 0.83, 1.0, 0.83, 0.67, 1.0, 0.5],
  },
  {
    key: 'juliana',
    name: 'Juliana Ferreira',
    email: 'juliana@nutriplano.app',
    avatarColor: 'violet',
    phone: '(11) 96666-3030',
    birthDate: '1992-02-05',
    sex: 'Feminino',
    heightCm: 160,
    goal: 'Saúde intestinal e mais energia',
    activityLevel: 'Levemente ativa',
    mealsPerDay: 4,
    restrictions: 'Nenhuma',
    notes: 'Relata intestino preso e cansaço no fim da tarde. Priorizar fibras, água e horários regulares.',
    status: 'active',
    weights: [
      [-42, 58.8, 72], [-35, 58.5, 71], [-28, 58.4, 71], [-21, 58.1, 70],
      [-14, 58.3, 70], [-7, 58.0, 70], [-1, 58.2, 70],
    ],
    plan: {
      name: 'Leveza e saúde intestinal',
      startOffset: -28,
      status: 'active',
      mealsPerDay: 4,
      notes: 'Cardápio com 4 refeições, rico em fibras e com boa oferta de proteína. Incentivar hidratação ao longo do dia.',
      days: JULIANA_DAYS,
    },
    adherence: [1.0, 0.75, 1.0, 1.0, 0.75, 1.0, 0.5],
  },
  {
    key: 'rafael',
    name: 'Rafael Nogueira',
    email: 'rafael@nutriplano.app',
    avatarColor: 'amber',
    phone: '(11) 95555-4040',
    birthDate: '1974-11-30',
    sex: 'Masculino',
    heightCm: 172,
    goal: 'Controle de glicemia',
    activityLevel: 'Sedentário',
    mealsPerDay: 5,
    restrictions: 'Nenhuma',
    notes: 'Encaminhado pelo cardiologista para controle glicêmico. Iniciar caminhadas leves 3x por semana.',
    status: 'onboarding',
    weights: [[-21, 85.2, 102], [-14, 84.9, 101], [-7, 84.5, 101], [-2, 84.0, 100]],
    plan: {
      name: 'Controle glicêmico',
      startOffset: 3,
      status: 'draft',
      mealsPerDay: 5,
      notes: 'Rascunho em construção: faltam quinta a domingo. Início previsto para a próxima semana.',
      days: RAFAEL_DAYS,
    },
    adherence: null,
  },
  {
    key: 'fernanda',
    name: 'Fernanda Alves',
    email: 'fernanda@nutriplano.app',
    avatarColor: 'teal',
    phone: '(11) 94444-5050',
    birthDate: '1996-06-18',
    sex: 'Feminino',
    heightCm: 168,
    goal: 'Ganho de massa muscular',
    activityLevel: 'Levemente ativa',
    mealsPerDay: 5,
    restrictions: 'Vegetariana',
    notes: 'Primeira consulta realizada. Aguardando exames laboratoriais para fechar o cardápio.',
    status: 'onboarding',
    weights: [[-10, 72.0, 76], [-5, 71.6, 76], [-1, 71.3, 75]],
    plan: null,
    adherence: null,
  },
];

const MESSAGES = [
  // Ana
  { clientKey: 'ana', from: 'nutritionist', body: 'Oi, Ana! Como você está se adaptando ao novo cardápio? Qualquer dúvida sobre as substituições, me chama por aqui.', hours: 50, readHours: 49 },
  { clientKey: 'ana', from: 'client', body: 'Oi, Dra. Marina! Estou gostando bastante. A única dúvida é sobre o lanche da tarde: posso trocar a banana pela maçã?', hours: 30, readHours: 29 },
  { clientKey: 'ana', from: 'nutritionist', body: 'Pode sim! Mantenha a mesma porção: 1 maçã média (130 g). A castanha-do-pará também pode ser substituída por 15 g de pasta de amendoim.', hours: 28, readHours: 27 },
  { clientKey: 'ana', from: 'client', body: 'Perfeito, obrigada! Hoje consegui seguir tudo certinho até agora.', hours: 3, readHours: null },
  { clientKey: 'ana', from: 'nutritionist', body: 'Que ótimo, Ana! Lembre-se de beber água ao longo do dia e mantenha os horários das refeições. Você está no caminho certo.', hours: 2, readHours: null },
  // Carlos
  { clientKey: 'carlos', from: 'nutritionist', body: 'Carlos, aumentei a proteína do jantar. Veja se a saciedade melhora e me conte no fim da semana.', hours: 26, readHours: 6 },
  { clientKey: 'carlos', from: 'client', body: 'Fechado, dra.! Treino hoje à noite, vou mandar as fotos das refeições.', hours: 5, readHours: null },
  // Juliana
  { clientKey: 'juliana', from: 'nutritionist', body: 'Juliana, incluí mais fibras nos lanches e no jantar. Beba pelo menos 2 litros de água por dia e me conte como o intestino responder.', hours: 20, readHours: 18 },
  // Rafael
  { clientKey: 'rafael', from: 'nutritionist', body: 'Oi, Rafael! Estou montando seu cardápio com foco no controle glicêmico. Assim que finalizar, ele aparece aqui no aplicativo para você.', hours: 4, readHours: null },
  // Fernanda
  { clientKey: 'fernanda', from: 'nutritionist', body: 'Bem-vinda, Fernanda! Assim que os resultados dos exames chegarem, monto seu cardápio vegetariano. Enquanto isso, foque em manter as refeições em horários regulares.', hours: 24, readHours: null },
];

function nowISO() {
  return new Date().toISOString();
}

/**
 * Monta todos os documentos do seed (equivalente ao antigo seed SQLite, com os
 * mesmos IDs numéricos) para gravar em lote no Firestore ou na memória.
 */
function buildSeedWrites() {
  const now = nowISO();
  const writes = [];

  let userSeq = 0;
  let clientSeq = 0;
  let foodSeq = 0;
  let planSeq = 0;
  let mealSeq = 0;
  let itemSeq = 0;
  let optionSeq = 0;
  let optionItemSeq = 0;
  let messageSeq = 0;
  let weightSeq = 0;
  let completionSeq = 0;

  const add = (collection, id, data) => {
    writes.push({ op: 'set', collection, id: String(id), data });
  };

  // Conta superadmin (papel admin): cria e gerencia as contas de nutricionista
  const admin = {
    name: (process.env.SUPERADMIN_NAME || DEFAULT_SUPERADMIN.name).trim(),
    email: (process.env.SUPERADMIN_EMAIL || DEFAULT_SUPERADMIN.email).trim().toLowerCase(),
    password: process.env.SUPERADMIN_PASSWORD || DEFAULT_SUPERADMIN.password,
  };
  const adminId = ++userSeq;
  add(C.users, adminId, {
    id: adminId,
    name: admin.name,
    email: admin.email,
    emailLower: admin.email,
    passwordHash: bcrypt.hashSync(admin.password, 10),
    role: 'admin',
    avatarColor: DEFAULT_SUPERADMIN.avatarColor,
    createdAt: now,
    clientId: null,
  });

  // Usuária nutricionista (acessa o web admin)
  const nutritionistId = ++userSeq;
  const nutritionistEmail = 'nutri@nutriplano.app';
  add(C.users, nutritionistId, {
    id: nutritionistId,
    name: 'Dra. Marina Costa',
    email: nutritionistEmail,
    emailLower: nutritionistEmail,
    passwordHash: bcrypt.hashSync('nutri123', 10),
    role: 'nutritionist',
    avatarColor: 'emerald',
    createdAt: now,
    clientId: null,
  });

  // Alimentos
  const foodIds = new Map();
  for (const food of FOODS) {
    const foodId = ++foodSeq;
    const [
      name,
      category,
      unit,
      unitWeightG,
      cookingFactor,
      correctionFactor,
      kcal,
      protein,
      carbs,
      fat,
      fiber,
      pricePerKg,
      pricePerUnit,
      notes,
    ] = food;
    add(C.foods, foodId, {
      id: foodId,
      name,
      category,
      unit,
      unitWeightG,
      cookingFactor,
      correctionFactor,
      kcal,
      protein,
      carbs,
      fat,
      fiber,
      pricePerKg,
      pricePerUnit,
      notes,
    });
    foodIds.set(name, foodId);
  }

  // Clientes, usuários e medidas
  const clientIds = new Map();
  const userIds = new Map();
  const clientHash = bcrypt.hashSync('cliente123', 10);

  for (const seed of CLIENT_SEEDS) {
    const createdAt = timestampOffset(-45, 9, 0);
    const userId = ++userSeq;
    const clientId = ++clientSeq;
    userIds.set(seed.key, userId);
    clientIds.set(seed.key, clientId);

    add(C.users, userId, {
      id: userId,
      name: seed.name,
      email: seed.email,
      emailLower: seed.email.toLowerCase(),
      passwordHash: clientHash,
      role: 'client',
      avatarColor: seed.avatarColor,
      createdAt,
      clientId,
    });
    add(C.clients, clientId, {
      id: clientId,
      userId,
      name: seed.name,
      email: seed.email,
      avatarColor: seed.avatarColor,
      nutritionistId,
      phone: seed.phone,
      birthDate: seed.birthDate,
      sex: seed.sex,
      heightCm: seed.heightCm,
      goal: seed.goal,
      activityLevel: seed.activityLevel,
      mealsPerDay: seed.mealsPerDay,
      restrictions: seed.restrictions,
      notes: seed.notes,
      status: seed.status,
      createdAt,
    });

    for (const [offset, weightKg, waistCm] of seed.weights) {
      const date = dateOffset(offset);
      const weightId = ++weightSeq;
      add(C.weightLogs, `${clientId}_${date}`, {
        id: weightId,
        clientId,
        date,
        weightKg,
        waistCm,
        notes: null,
        createdAt: timestampOffset(offset, 7, 30),
      });
    }
  }

  // Planos, refeições, itens, opções e escolhas
  const planByClientKey = new Map();
  const allMeals = [];

  for (const seed of CLIENT_SEEDS) {
    if (!seed.plan) continue;
    const clientId = clientIds.get(seed.key);
    const planSeed = seed.plan;
    const created = timestampOffset(planSeed.startOffset - 2, 10, 0);
    const startDate = dateOffset(planSeed.startOffset);
    const planId = ++planSeq;
    planByClientKey.set(seed.key, { planId, status: planSeed.status });

    add(C.plans, planId, {
      id: planId,
      clientId,
      nutritionistId,
      name: planSeed.name,
      startDate,
      status: planSeed.status,
      mealsPerDay: planSeed.mealsPerDay,
      notes: planSeed.notes,
      createdAt: created,
      updatedAt: now,
      clientName: seed.name,
      clientEmail: seed.email,
      clientUserId: userIds.get(seed.key),
      clientNutritionistId: nutritionistId,
      clientDefaultMealsPerDay: seed.mealsPerDay,
    });

    const containerKeys = new Set();
    planSeed.days.forEach((day, weekday) => {
      for (const [slot, items] of Object.entries(day)) {
        const meta = SLOT_META[slot];
        if (!meta) continue;
        const guidance = GUIDANCE[seed.key]?.[slot] ?? '';
        const mealId = ++mealSeq;
        const mealDoc = {
          id: mealId,
          planId,
          weekday,
          slot,
          title: meta.label,
          time: meta.defaultTime,
          guidance,
          sortOrder: meta.sort,
        };
        add(C.planMeals, mealId, mealDoc);
        allMeals.push(mealDoc);
        containerKeys.add(`${weekday}:${slot}`);
        items.forEach(([foodName, amountG], index) => {
          const foodId = foodIds.get(foodName);
          if (!foodId) throw new Error(`Alimento não encontrado no seed: ${foodName}`);
          const itemId = ++itemSeq;
          add(C.planMealItems, itemId, {
            id: itemId,
            planId,
            mealId,
            foodId,
            amountG,
            note: '',
            sortOrder: index,
          });
        });
      }
    });

    // Opções por refeição e escolhas de exemplo do paciente (Semana A / Semana B).
    if (planSeed.options) {
      const optionIdsBySlot = new Map();

      for (const [slot, optionDefs] of Object.entries(planSeed.options)) {
        const meta = SLOT_META[slot];
        if (!meta) continue;
        for (let weekday = 0; weekday < 7; weekday += 1) {
          const key = `${weekday}:${slot}`;
          if (containerKeys.has(key)) continue;
          const mealId = ++mealSeq;
          const mealDoc = {
            id: mealId,
            planId,
            weekday,
            slot,
            title: meta.label,
            time: meta.defaultTime,
            guidance: '',
            sortOrder: meta.sort,
          };
          add(C.planMeals, mealId, mealDoc);
          allMeals.push(mealDoc);
          containerKeys.add(key);
        }

        const ids = [];
        optionDefs.forEach((optionDef, index) => {
          const optionId = ++optionSeq;
          add(C.planMealOptions, optionId, {
            id: optionId,
            planId,
            slot,
            title: optionDef.title,
            time: optionDef.time || meta.defaultTime,
            guidance: optionDef.guidance || '',
            sortOrder: index,
          });
          ids.push(optionId);
          optionDef.items.forEach(([foodName, amountG], itemIndex) => {
            const foodId = foodIds.get(foodName);
            if (!foodId) throw new Error(`Alimento não encontrado no seed: ${foodName}`);
            const optionItemId = ++optionItemSeq;
            add(C.planMealOptionItems, optionItemId, {
              id: optionItemId,
              planId,
              optionId,
              foodId,
              amountG,
              note: '',
              sortOrder: itemIndex,
            });
          });
        });
        optionIdsBySlot.set(slot, ids);
      }

      for (const [slot, weeks] of Object.entries(planSeed.choices || {})) {
        const ids = optionIdsBySlot.get(slot);
        if (!ids) continue;
        weeks.forEach((weekdayChoices, week) => {
          weekdayChoices.forEach((optionIndex, weekday) => {
            const optionId = ids[optionIndex];
            if (optionId == null) return;
            add(C.planMealChoices, `${planId}_${weekday}_${slot}_${week}`, {
              planId,
              clientId,
              weekday,
              slot,
              week,
              optionId,
              updatedAt: now,
            });
          });
        });
      }
    }
  }

  // Mensagens / orientações
  for (const message of MESSAGES) {
    const messageId = ++messageSeq;
    const senderId =
      message.from === 'nutritionist' ? nutritionistId : userIds.get(message.clientKey);
    add(C.messages, messageId, {
      id: messageId,
      clientId: clientIds.get(message.clientKey),
      senderId,
      body: message.body,
      createdAt: hoursAgo(message.hours),
      readAt: message.readHours == null ? null : hoursAgo(message.readHours),
    });
  }

  // Histórico de refeições concluídas nos últimos 7 dias
  for (const seed of CLIENT_SEEDS) {
    if (!seed.plan || seed.plan.status !== 'active' || !seed.adherence) continue;
    const clientId = clientIds.get(seed.key);
    const planInfo = planByClientKey.get(seed.key);
    for (let index = 0; index < 7; index += 1) {
      const offset = index - 6; // -6 ... 0 (hoje)
      const date = dateOffset(offset);
      const parsed = new Date();
      parsed.setDate(parsed.getDate() + offset);
      const weekday = isoWeekday(parsed.getDay());
      const meals = allMeals
        .filter((meal) => meal.planId === planInfo.planId && meal.weekday === weekday)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
      if (meals.length === 0) continue;
      const completedCount = Math.min(
        meals.length,
        Math.max(1, Math.round(meals.length * seed.adherence[index])),
      );
      for (let m = 0; m < completedCount; m += 1) {
        const meal = meals[m];
        const [hour, minute] = String(meal.time || '12:00').split(':').map(Number);
        const completionId = ++completionSeq;
        add(C.mealCompletions, `${clientId}_${meal.id}_${date}`, {
          id: completionId,
          clientId,
          planId: meal.planId,
          mealId: meal.id,
          date,
          completedAt: timestampOffset(offset, hour || 12, minute || 0),
        });
      }
    }
  }

  const counters = {
    [C.users]: userSeq,
    [C.clients]: clientSeq,
    [C.foods]: foodSeq,
    [C.plans]: planSeq,
    [C.planMeals]: mealSeq,
    [C.planMealItems]: itemSeq,
    [C.planMealOptions]: optionSeq,
    [C.planMealOptionItems]: optionItemSeq,
    [C.messages]: messageSeq,
    [C.weightLogs]: weightSeq,
  };

  add('meta', 'seed', {
    schemaVersion: 2,
    source: 'seed',
    seededAt: now,
    counters,
  });

  return {
    writes,
    counters,
    summary: {
      nutritionistId,
      foods: FOODS.length,
      clients: CLIENT_SEEDS.length,
      plans: planSeq,
    },
  };
}

async function seedDatabase() {
  await clearCollections(ALL_COLLECTIONS);
  const { writes, counters, summary } = buildSeedWrites();
  await commitWrites(writes);
  for (const [collection, value] of Object.entries(counters)) {
    await setCounter(collection, value);
  }
  return summary;
}

export async function seedIfEmpty() {
  // Conta qualquer documento existente (inclusive sobras de schema antigo) para
  // não sobrescrever um Firestore que ainda precisa ser migrado.
  const existing = await queryCollection(C.users);
  if (existing.length > 0) return { seeded: false };
  const summary = await seedDatabase();
  return { seeded: true, ...summary };
}

export async function resetAndSeed() {
  return seedDatabase();
}
