import type { Cuisine } from '../types/dataset';

export const FOOD_MEDIA = {
  // Original uploaded cinematic studio assets (100% visually verified via view_file)
  masalaDosa: '/assets/aistudio/image-3_cb7ea778.jpeg',
  biryaniHandi: '/assets/aistudio/image-4_ddb43503.jpeg',
  wokNoodles: '/assets/aistudio/image-6_94b4709f.jpeg',
  rasmalai: '/assets/aistudio/image-2_85cfb780.jpeg',
  kadaiPaneer: '/assets/aistudio/image-5_815d70cd.jpeg',
  kadaiPaneerCopper: '/assets/aistudio/Cinematic_Kadai_Paneer_Delight_f9f7a838.png',
  alooParatha: '/assets/aistudio/Golden_Butter_Aloo_Paratha_Feast_15b638f0.png',
  jeeraRice: '/assets/aistudio/Rustic_Copper_Bowl_of_Jeera_Rice_36cb94da.png',

  // Generated exact cinematic studio photos for every remaining dataset dish
  bhelPuri: '/src/assets/images/dish_bhel_puri_1798135535916.jpg',
  butterChicken: '/src/assets/images/dish_butter_chicken_1798135436379.jpg',
  chettinadChicken: '/src/assets/images/dish_chettinad_chicken_1798135435939.jpg',
  chickenKathiRoll: '/src/assets/images/dish_chicken_kathi_roll_1798135538178.jpg',
  chilliPaneer: '/src/assets/images/dish_chilli_paneer_1798135502321.jpg',
  chocolateBrownie: '/src/assets/images/dish_chocolate_brownie_1798135572066.jpg',
  choleBhature: '/src/assets/images/dish_chole_bhature_1798135438662.jpg',
  crabMasala: '/src/assets/images/dish_crab_masala_1798135573438.jpg',
  dabeli: '/src/assets/images/dish_dabeli_1798135534615.jpg',
  dalMakhani: '/src/assets/images/dish_dal_makhani_1798135437463.jpg',
  eggBiryani: '/src/assets/images/dish_egg_biryani_1798135475446.jpg',
  eggFriedRice: '/src/assets/images/dish_egg_fried_rice_1798135502799.jpg',
  fishFry: '/src/assets/images/dish_fish_fry_1798135574690.jpg',
  fruitCustard: '/src/assets/images/dish_fruit_custard_1798135569878.jpg',
  grilledChickenBowl: '/src/assets/images/dish_grilled_chicken_bowl_1798135539894.jpg',
  gulabJamun: '/src/assets/images/dish_gulab_jamun_1798135541381.jpg',
  idliSambar: '/src/assets/images/dish_idli_sambar_1798135438187.jpg',
  kungPaoChicken: '/src/assets/images/dish_kung_pao_chicken_1798135506535.jpg',
  lemonRice: '/src/assets/images/dish_lemon_rice_1798135470988.jpg',
  meduVada: '/src/assets/images/dish_medu_vada_1798135467686.jpg',
  milletKhichdi: '/src/assets/images/dish_millet_khichdi_1798135541874.jpg',
  muttonBiryani: '/src/assets/images/dish_mutton_biryani_1798135472839.jpg',
  mysoreMasalaDosa: '/src/assets/images/dish_mysore_masala_dosa_1798135469613.jpg',
  paneerBiryani: '/src/assets/images/dish_paneer_biryani_1798135471545.jpg',
  paneerButterMasala: '/src/assets/images/dish_paneer_butter_masala_1798135440569.jpg',
  paneerTikkaSalad: '/src/assets/images/dish_paneer_tikka_salad_1798135539558.jpg',
  paniPuri: '/src/assets/images/dish_pani_puri_1798135507744.jpg',
  pavBhaji: '/src/assets/images/dish_pav_bhaji_1798135505550.jpg',
  peanutChikki: '/src/assets/images/dish_peanut_chikki_1798135571083.jpg',
  prawnCurry: '/src/assets/images/dish_prawn_curry_1798135571043.jpg',
  quinoaSalad: '/src/assets/images/dish_quinoa_salad_1798135435516.jpg',
  ravaUpma: '/src/assets/images/dish_rava_upma_1798135470062.jpg',
  roganJosh: '/src/assets/images/dish_rogan_josh_1798135439614.jpg',
  schezwanFriedRice: '/src/assets/images/dish_schezwan_fried_rice_1798135502194.jpg',
  sproutsChaat: '/src/assets/images/dish_sprouts_chaat_1798135539281.jpg',
  vadaPav: '/src/assets/images/dish_vada_pav_1798135505686.jpg',
  vegDumBiryani: '/src/assets/images/dish_veg_dum_biryani_1798135471935.jpg',
  vegManchurian: '/src/assets/images/dish_veg_manchurian_1798135502751.jpg',
  vegThaliCoastal: '/src/assets/images/dish_veg_thali_coastal_1798135574005.jpg',
} as const;

/** Exact 1-to-1 lookup for all 46 distinct base dishes in dishes_c83e1dea.json */
const EXACT_DISH_IMAGE: Record<string, string> = {
  'aloo paratha': FOOD_MEDIA.alooParatha,
  'bhel puri': FOOD_MEDIA.bhelPuri,
  'butter chicken': FOOD_MEDIA.butterChicken,
  'chettinad chicken': FOOD_MEDIA.chettinadChicken,
  'chicken kathi roll': FOOD_MEDIA.chickenKathiRoll,
  'chilli paneer': FOOD_MEDIA.chilliPaneer,
  'chocolate brownie': FOOD_MEDIA.chocolateBrownie,
  'chole bhature': FOOD_MEDIA.choleBhature,
  'crab masala': FOOD_MEDIA.crabMasala,
  'dabeli': FOOD_MEDIA.dabeli,
  'dal makhani': FOOD_MEDIA.dalMakhani,
  'egg biryani': FOOD_MEDIA.eggBiryani,
  'egg fried rice': FOOD_MEDIA.eggFriedRice,
  'fish fry': FOOD_MEDIA.fishFry,
  'fruit custard': FOOD_MEDIA.fruitCustard,
  'grilled chicken bowl': FOOD_MEDIA.grilledChickenBowl,
  'gulab jamun': FOOD_MEDIA.gulabJamun,
  'hyderabadi chicken biryani': FOOD_MEDIA.biryaniHandi,
  'idli sambar': FOOD_MEDIA.idliSambar,
  'jeera rice': FOOD_MEDIA.jeeraRice,
  'kadai paneer': FOOD_MEDIA.kadaiPaneer,
  'kung pao chicken': FOOD_MEDIA.kungPaoChicken,
  'lemon rice': FOOD_MEDIA.lemonRice,
  'masala dosa': FOOD_MEDIA.masalaDosa,
  'medu vada': FOOD_MEDIA.meduVada,
  'millet khichdi': FOOD_MEDIA.milletKhichdi,
  'mutton biryani': FOOD_MEDIA.muttonBiryani,
  'mysore masala dosa': FOOD_MEDIA.mysoreMasalaDosa,
  'paneer biryani': FOOD_MEDIA.paneerBiryani,
  'paneer butter masala': FOOD_MEDIA.paneerButterMasala,
  'paneer tikka salad': FOOD_MEDIA.paneerTikkaSalad,
  'pani puri': FOOD_MEDIA.paniPuri,
  'pav bhaji': FOOD_MEDIA.pavBhaji,
  'peanut chikki': FOOD_MEDIA.peanutChikki,
  'prawn curry': FOOD_MEDIA.prawnCurry,
  'quinoa salad': FOOD_MEDIA.quinoaSalad,
  'rasmalai': FOOD_MEDIA.rasmalai,
  'rava upma': FOOD_MEDIA.ravaUpma,
  'rogan josh': FOOD_MEDIA.roganJosh,
  'schezwan fried rice': FOOD_MEDIA.schezwanFriedRice,
  'sprouts chaat': FOOD_MEDIA.sproutsChaat,
  'vada pav': FOOD_MEDIA.vadaPav,
  'veg dum biryani': FOOD_MEDIA.vegDumBiryani,
  'veg hakka noodles': FOOD_MEDIA.wokNoodles,
  'veg manchurian': FOOD_MEDIA.vegManchurian,
  'veg thali (coastal)': FOOD_MEDIA.vegThaliCoastal,
};

export const CUISINE_DEFAULT_IMAGE: Record<Cuisine, string> = {
  'South Indian': FOOD_MEDIA.masalaDosa,
  Biryani: FOOD_MEDIA.biryaniHandi,
  Chinese: FOOD_MEDIA.wokNoodles,
  Healthy: FOOD_MEDIA.quinoaSalad,
  Desserts: FOOD_MEDIA.rasmalai,
  'North Indian': FOOD_MEDIA.butterChicken,
  'Street Food': FOOD_MEDIA.pavBhaji,
  Seafood: FOOD_MEDIA.prawnCurry,
};

const CUISINE_POOLS: Record<Cuisine, string[]> = {
  'South Indian': [
    FOOD_MEDIA.masalaDosa,
    FOOD_MEDIA.mysoreMasalaDosa,
    FOOD_MEDIA.idliSambar,
    FOOD_MEDIA.meduVada,
    FOOD_MEDIA.lemonRice,
    FOOD_MEDIA.chettinadChicken,
  ],
  Biryani: [
    FOOD_MEDIA.biryaniHandi,
    FOOD_MEDIA.muttonBiryani,
    FOOD_MEDIA.paneerBiryani,
    FOOD_MEDIA.eggBiryani,
    FOOD_MEDIA.vegDumBiryani,
  ],
  Chinese: [
    FOOD_MEDIA.wokNoodles,
    FOOD_MEDIA.schezwanFriedRice,
    FOOD_MEDIA.chilliPaneer,
    FOOD_MEDIA.vegManchurian,
    FOOD_MEDIA.kungPaoChicken,
    FOOD_MEDIA.eggFriedRice,
  ],
  Healthy: [
    FOOD_MEDIA.quinoaSalad,
    FOOD_MEDIA.paneerTikkaSalad,
    FOOD_MEDIA.grilledChickenBowl,
    FOOD_MEDIA.sproutsChaat,
    FOOD_MEDIA.milletKhichdi,
  ],
  Desserts: [
    FOOD_MEDIA.rasmalai,
    FOOD_MEDIA.gulabJamun,
    FOOD_MEDIA.chocolateBrownie,
    FOOD_MEDIA.fruitCustard,
    FOOD_MEDIA.peanutChikki,
  ],
  'North Indian': [
    FOOD_MEDIA.butterChicken,
    FOOD_MEDIA.kadaiPaneer,
    FOOD_MEDIA.dalMakhani,
    FOOD_MEDIA.paneerButterMasala,
    FOOD_MEDIA.choleBhature,
    FOOD_MEDIA.roganJosh,
    FOOD_MEDIA.alooParatha,
  ],
  'Street Food': [
    FOOD_MEDIA.pavBhaji,
    FOOD_MEDIA.paniPuri,
    FOOD_MEDIA.vadaPav,
    FOOD_MEDIA.dabeli,
    FOOD_MEDIA.bhelPuri,
    FOOD_MEDIA.chickenKathiRoll,
  ],
  Seafood: [
    FOOD_MEDIA.prawnCurry,
    FOOD_MEDIA.crabMasala,
    FOOD_MEDIA.fishFry,
    FOOD_MEDIA.vegThaliCoastal,
  ],
};

function normalizeBaseDishName(dishName: string): string {
  return dishName
    .replace(/\s*\((Regular|Large|Combo|Special)\)\s*$/i, '')
    .trim()
    .toLowerCase();
}

export function getDishImage(dishName: string, cuisine?: Cuisine): string {
  const key = normalizeBaseDishName(dishName);
  if (EXACT_DISH_IMAGE[key]) return EXACT_DISH_IMAGE[key];

  return cuisine ? CUISINE_DEFAULT_IMAGE[cuisine] : FOOD_MEDIA.kadaiPaneer;
}

export function getRestaurantImage(cuisine: Cuisine, id: string): string {
  const numeric = parseInt(id.replace(/\D/g, ''), 10) || 1;
  const pool = CUISINE_POOLS[cuisine];
  if (pool && pool.length > 0) {
    return pool[numeric % pool.length];
  }
  return CUISINE_DEFAULT_IMAGE[cuisine];
}

export function getCuisineFallbackGradient(cuisine?: Cuisine): string {
  switch (cuisine) {
    case 'Biryani':
      return 'linear-gradient(135deg, #2d140c 0%, #5c2610 100%)';
    case 'South Indian':
      return 'linear-gradient(135deg, #10261b 0%, #244a32 100%)';
    case 'Chinese':
      return 'linear-gradient(135deg, #2b0f14 0%, #631c24 100%)';
    case 'Healthy':
    case 'Seafood':
      return 'linear-gradient(135deg, #0f2529 0%, #1d494f 100%)';
    case 'Desserts':
      return 'linear-gradient(135deg, #2b1420 0%, #5d263e 100%)';
    default:
      return 'linear-gradient(135deg, #26160c 0%, #5a3114 100%)';
  }
}
