import { describe, expect, it } from 'vitest';
import {
  addDaysISO,
  calcPurchaseForFood,
  calcShopping,
  countWeekdays,
  weekParityForDate,
} from '../src/calc.js';
import { PERIOD_DAYS, resolvePeriodDays } from '../src/shoppingService.js';

const gramFood = (overrides = {}) => ({
  id: 1,
  name: 'Arroz branco cozido',
  category: 'Grãos e cereais',
  unit: 'g',
  unitWeightG: null,
  cookingFactor: 1,
  correctionFactor: 1,
  kcal: 128,
  protein: 2.5,
  carbs: 28.1,
  fat: 0.2,
  fiber: 1.6,
  pricePerKg: 10,
  pricePerUnit: 0,
  ...overrides,
});

describe('countWeekdays', () => {
  it('conta cada dia da semana uma vez em 7 dias', () => {
    // 23/12/2026 é uma quarta-feira.
    const { counts, endDate } = countWeekdays('2026-12-23', 7);
    expect(counts).toEqual([1, 1, 1, 1, 1, 1, 1]);
    expect(endDate).toBe('2026-12-29');
  });

  it('conta cada dia da semana duas vezes em 14 dias', () => {
    const { counts, endDate } = countWeekdays('2026-12-23', 14);
    expect(counts).toEqual([2, 2, 2, 2, 2, 2, 2]);
    expect(endDate).toBe('2027-01-05');
  });

  it('soma 30 dias no período mensal, com 2 dias extras (quarta e quinta)', () => {
    // Índice: 0=segunda, 1=terça, 2=quarta, 3=quinta, 4=sexta, 5=sábado, 6=domingo.
    const { counts, endDate } = countWeekdays('2026-12-23', 30);
    expect(counts).toEqual([4, 4, 5, 5, 4, 4, 4]);
    expect(counts.reduce((sum, n) => sum + n, 0)).toBe(30);
    expect(endDate).toBe('2027-01-21');
  });

  it('atravessa a virada do ano corretamente', () => {
    const { counts, endDate } = countWeekdays('2026-12-28', 7);
    // 28/12/2026 é segunda-feira.
    expect(counts).toEqual([1, 1, 1, 1, 1, 1, 1]);
    expect(endDate).toBe('2027-01-03');
    expect(addDaysISO('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('rejeita data inválida', () => {
    expect(() => countWeekdays('2026-02-30', 7)).toThrow();
    expect(() => countWeekdays('23/12/2026', 7)).toThrow();
  });
});

describe('calcPurchaseForFood', () => {
  it('aplica FC e FCor: pronto ÷ FC × FCor = peso bruto', () => {
    const result = calcPurchaseForFood(
      gramFood({ cookingFactor: 2, correctionFactor: 1.1, pricePerKg: 20 }),
      200,
    );
    expect(result.rawCleanG).toBeCloseTo(100, 6);
    expect(result.grossG).toBeCloseTo(110, 6);
    expect(result.purchaseQty).toBe(110);
    expect(result.purchaseUnit).toBe('g');
    expect(result.purchaseWeightG).toBe(110);
    expect(result.cost).toBeCloseTo(2.2, 6);
  });

  it('arredonda gramas e mililitros para cima', () => {
    const result = calcPurchaseForFood(gramFood({ cookingFactor: 2, pricePerKg: 10 }), 101);
    // 101 ÷ 2 = 50,5 g → 51 g
    expect(result.grossG).toBeCloseTo(50.5, 6);
    expect(result.purchaseQty).toBe(51);
    expect(result.cost).toBeCloseTo(0.51, 6);

    const ml = calcPurchaseForFood(gramFood({ unit: 'ml', cookingFactor: 1, pricePerKg: 8 }), 250);
    expect(ml.purchaseUnit).toBe('ml');
    expect(ml.purchaseQty).toBe(250);
    expect(ml.cost).toBeCloseTo(2, 6);
  });

  it('garante pelo menos 1 unidade/grama quando o peso é muito pequeno', () => {
    const result = calcPurchaseForFood(gramFood({ cookingFactor: 10, pricePerKg: 10 }), 1);
    expect(result.purchaseQty).toBe(1);
    const unit = calcPurchaseForFood(
      gramFood({ unit: 'un', unitWeightG: 50, pricePerUnit: 2 }),
      5,
    );
    expect(unit.purchaseQty).toBe(1);
    expect(unit.cost).toBe(2);
  });

  it('calcula ovos por unidade com arredondamento para cima e custo por unidade', () => {
    const egg = gramFood({
      id: 2,
      name: 'Ovo de galinha cozido',
      unit: 'un',
      unitWeightG: 55,
      cookingFactor: 1.1,
      correctionFactor: 1.1,
      pricePerUnit: 0.8,
      pricePerKg: 0,
    });
    // 100 g prontos ÷ 1,1 = 90,909 g crus limpos × 1,1 = 100 g brutos → 100/55 = 1,82 → 2 unidades.
    const result = calcPurchaseForFood(egg, 100);
    expect(result.grossG).toBeCloseTo(100, 6);
    expect(result.purchaseQty).toBe(2);
    expect(result.purchaseUnit).toBe('un');
    expect(result.purchaseWeightG).toBe(110);
    expect(result.cost).toBeCloseTo(1.6, 6);
  });

  it('usa 100 g por unidade quando o alimento por unidade não tem peso cadastrado', () => {
    const result = calcPurchaseForFood(
      gramFood({ unit: 'un', unitWeightG: null, correctionFactor: 1.5, pricePerUnit: 3 }),
      100,
    );
    // 100 × 1,5 = 150 g brutos → 150/100 = 1,5 → 2 unidades.
    expect(result.purchaseQty).toBe(2);
    expect(result.purchaseWeightG).toBe(200);
    expect(result.cost).toBe(6);
  });

  it('trata fatores inválidos (zero/negativo) como 1', () => {
    const result = calcPurchaseForFood(
      gramFood({ cookingFactor: 0, correctionFactor: -2, pricePerKg: 10 }),
      150,
    );
    expect(result.rawCleanG).toBe(150);
    expect(result.grossG).toBe(150);
    expect(result.purchaseQty).toBe(150);
  });
});

describe('calcShopping', () => {
  const foods = {
    rice: gramFood({ id: 1, name: 'Arroz branco cozido', cookingFactor: 2.5, correctionFactor: 1, pricePerKg: 20 }),
    beans: gramFood({ id: 2, name: 'Feijão carioca cozido', category: 'Leguminosas', cookingFactor: 2.2, correctionFactor: 1, pricePerKg: 12 }),
    banana: gramFood({
      id: 3,
      name: 'Banana prata',
      category: 'Frutas',
      unit: 'un',
      unitWeightG: 80,
      cookingFactor: 1,
      correctionFactor: 1.3,
      pricePerUnit: 1.5,
      pricePerKg: 0,
    }),
  };

  const planMeals = [
    // Segunda-feira: almoço (arroz 250 g prontos + feijão 100 g prontos)
    {
      weekday: 0,
      items: [
        { amountG: 250, food: foods.rice },
        { amountG: 100, food: foods.beans },
      ],
    },
    // Quarta-feira: almoço igual
    {
      weekday: 2,
      items: [
        { amountG: 250, food: foods.rice },
        { amountG: 100, food: foods.beans },
      ],
    },
    // Todos os dias: banana 80 g prontos (1 unidade)
    ...Array.from({ length: 7 }, (_, weekday) => ({
      weekday,
      items: [{ amountG: 80, food: foods.banana }],
    })),
  ];

  it('soma apenas as ocorrências de cada dia da semana no período', () => {
    // Semana de 23/12/2026 (quarta) a 29/12/2026 (terça): 1 segunda e 1 quarta.
    const shopping = calcShopping(planMeals, { startDate: '2026-12-23', days: 7 });
    const rice = shopping.items.find((item) => item.foodId === 1);
    const beans = shopping.items.find((item) => item.foodId === 2);
    const banana = shopping.items.find((item) => item.foodId === 3);

    expect(shopping.items.map((item) => item.foodId)).toEqual([1, 2, 3]);
    expect(rice.cookedG).toBe(500);
    expect(rice.grossG).toBe(200); // 500 ÷ 2,5
    expect(rice.purchaseQty).toBe(200);
    expect(rice.cost).toBe(4); // 200 g × R$ 20/kg

    expect(beans.cookedG).toBe(200);
    expect(beans.grossG).toBeCloseTo(90.91, 2);

    expect(banana.cookedG).toBe(560); // 7 dias × 80 g
    expect(banana.grossG).toBeCloseTo(728, 6); // 560 × 1,3
    expect(banana.purchaseQty).toBe(10); // 728 ÷ 80 = 9,1 → 10 un
    expect(banana.purchaseWeightG).toBe(800);
    expect(banana.cost).toBe(15);

    expect(shopping.summary.totalItems).toBe(3);
    expect(shopping.summary.totalMeals).toBe(9); // 2 almoços + 7 bananas
    expect(shopping.summary.totalUnits).toBe(10);
    expect(shopping.summary.totalCost).toBeCloseTo(4 + 1.09 + 15, 1);
    expect(shopping.summary.avgKcalPerDay).toBeGreaterThan(0);
  });

  it('calcula quinzena e mês com o dobro e ~4,3x das ocorrências semanais', () => {
    const weekly = calcShopping(planMeals, { startDate: '2026-12-23', days: 7 });
    const biweekly = calcShopping(planMeals, { startDate: '2026-12-23', days: 14 });
    const monthly = calcShopping(planMeals, { startDate: '2026-12-23', days: 30 });

    const riceWeekly = weekly.items.find((item) => item.foodId === 1);
    const riceBiweekly = biweekly.items.find((item) => item.foodId === 1);
    const riceMonthly = monthly.items.find((item) => item.foodId === 1);

    expect(riceBiweekly.cookedG).toBe(riceWeekly.cookedG * 2);
    // 30 dias a partir de quarta: 4 segundas e 5 quartas → 9 almoços.
    expect(riceMonthly.cookedG).toBe(250 * 9);
    expect(biweekly.endDate).toBe('2027-01-05');
    expect(monthly.endDate).toBe('2027-01-21');
    expect(monthly.summary.totalCost).toBeGreaterThan(biweekly.summary.totalCost);
    expect(biweekly.summary.totalCost).toBeGreaterThan(weekly.summary.totalCost);
  });

  it('ignora refeições de dias da semana ausentes no período', () => {
    // Apenas 1 dia (23/12/2026, quarta): só o almoço de quarta entra; banana (todos os dias) entra 1 vez.
    const shopping = calcShopping(planMeals, { startDate: '2026-12-23', days: 1 });
    const rice = shopping.items.find((item) => item.foodId === 1);
    const banana = shopping.items.find((item) => item.foodId === 3);
    expect(rice.cookedG).toBe(250);
    expect(banana.cookedG).toBe(80);
    expect(shopping.summary.totalMeals).toBe(2);

    // 24/12/2026 (quinta) não tem almoço cadastrado: só a banana.
    const thursday = calcShopping(planMeals, { startDate: '2026-12-24', days: 1 });
    expect(thursday.items.map((item) => item.foodId)).toEqual([3]);
  });

  it('rejeita períodos inválidos', () => {
    expect(() => calcShopping(planMeals, { startDate: '2026-12-23', days: 0 })).toThrow();
    expect(() => calcShopping(planMeals, { startDate: '2026-12-23', days: 367 })).toThrow();
    expect(() => calcShopping(planMeals, { startDate: '2026-12-23', days: 7.5 })).toThrow();
  });

  it('conta opções da Semana A e da Semana B nas ocorrências certas', () => {
    const riceA = gramFood({ id: 10, name: 'Arroz da semana A' });
    const riceB = gramFood({ id: 11, name: 'Arroz da semana B' });
    const weeklyMeals = [
      { weekday: 0, week: 0, items: [{ amountG: 100, food: riceA }] },
      { weekday: 0, week: 1, items: [{ amountG: 50, food: riceB }] },
    ];

    // 23/12/2026 a 29/12/2026 (7 dias): segunda 28/12 é da Semana A.
    const weekly = calcShopping(weeklyMeals, {
      startDate: '2026-12-23',
      days: 7,
      anchorDate: '2026-12-23',
    });
    expect(weekly.summary.totalMeals).toBe(1);
    expect(weekly.items.find((item) => item.foodId === 10)?.cookedG).toBe(100);
    expect(weekly.items.find((item) => item.foodId === 11)).toBeUndefined();

    // 14 dias: segunda 28/12 (Semana A) e segunda 04/01 (Semana B).
    const biweekly = calcShopping(weeklyMeals, {
      startDate: '2026-12-23',
      days: 14,
      anchorDate: '2026-12-23',
    });
    expect(biweekly.summary.totalMeals).toBe(2);
    expect(biweekly.items.find((item) => item.foodId === 10)?.cookedG).toBe(100);
    expect(biweekly.items.find((item) => item.foodId === 11)?.cookedG).toBe(50);
  });
});

describe('weekParityForDate', () => {
  it('alterna Semana A (0) e Semana B (1) a cada 7 dias a partir da âncora', () => {
    const anchor = '2026-12-23';
    expect(weekParityForDate(anchor, '2026-12-23')).toBe(0);
    expect(weekParityForDate(anchor, '2026-12-29')).toBe(0);
    expect(weekParityForDate(anchor, '2026-12-30')).toBe(1);
    expect(weekParityForDate(anchor, '2027-01-05')).toBe(1);
    expect(weekParityForDate(anchor, '2027-01-06')).toBe(0);
    expect(weekParityForDate(anchor, '2026-12-01')).toBe(0);
  });
});

describe('resolvePeriodDays', () => {
  it('mapeia semanal, quinzenal e mensal para 7, 14 e 30 dias', () => {
    expect(PERIOD_DAYS).toEqual({ weekly: 7, biweekly: 14, monthly: 30 });
    expect(resolvePeriodDays({ period: 'weekly' })).toBe(7);
    expect(resolvePeriodDays({ period: 'biweekly' })).toBe(14);
    expect(resolvePeriodDays({ period: 'monthly' })).toBe(30);
  });

  it('aceita days personalizado e ignora valores inválidos', () => {
    expect(resolvePeriodDays({ days: '10' })).toBe(10);
    expect(resolvePeriodDays({ days: 0 })).toBeNull();
    expect(resolvePeriodDays({ days: 400 })).toBeNull();
    expect(resolvePeriodDays({ period: 'yearly' })).toBeNull();
    expect(resolvePeriodDays({ period: 'weekly', days: 10 })).toBe(7);
  });
});
