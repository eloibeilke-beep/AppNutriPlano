#!/usr/bin/env node
/**
 * Exporta os dados do NutriPlano (SQLite local) para o Cloud Firestore do
 * projeto Firebase informado (padrão: appnutriplano).
 *
 * Uso:
 *   npm run firebase:seed               # envia para o Firestore
 *   npm run firebase:seed -- --dry-run  # só mostra o resumo, sem enviar nada
 *
 * Autenticação: variável FIREBASE_ACCESS_TOKEN (token OAuth com escopo
 * cloud-platform / datastore) ou o login do gcloud CLI
 * (`gcloud auth login` + `gcloud auth print-access-token`).
 *
 * Estrutura criada no Firestore:
 *   users/{uid}                                  perfis (admin, nutricionista, pacientes)
 *   clients/{uid}                                ficha de cada paciente (uid = id do usuário)
 *     weightLogs/{AAAA-MM-DD}                    evolução de peso e medidas
 *     messages/{msg_0001}                        orientações (chat)
 *     mealCompletions/{AAAA-MM-DD}               refeições concluídas por dia
 *   foods/{f1..}                                 banco de alimentos
 *   plans/{p1..}                                 cardápios (resumo + totais)
 *     days/{0..6}                                dias da semana com refeições e itens
 *   shoppingLists/{planId}_{period}_{startDate}  listas de compras calculadas (semanal/quinzenal/mensal)
 *   config/app                                   constantes do app (slots, presets, categorias)
 *   meta/seed                                    metadados da carga
 */

import Database from 'better-sqlite3';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CATEGORY_ORDER, calcPurchaseForFood, calcShopping, formatISODate, round } from '../server/src/calc.js';
import {
  MEALS_PER_DAY_OPTIONS,
  PERIOD_ORDER,
  SLOT_META,
  SLOT_PRESETS,
  slotsFor,
} from '../server/src/mealSlots.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const PROJECT_ID = readOption('--project') || process.env.FIREBASE_PROJECT_ID || 'appnutriplano';
const DB_OPTION = readOption('--db');
const DB_FILE = DB_OPTION ? path.resolve(DB_OPTION) : path.join(repoRoot, 'server', 'data', 'nutriplano.db');
const DRY_RUN = process.argv.includes('--dry-run');

const ADMIN_EMAIL = 'admin@nutriplano.app';
const ADMIN_NAME = 'Administrador NutriPlano';
const ADMIN_COLOR = 'orange';

// Mantenha em sincronia com server/src/helpers.js e server/src/shoppingService.js.
const AVATAR_COLORS = ['emerald', 'orange', 'sky', 'violet', 'rose', 'amber', 'teal', 'lime'];
const PERIOD_DAYS = { weekly: 7, biweekly: 14, monthly: 30 };
const PERIOD_LABELS = { weekly: 'Semanal', biweekly: 'Quinzenal', monthly: 'Mensal' };
const WEEKDAYS = [
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
  'Domingo',
];

// IDs legíveis e determinísticos. Também servem como UID quando o Firebase Auth for ativado.
const KNOWN_UIDS = {
  'admin@nutriplano.app': 'u_admin',
  'nutri@nutriplano.app': 'u_nutri',
  'ana@nutriplano.app': 'u_ana',
  'carlos@nutriplano.app': 'u_carlos',
  'juliana@nutriplano.app': 'u_juliana',
  'rafael@nutriplano.app': 'u_rafael',
  'fernanda@nutriplano.app': 'u_fernanda',
};

function readOption(name) {
  const index = process.argv.indexOf(name);
  if (index === -1) return null;
  return process.argv[index + 1] ?? null;
}

function mapFood(row) {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    unit: row.unit,
    unitWeightG: row.unit_weight_g,
    cookingFactor: row.cooking_factor,
    correctionFactor: row.correction_factor,
    kcal: row.kcal,
    protein: row.protein,
    carbs: row.carbs,
    fat: row.fat,
    fiber: row.fiber,
    pricePerKg: row.price_per_kg,
    pricePerUnit: row.price_per_unit,
    notes: row.notes,
  };
}

function foodDoc(food) {
  return {
    legacyId: food.id,
    name: food.name,
    category: food.category,
    unit: food.unit,
    unitWeightG: food.unitWeightG ?? null,
    cookingFactor: food.cookingFactor,
    correctionFactor: food.correctionFactor,
    kcal: food.kcal,
    protein: food.protein,
    carbs: food.carbs,
    fat: food.fat,
    fiber: food.fiber,
    pricePerKg: food.pricePerKg,
    pricePerUnit: food.pricePerUnit,
    notes: food.notes ?? null,
  };
}

function calcTotals(items) {
  const totals = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
  for (const item of items) {
    const factor = Number(item.amountG) / 100;
    const food = item.food;
    totals.kcal += factor * (Number(food.kcal) || 0);
    totals.protein += factor * (Number(food.protein) || 0);
    totals.carbs += factor * (Number(food.carbs) || 0);
    totals.fat += factor * (Number(food.fat) || 0);
    totals.fiber += factor * (Number(food.fiber) || 0);
  }
  return {
    kcal: Math.round(totals.kcal),
    protein: round(totals.protein, 1),
    carbs: round(totals.carbs, 1),
    fat: round(totals.fat, 1),
    fiber: round(totals.fiber, 1),
  };
}

export function buildUserIds(users) {
  const map = new Map();
  const used = new Set();
  for (const user of users) {
    const email = String(user.email || '').toLowerCase();
    const known = KNOWN_UIDS[email];
    if (known && !used.has(known)) {
      used.add(known);
      map.set(user.id, known);
      continue;
    }
    const local = email.split('@')[0].replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || `user_${user.id}`;
    const base = known || `u_${local}`;
    let candidate = base;
    let suffix = user.id;
    while (used.has(candidate)) {
      candidate = `${base}_${suffix}`;
      suffix += 1;
    }
    used.add(candidate);
    map.set(user.id, candidate);
  }
  return map;
}

function loadSqlite(dbFile) {
  if (!fs.existsSync(dbFile)) {
    console.error(`Banco SQLite não encontrado em ${dbFile}.\nRode "npm run seed" antes para gerar os dados de demonstração.`);
    process.exit(1);
  }
  const db = new Database(dbFile, { readonly: true });
  try {
    return {
      users: db.prepare('SELECT * FROM users ORDER BY id').all(),
      clients: db.prepare('SELECT * FROM clients ORDER BY id').all(),
      foods: db.prepare('SELECT * FROM foods ORDER BY id').all().map(mapFood),
      plans: db.prepare('SELECT * FROM plans ORDER BY id').all(),
      planMeals: db.prepare('SELECT * FROM plan_meals ORDER BY plan_id, weekday, sort_order, id').all(),
      planMealItems: db.prepare('SELECT * FROM plan_meal_items ORDER BY meal_id, sort_order, id').all(),
      weightLogs: db.prepare('SELECT * FROM weight_logs ORDER BY client_id, date, id').all(),
      messages: db.prepare('SELECT * FROM messages ORDER BY client_id, created_at, id').all(),
      mealCompletions: db
        .prepare(
          `SELECT mc.id, mc.client_id AS clientId, mc.meal_id AS mealId, mc.date,
                  mc.completed_at AS completedAt, pm.plan_id AS planId, pm.weekday, pm.slot
           FROM meal_completions mc
           JOIN plan_meals pm ON pm.id = mc.meal_id
           ORDER BY mc.client_id, mc.date, mc.completed_at, mc.id`,
        )
        .all(),
    };
  } finally {
    db.close();
  }
}

/**
 * Monta todos os documentos que serão gravados no Firestore, sem tocar na rede.
 * Retorna uma lista de { path, data }.
 */
export function buildFirestoreDocs(data, { projectId = PROJECT_ID, dbLabel = 'server/data/nutriplano.db', now = new Date() } = {}) {
  const generatedAt = now.toISOString();
  const shoppingStartDate = formatISODate(now);
  const docs = [];
  const add = (collectionPath, id, docData) => docs.push({ path: `${collectionPath}/${id}`, data: docData });

  const userById = new Map(data.users.map((user) => [user.id, user]));
  const userIdByLegacy = buildUserIds(data.users);
  const uidOf = (legacyId) => userIdByLegacy.get(legacyId);

  // ---- users -----------------------------------------------------------------
  for (const user of data.users) {
    const uid = uidOf(user.id);
    add('users', uid, {
      legacyId: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      avatarColor: user.avatar_color || 'emerald',
      clientId: user.role === 'client' ? uid : null,
      createdAt: user.created_at,
    });
  }
  const hasAdmin = data.users.some(
    (user) => user.role === 'admin' || String(user.email).toLowerCase() === ADMIN_EMAIL,
  );
  if (!hasAdmin) {
    add('users', 'u_admin', {
      name: ADMIN_NAME,
      email: ADMIN_EMAIL,
      role: 'admin',
      avatarColor: ADMIN_COLOR,
      clientId: null,
      createdAt: generatedAt,
    });
  }

  // ---- foods -----------------------------------------------------------------
  for (const food of data.foods) {
    add('foods', `f${food.id}`, foodDoc(food));
  }

  const clientById = new Map(data.clients.map((client) => [client.id, client]));
  const foodsById = new Map(data.foods.map((food) => [food.id, food]));
  const itemsByMealId = new Map();
  for (const item of data.planMealItems) {
    const list = itemsByMealId.get(item.meal_id) ?? [];
    list.push(item);
    itemsByMealId.set(item.meal_id, list);
  }
  const mealsByPlanId = new Map();
  for (const meal of data.planMeals) {
    const list = mealsByPlanId.get(meal.plan_id) ?? [];
    list.push(meal);
    mealsByPlanId.set(meal.plan_id, list);
  }

  // ---- plans, days e shoppingLists --------------------------------------------
  const planDocIdByLegacy = new Map(data.plans.map((plan) => [plan.id, `p${plan.id}`]));

  for (const plan of data.plans) {
    const planDocId = planDocIdByLegacy.get(plan.id);
    const client = clientById.get(plan.client_id);
    const clientUid = client ? uidOf(client.user_id) : null;
    const clientUser = client ? userById.get(client.user_id) : null;
    const clientName = clientUser?.name ?? '';
    const planMeals = mealsByPlanId.get(plan.id) ?? [];

    // Refeições por dia da semana, ainda com o objeto food para os cálculos.
    const mealsWithFood = WEEKDAYS.map(() => []);
    for (const meal of planMeals) {
      const rawItems = itemsByMealId.get(meal.id) ?? [];
      const itemsWithFood = rawItems.map((item) => {
        const food = foodsById.get(item.food_id);
        if (!food) throw new Error(`Alimento ${item.food_id} não encontrado (item ${item.id}).`);
        const preview = calcPurchaseForFood(food, item.amount_g);
        return {
          itemId: `i${item.id}`,
          foodId: `f${food.id}`,
          name: food.name,
          category: food.category,
          unit: food.unit,
          amountG: item.amount_g,
          note: item.note || '',
          sortOrder: item.sort_order,
          purchasePreview: {
            rawCleanG: round(preview.rawCleanG, 2),
            grossG: round(preview.grossG, 2),
            purchaseQty: preview.purchaseQty,
            purchaseUnit: preview.purchaseUnit,
            purchaseWeightG: round(preview.purchaseWeightG, 2),
            cost: round(preview.cost, 2),
          },
          food,
        };
      });
      const totals = calcTotals(itemsWithFood);
      mealsWithFood[meal.weekday]?.push({
        itemsWithFood,
        doc: {
          mealId: `${meal.weekday}_${meal.slot}`,
          weekday: meal.weekday,
          slot: meal.slot,
          title: meal.title,
          time: meal.time,
          guidance: meal.guidance || '',
          sortOrder: meal.sort_order,
          totals,
          items: itemsWithFood.map(({ food, ...item }) => item),
        },
      });
    }

    const dayTotals = mealsWithFood.map((meals) => calcTotals(meals.flatMap((meal) => meal.itemsWithFood)));
    const activeWeekdays = mealsWithFood
      .map((meals, weekday) => ({ weekday, meals }))
      .filter((day) => day.meals.length > 0);

    const avgTotals = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
    if (activeWeekdays.length > 0) {
      for (const day of activeWeekdays) {
        const totals = dayTotals[day.weekday];
        avgTotals.kcal += totals.kcal;
        avgTotals.protein += totals.protein;
        avgTotals.carbs += totals.carbs;
        avgTotals.fat += totals.fat;
        avgTotals.fiber += totals.fiber;
      }
      avgTotals.kcal = Math.round(avgTotals.kcal / activeWeekdays.length);
      avgTotals.protein = round(avgTotals.protein / activeWeekdays.length, 1);
      avgTotals.carbs = round(avgTotals.carbs / activeWeekdays.length, 1);
      avgTotals.fat = round(avgTotals.fat / activeWeekdays.length, 1);
      avgTotals.fiber = round(avgTotals.fiber / activeWeekdays.length, 1);
    }

    for (let weekday = 0; weekday < 7; weekday += 1) {
      const meals = mealsWithFood[weekday];
      if (!meals.length) continue;
      add(`plans/${planDocId}/days`, String(weekday), {
        weekday,
        label: WEEKDAYS[weekday],
        mealsCount: meals.length,
        totals: dayTotals[weekday],
        meals: meals.map((meal) => meal.doc),
      });
    }

    add('plans', planDocId, {
      legacyId: plan.id,
      clientId: clientUid,
      clientName,
      clientEmail: clientUser?.email ?? '',
      nutritionistId: uidOf(plan.nutritionist_id),
      name: plan.name,
      startDate: plan.start_date,
      status: plan.status,
      mealsPerDay: plan.meals_per_day,
      notes: plan.notes || '',
      slots: slotsFor(plan.meals_per_day),
      createdAt: plan.created_at,
      updatedAt: plan.updated_at,
      summary: {
        activeDays: activeWeekdays.length,
        totalConfiguredMeals: planMeals.length,
        avgTotals,
      },
      daySummaries: WEEKDAYS.map((label, weekday) => ({
        weekday,
        label,
        mealsCount: mealsWithFood[weekday].length,
        totals: dayTotals[weekday],
      })),
    });

    // Compras: mesma matemática do servidor (FC, FCor e dias da semana do período).
    const shoppingMeals = planMeals.map((meal) => ({
      weekday: meal.weekday,
      items: (itemsByMealId.get(meal.id) ?? []).map((item) => ({
        amountG: item.amount_g,
        food: foodsById.get(item.food_id),
      })),
    }));
    for (const [period, days] of Object.entries(PERIOD_DAYS)) {
      const shopping = calcShopping(shoppingMeals, { startDate: shoppingStartDate, days });
      add('shoppingLists', `${planDocId}_${period}_${shoppingStartDate}`, {
        planId: planDocId,
        planName: plan.name,
        planStatus: plan.status,
        clientId: clientUid,
        clientName,
        period,
        periodLabel: PERIOD_LABELS[period],
        days: shopping.days,
        startDate: shopping.startDate,
        endDate: shopping.endDate,
        weekdayCounts: shopping.weekdayCounts,
        items: shopping.items.map((item) => ({ ...item, foodId: `f${item.foodId}` })),
        summary: shopping.summary,
        checkedFoodIds: [],
        generatedAt,
      });
    }
  }

  // ---- clients, weightLogs, messages e mealCompletions ------------------------
  const weightLogsByClient = new Map();
  for (const log of data.weightLogs) {
    const list = weightLogsByClient.get(log.client_id) ?? [];
    list.push(log);
    weightLogsByClient.set(log.client_id, list);
  }

  for (const client of data.clients) {
    const clientUid = uidOf(client.user_id);
    const user = userById.get(client.user_id);
    const clientPlans = data.plans.filter((plan) => plan.client_id === client.id);
    const activePlan =
      clientPlans
        .filter((plan) => plan.status === 'active')
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at) || b.id - a.id)[0] ?? null;
    const logs = weightLogsByClient.get(client.id) ?? [];
    const first = logs[0] ?? null;
    const current = logs[logs.length - 1] ?? null;

    add('clients', clientUid, {
      legacyId: client.id,
      userId: clientUid,
      nutritionistId: uidOf(client.nutritionist_id),
      name: user?.name ?? '',
      email: user?.email ?? '',
      avatarColor: user?.avatar_color || 'emerald',
      phone: client.phone || '',
      birthDate: client.birth_date || '',
      sex: client.sex || '',
      heightCm: client.height_cm ?? null,
      goal: client.goal || '',
      activityLevel: client.activity_level || '',
      mealsPerDay: client.meals_per_day,
      restrictions: client.restrictions || '',
      notes: client.notes || '',
      status: client.status,
      createdAt: client.created_at,
      activePlanId: activePlan ? planDocIdByLegacy.get(activePlan.id) : null,
      activePlanName: activePlan ? activePlan.name : null,
      currentWeightKg: current ? round(current.weight_kg, 1) : null,
      firstWeightKg: first ? round(first.weight_kg, 1) : null,
      weightChangeKg: current && first ? round(current.weight_kg - first.weight_kg, 1) : null,
      lastWeightDate: current?.date ?? null,
    });

    for (const log of logs) {
      add(`clients/${clientUid}/weightLogs`, log.date, {
        date: log.date,
        weightKg: log.weight_kg,
        waistCm: log.waist_cm ?? null,
        notes: log.notes ?? null,
        createdAt: log.created_at,
      });
    }
  }

  for (const message of data.messages) {
    const client = clientById.get(message.client_id);
    if (!client) throw new Error(`Paciente ${message.client_id} não encontrado (mensagem ${message.id}).`);
    const clientUid = uidOf(client.user_id);
    const sender = userById.get(message.sender_id);
    add(`clients/${clientUid}/messages`, `msg_${String(message.id).padStart(4, '0')}`, {
      senderId: uidOf(message.sender_id),
      senderName: sender?.name ?? '',
      senderRole: sender?.role ?? 'client',
      body: message.body,
      createdAt: message.created_at,
      readAt: message.read_at ?? null,
    });
  }

  const completionGroups = new Map();
  for (const row of data.mealCompletions) {
    const client = clientById.get(row.clientId);
    if (!client) continue;
    const clientUid = uidOf(client.user_id);
    const key = `${clientUid}|${row.date}`;
    let group = completionGroups.get(key);
    if (!group) {
      group = { clientUid, date: row.date, planId: `p${row.planId}`, meals: [] };
      completionGroups.set(key, group);
    }
    group.meals.push({ mealId: `${row.weekday}_${row.slot}`, completedAt: row.completedAt });
  }
  for (const group of completionGroups.values()) {
    add(`clients/${group.clientUid}/mealCompletions`, group.date, {
      date: group.date,
      planId: group.planId,
      meals: group.meals,
    });
  }

  // ---- config e meta ----------------------------------------------------------
  add('config', 'app', {
    appName: 'NutriPlano',
    schemaVersion: 1,
    roles: ['admin', 'nutritionist', 'client'],
    planStatuses: ['draft', 'active', 'archived'],
    clientStatuses: ['active', 'onboarding', 'inactive'],
    mealsPerDayOptions: MEALS_PER_DAY_OPTIONS,
    slots: SLOT_META,
    slotPresets: SLOT_PRESETS,
    periodOrder: PERIOD_ORDER,
    periodDays: PERIOD_DAYS,
    periodLabels: PERIOD_LABELS,
    categoryOrder: CATEGORY_ORDER,
    avatarColors: AVATAR_COLORS,
    weekdays: WEEKDAYS.map((label, weekday) => ({ weekday, label })),
    updatedAt: generatedAt,
  });

  const countPaths = (pattern) => docs.filter((doc) => pattern.test(doc.path)).length;
  const counts = {
    users: countPaths(/^users\/[^/]+$/),
    clients: countPaths(/^clients\/[^/]+$/),
    foods: countPaths(/^foods\/[^/]+$/),
    plans: countPaths(/^plans\/[^/]+$/),
    planDays: countPaths(/^plans\/[^/]+\/days\/[^/]+$/),
    shoppingLists: countPaths(/^shoppingLists\/[^/]+$/),
    weightLogs: countPaths(/^clients\/[^/]+\/weightLogs\/[^/]+$/),
    messages: countPaths(/^clients\/[^/]+\/messages\/[^/]+$/),
    mealCompletions: countPaths(/^clients\/[^/]+\/mealCompletions\/[^/]+$/),
    config: countPaths(/^config\/[^/]+$/),
    meta: 1,
  };
  add('meta', 'seed', {
    schemaVersion: 1,
    source: 'sqlite',
    sourceDatabase: dbLabel,
    projectId,
    seededAt: generatedAt,
    shoppingStartDate,
    adminEmail: ADMIN_EMAIL,
    counts,
    totalDocuments: Object.values(counts).reduce((sum, value) => sum + value, 0),
  });

  return docs;
}

// ---- Firestore REST ------------------------------------------------------------

function encodeValue(value) {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`Número inválido no documento: ${value}`);
    return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  }
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encodeValue) } };
  if (typeof value === 'object') return { mapValue: { fields: encodeFields(value) } };
  throw new Error(`Tipo não suportado no Firestore: ${typeof value}`);
}

function encodeFields(object) {
  const fields = {};
  for (const [key, value] of Object.entries(object)) {
    if (value === undefined) continue;
    fields[key] = encodeValue(value);
  }
  return fields;
}

function toWrite(projectId, doc) {
  return {
    update: {
      name: `projects/${projectId}/databases/(default)/documents/${doc.path}`,
      fields: encodeFields(doc.data),
    },
  };
}

function getAccessToken() {
  const fromEnv = process.env.FIREBASE_ACCESS_TOKEN || process.env.GOOGLE_OAUTH_ACCESS_TOKEN;
  if (fromEnv) return fromEnv.trim();
  try {
    const output = execSync('gcloud auth print-access-token', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
    const token = output.split(/\s+/).filter(Boolean).pop();
    if (!token) throw new Error('token vazio');
    return token;
  } catch {
    console.error(
      'Não foi possível obter um token do Google.\n' +
        'Rode "gcloud auth login" ou defina FIREBASE_ACCESS_TOKEN com um token OAuth válido.',
    );
    process.exit(1);
  }
}

async function commitWrites(projectId, token, writes) {
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents:commit`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ writes }),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Falha ao gravar no Firestore (${response.status}): ${text}`);
  }
  const result = await response.json();
  if (result.writeResults?.length !== writes.length) {
    throw new Error(`O Firestore confirmou ${result.writeResults?.length ?? 0} de ${writes.length} gravações.`);
  }
}

async function main() {
  const data = loadSqlite(DB_FILE);
  const dbLabel = path.relative(repoRoot, DB_FILE).replaceAll('\\', '/');
  const docs = buildFirestoreDocs(data, { projectId: PROJECT_ID, dbLabel });
  const meta = docs.find((doc) => doc.path === 'meta/seed').data;

  console.log(`Projeto Firebase:    ${PROJECT_ID}`);
  console.log(`Banco de origem:     ${DB_FILE}`);
  console.log(`Documentos gerados:  ${docs.length}\n`);
  for (const [name, count] of Object.entries(meta.counts)) {
    console.log(`  ${name.padEnd(16)} ${String(count).padStart(4)}`);
  }

  if (DRY_RUN) {
    console.log('\n--dry-run: nada foi enviado ao Firestore.');
    return;
  }

  const token = getAccessToken();
  const writes = docs.map((doc) => toWrite(PROJECT_ID, doc));
  const CHUNK_SIZE = 200;
  for (let index = 0; index < writes.length; index += CHUNK_SIZE) {
    const chunk = writes.slice(index, index + CHUNK_SIZE);
    await commitWrites(PROJECT_ID, token, chunk);
    console.log(`\n  enviados ${Math.min(index + CHUNK_SIZE, writes.length)}/${writes.length} documentos`);
  }

  console.log('\nFirestore populado com sucesso.');
  console.log(
    `Console: https://console.firebase.google.com/project/${PROJECT_ID}/firestore/databases/-default-/data`,
  );
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isDirectRun) {
  await main();
}
