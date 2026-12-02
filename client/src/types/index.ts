export type Language = 'en' | 'hi' | 'kn';

export type MealType = 'breakfast' | 'mid_morning' | 'lunch' | 'evening_snack' | 'dinner';

export type FoodPreference = 'vegetarian' | 'eggetarian' | 'non_vegetarian' | 'vegan';

export type ActivityType = 'walking' | 'running' | 'yoga' | 'exercise' | 'cycling' | 'other';

export type ReminderCategory =
  | 'medicine'
  | 'water'
  | 'meal'
  | 'exercise'
  | 'sleep'
  | 'routine'
  | 'seasonal'
  | 'custom';

export type ReminderRepeat = 'once' | 'daily' | 'weekly' | 'weekdays' | 'custom';

export type ReminderStatus = 'completed' | 'missed' | 'dismissed';

export type MealStatus = 'planned' | 'completed' | 'skipped' | 'delayed' | 'replaced';

export interface Nutrients {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fibre: number;
  iron?: number;
  calcium?: number;
  vitaminC?: number;
  sodium?: number;
}

export interface FoodItem {
  id: string;
  name: string;
  localNames?: { hi?: string; kn?: string };
  aliases?: string[];
  category: string;
  diet: string;
  per100g: Nutrients;
  defaultPortionGrams: number;
  portions: Array<{ label: string; grams: number }>;
  allergens: string[];
  tags?: string[];
  note?: string;
}

export interface UserProfile {
  uid: string;
  name: string;
  email?: string;
  ageRange?: string;
  language: Language;
  region?: string;
  foodPreference: FoodPreference;
  allergies: string[];
  dislikes: string[];
  cuisines: string[];
  activityPreferences: string[];
  wakeTime: string;
  sleepTime: string;
  reminderPreferences: { browser: boolean; background: boolean };
  selectedPractices: string[];
  practiceTimes: Record<string, string>;
  dashboardWidgets: string[];
  onboarded: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MealRecord {
  id: string;
  userId: string;
  foodName: string;
  ingredients: string[];
  mealType: MealType;
  quantity: string;
  grams: number | null;
  nutrition: Nutrients | null;
  matchedFoodId: string | null;
  source: 'scan' | 'manual' | 'database' | 'plan' | 'ingredients';
  notes?: string;
  timestamp: string;
  imageReference?: null;
}

export interface PlanItem {
  name: string;
  quantity: string;
  grams?: number;
  nutrition: Nutrients | null;
  matchedFoodId: string | null;
  matchedFoodName: string | null;
  estimatedGrams: number | null;
  matchConfidence: 'high' | 'medium' | 'low' | 'none';
  allergens: string[];
  estimated: true;
  caveat: string;
  alternatives: Array<{
    name: string;
    quantity: string;
    grams?: number;
    nutrition: Nutrients | null;
    matchedFoodId: string | null;
    matchedFoodName: string | null;
    estimatedGrams: number | null;
    matchConfidence: 'high' | 'medium' | 'low' | 'none';
  }>;
}

export interface PlannedMeal {
  mealType: MealType;
  time: string;
  items: PlanItem[];
  note: string;
  mealTotals: Nutrients | null;
  status: MealStatus;
  statusNote?: string;
}

export interface MealPlan {
  id: string;
  userId: string;
  date: string;
  meals: PlannedMeal[];
  preferences: Record<string, unknown>;
  summary: string;
  safetyNote: string;
  dayTotals: Nutrients | null;
  source: 'ai';
  createdAt: string;
  updatedAt: string;
}

export interface ActivityRecord {
  id: string;
  userId: string;
  activityType: ActivityType;
  durationMinutes: number;
  intensity: 'light' | 'moderate' | 'vigorous';
  source: 'manual' | 'sensor';
  estimated: boolean;
  notes?: string;
  timestamp: string;
}

export interface HydrationRecord {
  id: string;
  userId: string;
  quantityMl: number;
  timestamp: string;
}

export interface SleepRecord {
  id: string;
  userId: string;
  date: string;
  bedtime: string;
  wakeTime: string;
  durationMinutes: number;
  quality: number | null;
  notes?: string;
  createdAt: string;
}

export interface Reminder {
  id: string;
  userId: string;
  title: string;
  description: string;
  category: ReminderCategory;
  times: string[];
  repeat: ReminderRepeat;
  days: number[];
  startDate: string;
  endDate: string | null;
  enabled: boolean;
  notification: { browser: boolean };
  createdAt: string;
  updatedAt: string;
}

export interface ReminderHistory {
  id: string;
  userId: string;
  reminderId: string;
  reminderTitle: string;
  scheduledDate: string;
  scheduledTime: string;
  status: ReminderStatus;
  completedAt: string | null;
}

export interface DailyPractice {
  id: string;
  userId: string;
  practiceId: string;
  practiceName: string;
  date: string;
  completed: boolean;
  timestamp: string;
}

export interface MealPlanStatusUpdate {
  date: string;
  mealType: MealType;
  status: MealStatus;
  note?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  language: Language;
}

export interface ChatSession {
  id: string;
  userId: string;
  messages: ChatMessage[];
  updatedAt: string;
  contextEnabled: boolean;
}

export interface AppCapabilities {
  ai: boolean;
  firebaseAdmin: boolean;
  firebaseClient: boolean;
  webPush: boolean;
  usda: boolean;
}

export interface AppConfig {
  app: string;
  version: string;
  languages: Language[];
  capabilities: AppCapabilities;
  foodDatabaseSize: number;
  limitations: string[];
  disclaimer: string;
}

export interface ApiErrorShape {
  code?: string;
  message: string;
  details?: Array<{ path: string; message: string }>;
}

export interface DinacharyaPractice {
  id: string;
  title: string;
  summary: string;
  timeOfDay: 'morning' | 'day' | 'evening' | 'any';
  icon: string;
  traditional: string;
  steps: string[];
  benefits: string[];
  science: string;
  precautions: string[];
  references: Array<{ title: string; organisation: string; url: string }>;
}

export interface SustainablePractice {
  id: string;
  category: string;
  title: string;
  summary: string;
  why: string;
  how: string;
  examples: string[];
  precautions?: string;
  references: Array<{ title: string; organisation: string; url: string }>;
}

export interface PracticeCategory {
  id: string;
  title: string;
  description: string;
  icon: string;
}

export interface SeasonContent {
  season: string;
  title: string;
  months: string;
  summary: string;
  characteristics: string;
  challenges: string[];
  foods: string[];
  hydration: string;
  activity: string;
  sleep: string;
  hygiene: string[];
  precautions: string[];
  traditional: string;
  modern: string;
  references: Array<{ title: string; organisation: string; url: string }>;
}

export interface AwarenessTopic {
  id: string;
  title: string;
  summary: string;
  explanation: string;
  signs: string[];
  prevention: string[];
  hygiene: string[];
  seekCare: string[];
  references: Array<{ title: string; organisation: string; url: string }>;
}

export interface RecoveryResult {
  message: string;
  nextStep: string;
  snackSuggestion: string | null;
  timingAdjustment: string | null;
  encouragement: string;
  disclaimer: string;
}

export interface AnalysisFood {
  name: string;
  confidence: 'high' | 'medium' | 'low';
  ingredients: string[];
  dishType: string;
  preparation: string;
  portionEstimate: 'small' | 'medium' | 'large' | 'unknown';
  notes: string;
  match: {
    matchedFoodId: string | null;
    matchedFoodName: string | null;
    matchConfidence: 'high' | 'medium' | 'low' | 'none';
    estimatedGrams: number | null;
    nutrition: Nutrients | null;
    allergens: string[];
    caveat: string;
  };
}

export interface FoodAnalysisResponse {
  analysis: {
    foods: Array<Omit<AnalysisFood, 'match'>>;
    imageQuality: 'clear' | 'acceptable' | 'poor';
    notes: string;
    disclaimer: string;
  };
  foods: AnalysisFood[];
  nutritionSourceNote: string;
  portionNote: string;
}

export interface IngredientAnalysisResponse {
  analysis: {
    dishGuess: string | null;
    ingredients: Array<{
      name: string;
      confidence: 'high' | 'medium' | 'low';
      alternatives: string[];
      commonUses: string[];
      allergenWarnings: string[];
      nutritionNote: string;
      databaseMatch: {
        id: string;
        name: string;
        nutritionPer100g: Nutrients;
        allergens: string[];
      } | null;
      portionNutrition: Nutrients | null;
    }>;
    overallNotes: string;
    disclaimer: string;
  };
  nutritionSourceNote: string;
}

export interface LabelExtraction {
  productName: string | null;
  servingSize: string | null;
  energyKcal: number | null;
  proteinG: number | null;
  carbohydrateG: number | null;
  fatG: number | null;
  sugarG: number | null;
  fibreG: number | null;
  sodiumMg: number | null;
  ingredientList: string[] | null;
  confidence: 'high' | 'medium' | 'low';
  missingFields: string[];
  notes: string;
  disclaimer: string;
}

export interface LabelAnalysisResponse {
  extraction: LabelExtraction;
  sourceNote: string;
}

export interface PackagedProduct {
  barcode: string;
  productName: string | null;
  brand: string | null;
  quantity: string | null;
  servingSize: string | null;
  imageUrl: string | null;
  ingredientsText: string | null;
  allergens: string[];
  nutritionPer100g: {
    energyKcal: number | null;
    protein: number | null;
    carbs: number | null;
    fat: number | null;
    sugar: number | null;
    fibre: number | null;
    sodium: number | null;
  } | null;
  source: string;
  note: string;
}

export interface EnrichedPlanResponse {
  plan: {
    meals: PlannedMeal[];
    summary: string;
    safetyNote: string;
    dayTotals: Nutrients | null;
    nutritionNote: string;
  };
  source: 'ai';
  disclaimer: string;
}

export interface RecoveryResponse {
  recovery: RecoveryResult;
  source: 'ai';
  disclaimer: string;
}

export interface ChatResponse {
  reply: string;
  contextUsed: boolean;
  language: Language;
  disclaimer: string;
}

export interface EnrichedFoodEstimate {
  inputName: string;
  matchedFoodId: string | null;
  matchedFoodName: string | null;
  matchConfidence: 'high' | 'medium' | 'low' | 'none';
  grams: number | null;
  nutrition: Nutrients | null;
  per100g: Nutrients | null;
  allergens: string[];
  estimated: true;
  caveat: string;
}

export interface FoodEstimateResponse {
  estimate: EnrichedFoodEstimate;
  sourceNote: string;
}

export interface FoodSearchResponse {
  foods: FoodItem[];
  total: number;
  sourceNote: string;
}

export interface BarcodeResponse {
  product: PackagedProduct;
}

export interface PushConfig {
  enabled: boolean;
  publicKey: string | null;
  note: string;
}

export interface PushSyncResponse {
  synced: boolean;
  reminderCount: number;
  backgroundDelivery: boolean;
}

export interface DinacharyaResponse {
  items: DinacharyaPractice[];
  language: Language;
  note: string;
  disclaimer: string;
}

export interface PracticesResponse {
  categories: PracticeCategory[];
  practices: SustainablePractice[];
  language: Language;
  note: string;
}

export interface RitucharyaResponse {
  seasons: SeasonContent[];
  currentSeason: string;
  language: Language;
  note: string;
  disclaimer: string;
}

export interface SeasonalResponse {
  topics: AwarenessTopic[];
  language: Language;
  note: string;
  disclaimer: string;
}

export interface DashboardWidget {
  id: string;
  labelKey: 'dashboard.widgets.meals' | 'dashboard.widgets.hydration' | 'dashboard.widgets.activity' | 'dashboard.widgets.sleep' | 'dashboard.widgets.reminders' | 'dashboard.widgets.practices' | 'dashboard.widgets.charts' | 'dashboard.widgets.seasonal';
}
