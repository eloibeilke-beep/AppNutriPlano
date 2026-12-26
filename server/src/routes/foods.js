import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireStaff } from '../auth.js';
import {
  createFoodRecord,
  deleteFoodRecord,
  findFoodByName,
  foodIsInUse,
  getFoodRow as findFoodRow,
  listFoodRows,
  updateFoodRecord,
} from '../repo.js';
import { optionalText, parseBody, parseId } from '../validate.js';

const router = Router();
router.use(requireAuth);

const nonNegative = (label, max = 100000) =>
  z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? 0 : Number(v)),
    z.number({ message: `${label} inválido.` }).min(0, `${label} não pode ser negativo.`).max(max, `${label} muito alto.`),
  );

const optionalPositive = (label, min, max) =>
  z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? null : Number(v)),
    z
      .number({ message: `${label} inválido.` })
      .min(min, `${label} deve ser no mínimo ${min}.`)
      .max(max, `${label} deve ser no máximo ${max}.`)
      .nullable(),
  );

const foodSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome do alimento.').max(120),
  category: z.string().trim().min(2, 'Informe a categoria.').max(60),
  unit: z.enum(['g', 'ml', 'un'], { message: 'Unidade inválida.' }),
  unitWeightG: optionalPositive('Peso por unidade', 1, 5000),
  cookingFactor: z.coerce
    .number({ message: 'Fator de cocção inválido.' })
    .min(0.1, 'O fator de cocção deve ser no mínimo 0,1.')
    .max(20, 'O fator de cocção deve ser no máximo 20.'),
  correctionFactor: z.coerce
    .number({ message: 'Fator de correção inválido.' })
    .min(1, 'O fator de correção deve ser no mínimo 1.')
    .max(20, 'O fator de correção deve ser no máximo 20.'),
  kcal: nonNegative('Calorias', 1000),
  protein: nonNegative('Proteínas', 100),
  carbs: nonNegative('Carboidratos', 100),
  fat: nonNegative('Gorduras', 100),
  fiber: nonNegative('Fibras', 100),
  pricePerKg: nonNegative('Preço por kg', 100000),
  pricePerUnit: nonNegative('Preço por unidade', 100000),
  notes: optionalText(500),
});

router.get('/', async (req, res) => {
  let foods = await listFoodRows();
  const search = String(req.query.search || '').trim().toLowerCase();
  if (search) {
    foods = foods.filter(
      (food) =>
        food.name.toLowerCase().includes(search) || String(food.category).toLowerCase().includes(search),
    );
  }
  res.json({ foods });
});

router.post('/', requireStaff, async (req, res) => {
  const data = parseBody(foodSchema, req, res);
  if (!data) return;
  const duplicate = await findFoodByName(data.name);
  if (duplicate) return res.status(409).json({ error: 'Já existe um alimento com este nome.' });

  const food = await createFoodRecord(data);
  res.status(201).json({ food });
});

router.put('/:id', requireStaff, async (req, res) => {
  const foodId = parseId(req.params.id);
  if (!foodId) return res.status(400).json({ error: 'Alimento inválido.' });
  if (!(await findFoodRow(foodId))) return res.status(404).json({ error: 'Alimento não encontrado.' });

  const data = parseBody(foodSchema, req, res);
  if (!data) return;
  const duplicate = await findFoodByName(data.name, foodId);
  if (duplicate) return res.status(409).json({ error: 'Já existe um alimento com este nome.' });

  const food = await updateFoodRecord(foodId, data);
  res.json({ food });
});

router.delete('/:id', requireStaff, async (req, res) => {
  const foodId = parseId(req.params.id);
  if (!foodId) return res.status(400).json({ error: 'Alimento inválido.' });
  if (!(await findFoodRow(foodId))) return res.status(404).json({ error: 'Alimento não encontrado.' });

  if (await foodIsInUse(foodId)) {
    return res.status(409).json({
      error: 'Este alimento está em uso em cardápios e não pode ser excluído. Edite-o ou remova-o dos cardápios primeiro.',
    });
  }
  await deleteFoodRecord(foodId);
  res.json({ ok: true });
});

export default router;
