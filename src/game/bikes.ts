import type {
  AudioProfileId,
  BikeClass,
  BikeCustomization,
  BikeModelId,
  BikeModelSpec,
  LiveryId,
  PaintFinish,
  RimColorId,
} from './types';

/**
 * Class-wide speedometer scale and configurable race distances.
 */
export const CLASS_MAX_DIAL_KMH: Record<BikeClass, number> = {
  Moped: 80,
  Scooter: 140,
  Naked: 280,
  'Maxi-scooter': 280,
};

export const CLASS_RACE_DISTANCE_M: Record<BikeClass, number> = {
  Moped: 1000,
  Scooter: 2000,
  Naked: 3000,
  'Maxi-scooter': 3000,
};

/**
 * Single easy-to-tweak configuration for all motorcycles in FX MOTO ALGERIA.
 * First bike (TMAX) is free/owned, and existing player progress on driver_rr stays unlocked.
 */
export const BIKES: Record<BikeModelId, BikeModelSpec> = {
  tmax: {
    id: 'tmax',
    name: 'TMAX 560',
    nameAr: 'تي ماكس 560',
    bikeClass: 'Maxi-scooter',
    tagline: 'Matte Black & Gold Twin-Cylinder Maxi',
    descriptionAr: 'سكوتر ماكسي مزدوج الأسطوانات بقوة وثبات عالٍ على الطريق السريع.',
    displacement: '562 cc',
    transmission: 'CVT Auto',
    gears: 1,
    unlockCost: 0, // First bike free (TMAX owned)
    baseTopSpeedKmh: 185,
    baseAccel: 30,
    baseBalance: 89,
    baseWheelieEase: 85,
    baseBraking: 86,
    weightKg: 218,
    wheelRadiusM: 0.27,
    maxDialKmh: CLASS_MAX_DIAL_KMH['Maxi-scooter'],
    raceDistanceM: CLASS_RACE_DISTANCE_M['Maxi-scooter'],
    uprightRider: false,
    defaultRiderStyle: 'track_black',
    assetDir: '/bikes/tmax',
    fallbackPhotoUrl: '/assets/sprites/chassis_tmax.png',
    defaultColor: '#1E242C',
    defaultRimColor: 'gold',
    audioProfileId: 'tmax',
  },
  sym_fiddle3: {
    id: 'sym_fiddle3',
    name: 'SYM Fiddle III',
    nameAr: 'سيم فيدل 3',
    bikeClass: 'Scooter',
    tagline: 'Silver Retro Urban Scooter 125–150 cc',
    descriptionAr: 'سكوتر كلاسيكي مريح وهادئ للمدينة، مثالي للمناورات السلسة والويلي الخفيف.',
    isNew: true,
    displacement: '125–150 cc',
    transmission: 'Automatic',
    gears: 1,
    unlockCost: 1200,
    baseTopSpeedKmh: 105,
    baseAccel: 14,
    baseBalance: 80,
    baseWheelieEase: 40,
    baseBraking: 64,
    weightKg: 118,
    wheelRadiusM: 0.22,
    maxDialKmh: CLASS_MAX_DIAL_KMH.Scooter,
    raceDistanceM: CLASS_RACE_DISTANCE_M.Scooter,
    uprightRider: true,
    defaultRiderStyle: 'track_blue',
    assetDir: '/bikes/sym_fiddle3',
    fallbackPhotoUrl: '/bikes/sym_fiddle3/preview.png',
    defaultColor: '#B7BDC4',
    defaultRimColor: 'silver',
    audioProfileId: 'sym_fiddle3',
  },
  naked_triple: {
    id: 'naked_triple',
    name: 'Naked Triple 890',
    nameAr: 'نيكد تريبل 890',
    bikeClass: 'Naked',
    tagline: 'Black & Blue Streetfighter 890 cc',
    descriptionAr: 'دراجة رياضية بثلاث أسطوانات و6 سرعات، تسارع شرس ورفع عجلة أمامية خاطف.',
    isNew: true,
    displacement: '890 cc',
    transmission: '6-Speed',
    gears: 6,
    unlockCost: 4500,
    baseTopSpeedKmh: 235,
    baseAccel: 42,
    baseBalance: 60,
    baseWheelieEase: 85,
    baseBraking: 94,
    weightKg: 189,
    wheelRadiusM: 0.30,
    maxDialKmh: CLASS_MAX_DIAL_KMH.Naked,
    raceDistanceM: CLASS_RACE_DISTANCE_M.Naked,
    uprightRider: false,
    defaultRiderStyle: 'vest_blue',
    assetDir: '/bikes/naked_triple',
    fallbackPhotoUrl: '/bikes/naked_triple/preview.png',
    defaultColor: '#1E56C6',
    defaultRimColor: 'blue',
    audioProfileId: 'naked_triple',
  },
  peugeot_vogue: {
    id: 'peugeot_vogue',
    name: 'Peugeot Vogue',
    nameAr: 'بيجو فوغ 103',
    bikeClass: 'Moped',
    tagline: 'White 50 cc Classic Moped',
    descriptionAr: 'الدراجة الجزائرية الأسطورية، خفيفة وسهلة التحكم بصوت محرك ثنائي الأشواط أصيل.',
    specialTag: 'legendary Algerian moped',
    isNew: true,
    displacement: '50 cc',
    transmission: 'Automatic (2T)',
    gears: 1,
    unlockCost: 300,
    baseTopSpeedKmh: 55,
    baseAccel: 8,
    baseBalance: 90,
    baseWheelieEase: 25,
    baseBraking: 52,
    weightKg: 54,
    wheelRadiusM: 0.28,
    maxDialKmh: CLASS_MAX_DIAL_KMH.Moped,
    raceDistanceM: CLASS_RACE_DISTANCE_M.Moped,
    uprightRider: true,
    defaultRiderStyle: 'track_blue',
    assetDir: '/bikes/peugeot_vogue',
    fallbackPhotoUrl: '/bikes/peugeot_vogue/preview.png',
    defaultColor: '#F4F5F7',
    defaultRimColor: 'silver',
    audioProfileId: 'peugeot_vogue',
  },
  driver_rr: {
    id: 'driver_rr',
    name: 'DRIVER RR',
    nameAr: 'درايفر آر آر',
    bikeClass: 'Scooter',
    tagline: 'Black & Red Street Underbone',
    descriptionAr: 'دراجة شارع خفيفة ورشيقة معروفة بالثبات وسهولة التوازن في السباقات.',
    displacement: '125 cc',
    transmission: 'Automatic',
    gears: 1,
    unlockCost: 0,
    baseTopSpeedKmh: 122,
    baseAccel: 20,
    baseBalance: 86,
    baseWheelieEase: 78,
    baseBraking: 74,
    weightKg: 108,
    wheelRadiusM: 0.25,
    maxDialKmh: CLASS_MAX_DIAL_KMH.Scooter,
    raceDistanceM: CLASS_RACE_DISTANCE_M.Scooter,
    uprightRider: false,
    defaultRiderStyle: 'track_blue',
    assetDir: '/bikes/driver_rr',
    fallbackPhotoUrl: '/assets/sprites/chassis_driver_rr.png',
    defaultColor: '#B91C1C',
    defaultRimColor: 'black',
    audioProfileId: 'driver_rr',
  },
  driver_sport: {
    id: 'driver_sport',
    name: 'DRIVER SPORT',
    nameAr: 'درايفر سبورت',
    bikeClass: 'Scooter',
    tagline: 'Ecstar Black & Crimson Sport Scooter',
    descriptionAr: 'نسخة رياضية من سكوتر الشارع بتسارع أسرع ومكابح محسّنة.',
    displacement: '150 cc',
    transmission: 'CVT Auto',
    gears: 1,
    unlockCost: 650,
    baseTopSpeedKmh: 132,
    baseAccel: 22,
    baseBalance: 88,
    baseWheelieEase: 82,
    baseBraking: 78,
    weightKg: 112,
    wheelRadiusM: 0.24,
    maxDialKmh: CLASS_MAX_DIAL_KMH.Scooter,
    raceDistanceM: CLASS_RACE_DISTANCE_M.Scooter,
    uprightRider: false,
    defaultRiderStyle: 'vest_blue',
    assetDir: '/bikes/driver_sport',
    fallbackPhotoUrl: '/assets/sprites/chassis_driver_sport.png',
    defaultColor: '#DC2626',
    defaultRimColor: 'red',
    audioProfileId: 'vms',
  },
};

export const BIKE_ORDER: BikeModelId[] = [
  'tmax',
  'peugeot_vogue',
  'sym_fiddle3',
  'naked_triple',
  'driver_rr',
  'driver_sport',
];

export const BIKE_CLASS_LABELS_AR: Record<BikeClass, string> = {
  Moped: 'موبيد',
  Scooter: 'سكوتر',
  Naked: 'نيكد',
  'Maxi-scooter': 'ماكسي سكوتر',
};

export interface BodyColorPreset {
  id: string;
  nameAr: string;
  nameEn: string;
  hex: string;
}

export const BODY_COLORS: BodyColorPreset[] = [
  { id: 'pearl_white', nameAr: 'أبيض لؤلؤي', nameEn: 'Pearl White', hex: '#F3F5F8' },
  { id: 'matte_black', nameAr: 'أسود مطفي', nameEn: 'Stealth Black', hex: '#22262C' },
  { id: 'royal_blue', nameAr: 'أزرق ملكي', nameEn: 'Royal Blue', hex: '#1D4ED8' },
  { id: 'algerian_red', nameAr: 'أحمر جزائري', nameEn: 'Algerian Red', hex: '#C81E2D' },
  { id: 'olive_green', nameAr: 'أخضر زيتي', nameEn: 'Olive Green', hex: '#2F6B46' },
  { id: 'metallic_grey', nameAr: 'رمادي معدني', nameEn: 'Gunmetal Grey', hex: '#7A838E' },
  { id: 'gold', nameAr: 'ذهبي', nameEn: 'Gold', hex: '#C89B2B' },
  { id: 'orange', nameAr: 'برتقالي', nameEn: 'Orange', hex: '#EA580C' },
];

export interface FinishOption {
  id: PaintFinish;
  nameAr: string;
  nameEn: string;
  costDA: number;
}

export const PAINT_FINISHES: FinishOption[] = [
  { id: 'gloss', nameAr: 'لامع', nameEn: 'Gloss', costDA: 0 },
  { id: 'matte', nameAr: 'مطفي', nameEn: 'Matte', costDA: 0 },
  { id: 'metallic', nameAr: 'معدني', nameEn: 'Metallic', costDA: 150 },
  { id: 'chrome', nameAr: 'كروم', nameEn: 'Chrome', costDA: 300 },
];

export interface RimColorOption {
  id: RimColorId;
  nameAr: string;
  nameEn: string;
  hex: string;
}

export const RIM_COLORS: RimColorOption[] = [
  { id: 'silver', nameAr: 'فضي', nameEn: 'Silver', hex: '#C8CED6' },
  { id: 'black', nameAr: 'أسود', nameEn: 'Black', hex: '#1E232A' },
  { id: 'gold', nameAr: 'ذهبي', nameEn: 'Gold', hex: '#D4A537' },
  { id: 'red', nameAr: 'أحمر', nameEn: 'Red', hex: '#DC2626' },
  { id: 'blue', nameAr: 'أزرق', nameEn: 'Blue', hex: '#2563EB' },
  { id: 'white', nameAr: 'أبيض', nameEn: 'White', hex: '#F1F5F9' },
];

export interface LiveryOption {
  id: LiveryId;
  nameAr: string;
  nameEn: string;
}

export const LIVERIES: LiveryOption[] = [
  { id: 'stock', nameAr: 'أصلي', nameEn: 'Stock' },
  { id: 'racing_stripes', nameAr: 'خطوط السباق', nameEn: 'Racing Stripes' },
  { id: 'algerian_flag', nameAr: 'العلم الجزائري', nameEn: 'Algerian Flag' },
  { id: 'carbon', nameAr: 'كاربون', nameEn: 'Carbon' },
  { id: 'retro_two_tone', nameAr: 'لونين ريترو', nameEn: 'Retro Two-Tone' },
  { id: 'street_graffiti', nameAr: 'غرافيتي الشارع', nameEn: 'Street Graffiti' },
];

export const WILAYA_CODES: { code: string; name: string }[] = [
  { code: '01', name: 'Adrar' }, { code: '02', name: 'Chlef' }, { code: '03', name: 'Laghouat' },
  { code: '04', name: 'Oum El Bouaghi' }, { code: '05', name: 'Batna' }, { code: '06', name: 'Béjaïa' },
  { code: '07', name: 'Biskra' }, { code: '08', name: 'Béchar' }, { code: '09', name: 'Blida' },
  { code: '10', name: 'Bouira' }, { code: '11', name: 'Tamanrasset' }, { code: '12', name: 'Tébessa' },
  { code: '13', name: 'Tlemcen' }, { code: '14', name: 'Tiaret' }, { code: '15', name: 'Tizi Ouzou' },
  { code: '16', name: 'Alger' }, { code: '17', name: 'Djelfa' }, { code: '18', name: 'Jijel' },
  { code: '19', name: 'Sétif' }, { code: '20', name: 'Saïda' }, { code: '21', name: 'Skikda' },
  { code: '22', name: 'Sidi Bel Abbès' }, { code: '23', name: 'Annaba' }, { code: '24', name: 'Guelma' },
  { code: '25', name: 'Constantine' }, { code: '26', name: 'Médéa' }, { code: '27', name: 'Mostaganem' },
  { code: '28', name: 'M\'Sila' }, { code: '29', name: 'Mascara' }, { code: '30', name: 'Ouargla' },
  { code: '31', name: 'Oran' }, { code: '32', name: 'El Bayadh' }, { code: '33', name: 'Illizi' },
  { code: '34', name: 'Bordj Bou Arréridj' }, { code: '35', name: 'Boumerdès' }, { code: '36', name: 'El Tarf' },
  { code: '37', name: 'Tindouf' }, { code: '38', name: 'Tissemsilt' }, { code: '39', name: 'El Oued' },
  { code: '40', name: 'Khenchela' }, { code: '41', name: 'Souk Ahras' }, { code: '42', name: 'Tipaza' },
  { code: '43', name: 'Mila' }, { code: '44', name: 'Aïn Defla' }, { code: '45', name: 'Naâma' },
  { code: '46', name: 'Aïn Témouchent' }, { code: '47', name: 'Ghardaïa' }, { code: '48', name: 'Relizane' },
  { code: '49', name: 'Timimoun' }, { code: '50', name: 'Bordj Badji Mokhtar' }, { code: '51', name: 'Ouled Djellal' },
  { code: '52', name: 'Béni Abbès' }, { code: '53', name: 'In Salah' }, { code: '54', name: 'In Guezzam' },
  { code: '55', name: 'Touggourt' }, { code: '56', name: 'Djanet' }, { code: '57', name: 'El M\'Ghair' },
  { code: '58', name: 'El Meniaa' },
];

export function getRimHex(rimColor: RimColorId): string {
  return RIM_COLORS.find((r) => r.id === rimColor)?.hex ?? '#C8CED6';
}

export function getDefaultCustomization(bikeId: BikeModelId): BikeCustomization {
  const spec = BIKES[bikeId] ?? BIKES.tmax;
  return {
    color: spec.defaultColor,
    finish: 'gloss',
    rimColor: spec.defaultRimColor,
    livery: 'stock',
  };
}

export function normalizeCustomization(
  bikeId: BikeModelId,
  raw?: Partial<BikeCustomization> | null
): BikeCustomization {
  const fallback = getDefaultCustomization(bikeId);
  if (!raw) return fallback;
  const color = typeof raw.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.color)
    ? raw.color.toUpperCase()
    : fallback.color;
  const finish: PaintFinish =
    raw.finish && PAINT_FINISHES.some((f) => f.id === raw.finish) ? raw.finish : fallback.finish;
  const rimColor: RimColorId =
    raw.rimColor && RIM_COLORS.some((r) => r.id === raw.rimColor) ? raw.rimColor : fallback.rimColor;
  const livery: LiveryId =
    raw.livery && LIVERIES.some((l) => l.id === raw.livery) ? raw.livery : fallback.livery;
  return { color, finish, rimColor, livery };
}

export function customizationCacheKey(bikeId: BikeModelId, c: BikeCustomization): string {
  return `${bikeId}|${c.color.toUpperCase()}|${c.finish}|${c.livery}|${c.rimColor}`;
}

export function getSameClassBikeIds(bikeId: BikeModelId): BikeModelId[] {
  const cls = BIKES[bikeId]?.bikeClass ?? 'Scooter';
  return BIKE_ORDER.filter((id) => BIKES[id].bikeClass === cls);
}

export function getRaceLengthForBike(bikeId: BikeModelId): number {
  return BIKES[bikeId]?.raceDistanceM ?? CLASS_RACE_DISTANCE_M.Naked;
}

export function getMaxDialForBikeClass(bikeId: BikeModelId): number {
  const cls = BIKES[bikeId]?.bikeClass ?? 'Scooter';
  return CLASS_MAX_DIAL_KMH[cls];
}

export function getBikeAudioProfileId(bikeId: BikeModelId): AudioProfileId {
  return BIKES[bikeId]?.audioProfileId ?? 'tmax';
}

export function randomRivalCustomization(_bikeId: BikeModelId, seed: number): BikeCustomization {
  const pick = <T,>(arr: T[], salt: number): T =>
    arr[Math.abs(Math.floor(seed * 31 + salt * 17)) % arr.length];
  const color = pick(BODY_COLORS, 3).hex;
  const finish = pick<PaintFinish>(['gloss', 'matte', 'metallic'], 7);
  const rimColor = pick(RIM_COLORS, 11).id;
  const livery = pick(LIVERIES, 13).id;
  return {
    color,
    finish,
    rimColor,
    livery,
  };
}
