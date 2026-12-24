/**
 * Slots de refeição suportados pelo NutriPlano.
 * Cada paciente/cliente recebe entre 4 e 6 refeições por dia.
 */
export const SLOT_META = {
  breakfast: {
    key: 'breakfast',
    label: 'Café da manhã',
    period: 'Matutino',
    defaultTime: '07:30',
    sort: 0,
  },
  morning_snack: {
    key: 'morning_snack',
    label: 'Lanche da manhã',
    period: 'Matutino',
    defaultTime: '10:00',
    sort: 1,
  },
  lunch: {
    key: 'lunch',
    label: 'Almoço',
    period: 'Meio-dia',
    defaultTime: '12:30',
    sort: 2,
  },
  afternoon_snack: {
    key: 'afternoon_snack',
    label: 'Lanche da tarde',
    period: 'Vespertino',
    defaultTime: '16:00',
    sort: 3,
  },
  dinner: {
    key: 'dinner',
    label: 'Jantar',
    period: 'Noturno',
    defaultTime: '19:30',
    sort: 4,
  },
  supper: {
    key: 'supper',
    label: 'Ceia',
    period: 'Noturno',
    defaultTime: '22:00',
    sort: 5,
  },
};

export const SLOT_PRESETS = {
  4: ['breakfast', 'lunch', 'afternoon_snack', 'dinner'],
  5: ['breakfast', 'morning_snack', 'lunch', 'afternoon_snack', 'dinner'],
  6: ['breakfast', 'morning_snack', 'lunch', 'afternoon_snack', 'dinner', 'supper'],
};

export const PERIOD_ORDER = ['Matutino', 'Meio-dia', 'Vespertino', 'Noturno'];

export const MEALS_PER_DAY_OPTIONS = [4, 5, 6];

export function isValidMealsPerDay(value) {
  return MEALS_PER_DAY_OPTIONS.includes(Number(value));
}

export function slotsFor(mealsPerDay) {
  return SLOT_PRESETS[mealsPerDay] ?? SLOT_PRESETS[5];
}

export function metaForSlot(slot) {
  return SLOT_META[slot] ?? { key: slot, label: slot, period: 'Outro', defaultTime: '12:00', sort: 99 };
}

/** Converte domingo=0 do JS para segunda=0 ... domingo=6. */
export function isoWeekday(jsDay) {
  return (jsDay + 6) % 7;
}
