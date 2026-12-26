export type Role = 'admin' | 'nutritionist' | 'client';
export type PlanStatus = 'active' | 'draft' | 'archived';
export type ClientStatus = 'active' | 'onboarding' | 'inactive';
export type Unit = 'g' | 'ml' | 'un';
export type SlotKey = 'breakfast' | 'morning_snack' | 'lunch' | 'afternoon_snack' | 'dinner' | 'supper';
export type PeriodKey = 'weekly' | 'biweekly' | 'monthly';

export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
  avatarColor: string;
  createdAt?: string;
}

export interface AuthResponse {
  token: string;
  user: User;
  clientId: number | null;
}

/** Conta da equipe: superadmin (papel "admin") ou nutricionista ("nutritionist"). */
export interface StaffMember {
  id: number;
  name: string;
  email: string;
  role: 'admin' | 'nutritionist';
  avatarColor: string;
  createdAt: string;
  clientsCount: number;
  activePlansCount: number;
  active: boolean;
}

/** Opção de nutricionista exibida em transferências de paciente. */
export interface NutritionistOption {
  id: number;
  name: string;
  email: string;
  avatarColor: string;
  clientsCount?: number;
}

export interface TransferClientResponse {
  client: ClientSummary;
  nutritionist: {
    id: number;
    name: string;
    email: string;
    avatarColor: string;
  };
}

/** Opção de nutricionista visível para o paciente no perfil. */
export interface NutritionistSummary {
  id: number;
  name: string;
  avatarColor: string;
}

export interface Food {
  id: number;
  name: string;
  category: string;
  unit: Unit;
  unitWeightG: number | null;
  cookingFactor: number;
  correctionFactor: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  pricePerKg: number;
  pricePerUnit: number;
  notes?: string | null;
}

export interface Totals {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
}

export interface PurchasePreview {
  rawCleanG: number;
  grossG: number;
  purchaseQty: number;
  purchaseUnit: Unit;
  purchaseWeightG: number;
  cost: number;
}

export interface PlanItem {
  id: number;
  mealId: number;
  foodId: number;
  amountG: number;
  note: string;
  food: Food;
  purchasePreview: PurchasePreview;
}

export interface PlanMeal {
  id: number;
  planId?: number;
  weekday: number;
  slot: SlotKey;
  title: string;
  time: string;
  guidance: string;
  sortOrder?: number;
  items: PlanItem[];
  totals: Totals;
  completed?: boolean;
  /** Presente quando a refeição foi resolvida a partir de opções definidas pela nutricionista. */
  hasOptions?: boolean;
  optionId?: number;
  optionTitle?: string;
  optionIndex?: number;
}

export interface PlanOptionItem {
  id: number;
  optionId: number;
  foodId: number;
  amountG: number;
  note: string;
  food: Food;
  purchasePreview: PurchasePreview;
}

export interface PlanOption {
  id: number;
  planId: number;
  slot: SlotKey;
  title: string;
  time: string;
  guidance: string;
  sortOrder: number;
  items: PlanOptionItem[];
  totals: Totals;
}

export interface PlanChoice {
  weekday: number;
  slot: SlotKey;
  week: 0 | 1;
  optionId: number;
}

export interface PlanDay {
  weekday: number;
  meals: PlanMeal[];
  totals: Totals;
}

export interface Plan {
  id: number;
  clientId: number;
  clientName: string;
  clientEmail?: string;
  nutritionistId: number;
  /** Nutricionista atualmente responsável pelo paciente (pode diferir de nutritionistId). */
  clientNutritionistId?: number;
  name: string;
  startDate: string;
  status: PlanStatus;
  mealsPerDay: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
  week: PlanDay[];
  dayTotals: Totals[];
  avgTotals: Totals;
  activeDays: number;
  totalConfiguredMeals: number;
  slots: SlotKey[];
  options: PlanOption[];
  optionsBySlot: Partial<Record<SlotKey, PlanOption[]>>;
  choices: PlanChoice[];
  hasOptions: boolean;
  /** Semana usada para resolver as opções exibidas (0 = A, 1 = B). */
  weekIndex: 0 | 1;
  /** Semana atual automática (apenas nas rotas do paciente). */
  currentWeek?: 0 | 1;
}

export interface PlanSummary {
  id: number;
  clientId: number;
  clientName: string;
  clientEmail: string;
  name: string;
  startDate: string;
  status: PlanStatus;
  mealsPerDay: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
  avgTotals: Totals;
  activeDays: number;
  totalConfiguredMeals: number;
  dayOverview: Array<{ weekday: number; mealsCount: number; totals: Totals }>;
  /** Indica se o usuário autenticado pode editar/ativar/excluir este cardápio. */
  canEdit: boolean;
}

export interface PlanBrief {
  id: number;
  name: string;
  status: PlanStatus;
  startDate: string;
  mealsPerDay: number;
  avgKcal?: number | null;
  avgProtein?: number | null;
  activeDays?: number;
}

export interface ClientSummary {
  id: number;
  userId: number;
  name: string;
  email: string;
  avatarColor: string;
  nutritionistId: number;
  phone: string;
  birthDate: string;
  sex: string;
  heightCm: number | null;
  goal: string;
  activityLevel: string;
  mealsPerDay: number;
  restrictions: string;
  notes: string;
  status: ClientStatus;
  createdAt: string;
  age: number | null;
  activePlan: (PlanBrief & { avgKcal?: number | null; avgProtein?: number | null }) | null;
  latestPlan: PlanBrief | null;
  currentWeightKg: number | null;
  firstWeightKg: number | null;
  weightChangeKg: number | null;
  lastWeightDate: string | null;
  adherence7d: number | null;
  completed7d: number;
  expected7d: number;
  unreadMessages: number;
  lastMessage: {
    body: string;
    createdAt: string;
    senderId: number;
    senderName: string;
  } | null;
}

export interface ClientDetailResponse {
  client: ClientSummary;
  activePlan: Plan | null;
  plans: PlanSummary[];
  weights: WeightLog[];
  nutritionist: { id: number; name: string; email: string; avatarColor: string } | null;
}

export interface WeightLog {
  id: number;
  date: string;
  weightKg: number;
  waistCm: number | null;
  notes: string | null;
}

export interface Message {
  id: number;
  clientId: number;
  senderId: number;
  senderName: string;
  senderRole: Role;
  body: string;
  createdAt: string;
  readAt: string | null;
}

export interface ShoppingItem {
  foodId: number;
  name: string;
  category: string;
  unit: Unit;
  cookedG: number;
  rawCleanG: number;
  grossG: number;
  cookingFactor: number;
  correctionFactor: number;
  unitWeightG: number | null;
  purchaseQty: number;
  purchaseUnit: Unit;
  purchaseWeightG: number;
  pricePerKg: number | null;
  pricePerUnit: number | null;
  cost: number;
}

export interface ShoppingSummary {
  totalItems: number;
  totalMeals: number;
  totalCost: number;
  costPerDay: number;
  totalPurchaseWeightG: number;
  totalCookedG: number;
  totalRawCleanG: number;
  totalUnits: number;
  avgKcalPerDay: number;
  avgProteinPerDay: number;
  avgCarbsPerDay: number;
  avgFatPerDay: number;
  avgFiberPerDay: number;
}

export interface ShoppingResult {
  plan: { id: number; name: string; status: PlanStatus; clientId: number; clientName: string };
  startDate: string;
  endDate: string;
  days: number;
  weekdayCounts: number[];
  items: ShoppingItem[];
  summary: ShoppingSummary;
}

export interface DashboardData {
  today: string;
  stats: {
    totalClients: number;
    activeClients: number;
    activePlans: number;
    avgAdherence: number;
    unreadMessages: number;
    monthlyShoppingCost: number;
    activePlansKcalAvg: number;
  };
  adherenceByDay: Array<{
    date: string;
    weekday: number;
    completed: number;
    expected: number;
    rate: number;
  }>;
  mealsDistribution: Array<{ mealsPerDay: number; clients: number; activePlans: number }>;
  clients: ClientSummary[];
}

export interface TodayData {
  date: string;
  weekday: number;
  client: { id: number; name: string; goal: string; mealsPerDay: number; avatarColor: string };
  unreadMessages: number;
  lastGuidance: { body: string; createdAt: string; senderName: string } | null;
  plan: {
    id: number;
    name: string;
    status: PlanStatus;
    mealsPerDay: number;
    startDate: string;
    avgTotals: Totals;
    hasOptions: boolean;
    weekIndex: 0 | 1;
    currentWeek: 0 | 1;
    optionsBySlot: Partial<Record<SlotKey, PlanOption[]>>;
  } | null;
  meals: PlanMeal[];
  totals: Totals;
  targets: Totals;
  completedCount: number;
  totalMeals: number;
}
