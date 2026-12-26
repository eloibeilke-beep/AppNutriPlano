import {
  commitWrites,
  deleteDoc,
  getDoc,
  isMemoryBackend,
  nextId,
  queryCollection,
  reserveIds,
  setDoc,
  updateDoc,
} from './store.js';
import {
  calcTotals,
  emptyTotals,
  mapClient,
  previewPurchase,
  todayISO,
} from './helpers.js';
import { SLOT_META, SLOT_PRESETS } from './mealSlots.js';
import { addDaysISO, formatISODate, parseISODate, round } from './calc.js';

/**
 * Repositório de dados do NutriPlano sobre o Cloud Firestore.
 *
 * Coleções principais (cada documento tem o ID numérico exposto pela API no
 * campo `id` e usa o mesmo valor como ID do documento):
 *   users, clients, foods, plans, planMeals, planMealItems,
 *   planMealOptions, planMealOptionItems, messages, weightLogs
 * Coleções com chave composta determinística:
 *   planMealChoices/{planId}_{weekday}_{slot}_{week}
 *   mealCompletions/{clientId}_{mealId}_{date}
 *   weightLogs/{clientId}_{date}
 * Contadores de IDs: counters/{collection}.
 */

export const C = {
  users: 'users',
  clients: 'clients',
  foods: 'foods',
  plans: 'plans',
  planMeals: 'planMeals',
  planMealItems: 'planMealItems',
  planMealOptions: 'planMealOptions',
  planMealOptionItems: 'planMealOptionItems',
  planMealChoices: 'planMealChoices',
  messages: 'messages',
  mealCompletions: 'mealCompletions',
  weightLogs: 'weightLogs',
};

export const NUMERIC_COLLECTIONS = [
  C.users,
  C.clients,
  C.foods,
  C.plans,
  C.planMeals,
  C.planMealItems,
  C.planMealOptions,
  C.planMealOptionItems,
  C.messages,
  C.weightLogs,
];

export const ALL_COLLECTIONS = [
  ...Object.values(C),
  'counters',
  'config',
  'meta',
  'shoppingLists',
];

export function nowISO() {
  return new Date().toISOString();
}

export function compareText(a, b) {
  return String(a || '').localeCompare(String(b || ''), 'pt-BR', { sensitivity: 'base' });
}

function byNumericId(a, b) {
  return Number(a.id || 0) - Number(b.id || 0);
}

// ---------------------------------------------------------------------------
// Alimentos (com cache curto em memória para reduzir leituras na hidratação)
// ---------------------------------------------------------------------------

const FOODS_TTL_MS = 15000;
let foodsCache = null;

export function invalidateFoodsCache() {
  foodsCache = null;
}

function foodFromDoc(doc) {
  return {
    id: Number(doc.id),
    name: doc.name,
    category: doc.category || 'Outros',
    unit: doc.unit || 'g',
    unitWeightG: doc.unitWeightG ?? null,
    cookingFactor: doc.cookingFactor ?? 1,
    correctionFactor: doc.correctionFactor ?? 1,
    kcal: doc.kcal ?? 0,
    protein: doc.protein ?? 0,
    carbs: doc.carbs ?? 0,
    fat: doc.fat ?? 0,
    fiber: doc.fiber ?? 0,
    pricePerKg: doc.pricePerKg ?? 0,
    pricePerUnit: doc.pricePerUnit ?? 0,
    notes: doc.notes ?? '',
  };
}

export async function listFoodRows() {
  if (foodsCache && foodsCache.expiresAt > Date.now()) return foodsCache.items;
  const docs = await queryCollection(C.foods);
  const items = docs
    .map(foodFromDoc)
    .sort((a, b) => compareText(a.category, b.category) || compareText(a.name, b.name));
  foodsCache = { items, expiresAt: Date.now() + FOODS_TTL_MS };
  return items;
}

export async function getFoodRow(foodId) {
  const id = Number(foodId);
  if (!Number.isFinite(id)) return null;
  const foods = await listFoodRows();
  const found = foods.find((food) => food.id === id);
  if (found) return found;
  const doc = await getDoc(C.foods, id);
  return doc ? foodFromDoc(doc) : null;
}

export async function findFoodByName(name, ignoreId = null) {
  const target = String(name || '').trim().toLowerCase();
  const foods = await listFoodRows();
  return (
    foods.find(
      (food) => food.name.toLowerCase() === target && (ignoreId == null || food.id !== Number(ignoreId)),
    ) ?? null
  );
}

export async function createFoodRecord(data) {
  const id = await nextId(C.foods);
  const doc = {
    id,
    name: data.name,
    category: data.category,
    unit: data.unit,
    unitWeightG: data.unitWeightG ?? null,
    cookingFactor: data.cookingFactor,
    correctionFactor: data.correctionFactor,
    kcal: data.kcal,
    protein: data.protein,
    carbs: data.carbs,
    fat: data.fat,
    fiber: data.fiber,
    pricePerKg: data.pricePerKg,
    pricePerUnit: data.pricePerUnit,
    notes: data.notes ?? '',
  };
  await setDoc(C.foods, id, doc);
  invalidateFoodsCache();
  return foodFromDoc(doc);
}

export async function updateFoodRecord(foodId, data) {
  await updateDoc(C.foods, foodId, {
    name: data.name,
    category: data.category,
    unit: data.unit,
    unitWeightG: data.unitWeightG ?? null,
    cookingFactor: data.cookingFactor,
    correctionFactor: data.correctionFactor,
    kcal: data.kcal,
    protein: data.protein,
    carbs: data.carbs,
    fat: data.fat,
    fiber: data.fiber,
    pricePerKg: data.pricePerKg,
    pricePerUnit: data.pricePerUnit,
    notes: data.notes ?? '',
  });
  invalidateFoodsCache();
  return getDoc(C.foods, String(foodId)).then((doc) => (doc ? foodFromDoc(doc) : null));
}

export async function deleteFoodRecord(foodId) {
  await deleteDoc(C.foods, foodId);
  invalidateFoodsCache();
}

export async function foodIsInUse(foodId) {
  const id = Number(foodId);
  const [mealItems, optionItems] = await Promise.all([
    queryCollection(C.planMealItems, { field: 'foodId', value: id }),
    queryCollection(C.planMealOptionItems, { field: 'foodId', value: id }),
  ]);
  return mealItems.length + optionItems.length > 0;
}

// ---------------------------------------------------------------------------
// Usuários e equipe
// ---------------------------------------------------------------------------

function userFromDoc(doc) {
  if (!doc) return null;
  return {
    id: Number(doc.id),
    name: doc.name,
    email: doc.email,
    emailLower: doc.emailLower || String(doc.email || '').toLowerCase(),
    passwordHash: doc.passwordHash || doc.password_hash || '',
    role: doc.role,
    avatarColor: doc.avatarColor || doc.avatar_color || 'emerald',
    createdAt: doc.createdAt || doc.created_at || new Date().toISOString(),
    clientId: doc.clientId == null ? null : Number(doc.clientId),
    firebaseUid: doc.firebaseUid || null,
    active: doc.active !== false, // padrão true; false = suspenso
  };
}

export async function getUserById(id) {
  if (id === null || id === undefined) return null;
  const numeric = Number(id);
  if (!Number.isFinite(numeric)) return null;
  return userFromDoc(await getDoc(C.users, numeric));
}

export async function listUsers() {
  const docs = await queryCollection(C.users);
  return docs.map(userFromDoc).filter((user) => Number.isFinite(user.id)).sort(byNumericId);
}

export async function findUserByEmail(email) {
  const lower = String(email || '').trim().toLowerCase();
  if (!lower) return null;
  const rows = await queryCollection(C.users, { field: 'emailLower', value: lower });
  if (rows.length > 0) return userFromDoc(rows[0]);
  // Compatibilidade com documentos antigos que ainda não tinham emailLower.
  const users = await listUsers();
  return users.find((user) => String(user.email || '').toLowerCase() === lower) ?? null;
}

export async function createUserRecord({
  name,
  email,
  passwordHash,
  role,
  avatarColor = 'emerald',
  createdAt = nowISO(),
  clientId = null,
}) {
  const id = await nextId(C.users);
  const lower = String(email || '').trim().toLowerCase();
  const doc = {
    id,
    name,
    email,
    emailLower: lower,
    passwordHash,
    role,
    avatarColor,
    createdAt,
    clientId,
  };
  await setDoc(C.users, id, doc);
  return userFromDoc(doc);
}

export async function updateUserRecord(id, patch) {
  const next = { ...patch };
  if (next.email !== undefined) {
    next.email = String(next.email).trim();
    next.emailLower = next.email.toLowerCase();
  }
  await updateDoc(C.users, id, next);
  return getUserById(id);
}

export async function deleteUserRecord(id) {
  await deleteDoc(C.users, id);
}

export async function getClientIdForUser(user) {
  if (!user || user.role !== 'client') return null;
  if (user.clientId != null) return Number(user.clientId);
  const rows = await queryCollection(C.clients, { field: 'userId', value: Number(user.id) });
  return rows.length > 0 ? Number(rows[0].id) : null;
}

export async function listStaffRows() {
  const [users, clients, plans] = await Promise.all([
    listUsers(),
    queryCollection(C.clients),
    queryCollection(C.plans),
  ]);
  const clientsByNutritionist = new Map();
  for (const client of clients) {
    const key = Number(client.nutritionistId);
    clientsByNutritionist.set(key, (clientsByNutritionist.get(key) || 0) + 1);
  }
  const activePlansByNutritionist = new Map();
  for (const plan of plans) {
    if (plan.status !== 'active') continue;
    const key = Number(plan.nutritionistId);
    activePlansByNutritionist.set(key, (activePlansByNutritionist.get(key) || 0) + 1);
  }
  return users
    .filter((user) => user.role === 'admin' || user.role === 'nutritionist')
    .map((user) => ({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      avatarColor: user.avatarColor,
      createdAt: user.createdAt,
      active: user.active,
      clientsCount: clientsByNutritionist.get(user.id) || 0,
      activePlansCount: activePlansByNutritionist.get(user.id) || 0,
    }))
    .sort((a, b) => {
      const roleDiff = (a.role === 'admin' ? 0 : 1) - (b.role === 'admin' ? 0 : 1);
      if (roleDiff !== 0) return roleDiff;
      return compareText(a.name, b.name) || a.id - b.id;
    });
}

export async function getStaffRow(id) {
  const rows = await listStaffRows();
  return rows.find((row) => row.id === Number(id)) ?? null;
}

// ---------------------------------------------------------------------------
// Pacientes
// ---------------------------------------------------------------------------

function clientRowFromDoc(doc) {
  if (!doc) return null;
  return {
    id: Number(doc.id),
    userId: Number(doc.userId),
    name: doc.name || '',
    email: doc.email || '',
    avatarColor: doc.avatarColor || 'emerald',
    nutritionistId: Number(doc.nutritionistId),
    phone: doc.phone || '',
    birthDate: doc.birthDate || '',
    sex: doc.sex || '',
    heightCm: doc.heightCm ?? null,
    goal: doc.goal || '',
    activityLevel: doc.activityLevel || '',
    mealsPerDay: Number(doc.mealsPerDay),
    restrictions: doc.restrictions || '',
    notes: doc.notes || '',
    status: doc.status || 'onboarding',
    createdAt: doc.createdAt || new Date().toISOString(),
  };
}

export async function getClientRow(clientId) {
  const id = Number(clientId);
  if (!Number.isFinite(id)) return null;
  return clientRowFromDoc(await getDoc(C.clients, id));
}

export async function listClientRows(nutritionistId, includeAll = false) {
  const docs = includeAll
    ? await queryCollection(C.clients)
    : await queryCollection(C.clients, { field: 'nutritionistId', value: Number(nutritionistId) });
  return docs
    .map(clientRowFromDoc)
    .filter(Boolean)
    .sort(
      (a, b) =>
        String(b.createdAt).localeCompare(String(a.createdAt)) ||
        b.id - a.id,
    );
}

export async function createClientWithUser({
  name,
  email,
  passwordHash,
  avatarColor,
  nutritionistId,
  fields,
  initialWeightKg = null,
  createdAt = nowISO(),
}) {
  const lower = String(email).trim().toLowerCase();
  const { last: userId } = await reserveIds(C.users, 1);
  const { last: clientId } = await reserveIds(C.clients, 1);

  const weightDate = todayISO();
  let weightId = null;
  if (initialWeightKg != null) {
    const reserved = await reserveIds(C.weightLogs, 1);
    weightId = reserved.last;
  }

  const userDoc = {
    id: userId,
    name,
    email: lower,
    emailLower: lower,
    passwordHash,
    role: 'client',
    avatarColor,
    createdAt,
    clientId,
  };
  const clientDoc = {
    id: clientId,
    userId,
    name,
    email: lower,
    avatarColor,
    nutritionistId: Number(nutritionistId),
    phone: fields.phone ?? '',
    birthDate: fields.birthDate ?? null,
    sex: fields.sex ?? null,
    heightCm: fields.heightCm ?? null,
    goal: fields.goal ?? '',
    activityLevel: fields.activityLevel ?? null,
    mealsPerDay: Number(fields.mealsPerDay ?? 5),
    restrictions: fields.restrictions ?? '',
    notes: fields.notes ?? '',
    status: fields.status || 'onboarding',
    createdAt,
  };

  const writes = [
    { op: 'set', collection: C.users, id: String(userId), data: userDoc },
    { op: 'set', collection: C.clients, id: String(clientId), data: clientDoc },
  ];
  if (weightId != null) {
    writes.push({
      op: 'set',
      collection: C.weightLogs,
      id: `${clientId}_${weightDate}`,
      data: {
        id: weightId,
        clientId,
        date: weightDate,
        weightKg: Number(initialWeightKg),
        waistCm: null,
        notes: 'Peso inicial',
        createdAt,
      },
    });
  }
  await commitWrites(writes);
  return clientId;
}

export async function updateClientRecord(clientRow, data) {
  const email = String(data.email).trim().toLowerCase();
  const clientPatch = {
    name: data.name,
    email,
    phone: data.phone ?? '',
    birthDate: data.birthDate ?? null,
    sex: data.sex || null,
    heightCm: data.heightCm ?? null,
    goal: data.goal ?? '',
    activityLevel: data.activityLevel || null,
    mealsPerDay: Number(data.mealsPerDay),
    restrictions: data.restrictions ?? '',
    notes: data.notes ?? '',
    status: data.status || clientRow.status,
  };

  const planDocs = await queryCollection(C.plans, { field: 'clientId', value: clientRow.id });
  const writes = [
    {
      op: 'update',
      collection: C.users,
      id: String(clientRow.userId),
      data: { name: data.name, email, emailLower: email },
    },
    {
      op: 'update',
      collection: C.clients,
      id: String(clientRow.id),
      data: clientPatch,
    },
  ];
  for (const plan of planDocs) {
    writes.push({
      op: 'update',
      collection: C.plans,
      id: String(plan.id),
      data: {
        clientName: data.name,
        clientEmail: email,
        clientDefaultMealsPerDay: Number(data.mealsPerDay),
      },
    });
  }
  await commitWrites(writes);
}

/**
 * Troca a nutricionista responsável pelo paciente sem migrar o cardápio.
 * O plano ativo é arquivado e permanece com a nutricionista anterior; o
 * paciente fica sem plano ativo até a nova responsável publicar um novo.
 */
export async function transferClientNutritionist(clientId, nutritionistId) {
  const now = nowISO();
  const planDocs = await queryCollection(C.plans, { field: 'clientId', value: Number(clientId) });
  const writes = [
    {
      op: 'update',
      collection: C.clients,
      id: String(clientId),
      data: { nutritionistId: Number(nutritionistId) },
    },
  ];
  for (const plan of planDocs) {
    const patch = { clientNutritionistId: Number(nutritionistId) };
    if (plan.status === 'active') {
      patch.status = 'archived';
      patch.updatedAt = now;
    }
    writes.push({ op: 'update', collection: C.plans, id: String(plan.id), data: patch });
  }
  await commitWrites(writes);
}

export async function getWeightRows(clientId) {
  const docs = await queryCollection(C.weightLogs, { field: 'clientId', value: Number(clientId) });
  return docs
    .map((doc) => ({
      id: Number(doc.id),
      date: doc.date,
      weightKg: doc.weightKg,
      waistCm: doc.waistCm ?? null,
      notes: doc.notes ?? null,
    }))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || byNumericId(a, b));
}

export async function upsertWeightLog(clientId, data) {
  const id = Number(clientId);
  const docId = `${id}_${data.date}`;
  const existing = await getDoc(C.weightLogs, docId);
  if (existing) {
    await updateDoc(C.weightLogs, docId, {
      weightKg: Number(data.weightKg),
      waistCm: data.waistCm ?? null,
      notes: data.notes ?? null,
    });
  } else {
    const weightId = await nextId(C.weightLogs);
    await setDoc(C.weightLogs, docId, {
      id: weightId,
      clientId: id,
      date: data.date,
      weightKg: Number(data.weightKg),
      waistCm: data.waistCm ?? null,
      notes: data.notes ?? null,
      createdAt: nowISO(),
    });
  }
  return getWeightRows(id);
}

// ---------------------------------------------------------------------------
// Planos
// ---------------------------------------------------------------------------

function planRowFromDoc(doc) {
  if (!doc) return null;
  return {
    id: Number(doc.id),
    clientId: Number(doc.clientId),
    nutritionistId: Number(doc.nutritionistId),
    name: doc.name,
    startDate: doc.startDate,
    status: doc.status,
    mealsPerDay: Number(doc.mealsPerDay),
    notes: doc.notes || '',
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    clientName: doc.clientName || '',
    clientEmail: doc.clientEmail || '',
    clientUserId: doc.clientUserId == null ? null : Number(doc.clientUserId),
    clientNutritionistId:
      doc.clientNutritionistId == null ? null : Number(doc.clientNutritionistId),
    clientDefaultMealsPerDay:
      doc.clientDefaultMealsPerDay == null ? null : Number(doc.clientDefaultMealsPerDay),
  };
}

export async function getPlanRow(planId) {
  const id = Number(planId);
  if (!Number.isFinite(id)) return null;
  return planRowFromDoc(await getDoc(C.plans, id));
}

function planStatusRank(status) {
  if (status === 'active') return 0;
  if (status === 'draft') return 1;
  return 2;
}

export async function listPlanRows(clientId = null, nutritionistId = null, includeAll = false) {
  let docs;
  if (clientId != null) {
    docs = await queryCollection(C.plans, { field: 'clientId', value: Number(clientId) });
  } else if (!includeAll && nutritionistId != null) {
    docs = await queryCollection(C.plans, { field: 'nutritionistId', value: Number(nutritionistId) });
  } else {
    docs = await queryCollection(C.plans);
  }
  return docs
    .map(planRowFromDoc)
    .filter((row) => {
      if (!row) return false;
      if (clientId != null && row.clientId !== Number(clientId)) return false;
      if (!includeAll && nutritionistId != null && row.nutritionistId !== Number(nutritionistId)) {
        return false;
      }
      return true;
    })
    .sort(
      (a, b) =>
        planStatusRank(a.status) - planStatusRank(b.status) ||
        String(b.updatedAt).localeCompare(String(a.updatedAt)) ||
        b.id - a.id,
    );
}

export async function getActivePlanRow(clientId, nutritionistId = null) {
  const docs = await queryCollection(C.plans, { field: 'clientId', value: Number(clientId) });
  const active = docs
    .map(planRowFromDoc)
    .filter(
      (row) =>
        row &&
        row.status === 'active' &&
        (nutritionistId == null || row.nutritionistId === Number(nutritionistId)),
    )
    .sort(
      (a, b) =>
        String(b.updatedAt).localeCompare(String(a.updatedAt)) ||
        b.id - a.id,
    );
  return active[0] ?? null;
}

export async function createPlanForClient(clientRow, data) {
  const now = nowISO();
  const writes = [];

  if (data.status === 'active') {
    const existing = await queryCollection(C.plans, { field: 'clientId', value: clientRow.id });
    for (const plan of existing) {
      if (plan.status === 'active') {
        writes.push({
          op: 'update',
          collection: C.plans,
          id: String(plan.id),
          data: { status: 'archived', updatedAt: now },
        });
      }
    }
  }

  writes.push({
    op: 'update',
    collection: C.clients,
    id: String(clientRow.id),
    data: { mealsPerDay: Number(data.mealsPerDay), ...(data.status === 'active' ? { status: 'active' } : {}) },
  });

  const planId = await nextId(C.plans);
  writes.push({
    op: 'set',
    collection: C.plans,
    id: String(planId),
    data: {
      id: planId,
      clientId: clientRow.id,
      nutritionistId: clientRow.nutritionistId,
      name: data.name,
      startDate: data.startDate,
      status: data.status,
      mealsPerDay: Number(data.mealsPerDay),
      notes: data.notes ?? '',
      createdAt: now,
      updatedAt: now,
      clientName: clientRow.name,
      clientEmail: clientRow.email,
      clientUserId: clientRow.userId,
      clientNutritionistId: clientRow.nutritionistId,
      clientDefaultMealsPerDay: clientRow.mealsPerDay,
    },
  });
  await commitWrites(writes);
  return planId;
}

export async function updatePlanRecord(current, data) {
  const now = nowISO();
  const newMealsPerDay = data.mealsPerDay ?? current.mealsPerDay;
  const newStatus = data.status ?? current.status;
  const writes = [];
  let removedMeals = 0;

  if (newMealsPerDay !== current.mealsPerDay) {
    const allowed = new Set(SLOT_PRESETS[newMealsPerDay] ?? []);
    const [meals, items, options, optionItems, choices, completions] = await Promise.all([
      queryCollection(C.planMeals, { field: 'planId', value: current.id }),
      queryCollection(C.planMealItems, { field: 'planId', value: current.id }),
      queryCollection(C.planMealOptions, { field: 'planId', value: current.id }),
      queryCollection(C.planMealOptionItems, { field: 'planId', value: current.id }),
      queryCollection(C.planMealChoices, { field: 'planId', value: current.id }),
      queryCollection(C.mealCompletions, { field: 'planId', value: current.id }),
    ]);

    const removedOptions = options.filter((option) => !allowed.has(option.slot));
    const removedOptionIds = new Set(removedOptions.map((option) => Number(option.id)));
    for (const option of removedOptions) {
      writes.push({ op: 'delete', collection: C.planMealOptions, id: option._docId });
    }
    for (const item of optionItems) {
      if (removedOptionIds.has(Number(item.optionId))) {
        writes.push({ op: 'delete', collection: C.planMealOptionItems, id: item._docId });
      }
    }
    for (const choice of choices) {
      if (!allowed.has(choice.slot) || removedOptionIds.has(Number(choice.optionId))) {
        writes.push({ op: 'delete', collection: C.planMealChoices, id: choice._docId });
      }
    }

    const removedMealDocs = meals.filter((meal) => !allowed.has(meal.slot));
    const removedMealIds = new Set(removedMealDocs.map((meal) => Number(meal.id)));
    removedMeals = removedMealDocs.length;
    for (const meal of removedMealDocs) {
      writes.push({ op: 'delete', collection: C.planMeals, id: meal._docId });
    }
    for (const item of items) {
      if (removedMealIds.has(Number(item.mealId))) {
        writes.push({ op: 'delete', collection: C.planMealItems, id: item._docId });
      }
    }
    for (const completion of completions) {
      if (removedMealIds.has(Number(completion.mealId))) {
        writes.push({ op: 'delete', collection: C.mealCompletions, id: completion._docId });
      }
    }
    writes.push({
      op: 'update',
      collection: C.clients,
      id: String(current.clientId),
      data: { mealsPerDay: newMealsPerDay },
    });
  }

  if (newStatus === 'active' && current.status !== 'active') {
    const plans = await queryCollection(C.plans, { field: 'clientId', value: current.clientId });
    for (const plan of plans) {
      if (plan.status === 'active' && Number(plan.id) !== current.id) {
        writes.push({
          op: 'update',
          collection: C.plans,
          id: String(plan.id),
          data: { status: 'archived', updatedAt: now },
        });
      }
    }
    writes.push({
      op: 'update',
      collection: C.clients,
      id: String(current.clientId),
      data: { status: 'active' },
    });
  }

  writes.push({
    op: 'update',
    collection: C.plans,
    id: String(current.id),
    data: {
      name: data.name ?? current.name,
      startDate: data.startDate ?? current.startDate,
      mealsPerDay: newMealsPerDay,
      notes: data.notes ?? current.notes,
      status: newStatus,
      updatedAt: now,
      clientDefaultMealsPerDay: newMealsPerDay,
    },
  });

  await commitWrites(writes);
  return { removedMeals };
}

export async function deletePlanCascade(planId) {
  const id = Number(planId);
  const collections = [
    C.planMeals,
    C.planMealItems,
    C.planMealOptions,
    C.planMealOptionItems,
    C.planMealChoices,
    C.mealCompletions,
  ];
  const results = await Promise.all(
    collections.map((collection) => queryCollection(collection, { field: 'planId', value: id })),
  );
  const writes = [{ op: 'delete', collection: C.plans, id: String(id) }];
  collections.forEach((collection, index) => {
    for (const row of results[index]) {
      writes.push({ op: 'delete', collection, id: row._docId });
    }
  });
  await commitWrites(writes);
}

export async function touchPlan(planId) {
  await updateDoc(C.plans, planId, { updatedAt: nowISO() });
  return hydratePlan(planId);
}

// ---------------------------------------------------------------------------
// Refeições, itens, opções e escolhas
// ---------------------------------------------------------------------------

function sortMeals(rows) {
  return rows.sort(
    (a, b) =>
      Number(a.weekday) - Number(b.weekday) ||
      Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0) ||
      byNumericId(a, b),
  );
}

export async function getMealRow(mealId) {
  const id = Number(mealId);
  if (!Number.isFinite(id)) return null;
  const doc = await getDoc(C.planMeals, id);
  if (!doc) return null;
  return {
    id: Number(doc.id),
    planId: Number(doc.planId),
    weekday: Number(doc.weekday),
    slot: doc.slot,
    title: doc.title,
    time: doc.time,
    guidance: doc.guidance || '',
    sortOrder: Number(doc.sortOrder ?? 0),
  };
}

export async function listPlanMealsRaw(planId) {
  const docs = await queryCollection(C.planMeals, { field: 'planId', value: Number(planId) });
  return sortMeals(
    docs.map((doc) => ({
      id: Number(doc.id),
      planId: Number(doc.planId),
      weekday: Number(doc.weekday),
      slot: doc.slot,
      title: doc.title,
      time: doc.time,
      guidance: doc.guidance || '',
      sortOrder: Number(doc.sortOrder ?? 0),
    })),
  );
}

export async function createMealRecord(planId, data, meta) {
  const id = await nextId(C.planMeals);
  const doc = {
    id,
    planId: Number(planId),
    weekday: Number(data.weekday),
    slot: data.slot,
    title: data.title || meta.label,
    time: data.time || meta.defaultTime,
    guidance: data.guidance || '',
    sortOrder: meta.sort,
  };
  await setDoc(C.planMeals, id, doc);
  return id;
}

export async function updateMealRecord(meal, data) {
  await updateDoc(C.planMeals, meal.id, {
    title: data.title ?? meal.title,
    time: data.time ?? meal.time,
    guidance: data.guidance ?? meal.guidance ?? '',
  });
}

export async function deleteMealCascade(meal) {
  const [items, completions] = await Promise.all([
    queryCollection(C.planMealItems, { field: 'mealId', value: meal.id }),
    queryCollection(C.mealCompletions, { field: 'planId', value: meal.planId }),
  ]);
  const writes = [{ op: 'delete', collection: C.planMeals, id: String(meal.id) }];
  for (const item of items) {
    writes.push({ op: 'delete', collection: C.planMealItems, id: item._docId });
  }
  for (const completion of completions) {
    if (Number(completion.mealId) === meal.id) {
      writes.push({ op: 'delete', collection: C.mealCompletions, id: completion._docId });
    }
  }
  await commitWrites(writes);
}

export async function getItemRow(itemId) {
  const id = Number(itemId);
  if (!Number.isFinite(id)) return null;
  const doc = await getDoc(C.planMealItems, id);
  if (!doc) return null;
  return {
    id: Number(doc.id),
    planId: Number(doc.planId),
    mealId: Number(doc.mealId),
    foodId: Number(doc.foodId),
    amountG: Number(doc.amountG),
    note: doc.note || '',
    sortOrder: Number(doc.sortOrder ?? 0),
  };
}

export async function listPlanItemsRaw(planId) {
  const docs = await queryCollection(C.planMealItems, { field: 'planId', value: Number(planId) });
  return docs
    .map((doc) => ({
      id: Number(doc.id),
      planId: Number(doc.planId),
      mealId: Number(doc.mealId),
      foodId: Number(doc.foodId),
      amountG: Number(doc.amountG),
      note: doc.note || '',
      sortOrder: Number(doc.sortOrder ?? 0),
    }))
    .sort((a, b) => a.sortOrder - b.sortOrder || byNumericId(a, b));
}

export async function listMealItemsByMeal(mealId) {
  const docs = await queryCollection(C.planMealItems, { field: 'mealId', value: Number(mealId) });
  return docs.map((doc) => ({
    id: Number(doc.id),
    planId: Number(doc.planId),
    mealId: Number(doc.mealId),
    foodId: Number(doc.foodId),
    amountG: Number(doc.amountG),
    note: doc.note || '',
    sortOrder: Number(doc.sortOrder ?? 0),
  }));
}

export async function createMealItemRecord(meal, data) {
  const existing = await listMealItemsByMeal(meal.id);
  const maxOrder = existing.reduce((max, item) => Math.max(max, Number(item.sortOrder) || 0), 0);
  const id = await nextId(C.planMealItems);
  await setDoc(C.planMealItems, id, {
    id,
    planId: meal.planId,
    mealId: meal.id,
    foodId: Number(data.foodId),
    amountG: Number(data.amountG),
    note: data.note ?? '',
    sortOrder: maxOrder + 1,
  });
  return id;
}

export async function updateMealItemRecord(item, data) {
  await updateDoc(C.planMealItems, item.id, {
    amountG: Number(data.amountG),
    note: data.note ?? item.note ?? '',
  });
}

export async function deleteMealItemRecord(item) {
  await deleteDoc(C.planMealItems, item.id);
}

export async function getOptionRow(optionId) {
  const id = Number(optionId);
  if (!Number.isFinite(id)) return null;
  const doc = await getDoc(C.planMealOptions, id);
  if (!doc) return null;
  return {
    id: Number(doc.id),
    planId: Number(doc.planId),
    slot: doc.slot,
    title: doc.title,
    time: doc.time || '',
    guidance: doc.guidance || '',
    sortOrder: Number(doc.sortOrder ?? 0),
  };
}

export async function listPlanOptionsRaw(planId) {
  const docs = await queryCollection(C.planMealOptions, { field: 'planId', value: Number(planId) });
  return docs
    .map((doc) => ({
      id: Number(doc.id),
      planId: Number(doc.planId),
      slot: doc.slot,
      title: doc.title,
      time: doc.time || '',
      guidance: doc.guidance || '',
      sortOrder: Number(doc.sortOrder ?? 0),
    }))
    .sort(
      (a, b) =>
        String(a.slot).localeCompare(String(b.slot)) ||
        a.sortOrder - b.sortOrder ||
        byNumericId(a, b),
    );
}

export async function slotHasOptions(planId, slot) {
  const options = await listPlanOptionsRaw(planId);
  return options.some((option) => option.slot === slot);
}

async function ensureSlotContainers(planId, slot) {
  const meta = SLOT_META[slot];
  if (!meta) return [];
  const meals = await listPlanMealsRaw(planId);
  const existingWeekdays = new Set(
    meals.filter((meal) => meal.slot === slot).map((meal) => Number(meal.weekday)),
  );
  const missing = [];
  for (let weekday = 0; weekday < 7; weekday += 1) {
    if (!existingWeekdays.has(weekday)) missing.push(weekday);
  }
  if (missing.length === 0) return [];
  const { first } = await reserveIds(C.planMeals, missing.length);
  const writes = missing.map((weekday, index) => ({
    op: 'set',
    collection: C.planMeals,
    id: String(first + index),
    data: {
      id: first + index,
      planId: Number(planId),
      weekday,
      slot,
      title: meta.label,
      time: meta.defaultTime,
      guidance: '',
      sortOrder: meta.sort,
    },
  }));
  await commitWrites(writes);
  return missing;
}

export async function createMealOptionRecord(planRow, data, sortOrder, meta) {
  await ensureSlotContainers(planRow.id, data.slot);
  const optionId = await nextId(C.planMealOptions);
  await setDoc(C.planMealOptions, optionId, {
    id: optionId,
    planId: planRow.id,
    slot: data.slot,
    title: data.title,
    time: data.time || meta.defaultTime,
    guidance: data.guidance || '',
    sortOrder,
  });
  return optionId;
}

export async function updateMealOptionRecord(option, patch) {
  await updateDoc(C.planMealOptions, option.id, {
    title: patch.title,
    time: patch.time,
    guidance: patch.guidance,
  });
}

export async function deleteMealOptionCascade(planRow, option) {
  const [optionItems, choices, options, meals, allItems, completions] = await Promise.all([
    queryCollection(C.planMealOptionItems, { field: 'planId', value: planRow.id }),
    queryCollection(C.planMealChoices, { field: 'planId', value: planRow.id }),
    listPlanOptionsRaw(planRow.id),
    listPlanMealsRaw(planRow.id),
    listPlanItemsRaw(planRow.id),
    queryCollection(C.mealCompletions, { field: 'planId', value: planRow.id }),
  ]);

  const writes = [];
  for (const item of optionItems) {
    if (Number(item.optionId) === option.id) {
      writes.push({ op: 'delete', collection: C.planMealOptionItems, id: item._docId });
    }
  }
  for (const choice of choices) {
    if (Number(choice.optionId) === option.id) {
      writes.push({ op: 'delete', collection: C.planMealChoices, id: choice._docId });
    }
  }
  writes.push({ op: 'delete', collection: C.planMealOptions, id: String(option.id) });

  const remainingForSlot = options.some(
    (entry) => entry.id !== option.id && entry.slot === option.slot,
  );
  if (!remainingForSlot) {
    const meta = SLOT_META[option.slot];
    const withItems = new Set(allItems.map((item) => Number(item.mealId)));
    const orphanMeals = meals.filter(
      (meal) =>
        meal.slot === option.slot &&
        !withItems.has(meal.id) &&
        meta &&
        meal.title === meta.label &&
        meal.time === meta.defaultTime &&
        !(meal.guidance || ''),
    );
    const orphanIds = new Set(orphanMeals.map((meal) => meal.id));
    for (const meal of orphanMeals) {
      writes.push({ op: 'delete', collection: C.planMeals, id: String(meal.id) });
    }
    for (const completion of completions) {
      if (orphanIds.has(Number(completion.mealId))) {
        writes.push({ op: 'delete', collection: C.mealCompletions, id: completion._docId });
      }
    }
  }
  await commitWrites(writes);
}

export async function getOptionItemRow(itemId) {
  const id = Number(itemId);
  if (!Number.isFinite(id)) return null;
  const doc = await getDoc(C.planMealOptionItems, id);
  if (!doc) return null;
  return {
    id: Number(doc.id),
    planId: Number(doc.planId),
    optionId: Number(doc.optionId),
    foodId: Number(doc.foodId),
    amountG: Number(doc.amountG),
    note: doc.note || '',
    sortOrder: Number(doc.sortOrder ?? 0),
  };
}

export async function listPlanOptionItemsRaw(planId) {
  const docs = await queryCollection(C.planMealOptionItems, {
    field: 'planId',
    value: Number(planId),
  });
  return docs
    .map((doc) => ({
      id: Number(doc.id),
      planId: Number(doc.planId),
      optionId: Number(doc.optionId),
      foodId: Number(doc.foodId),
      amountG: Number(doc.amountG),
      note: doc.note || '',
      sortOrder: Number(doc.sortOrder ?? 0),
    }))
    .sort((a, b) => a.sortOrder - b.sortOrder || byNumericId(a, b));
}

export async function listOptionItemsByOption(optionId) {
  const docs = await queryCollection(C.planMealOptionItems, {
    field: 'optionId',
    value: Number(optionId),
  });
  return docs.map((doc) => ({
    id: Number(doc.id),
    planId: Number(doc.planId),
    optionId: Number(doc.optionId),
    foodId: Number(doc.foodId),
    amountG: Number(doc.amountG),
    note: doc.note || '',
    sortOrder: Number(doc.sortOrder ?? 0),
  }));
}

export async function createOptionItemRecord(option, data) {
  const existing = await listOptionItemsByOption(option.id);
  const maxOrder = existing.reduce((max, item) => Math.max(max, Number(item.sortOrder) || 0), 0);
  const id = await nextId(C.planMealOptionItems);
  await setDoc(C.planMealOptionItems, id, {
    id,
    planId: option.planId,
    optionId: option.id,
    foodId: Number(data.foodId),
    amountG: Number(data.amountG),
    note: data.note ?? '',
    sortOrder: maxOrder + 1,
  });
  return id;
}

export async function updateOptionItemRecord(item, data) {
  await updateDoc(C.planMealOptionItems, item.id, {
    amountG: Number(data.amountG),
    note: data.note ?? item.note ?? '',
  });
}

export async function deleteOptionItemRecord(item) {
  await deleteDoc(C.planMealOptionItems, item.id);
}

export async function listPlanChoices(planId) {
  const docs = await queryCollection(C.planMealChoices, { field: 'planId', value: Number(planId) });
  return docs
    .map((doc) => ({
      weekday: Number(doc.weekday),
      slot: doc.slot,
      week: Number(doc.week),
      optionId: Number(doc.optionId),
    }))
    .sort(
      (a, b) =>
        a.weekday - b.weekday ||
        String(a.slot).localeCompare(String(b.slot)) ||
        a.week - b.week,
    );
}

function choiceDocId(planId, weekday, slot, week) {
  return `${Number(planId)}_${Number(weekday)}_${slot}_${Number(week)}`;
}

export async function upsertChoice(planRow, clientId, { weekday, slot, week, optionId }) {
  const docId = choiceDocId(planRow.id, weekday, slot, week);
  const updatedAt = nowISO();
  await setDoc(C.planMealChoices, docId, {
    planId: planRow.id,
    clientId: Number(clientId),
    weekday: Number(weekday),
    slot,
    week: Number(week),
    optionId: Number(optionId),
    updatedAt,
  });
}

export async function swapChoices(planRow, clientId) {
  const docs = await queryCollection(C.planMealChoices, {
    field: 'planId',
    value: planRow.id,
  });
  if (docs.length === 0) return;
  const now = nowISO();
  const currentIds = new Set(docs.map((doc) => doc._docId));
  const targetIds = new Set();
  const writes = [];
  for (const doc of docs) {
    const targetWeek = Number(doc.week) === 0 ? 1 : 0;
    const docId = choiceDocId(planRow.id, doc.weekday, doc.slot, targetWeek);
    targetIds.add(docId);
    const data = {
      planId: planRow.id,
      clientId: Number(clientId),
      weekday: Number(doc.weekday),
      slot: doc.slot,
      week: targetWeek,
      optionId: Number(doc.optionId),
      updatedAt: now,
    };
    if (currentIds.has(docId)) {
      writes.push({
        op: 'update',
        collection: C.planMealChoices,
        id: docId,
        data: { optionId: data.optionId, week: targetWeek, clientId: Number(clientId), updatedAt: now },
      });
    } else {
      writes.push({ op: 'set', collection: C.planMealChoices, id: docId, data });
    }
  }
  for (const doc of docs) {
    if (!targetIds.has(doc._docId)) {
      writes.push({ op: 'delete', collection: C.planMealChoices, id: doc._docId });
    }
  }
  await commitWrites(writes);
}

export async function copyChoices(planRow, clientId, { from, to }) {
  const docs = await queryCollection(C.planMealChoices, {
    field: 'planId',
    value: planRow.id,
  });
  const currentById = new Map(docs.map((doc) => [doc._docId, doc]));
  const now = nowISO();
  const targets = [];
  const targetIds = new Set();
  for (const doc of docs) {
    if (Number(doc.week) !== Number(from)) continue;
    const docId = choiceDocId(planRow.id, doc.weekday, doc.slot, to);
    targetIds.add(docId);
    targets.push({ docId, source: doc });
  }
  const writes = [];
  for (const { docId, source } of targets) {
    const data = {
      planId: planRow.id,
      clientId: Number(clientId),
      weekday: Number(source.weekday),
      slot: source.slot,
      week: Number(to),
      optionId: Number(source.optionId),
      updatedAt: now,
    };
    if (currentById.has(docId)) {
      writes.push({
        op: 'update',
        collection: C.planMealChoices,
        id: docId,
        data: {
          clientId: Number(clientId),
          week: Number(to),
          optionId: Number(source.optionId),
          updatedAt: now,
        },
      });
    } else {
      writes.push({ op: 'set', collection: C.planMealChoices, id: docId, data });
    }
  }
  for (const doc of docs) {
    if (Number(doc.week) === Number(to) && !targetIds.has(doc._docId)) {
      writes.push({ op: 'delete', collection: C.planMealChoices, id: doc._docId });
    }
  }
  await commitWrites(writes);
}

// ---------------------------------------------------------------------------
// Mensagens
// ---------------------------------------------------------------------------

function messageFromDoc(doc, usersById) {
  const sender = usersById.get(Number(doc.senderId));
  return {
    id: Number(doc.id),
    clientId: Number(doc.clientId),
    senderId: Number(doc.senderId),
    senderName: sender?.name ?? '',
    senderRole: sender?.role ?? 'client',
    body: doc.body,
    createdAt: doc.createdAt,
    readAt: doc.readAt ?? null,
  };
}

export async function listMessagesByClient(clientId) {
  const [docs, users] = await Promise.all([
    queryCollection(C.messages, { field: 'clientId', value: Number(clientId) }),
    listUsers(),
  ]);
  const usersById = new Map(users.map((user) => [user.id, user]));
  return docs
    .map((doc) => messageFromDoc(doc, usersById))
    .sort(
      (a, b) =>
        String(a.createdAt).localeCompare(String(b.createdAt)) ||
        a.id - b.id,
    );
}

export async function createMessageRecord(clientRow, senderUser, body) {
  const id = await nextId(C.messages);
  const createdAt = nowISO();
  const doc = {
    id,
    clientId: clientRow.id,
    senderId: senderUser.id,
    body,
    createdAt,
    readAt: null,
  };
  await setDoc(C.messages, id, doc);
  return {
    id,
    clientId: clientRow.id,
    senderId: senderUser.id,
    senderName: senderUser.name,
    senderRole: senderUser.role,
    body,
    createdAt,
    readAt: null,
  };
}

export async function markMessagesRead(clientId, viewerUserId) {
  const docs = await queryCollection(C.messages, { field: 'clientId', value: Number(clientId) });
  const unread = docs.filter(
    (doc) => Number(doc.senderId) !== Number(viewerUserId) && !doc.readAt,
  );
  if (unread.length === 0) return 0;
  const readAt = nowISO();
  const writes = unread.map((doc) => ({
    op: 'update',
    collection: C.messages,
    id: doc._docId,
    data: { readAt },
  }));
  await commitWrites(writes);
  return unread.length;
}

export async function countUnreadMessages(clientId, viewerUserId) {
  const docs = await queryCollection(C.messages, { field: 'clientId', value: Number(clientId) });
  return docs.filter(
    (doc) => Number(doc.senderId) !== Number(viewerUserId) && !doc.readAt,
  ).length;
}

// ---------------------------------------------------------------------------
// Completions (refeições concluídas)
// ---------------------------------------------------------------------------

export async function listCompletionsForClient(clientId) {
  const docs = await queryCollection(C.mealCompletions, {
    field: 'clientId',
    value: Number(clientId),
  });
  return docs.map((doc) => ({
    id: doc._docId,
    clientId: Number(doc.clientId),
    planId: Number(doc.planId),
    mealId: Number(doc.mealId),
    date: doc.date,
    completedAt: doc.completedAt,
  }));
}

export async function listCompletionsByPlan(planId) {
  const docs = await queryCollection(C.mealCompletions, {
    field: 'planId',
    value: Number(planId),
  });
  return docs.map((doc) => ({
    clientId: Number(doc.clientId),
    planId: Number(doc.planId),
    mealId: Number(doc.mealId),
    date: doc.date,
    completedAt: doc.completedAt,
  }));
}

export async function setCompletion(clientRow, meal, date, completed) {
  const docId = `${Number(clientRow.id)}_${Number(meal.id)}_${date}`;
  if (completed) {
    await setDoc(C.mealCompletions, docId, {
      clientId: Number(clientRow.id),
      planId: Number(meal.planId),
      mealId: Number(meal.id),
      date,
      completedAt: nowISO(),
    });
  } else {
    await deleteDoc(C.mealCompletions, docId);
  }
}

// ---------------------------------------------------------------------------
// Hidratação do cardápio
// ---------------------------------------------------------------------------

function buildFoodFromRowRow(row, food) {
  // Mantido apenas para clareza do formato do item; o alimento vem do cache.
  return food;
}

function joinItem(row, foodsById) {
  const food = foodsById.get(Number(row.foodId));
  if (!food) return null;
  return {
    id: row.id,
    mealId: row.mealId,
    optionId: row.optionId,
    foodId: row.foodId,
    amountG: row.amountG,
    note: row.note || '',
    food,
    purchasePreview: previewPurchase(food, row.amountG),
  };
}

export function calcPlanTotals(items) {
  return calcTotals(items);
}

export async function hydratePlan(planId, { week: requestedWeek = 0 } = {}) {
  const row = await getPlanRow(planId);
  if (!row) return null;
  const selectedWeek = requestedWeek === 1 ? 1 : 0;

  const [mealRows, rawItems, optionRows, rawOptionItems, choices, foods] = await Promise.all([
    listPlanMealsRaw(planId),
    listPlanItemsRaw(planId),
    listPlanOptionsRaw(planId),
    listPlanOptionItemsRaw(planId),
    listPlanChoices(planId),
    listFoodRows(),
  ]);
  const foodsById = new Map(foods.map((food) => [food.id, food]));

  const itemsByMeal = new Map();
  for (const rawItem of rawItems) {
    const item = joinItem(rawItem, foodsById);
    if (!item) continue;
    delete item.optionId;
    const list = itemsByMeal.get(item.mealId) ?? [];
    list.push(item);
    itemsByMeal.set(item.mealId, list);
  }

  const itemsByOption = new Map();
  for (const rawItem of rawOptionItems) {
    const item = joinItem(rawItem, foodsById);
    if (!item) continue;
    delete item.mealId;
    const list = itemsByOption.get(item.optionId) ?? [];
    list.push(item);
    itemsByOption.set(item.optionId, list);
  }

  const options = optionRows.map((optionRow) => {
    const items = itemsByOption.get(optionRow.id) ?? [];
    return {
      id: optionRow.id,
      planId: optionRow.planId,
      slot: optionRow.slot,
      title: optionRow.title,
      time: optionRow.time || '',
      guidance: optionRow.guidance || '',
      sortOrder: optionRow.sortOrder,
      items,
      totals: calcTotals(items),
    };
  });
  const rawOptionsBySlot = {};
  for (const option of options) {
    const list = rawOptionsBySlot[option.slot] ?? [];
    list.push(option);
    rawOptionsBySlot[option.slot] = list;
  }
  for (const slot of Object.keys(rawOptionsBySlot)) {
    rawOptionsBySlot[slot].sort(
      (a, b) => Number(a.sortOrder) - Number(b.sortOrder) || byNumericId(a, b),
    );
  }

  const allowedSlots = SLOT_PRESETS[row.mealsPerDay] ?? SLOT_PRESETS[5];
  const optionsBySlot = {};
  for (const slot of allowedSlots) optionsBySlot[slot] = rawOptionsBySlot[slot] ?? [];

  const choiceMap = new Map();
  for (const choice of choices) {
    choiceMap.set(`${choice.weekday}:${choice.slot}:${choice.week}`, choice.optionId);
  }

  const week = Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    meals: [],
    totals: emptyTotals(),
  }));

  for (const mealRow of mealRows) {
    const slotOptions = optionsBySlot[mealRow.slot] ?? [];
    let meal;
    if (slotOptions.length > 0) {
      const explicitChoice = choiceMap.get(`${mealRow.weekday}:${mealRow.slot}:${selectedWeek}`);
      const chosenId = explicitChoice ?? slotOptions[0].id;
      const matchedIndex = slotOptions.findIndex((option) => option.id === chosenId);
      const optionIndex = matchedIndex >= 0 ? matchedIndex : 0;
      const option = slotOptions[optionIndex];
      const meta = SLOT_META[mealRow.slot];
      meal = {
        id: mealRow.id,
        planId: row.id,
        weekday: mealRow.weekday,
        slot: mealRow.slot,
        title: option.title,
        time: option.time || mealRow.time || meta?.defaultTime || '12:00',
        guidance: option.guidance || mealRow.guidance || '',
        sortOrder: mealRow.sortOrder,
        items: option.items,
        totals: option.totals,
        hasOptions: true,
        optionId: option.id,
        optionTitle: option.title,
        optionIndex,
      };
    } else {
      const items = itemsByMeal.get(mealRow.id) ?? [];
      meal = {
        id: mealRow.id,
        planId: row.id,
        weekday: mealRow.weekday,
        slot: mealRow.slot,
        title: mealRow.title,
        time: mealRow.time,
        guidance: mealRow.guidance || '',
        sortOrder: mealRow.sortOrder,
        items,
        totals: calcTotals(items),
      };
    }
    week[mealRow.weekday]?.meals.push(meal);
  }

  for (const day of week) {
    day.totals = calcTotals(day.meals.flatMap((meal) => meal.items));
  }

  const dayTotals = week.map((day) => day.totals);
  const activeDays = week.filter((day) => day.meals.length > 0).length;
  const avgTotals = emptyTotals();
  if (activeDays > 0) {
    for (const day of week) {
      if (day.meals.length === 0) continue;
      avgTotals.kcal += day.totals.kcal;
      avgTotals.protein += day.totals.protein;
      avgTotals.carbs += day.totals.carbs;
      avgTotals.fat += day.totals.fat;
      avgTotals.fiber += day.totals.fiber;
    }
    avgTotals.kcal = Math.round(avgTotals.kcal / activeDays);
    avgTotals.protein = round(avgTotals.protein / activeDays, 1);
    avgTotals.carbs = round(avgTotals.carbs / activeDays, 1);
    avgTotals.fat = round(avgTotals.fat / activeDays, 1);
    avgTotals.fiber = round(avgTotals.fiber / activeDays, 1);
  }

  const totalConfiguredMeals = week.reduce((sum, day) => sum + day.meals.length, 0);

  return {
    id: row.id,
    clientId: row.clientId,
    clientName: row.clientName,
    clientEmail: row.clientEmail,
    nutritionistId: row.nutritionistId,
    clientNutritionistId: row.clientNutritionistId,
    name: row.name,
    startDate: row.startDate,
    status: row.status,
    mealsPerDay: row.mealsPerDay,
    notes: row.notes || '',
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    week,
    dayTotals,
    avgTotals,
    activeDays,
    totalConfiguredMeals,
    slots: allowedSlots,
    options,
    optionsBySlot,
    choices,
    hasOptions: options.length > 0,
    weekIndex: selectedWeek,
  };
}

export async function planMealsForShopping(planId) {
  const plan = await hydratePlan(planId, { week: 0 });
  if (!plan) return { plan: null, meals: [] };
  const planB = plan.hasOptions ? await hydratePlan(planId, { week: 1 }) : plan;
  const meals = [];
  for (const day of plan.week) {
    const dayB = planB.week[day.weekday];
    for (const meal of day.meals) {
      const items = meal.items.map((item) => ({ amountG: item.amountG, food: item.food }));
      if (meal.hasOptions) {
        meals.push({ weekday: day.weekday, week: 0, items });
        const mealB = dayB?.meals.find((entry) => entry.slot === meal.slot);
        if (mealB) {
          meals.push({
            weekday: day.weekday,
            week: 1,
            items: mealB.items.map((item) => ({ amountG: item.amountG, food: item.food })),
          });
        }
      } else {
        meals.push({ weekday: day.weekday, items });
      }
    }
  }
  return { plan, meals };
}

export async function getLatestPlansForClient(clientId) {
  const rows = await listPlanRows(clientId, null, true);
  const plans = await Promise.all(rows.map((row) => hydratePlan(row.id)));
  return plans
    .filter(Boolean)
    .map((plan) => ({
      id: plan.id,
      name: plan.name,
      status: plan.status,
      startDate: plan.startDate,
      mealsPerDay: plan.mealsPerDay,
      avgTotals: plan.avgTotals,
      activeDays: plan.activeDays,
      totalConfiguredMeals: plan.totalConfiguredMeals,
      updatedAt: plan.updatedAt,
    }));
}

// ---------------------------------------------------------------------------
// Resumo de paciente
// ---------------------------------------------------------------------------

export async function summarizeClient(row, viewer = null) {
  const client = mapClient(row);
  const today = todayISO();
  const viewerUser = viewer && typeof viewer === 'object' ? viewer : null;
  const viewerUserId = viewerUser ? viewerUser.id : viewer;

  const [planDocs, weightDocs, messageDocs, users] = await Promise.all([
    queryCollection(C.plans, { field: 'clientId', value: row.id }),
    queryCollection(C.weightLogs, { field: 'clientId', value: row.id }),
    queryCollection(C.messages, { field: 'clientId', value: row.id }),
    listUsers(),
  ]);

  let plans = planDocs.map(planRowFromDoc).filter(Boolean);
  if (viewerUser?.role === 'nutritionist') {
    plans = plans.filter((plan) => plan.nutritionistId === viewerUser.id);
  } else if (viewerUser?.role === 'client') {
    plans = plans.filter((plan) => plan.status === 'active');
  }
  plans.sort(
    (a, b) =>
      String(b.updatedAt).localeCompare(String(a.updatedAt)) ||
      b.id - a.id,
  );
  const activePlanRow = plans.find((plan) => plan.status === 'active') ?? null;
  const latestPlanRow = plans[0] ?? null;

  let adherence7d = null;
  let completed7d = 0;
  let expected7d = 0;
  if (activePlanRow) {
    const rangeStart = addDaysISO(today, -6);
    const planStart = activePlanRow.startDate > rangeStart ? activePlanRow.startDate : rangeStart;
    if (planStart <= today) {
      const first = parseISODate(planStart);
      const last = parseISODate(today);
      const daysCounted = Math.min(7, Math.floor((last - first) / 86400000) + 1);
      expected7d = daysCounted * activePlanRow.mealsPerDay;
      const completions = await queryCollection(C.mealCompletions, {
        field: 'clientId',
        value: row.id,
      });
      completed7d = completions.filter(
        (completion) =>
          Number(completion.planId) === activePlanRow.id &&
          completion.date >= planStart &&
          completion.date <= today,
      ).length;
      adherence7d = expected7d > 0 ? Math.min(100, Math.round((completed7d / expected7d) * 100)) : 0;
    }
  }

  const logs = weightDocs
    .map((log) => ({
      id: Number(log.id),
      date: log.date,
      weightKg: Number(log.weightKg),
    }))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || a.id - b.id);
  const firstWeight = logs[0] ?? null;
  const currentWeight = logs[logs.length - 1] ?? null;

  const usersById = new Map(users.map((user) => [user.id, user]));
  const messages = messageDocs
    .map((doc) => messageFromDoc(doc, usersById))
    .sort(
      (a, b) =>
        String(a.createdAt).localeCompare(String(b.createdAt)) ||
        a.id - b.id,
    );
  const lastMessage = messages[messages.length - 1] ?? null;
  const unreadMessages =
    viewerUserId != null
      ? messages.filter(
          (message) => message.senderId !== Number(viewerUserId) && !message.readAt,
        ).length
      : 0;

  return {
    ...client,
    activePlan: activePlanRow
      ? {
          id: activePlanRow.id,
          name: activePlanRow.name,
          status: activePlanRow.status,
          startDate: activePlanRow.startDate,
          mealsPerDay: activePlanRow.mealsPerDay,
          avgKcal: null,
        }
      : null,
    latestPlan: latestPlanRow
      ? {
          id: latestPlanRow.id,
          name: latestPlanRow.name,
          status: latestPlanRow.status,
          startDate: latestPlanRow.startDate,
          mealsPerDay: latestPlanRow.mealsPerDay,
        }
      : null,
    currentWeightKg: currentWeight ? round(currentWeight.weightKg, 1) : null,
    firstWeightKg: firstWeight ? round(firstWeight.weightKg, 1) : null,
    weightChangeKg:
      currentWeight && firstWeight
        ? round(currentWeight.weightKg - firstWeight.weightKg, 1)
        : null,
    lastWeightDate: currentWeight?.date ?? null,
    adherence7d,
    completed7d,
    expected7d,
    unreadMessages,
    lastMessage: lastMessage
      ? {
          body: lastMessage.body,
          createdAt: lastMessage.createdAt,
          senderId: lastMessage.senderId,
          senderName: lastMessage.senderName,
        }
      : null,
  };
}

export { isMemoryBackend };
