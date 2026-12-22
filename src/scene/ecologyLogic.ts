import {
  mulberry32,
  type AppleTreePlacement,
  type CypressPlacement,
  type FoliagePlacement,
  type SakuraTreePlacement,
  type SeasonalFlowerSpecies,
  type SmallTreePlacement,
  type WillowTreePlacement,
} from './terrainMath';

export const DAYS_PER_YEAR = 365;
/**
 * Initial world day (Year 1, day 128 ~ 立夏 / late spring into early summer)
 * so the scene opens in the iconic lush sunlit storybook meadow before flowing across seasons & years.
 */
export const INITIAL_WORLD_DAY = 128;
export const MAX_TIMELINE_YEARS = 30;
export const MAX_TIMELINE_DAYS = DAYS_PER_YEAR * MAX_TIMELINE_YEARS;

export type PlantCategory =
  | 'bush'
  | 'cypress'
  | 'smallTree'
  | 'loneTree'
  | 'appleTree'
  | 'willowTree'
  | 'sakuraTree';

export type PlantStage =
  | 'unborn'
  | 'sapling'
  | 'growing'
  | 'mature'
  | 'senescent'
  | 'dead_snag'
  | 'fallen_log'
  | 'decomposed';

export interface WorldDateInfo {
  worldDay: number;
  year: number;
  dayOfYear: number;
  month: number;
  solarTerm: string;
  seasonName: '春' | '夏' | '秋' | '冬';
  yearProgress: number; // [0, 1)
}

export interface SeasonalEnvironment {
  dayOfYear: number;
  warmth: number; // [0, 1]: 0 = deepest winter (大寒), 1 = peak summer (大暑)
  springProgress: number; // [0, 1] spring blossom & fresh shoot peak
  autumnProgress: number; // [0, 1] autumn foliage & leaf-drop peak
  winterProgress: number; // [0, 1] deep winter bare-branch dormancy
  meadowSunlitHex: number;
  meadowValleyHex: number;
  meadowFarHex: number;
  meadowBankHex: number;
  reedColorHex: number;
  reedHeightScale: number;
  lilyPadScale: number;
  lilyPadColorHex: number;
  lilyBlossomScale: number;
  autumnLeafDropRate: number;
  ambientLeafTintHex: number;
  /** Seasonal daytime watercolor pond deep & shallow tints. */
  pondDeepDayHex: number;
  pondShallowDayHex: number;
  /** Seasonal nighttime watercolor pond deep & shallow tints. */
  pondDeepNightHex: number;
  pondShallowNightHex: number;
  /** Translucent winter shoreline skim-ice coverage [0..0.82] (peaking in 大寒, 0 in warm months). */
  pondIceCoverage: number;
  /** Hydrological water surface elevation offset in meters (+spring snowmelt, -dry autumn). */
  pondWaterLevelOffset: number;
  /** Visual shoreline extent multiplier [0.93..1.03] coupled to seasonal water volume. */
  pondWaterExtent: number;
  /** Floating fallen autumn leaf density on pond surface [0..1] (peaks 寒露–立冬). */
  pondFloatingAutumnLeaves: number;
  /** Seasonal shoreline stone moss tint (vibrant moss -> warm autumn olive -> cool winter stone). */
  pondStoneTintHex: number;
}

export interface PlantLifecycleSpec {
  id: number;
  category: PlantCategory;
  isDeciduous: boolean;
  /** World day when this plant first germinates (negative = already growing before Day 0). */
  birthDay: number;
  /** Days from germination to reach near-full adult stature (~2–5 years). */
  maturityDays: number;
  /** Living lifespan in days before natural senescence & mortality. */
  lifespanDays: number;
  /** Days dead tree stands as a weathered bare snag before toppling & decaying. */
  snagDurationDays: number;
  /** Days spent as a toppled/decomposing log before a successor sapling germinates. */
  logDecayDays: number;
  /** Whether a new sapling regenerates in this ecological niche after decomposition. */
  regenerates: boolean;
  /** Natural per-plant phenology shift in days (-18..+18) so trees never change in unison. */
  phenologyOffsetDays: number;
  /** Autumn leaf pigment palette index for deciduous species. */
  autumnColorHex: number;
  /** Spring blossom tint (0 if non-flowering, or soft cream/blush hex). */
  blossomColorHex: number;
  /** Base summer foliage hex color. */
  summerColorHex: number;
  /** Winter evergreen foliage hex color (used only when !isDeciduous). */
  winterEvergreenHex: number;
  /** Direction (radians) in which a dead snag gradually leans/topples. */
  fallDirectionRad: number;
  /** Maximum adult stature multiplier relative to placement base size. */
  maxGrowthScale: number;
}

export interface PlantVitalState {
  stage: PlantStage;
  generation: number;
  ageDays: number;
  /** Overall living/dead trunk stature scale (0 when unborn/decomposed). */
  trunkScale: number;
  /** Physical crown span multiplier relative to trunkScale (stays broad during thinning, 0 only when completely bare/dead). */
  foliageScale: number;
  /** True botanical leaf fullness / openwork density [0..1] (thins gradually in autumn, fills in spring, 0 when bare/dead). */
  foliageDensity: number;
  /** Whether bare branch skeleton / deadwood trunk should be visible. */
  showSkeleton: boolean;
  /** Spring blossom flush intensity [0..1] for flowering deciduous trees. */
  blossomFactor: number;
  /** Current blended foliage color hex. */
  foliageColorHex: number;
  /** Current bark/wood color hex (shifts from living charcoal-umber to pale silver-grey deadwood). */
  trunkColorHex: number;
  /** Tilt angle in radians as an elder/dead tree leans or topples into a fallen log. */
  tiltRad: number;
  /** Direction of lean/topple in radians. */
  tiltYawRad: number;
  /** 0..1 vitality index (1 = healthy peak, < 0.5 = senescent, 0 = dead). */
  vigor: number;
}

export interface ApplePhenologyState {
  /** 3D spring apple-blossom cluster scale [0..1] (peaks ~清明–谷雨, 0 outside spring or on saplings/dead trees). */
  blossomScale: number;
  /** Whole-cluster blossom coverage [0..1] for organic bud-opening & petal-fall thinning. */
  blossomDensity: number;
  /** Subtle watercolor blossom tint multiplier (creamy pink-white). */
  blossomColorHex: number;
  /** 3D hanging apple fruit scale [0..1.06] (forms late spring, swells through summer, plump in autumn, 0 in winter). */
  fruitScale: number;
  /** Remaining fruit cluster density on branches [0..1] (full crop through ripening, thins naturally as ripe apples detach). */
  fruitDensity: number;
  /** Fraction [0..1] of this tree's ripe apple crop that has naturally detached so far this autumn. */
  fruitDropProgress: number;
  /** Density [0..1] of fallen windfall apples resting on the grass beneath the tree before decaying into winter soil. */
  fallenGroundDensity: number;
  /** Ripeness progression [0..1]: 0 = tender summer apple-green, 0.45 = sunlit honey-blush, 1.0 = ripe crimson-red. */
  fruitRipeness: number;
  /** Current blended fruit pigment hex color. */
  fruitColorHex: number;
  /** Tree-local phenological day-of-year [0..365) used to time individual windfall apple rot & disappearance. */
  phenoDay: number;
}

export interface SakuraPhenologyState {
  /** 3D spring sakura cherry-blossom cloud scale [0..1.1] (peaks ~春分–清明 day 72..106). */
  blossomScale: number;
  /** Whole-cluster blossom coverage [0..1] for lush bloom & sakura-snow petal fall. */
  blossomDensity: number;
  /** Live blossom color tint (rosy buds -> blush cherry-pink -> pale petal-fall snow). */
  blossomColorHex: number;
  /** Spring cherry petal shedding intensity [0..1] (peaks ~清明–谷雨 day 92..116). */
  petalDropRate: number;
}

export interface SeasonalFlowerState {
  /** Visible vertical & radial bloom growth scale [0..1.12]; 0 when dormant out-of-season. */
  scale: number;
  /** Subtle senescence tint factor [0..1] as the flower fades at season's end. */
  senescence: number;
  /** True when the flower patch is actively blooming above ground. */
  visible: boolean;
}

/** Short ecological lifespan (days) a fallen apple remains visible on the grass before rotting away completely. */
export const WINDFALL_ROT_DAYS = 11;

export interface WindfallSlotDecayState {
  active: boolean;
  ageDays: number;
  rotProgress: number;
}

/**
 * Evaluates whether a specific ground windfall apple (dropped at normalized `slotDropRatio` in [0..1]
 * across the autumn shedding window day 254..316) is currently resting/rotting on the grass,
 * or has either not fallen yet or already rotted away and disappeared.
 */
export function evaluateWindfallSlotDecay(
  phenoDay: number,
  slotDropRatio: number,
  rotDays = WINDFALL_ROT_DAYS,
): WindfallSlotDecayState {
  const dropDay = 254 + Math.max(0, Math.min(1, slotDropRatio)) * 62;
  const ageDays = phenoDay - dropDay;
  if (ageDays < 0 || ageDays >= rotDays) {
    return { active: false, ageDays: Math.max(0, ageDays), rotProgress: ageDays >= rotDays ? 1 : 0 };
  }
  return {
    active: true,
    ageDays,
    rotProgress: ageDays / Math.max(0.1, rotDays),
  };
}

/**
 * 24 Traditional Solar Terms aligned to calendar day-of-year (Day 0 = Jan 1).
 */
const SOLAR_TERMS: ReadonlyArray<{ startDay: number; name: string; season: '春' | '夏' | '秋' | '冬' }> = [
  { startDay: 0, name: '小寒', season: '冬' },
  { startDay: 19, name: '大寒', season: '冬' },
  { startDay: 34, name: '立春', season: '春' },
  { startDay: 49, name: '雨水', season: '春' },
  { startDay: 64, name: '惊蛰', season: '春' },
  { startDay: 79, name: '春分', season: '春' },
  { startDay: 94, name: '清明', season: '春' },
  { startDay: 109, name: '谷雨', season: '春' },
  { startDay: 125, name: '立夏', season: '夏' },
  { startDay: 140, name: '小满', season: '夏' },
  { startDay: 156, name: '芒种', season: '夏' },
  { startDay: 171, name: '夏至', season: '夏' },
  { startDay: 187, name: '小暑', season: '夏' },
  { startDay: 203, name: '大暑', season: '夏' },
  { startDay: 218, name: '立秋', season: '秋' },
  { startDay: 234, name: '处暑', season: '秋' },
  { startDay: 249, name: '白露', season: '秋' },
  { startDay: 265, name: '秋分', season: '秋' },
  { startDay: 280, name: '寒露', season: '秋' },
  { startDay: 295, name: '霜降', season: '秋' },
  { startDay: 310, name: '立冬', season: '冬' },
  { startDay: 325, name: '小雪', season: '冬' },
  { startDay: 340, name: '大雪', season: '冬' },
  { startDay: 355, name: '冬至', season: '冬' },
];

const AUTUMN_LEAF_PALETTE = [
  0xd5ae47, // golden birch yellow
  0xc98b3c, // warm amber ochre
  0xb96236, // burnt sienna rust
  0xa44a34, // muted autumn crimson-terracotta
  0xc29e44, // olive-gold poplar
];

const BLOSSOM_PALETTE = [
  0xf8cdd4, // soft watercolor cherry-blossom pink
  0xf7d9cb, // warm apricot-peach spring blossom
  0xf2bac6, // delicate rose-petal blush
];

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function lerpHex(hexA: number, hexB: number, t: number): number {
  const c = clamp01(t);
  const rA = (hexA >> 16) & 0xff;
  const gA = (hexA >> 8) & 0xff;
  const bA = hexA & 0xff;
  const rB = (hexB >> 16) & 0xff;
  const gB = (hexB >> 8) & 0xff;
  const bB = hexB & 0xff;
  const r = Math.round(rA + (rB - rA) * c);
  const g = Math.round(gA + (gB - gA) * c);
  const b = Math.round(bA + (bB - bA) * c);
  return (r << 16) | (g << 8) | b;
}

function cyclicBell(dayOfYear: number, peakDay: number, halfWidth: number): number {
  let diff = Math.abs(dayOfYear - peakDay);
  if (diff > DAYS_PER_YEAR * 0.5) {
    diff = DAYS_PER_YEAR - diff;
  }
  return Math.exp(-0.5 * Math.pow(diff / halfWidth, 2));
}

/**
 * Formats continuous `worldDay` into Year, Month, Day-of-Year, Season, and 24 Solar Term.
 */
export function formatWorldDate(worldDay: number): WorldDateInfo {
  const safeDay = Math.max(0, worldDay);
  const year = Math.floor(safeDay / DAYS_PER_YEAR) + 1;
  const dayOfYear = safeDay % DAYS_PER_YEAR;
  const month = Math.min(12, Math.floor((dayOfYear / DAYS_PER_YEAR) * 12) + 1);

  let term = SOLAR_TERMS[0];
  for (let i = SOLAR_TERMS.length - 1; i >= 0; i--) {
    if (dayOfYear >= SOLAR_TERMS[i].startDay) {
      term = SOLAR_TERMS[i];
      break;
    }
  }

  return {
    worldDay: safeDay,
    year,
    dayOfYear,
    month,
    solarTerm: term.name,
    seasonName: term.season,
    yearProgress: dayOfYear / DAYS_PER_YEAR,
  };
}

/**
 * Evaluates continuous year-round phenology for meadow terrain, pond flora,
 * and ambient botanical tones without discrete 4-season snapping.
 * Winter shifts grass to muted dormant straw-sage & bare deciduous earthiness (NOT fake snow!).
 */
export function computeSeasonalEnvironment(dayOfYearRaw: number): SeasonalEnvironment {
  const dayOfYear = ((dayOfYearRaw % DAYS_PER_YEAR) + DAYS_PER_YEAR) % DAYS_PER_YEAR;

  // Annual warmth sine wave: coldest around day 18 (大寒), warmest around day 200 (大暑)
  const warmth = 0.5 - 0.5 * Math.cos(((dayOfYear - 18) / DAYS_PER_YEAR) * Math.PI * 2);

  // Smooth overlapping phenological waves (never hard steps)
  const springProgress = cyclicBell(dayOfYear, 94, 32); // 春分–谷雨 tender spring sprout peak
  const summerProgress = cyclicBell(dayOfYear, 178, 36); // 夏至–小暑 deep lush summer emerald peak
  const autumnProgress = cyclicBell(dayOfYear, 276, 36); // 秋分–霜降 golden-amber harvest hillside peak
  const winterProgress = cyclicBell(dayOfYear, 16, 46); // 大雪–立春 deep frost-cured dormancy

  // Meadow sunlit grass & hillside base (calibrated for neutral-luminance meadowMap):
  // Spring: tender bright sprout chartreuse-lime
  // Summer: lush sun-drenched Ghibli emerald-chartreuse
  // Autumn: rich golden-amber hay & warm tawny ochre
  // Winter: frost-cured dry straw-tan & dormant weathered earth (never white snow paint!)
  let meadowSunlitHex = 0xc1d660; // balanced early-summer sunlit Ghibli meadow
  let meadowValleyHex = 0x7ea94a;
  let meadowFarHex = 0xb4ca73;
  let meadowBankHex = 0x5c8b4d;

  // Spring: fresh, crisp, bright tender-shoot yellow-green
  meadowSunlitHex = lerpHex(meadowSunlitHex, 0xc3ee6d, springProgress * 0.88);
  meadowValleyHex = lerpHex(meadowValleyHex, 0x86c450, springProgress * 0.82);
  meadowFarHex = lerpHex(meadowFarHex, 0xb9e386, springProgress * 0.80);
  meadowBankHex = lerpHex(meadowBankHex, 0x6ba753, springProgress * 0.78);

  // Peak Summer: deeper, richer emerald-green vitality across valley & sunlit slopes
  meadowSunlitHex = lerpHex(meadowSunlitHex, 0x8cc248, summerProgress * 0.84);
  meadowValleyHex = lerpHex(meadowValleyHex, 0x558d3c, summerProgress * 0.86);
  meadowFarHex = lerpHex(meadowFarHex, 0x80b056, summerProgress * 0.80);
  meadowBankHex = lerpHex(meadowBankHex, 0x42743e, summerProgress * 0.82);

  // Autumn: unmistakably warm golden-wheat & amber-ochre autumn hillsides (zero green mud!)
  meadowSunlitHex = lerpHex(meadowSunlitHex, 0xdfb24f, autumnProgress * 0.94);
  meadowValleyHex = lerpHex(meadowValleyHex, 0xb48338, autumnProgress * 0.92);
  meadowFarHex = lerpHex(meadowFarHex, 0xcda45d, autumnProgress * 0.90);
  meadowBankHex = lerpHex(meadowBankHex, 0x896e3c, autumnProgress * 0.88);

  // Winter: frost-cured dry straw-tan, weathered taupe-beige & cool dormant earth (muted, wb < 0xc0 & wr < 0xd8)
  meadowSunlitHex = lerpHex(meadowSunlitHex, 0xc4aa87, winterProgress * 0.96);
  meadowValleyHex = lerpHex(meadowValleyHex, 0x968167, winterProgress * 0.95);
  meadowFarHex = lerpHex(meadowFarHex, 0xaba290, winterProgress * 0.94);
  meadowBankHex = lerpHex(meadowBankHex, 0x786a58, winterProgress * 0.92);

  // Pond reeds: lush deep green in summer -> amber-tan dried stalks in autumn/winter -> green shoots in spring
  let reedColorHex = 0x35643c;
  reedColorHex = lerpHex(reedColorHex, 0x4d7e42, springProgress * 0.55);
  reedColorHex = lerpHex(reedColorHex, 0x9f8446, autumnProgress * 0.82);
  reedColorHex = lerpHex(reedColorHex, 0x827350, winterProgress * 0.92);
  const reedHeightScale = 0.58 + 0.42 * smoothstep(0.18, 0.78, warmth);

  // Floating lily pads & blossoms: die back underwater in winter, unfurl in late spring, bloom in summer
  const lilyPadScale = smoothstep(76, 128, dayOfYear) * (1 - smoothstep(285, 326, dayOfYear));
  const lilyBlossomScale = smoothstep(126, 162, dayOfYear) * (1 - smoothstep(246, 278, dayOfYear));
  let lilyPadColorHex = 0x5f9458;
  lilyPadColorHex = lerpHex(lilyPadColorHex, 0x76aa5e, springProgress * 0.5);
  lilyPadColorHex = lerpHex(lilyPadColorHex, 0x948347, autumnProgress * 0.82);

  // Natural autumn leaf-drop wind rate (peaks during 寒露–立冬)
  const autumnLeafDropRate = cyclicBell(dayOfYear, 294, 24);

  // Ambient floating leaf/petal tint for particle system
  let ambientLeafTintHex = 0xa9c964;
  ambientLeafTintHex = lerpHex(ambientLeafTintHex, 0xf2dbd4, springProgress * 0.65);
  ambientLeafTintHex = lerpHex(ambientLeafTintHex, 0xd48e3b, autumnProgress * 0.92);
  ambientLeafTintHex = lerpHex(ambientLeafTintHex, 0x8e8363, winterProgress * 0.75);

  // Pond seasonal hydrology, water pigments, translucent shoreline skim-ice & stone moss
  // Spring: fresh snowmelt jade-cerulean | Summer: iconic mineral teal | Autumn: tannin olive-slate | Winter: cold steel-slate
  let pondDeepDayHex = 0x52867a;
  let pondShallowDayHex = 0xa5cab5;
  pondDeepDayHex = lerpHex(pondDeepDayHex, 0x48858d, springProgress * 0.72);
  pondShallowDayHex = lerpHex(pondShallowDayHex, 0xa8d4c7, springProgress * 0.68);
  pondDeepDayHex = lerpHex(pondDeepDayHex, 0x4b6a61, autumnProgress * 0.78);
  pondShallowDayHex = lerpHex(pondShallowDayHex, 0x99a684, autumnProgress * 0.78);
  pondDeepDayHex = lerpHex(pondDeepDayHex, 0x3b5869, winterProgress * 0.92);
  pondShallowDayHex = lerpHex(pondShallowDayHex, 0x7e99a6, winterProgress * 0.88);

  let pondDeepNightHex = 0x1d3b4b;
  let pondShallowNightHex = 0x3f6b76;
  pondDeepNightHex = lerpHex(pondDeepNightHex, 0x1b3f52, springProgress * 0.5);
  pondShallowNightHex = lerpHex(pondShallowNightHex, 0x447582, springProgress * 0.5);
  pondDeepNightHex = lerpHex(pondDeepNightHex, 0x1f333a, autumnProgress * 0.7);
  pondShallowNightHex = lerpHex(pondShallowNightHex, 0x465b59, autumnProgress * 0.68);
  pondDeepNightHex = lerpHex(pondDeepNightHex, 0x162b3d, winterProgress * 0.88);
  pondShallowNightHex = lerpHex(pondShallowNightHex, 0x426176, winterProgress * 0.85);

  // Translucent shoreline skim-ice forms smoothly from 小雪/大雪 -> peaks at 大寒 -> thaws cleanly by 惊蛰
  const rawFreeze = cyclicBell(dayOfYear, 16, 29);
  const pondIceCoverage = smoothstep(0.24, 0.96, rawFreeze) * 0.78;

  // Hydrological water level: swells with spring thaw/rain (清明–芒种), recedes gently in dry autumn (白露–霜降)
  const springSwell = cyclicBell(dayOfYear, 118, 48);
  const autumnDrawdown = cyclicBell(dayOfYear, 276, 44);
  const pondWaterLevelOffset = springSwell * 0.048 - autumnDrawdown * 0.056 - winterProgress * 0.022;
  const pondWaterExtent = 0.995 + springSwell * 0.036 - autumnDrawdown * 0.062 - winterProgress * 0.018;

  // Fallen golden/amber autumn leaves floating gently on the pond mirror (寒露–小雪)
  const pondFloatingAutumnLeaves =
    smoothstep(248, 286, dayOfYear) * (1 - smoothstep(322, 360, dayOfYear));

  // Shoreline mossy stone tint shifts subtly across seasons
  let pondStoneTintHex = 0xdde5d8;
  pondStoneTintHex = lerpHex(pondStoneTintHex, 0xcfdcc6, springProgress * 0.5);
  pondStoneTintHex = lerpHex(pondStoneTintHex, 0xded4be, autumnProgress * 0.72);
  pondStoneTintHex = lerpHex(pondStoneTintHex, 0xcbd1d4, winterProgress * 0.82);

  return {
    dayOfYear,
    warmth,
    springProgress,
    autumnProgress,
    winterProgress,
    meadowSunlitHex,
    meadowValleyHex,
    meadowFarHex,
    meadowBankHex,
    reedColorHex,
    reedHeightScale,
    lilyPadScale,
    lilyPadColorHex,
    lilyBlossomScale,
    autumnLeafDropRate,
    ambientLeafTintHex,
    pondDeepDayHex,
    pondShallowDayHex,
    pondDeepNightHex,
    pondShallowNightHex,
    pondIceCoverage,
    pondWaterLevelOffset,
    pondWaterExtent,
    pondFloatingAutumnLeaves,
    pondStoneTintHex,
  };
}

export interface PondFloraVigor {
  /** Multi-year + staggered seasonal size multiplier [0..1.32]. */
  scaleFactor: number;
  /** Individual seasonal yellowing/browning shift [0..1]. */
  senescence: number;
  /** Gentle reed winter droop/lean angle in radians. */
  winterDroopRad: number;
}

/**
 * Evaluates staggered seasonal & multi-year growth/turnover vigor for individual pond flora
 * (lily pads, waterlily blossoms, shoreline reeds) so aquatic plants grow richer over the years,
 * emerge & die back individually, and renew naturally across 12-year cycles.
 */
export function evaluatePondFloraVigor(
  kind: 'pad' | 'blossom' | 'reed',
  index: number,
  worldDay: number,
): PondFloraVigor {
  const safeDay = Math.max(0, worldDay);
  const yearFrac = safeDay / DAYS_PER_YEAR;
  // Stagger each individual plant's phenology by -14..+14 days so pads/reeds never pop in unison
  const offsetDays = (((index * 37) % 29) - 14);
  const localDayOfYear = (((safeDay + offsetDays) % DAYS_PER_YEAR) + DAYS_PER_YEAR) % DAYS_PER_YEAR;

  // Multi-year natural colonization curve: Year 1 modest -> Years 3-6 lush -> gentle wave renewal
  const colonyWave = 0.84 + 0.24 * Math.sin((yearFrac + index * 0.19) * 0.95) + Math.min(0.22, yearFrac * 0.045);

  if (kind === 'pad') {
    const seasonal =
      smoothstep(72, 126, localDayOfYear) * (1 - smoothstep(282, 326, localDayOfYear));
    const senescence = smoothstep(252, 314, localDayOfYear);
    // Occasional 1-year dormancy gap for older outer pads so the pad arrangement evolves across years
    const turnoverPhase = (yearFrac * 0.28 + index * 0.31) % 1;
    const turnover = turnoverPhase > 0.84 ? 0.32 : 1.0;
    return {
      scaleFactor: seasonal * colonyWave * turnover,
      senescence,
      winterDroopRad: 0,
    };
  }

  if (kind === 'blossom') {
    const seasonal =
      smoothstep(124, 160, localDayOfYear) * (1 - smoothstep(244, 278, localDayOfYear));
    // Extra blossoms flourish more abundantly from Year 2 onward
    const bloomMaturity = index < 2 ? 1.0 : smoothstep(0.6, 2.2, yearFrac + index * 0.15);
    return {
      scaleFactor: seasonal * (0.85 + 0.3 * bloomMaturity) * Math.min(1.25, colonyWave),
      senescence: smoothstep(235, 272, localDayOfYear),
      winterDroopRad: 0,
    };
  }

  // Shoreline reeds: fresh shoots shoot up in spring, stand tall in summer, turn golden & droop gently in winter
  const warmth = 0.5 - 0.5 * Math.cos(((localDayOfYear - 18) / DAYS_PER_YEAR) * Math.PI * 2);
  const seasonalHeight = 0.48 + 0.52 * smoothstep(0.16, 0.78, warmth);
  const winterDroop = smoothstep(0.45, 0.05, warmth) * (0.24 + ((index * 17) % 10) * 0.022);
  const senescence = smoothstep(240, 320, localDayOfYear) + smoothstep(0.25, 0.0, warmth) * 0.5;
  return {
    scaleFactor: seasonalHeight * (0.88 + Math.min(0.26, yearFrac * 0.04) + 0.1 * Math.sin(yearFrac * 1.1 + index)),
    senescence: clamp01(senescence),
    winterDroopRad: winterDroop,
  };
}

/**
 * Evaluates a single plant's biological age, growth stature, deciduous leaf-out/senescence/shedding,
 * evergreen winter persistence, spring blossoms, death into bare weathered snag, fallen log decay,
 * and next-generation sapling regeneration at any continuous `worldDay`.
 */
export function evaluatePlantState(
  spec: PlantLifecycleSpec,
  worldDay: number,
): PlantVitalState {
  const cycleLength = spec.lifespanDays + spec.snagDurationDays + spec.logDecayDays + 140;
  const elapsedSinceFirstBirth = worldDay - spec.birthDay;

  let generation = 0;
  let localAge = elapsedSinceFirstBirth;
  if (spec.regenerates && elapsedSinceFirstBirth >= cycleLength) {
    generation = Math.floor(elapsedSinceFirstBirth / cycleLength);
    localAge = elapsedSinceFirstBirth - generation * cycleLength;
  }

  // Per-generation subtle natural variation in fall direction & phenology
  const tiltYawRad = spec.fallDirectionRad + generation * 2.17;
  const phenoDay =
    (((worldDay + spec.phenologyOffsetDays + generation * 7) % DAYS_PER_YEAR) + DAYS_PER_YEAR) %
    DAYS_PER_YEAR;

  const LIVING_BARK = 0x5c4c3c;
  const ELDER_BARK = 0x706352;
  const DEAD_SNAG_WOOD = 0x958d7f;
  const FALLEN_LOG_WOOD = 0x7a7162;

  // 1. Unborn seed waiting for spring germination
  if (localAge < 0) {
    return {
      stage: 'unborn',
      generation,
      ageDays: localAge,
      trunkScale: 0,
      foliageScale: 0,
      foliageDensity: 0,
      showSkeleton: false,
      blossomFactor: 0,
      foliageColorHex: spec.summerColorHex,
      trunkColorHex: LIVING_BARK,
      tiltRad: 0,
      tiltYawRad,
      vigor: 0,
    };
  }

  // 2. Post-death decomposition pause before next-generation sapling sprouts
  const totalVisibleLife = spec.lifespanDays + spec.snagDurationDays + spec.logDecayDays;
  if (localAge >= totalVisibleLife) {
    return {
      stage: 'decomposed',
      generation,
      ageDays: localAge,
      trunkScale: 0,
      foliageScale: 0,
      foliageDensity: 0,
      showSkeleton: false,
      blossomFactor: 0,
      foliageColorHex: spec.summerColorHex,
      trunkColorHex: FALLEN_LOG_WOOD,
      tiltRad: 0,
      tiltYawRad,
      vigor: 0,
    };
  }

  // Biological growth curve: shoots up smoothly as a sapling and continues visibly expanding across decades
  const livingAge = Math.min(localAge, spec.lifespanDays);
  const maturityT = clamp01(livingAge / Math.max(120, spec.maturityDays));
  // Youthful establishment phase: 0.16 sapling -> 0.74 young adult at maturityDays
  const growthCurve = Math.pow(maturityT, 0.74) * (1.16 - 0.16 * maturityT);
  // Unclamped multi-decade secondary expansion: 0.74 -> 1.00 across adult life (never freezes early)
  const adultSpan = Math.max(1200, spec.lifespanDays * 0.85 - spec.maturityDays);
  const adultT = clamp01((livingAge - spec.maturityDays) / adultSpan);
  const adultBonus = Math.pow(adultT, 0.85) * 0.26;
  const trunkScale = Math.min(
    spec.maxGrowthScale,
    (0.16 + growthCurve * 0.58 + adultBonus) * spec.maxGrowthScale,
  );

  // 3. Fallen decaying deadwood log (tilted/lying near forest floor, slowly shrinking back into soil)
  const deadTime = localAge - spec.lifespanDays;
  if (deadTime >= spec.snagDurationDays) {
    const decayT = clamp01((deadTime - spec.snagDurationDays) / Math.max(60, spec.logDecayDays));
    const toppleRad = 0.28 + smoothstep(0, 0.28, decayT) * 1.12; // tilts gently toward ground (~80 deg)
    const shrink = 1 - smoothstep(0.65, 1.0, decayT);
    return {
      stage: 'fallen_log',
      generation,
      ageDays: localAge,
      trunkScale: trunkScale * shrink,
      foliageScale: 0,
      foliageDensity: 0,
      showSkeleton: shrink > 0.05,
      blossomFactor: 0,
      foliageColorHex: DEAD_SNAG_WOOD,
      trunkColorHex: lerpHex(DEAD_SNAG_WOOD, FALLEN_LOG_WOOD, decayT),
      tiltRad: toppleRad,
      tiltYawRad,
      vigor: 0,
    };
  }

  // 4. Dead standing snag (枯树): zero foliage even in peak summer, pale silver-grey weathered wood
  if (deadTime >= 0) {
    const snagT = clamp01(deadTime / Math.max(60, spec.snagDurationDays));
    const leanRad = 0.04 + snagT * 0.24;
    return {
      stage: 'dead_snag',
      generation,
      ageDays: localAge,
      trunkScale,
      foliageScale: 0,
      foliageDensity: 0,
      showSkeleton: true,
      blossomFactor: 0,
      foliageColorHex: DEAD_SNAG_WOOD,
      trunkColorHex: lerpHex(ELDER_BARK, DEAD_SNAG_WOOD, smoothstep(0, 0.35, snagT)),
      tiltRad: leanRad,
      tiltYawRad,
      vigor: 0,
    };
  }

  // 5. Living stages: sapling -> growing -> mature -> senescent
  const lifeRatio = livingAge / Math.max(365, spec.lifespanDays);
  let stage: PlantStage = 'mature';
  let vigor = 1.0;
  let elderLean = 0;

  if (maturityT < 0.34) {
    stage = 'sapling';
    vigor = 0.96;
  } else if (maturityT < 0.85) {
    stage = 'growing';
    vigor = 1.0;
  } else if (lifeRatio >= 0.88) {
    stage = 'senescent';
    const senT = clamp01((lifeRatio - 0.88) / 0.12);
    vigor = 1.0 - senT * 0.52;
    elderLean = senT * 0.05;
  }

  // Seasonal phenology: Deciduous vs Evergreen
  if (!spec.isDeciduous) {
    // Evergreens (cypress spires & evergreen winter shrubs) keep dense foliage year-round!
    const winterCold = cyclicBell(phenoDay, 16, 52);
    const springFlush = cyclicBell(phenoDay, 118, 32);
    let colorHex = spec.summerColorHex;
    colorHex = lerpHex(colorHex, spec.winterEvergreenHex, winterCold * 0.82);
    if (springFlush > 0.05) {
      colorHex = lerpHex(colorHex, 0x457343, springFlush * 0.24);
    }
    if (stage === 'sapling') {
      colorHex = lerpHex(colorHex, 0x4f7f46, 0.22);
    } else if (stage === 'senescent') {
      colorHex = lerpHex(colorHex, 0x626b49, (1 - vigor) * 0.72);
    }

    const evergreenDensity = 0.92 + 0.08 * vigor;
    return {
      stage,
      generation,
      ageDays: localAge,
      trunkScale,
      foliageScale: 0.95 + 0.05 * vigor,
      foliageDensity: evergreenDensity,
      showSkeleton: false,
      blossomFactor: 0,
      foliageColorHex: colorHex,
      trunkColorHex: lerpHex(LIVING_BARK, ELDER_BARK, clamp01(lifeRatio)),
      tiltRad: elderLean,
      tiltYawRad,
      vigor,
    };
  }

  // Deciduous broadleaf phenology (TRUE LEAF DENSITY / SPARSITY, NOT BALLOON SCALING!):
  // Deep winter (days 0..62 & 324..365): completely bare trunk & graceful fine twigs (foliageDensity = 0)
  // Spring leaf-out (days 62..126): buds unfurl gradually 0 -> 1.0 into lush dense canopy
  // Summer (days 126..254): dense full vibrant green crown (foliageDensity ~ 1.0)
  // Autumn gradual thinning (days 254..324): foliage turns gold/amber/russet & thins organically into dappled openwork revealing branches, then sheds completely bare!
  const budOut = smoothstep(62, 126, phenoDay);
  const leafDrop = smoothstep(254, 324, phenoDay);
  const seasonalLeafCover = budOut * (1 - leafDrop);

  // True leaf fullness/sparsity (senescent elders carry slightly airier openwork crowns)
  const foliageDensity = seasonalLeafCover * (0.68 + 0.32 * vigor);
  // Keep physical canopy spread wide & botanical while leaves thin organically (0 only once completely bare)
  const foliageScale = foliageDensity <= 0.02 ? 0 : 0.88 + 0.12 * foliageDensity;

  // Blossom window for flowering spring species (清明–谷雨)
  const blossomFactor =
    spec.blossomColorHex > 0 && stage !== 'sapling'
      ? cyclicBell(phenoDay, 98, 14) * smoothstep(0.12, 0.55, seasonalLeafCover)
      : 0;

  // Continuous botanical color journey: tender sprout -> spring blossom -> summer green -> autumn gold/russet
  const springTender = (1 - smoothstep(82, 138, phenoDay)) * smoothstep(60, 86, phenoDay);
  const autumnTurn = smoothstep(234, 286, phenoDay);
  const lateBrown = smoothstep(290, 320, phenoDay);

  let foliageColorHex = spec.summerColorHex;
  // Fresh tender chartreuse-yellow-green spring buds
  foliageColorHex = lerpHex(foliageColorHex, 0xa8cf5c, springTender * 0.68);
  // Soft watercolor spring blossoms on flowering trees
  if (blossomFactor > 0.02) {
    foliageColorHex = lerpHex(foliageColorHex, spec.blossomColorHex, blossomFactor * 0.86);
  }
  // Rich individual autumn pigment (gold / amber / burnt russet)
  foliageColorHex = lerpHex(foliageColorHex, spec.autumnColorHex, autumnTurn * 0.92);
  // Crisp late-autumn dried leaf umber right before dropping
  foliageColorHex = lerpHex(foliageColorHex, 0x825b36, lateBrown * 0.55);

  if (stage === 'sapling') {
    foliageColorHex = lerpHex(foliageColorHex, 0x9bc758, 0.22);
  } else if (stage === 'senescent') {
    foliageColorHex = lerpHex(foliageColorHex, 0x8d824b, (1 - vigor) * 0.55);
  }

  return {
    stage,
    generation,
    ageDays: localAge,
    trunkScale,
    foliageScale,
    foliageDensity,
    // Graceful inner branches stand beneath deciduous canopies and peek through whenever foliage thins
    showSkeleton: true,
    blossomFactor,
    foliageColorHex,
    trunkColorHex: lerpHex(LIVING_BARK, ELDER_BARK, clamp01(lifeRatio)),
    tiltRad: elderLean,
    tiltYawRad,
    vigor,
  };
}

/**
 * Evaluates authentic botanical flowering & fruiting phenology for an apple tree at any `worldDay`:
 * - Winter dormancy (小雪–惊蛰): 0 blossoms, 0 fruit (bare branches).
 * - Spring blossom flush (春分–谷雨, peak ~清明 day 96..110): abundant pink-white 3D apple blossoms.
 * - Early-to-mid summer (立夏–大暑, day 120..215): blossoms fade, small fresh green apples form & swell.
 * - Late summer & autumn harvest (立秋–霜降, day 215..302): apples reach plump full size & ripen green -> gold-blush -> crisp crimson red.
 * - Late autumn fruit drop (霜降–小雪, day 292..322): apples gradually thin & drop before winter dormancy.
 * - Maturity gating: very young saplings (`stage === 'sapling'`) and dead/unborn trees produce 0 blossoms & 0 fruit.
 */
export function evaluateApplePhenology(
  spec: PlantLifecycleSpec,
  worldDay: number,
  vitalState: PlantVitalState,
): ApplePhenologyState {
  const empty: ApplePhenologyState = {
    blossomScale: 0,
    blossomDensity: 0,
    blossomColorHex: 0xfff3f6,
    fruitScale: 0,
    fruitDensity: 0,
    fruitDropProgress: 0,
    fallenGroundDensity: 0,
    fruitRipeness: 0,
    fruitColorHex: 0x7db948,
    phenoDay: 0,
  };

  if (
    vitalState.stage === 'unborn' ||
    vitalState.stage === 'sapling' ||
    vitalState.stage === 'dead_snag' ||
    vitalState.stage === 'fallen_log' ||
    vitalState.stage === 'decomposed' ||
    vitalState.trunkScale <= 0.04
  ) {
    return empty;
  }

  const phenoDay =
    (((worldDay + spec.phenologyOffsetDays + vitalState.generation * 7) % DAYS_PER_YEAR) +
      DAYS_PER_YEAR) %
    DAYS_PER_YEAR;

  // Fruit-bearing maturity factor: growing trees ramp crop smoothly; mature/prime trees bear full rich harvest
  const bearingFactor =
    vitalState.stage === 'growing'
      ? 0.72 + 0.28 * clamp01((vitalState.ageDays - spec.maturityDays * 0.34) / Math.max(180, spec.maturityDays * 0.5))
      : 0.65 + 0.35 * vitalState.vigor;

  // 1. Spring Apple Blossom Flush (buds open ~day 74, lush full bloom ~day 90..112, petal fall finishes ~day 132)
  const blossomOpen = smoothstep(74, 92, phenoDay);
  const blossomFade = 1 - smoothstep(110, 132, phenoDay);
  const blossomEnvelope = blossomOpen * blossomFade;
  const blossomScale = blossomEnvelope > 0.01 ? (0.35 + 0.65 * Math.pow(blossomEnvelope, 0.65)) * bearingFactor : 0;
  const blossomDensity = blossomEnvelope > 0.01 ? clamp01(Math.pow(blossomEnvelope, 0.52) * bearingFactor) : 0;

  // Pink buds -> snowy blush-white full bloom -> soft warm cream petal-fall
  const bloomPeak = smoothstep(82, 102, phenoDay);
  const blossomColorHex = lerpHex(0xf9c8d6, 0xfff5f7, bloomPeak * 0.78);

  // 2. Summer Fruit Set -> Plump Autumn Ripening -> Natural Post-Ripening Abscission & Windfall
  // Fruit sets right after petal-fall (~day 116), swells through summer (~day 120..242), ripens (~186..266),
  // then naturally detaches once ripe (~day 254..318, 秋分–小雪) and rests on the meadow grass before returning to soil (~day 318..346)!
  const fruitSet = smoothstep(115, 136, phenoDay);
  const fruitDropProgress = smoothstep(254, 318, phenoDay);
  const fruitHold = 1 - fruitDropProgress;
  const growthRamp = smoothstep(118, 242, phenoDay);

  const rawFruitPresence = fruitSet * fruitHold;
  const fruitScale =
    rawFruitPresence > 0.01
      ? (0.30 + 0.74 * Math.pow(growthRamp, 0.72)) * (0.78 + 0.22 * bearingFactor)
      : 0;
  const fruitDensity =
    rawFruitPresence > 0.01
      ? clamp01(smoothstep(115, 142, phenoDay) * fruitHold * (0.74 + 0.26 * bearingFactor))
      : 0;

  // Windfall apples rot & disappear shortly after dropping (~11 days), clearing cleanly right after late-autumn shedding (~day 318..330)
  const windfallAccum = smoothstep(254, 274, phenoDay);
  const windfallDecay = 1 - smoothstep(316, 330, phenoDay);
  const fallenGroundDensity =
    windfallAccum * windfallDecay > 0.01
      ? clamp01(windfallAccum * windfallDecay * (0.78 + 0.22 * bearingFactor))
      : 0;

  // Authentic ripening color journey: fresh apple-green -> golden-yellow blush -> rich storybook crimson red!
  const fruitRipeness = smoothstep(186, 266, phenoDay);
  const youngGreen = 0x7cb847;
  const honeyBlush = 0xe1b448;
  const ripeCrimson = spec.id % 3 === 0 ? 0xd93a2e : spec.id % 3 === 1 ? 0xcf3028 : 0xe04834;
  const fruitColorHex =
    fruitRipeness < 0.42
      ? lerpHex(youngGreen, honeyBlush, fruitRipeness / 0.42)
      : lerpHex(honeyBlush, ripeCrimson, (fruitRipeness - 0.42) / 0.58);

  return {
    blossomScale,
    blossomDensity,
    blossomColorHex,
    fruitScale,
    fruitDensity,
    fruitDropProgress,
    fallenGroundDensity,
    fruitRipeness,
    fruitColorHex,
    phenoDay,
  };
}

/**
 * Evaluates authentic Mountain Sakura (山樱树) spring cherry-blossom phenology:
 * - Buds swell early spring (~day 60..74, 惊蛰–春分),
 * - Full breathtaking pink blossom cloud (~day 74..102, 春分–清明) BEFORE full green leaf flush,
 * - Gentle "sakura snow" petal fall (~day 94..116, 清明–谷雨) shedding blush-pink petals in the wind,
 * - Zero blossoms outside spring or on very young saplings / dead snags.
 */
export function evaluateSakuraPhenology(
  spec: PlantLifecycleSpec,
  worldDay: number,
  vitalState: PlantVitalState,
): SakuraPhenologyState {
  if (
    vitalState.stage === 'unborn' ||
    vitalState.stage === 'sapling' ||
    vitalState.stage === 'dead_snag' ||
    vitalState.stage === 'fallen_log' ||
    vitalState.stage === 'decomposed' ||
    vitalState.trunkScale <= 0.04
  ) {
    return { blossomScale: 0, blossomDensity: 0, blossomColorHex: 0xffc6d6, petalDropRate: 0 };
  }

  const phenoDay =
    (((worldDay + spec.phenologyOffsetDays + vitalState.generation * 7) % DAYS_PER_YEAR) +
      DAYS_PER_YEAR) %
    DAYS_PER_YEAR;

  const maturityBoost =
    vitalState.stage === 'growing'
      ? 0.78 + 0.22 * clamp01((vitalState.ageDays - spec.maturityDays * 0.34) / Math.max(180, spec.maturityDays * 0.5))
      : 0.70 + 0.30 * vitalState.vigor;

  const open = smoothstep(58, 76, phenoDay);
  const fade = 1 - smoothstep(98, 120, phenoDay);
  const env = open * fade;

  const blossomScale = env > 0.01 ? (0.42 + 0.66 * Math.pow(env, 0.58)) * maturityBoost : 0;
  const blossomDensity = env > 0.01 ? clamp01(Math.pow(env, 0.48) * maturityBoost) : 0;

  // Deep rosy sakura buds -> radiant soft cherry pink full bloom -> pale blush-white petal fall
  const peakT = smoothstep(66, 92, phenoDay);
  const fadeT = smoothstep(94, 114, phenoDay);
  let blossomColorHex = lerpHex(0xf49db7, 0xffd0df, peakT);
  blossomColorHex = lerpHex(blossomColorHex, 0xfff0f5, fadeT * 0.55);

  const petalDropRate =
    smoothstep(86, 102, phenoDay) * (1 - smoothstep(108, 122, phenoDay)) * maturityBoost;

  return {
    blossomScale,
    blossomDensity,
    blossomColorHex,
    petalDropRate,
  };
}

/**
 * Evaluates smooth seasonal emergence, peak bloom, and gentle dormancy fade for
 * each of the four seasonal wildflower species across the continuous 365-day calendar.
 */
export function evaluateSeasonalFlowerState(
  species: SeasonalFlowerSpecies,
  worldDay: number,
  phenologyOffsetDays = 0,
): SeasonalFlowerState {
  const localDay =
    (((worldDay + phenologyOffsetDays) % DAYS_PER_YEAR) + DAYS_PER_YEAR) % DAYS_PER_YEAR;

  let env = 0;
  let senescence = 0;

  if (species === 'springRapeseed') {
    // Spring wildflower wave (立春–立夏, day 36..134, peak 春分–清明 ~86..102; fades out cleanly as summer opens)
    const up = smoothstep(34, 62, localDay);
    const down = 1 - smoothstep(112, 136, localDay);
    env = up * down;
    senescence = smoothstep(108, 134, localDay);
  } else if (species === 'summerDaisyBell') {
    // Summer wildflower wave (谷雨末–立秋, day 114..226, already blooming at 立夏 128, peak 夏至–小暑 ~174)
    const up = smoothstep(112, 132, localDay);
    const down = 1 - smoothstep(206, 228, localDay);
    env = up * down;
    senescence = smoothstep(200, 226, localDay);
  } else if (species === 'autumnCosmos') {
    // Autumn wildflower wave (立秋–立冬, day 214..314, peak 秋分–寒露 ~268)
    const up = smoothstep(212, 236, localDay);
    const down = 1 - smoothstep(292, 316, localDay);
    env = up * down;
    senescence = smoothstep(286, 314, localDay);
  } else {
    // Winter snowdrops & wintersweet wave (立冬–雨水, wrapping across Jan 1: day 310..365 & 0..52, peak 冬至–大寒)
    const wrappedDay = localDay > 200 ? localDay - DAYS_PER_YEAR : localDay; // -165..+200
    const up = smoothstep(-56, -24, wrappedDay);
    const down = 1 - smoothstep(32, 54, wrappedDay);
    env = up * down;
    senescence = smoothstep(28, 52, wrappedDay);
  }

  if (env <= 0.02) {
    return { scale: 0, senescence: 1, visible: false };
  }

  return {
    scale: 0.25 + 0.85 * Math.pow(env, 0.68),
    senescence: clamp01(senescence),
    visible: true,
  };
}

/**
 * Computes a species- and season-faithful instance tint multiplier for hillside & meadow wildflower
 * clusters so each season displays a cohesive multi-hue floral ribbon that softly ages toward season's end.
 */
export function computeSeasonalFlowerTintHex(
  species: SeasonalFlowerSpecies,
  senescence: number,
  colorVariant: number,
): number {
  const variant = ((Math.round(colorVariant) % 3) + 3) % 3;
  let baseHex = 0xffffff;
  let fadeTargetHex = 0xd8cfa6;

  if (species === 'springRapeseed') {
    // Spring: luminous buttercup yellow, sunny lemon-gold, and warm apricot-cream tint variations
    baseHex = variant === 0 ? 0xfff8dc : variant === 1 ? 0xfff2b8 : 0xffdfda;
    fadeTargetHex = 0xd6cf98;
  } else if (species === 'summerDaisyBell') {
    // Summer: crisp sunlit white-periwinkle, cool sky-blue tint, and soft lavender-violet tint
    baseHex = variant === 0 ? 0xffffff : variant === 1 ? 0xedf4ff : 0xf4ecff;
    fadeTargetHex = 0xd8cfa8;
  } else if (species === 'autumnCosmos') {
    // Autumn: warm rose-magenta, rich sunset-orange marigold, and honey-coral cosmos variations
    baseHex = variant === 0 ? 0xfff0f2 : variant === 1 ? 0xffe4c4 : 0xffd6cc;
    fadeTargetHex = 0xc9a56e;
  } else {
    // Winter: frost-pearl white, crisp ice-silver tint, and warm wintersweet honey-gold
    baseHex = variant === 0 ? 0xf8fcff : variant === 1 ? 0xe8f2fa : 0xfff4d6;
    fadeTargetHex = 0xc6bba8;
  }

  return lerpHex(baseHex, fadeTargetHex, clamp01(senescence) * 0.45);
}

const BUSH_SUMMER_PALETTE = [
  0x345c39,
  0x457345,
  0x58894c,
  0x6f9e53,
  0x84ae5b,
  0x89af76,
];

const BUSH_WINTER_EVERGREEN_PALETTE = [
  0x223e2c,
  0x2c4c36,
  0x35583e,
  0x3f6145,
  0x45674a,
  0x4f6d55,
];

const CYPRESS_SUMMER_PALETTE = [0x26472c, 0x325838, 0x5a7f58];
const CYPRESS_WINTER_PALETTE = [0x1c3525, 0x264331, 0x425e4b];

/**
 * Generates deterministic, biologically realistic lifecycle & species specs for every plant
 * in the valley: mixed deciduous/evergreen forest, staggered ages (saplings, mature, elders),
 * natural mortality into bare snags, and multi-generational forest regeneration.
 */
export function generateForestEcologySpecs(
  bushes: readonly FoliagePlacement[],
  cypresses: readonly CypressPlacement[],
  smallTrees: readonly SmallTreePlacement[],
  seed = 202612,
  appleTrees: readonly AppleTreePlacement[] = [],
  willowTrees: readonly WillowTreePlacement[] = [],
  sakuraTrees: readonly SakuraTreePlacement[] = [],
): {
  bushSpecs: PlantLifecycleSpec[];
  cypressSpecs: PlantLifecycleSpec[];
  smallTreeSpecs: PlantLifecycleSpec[];
  appleTreeSpecs: PlantLifecycleSpec[];
  willowTreeSpecs: PlantLifecycleSpec[];
  sakuraTreeSpecs: PlantLifecycleSpec[];
  loneTreeSpec: PlantLifecycleSpec;
} {
  const rand = mulberry32(seed);
  let nextId = 1;

  // 1. Woodland bushes & broadleaf trees (~66% deciduous that thin & bare in winter, ~34% evergreen)
  //    Long natural tree lifespans (32–65+ years), rare natural elder mortality (~7%),
  //    and ~40% natural woodland recruitment sites that sprout progressively across Years 1.5–26
  //    so the forest visibly grows denser, taller, and richer with time!
  const fallbackInitialBushCount = Math.min(bushes.length, Math.max(185, Math.round(bushes.length * 0.60)));
  const totalBushRecruits = Math.max(
    1,
    bushes.reduce(
      (acc, b, i) => acc + ((b.isRecruitment ?? (i >= fallbackInitialBushCount && i < bushes.length - 2)) ? 1 : 0),
      0,
    ),
  );
  let bushRecruitSeen = 0;

  const bushSpecs: PlantLifecycleSpec[] = bushes.map((b, i) => {
    const isForeground = i < 8;
    const isExpansion =
      b.isRecruitment ?? (i >= fallbackInitialBushCount && i < bushes.length - 2);
    const isDeciduous = isForeground ? i % 2 === 1 : rand() < 0.66;
    const summerColorHex = BUSH_SUMMER_PALETTE[b.colorIndex % BUSH_SUMMER_PALETTE.length];
    const winterEvergreenHex =
      BUSH_WINTER_EVERGREEN_PALETTE[b.colorIndex % BUSH_WINTER_EVERGREEN_PALETTE.length];

    const cohortRoll = rand();
    let birthDay: number;
    let lifespanDays: number;
    let maturityDays = 2950 + rand() * 1350;
    let maxGrowthScale = 1.32 + rand() * 0.18;

    if (isForeground) {
      // Foreground framing shrubs stay long-lived (~55–75 years) and visibly grow fuller over decades
      maturityDays = 3100 + rand() * 1200;
      const startT = 0.42 + rand() * 0.22;
      birthDay = INITIAL_WORLD_DAY - maturityDays * startT;
      lifespanDays = 20000 + rand() * 7500;
      maxGrowthScale = 1.18 + rand() * 0.12;
    } else if (isExpansion) {
      // Progressive multi-decade natural recruitment: new saplings germinate steadily across Years 1.5–26!
      const waveT = bushRecruitSeen++ / totalBushRecruits;
      birthDay = Math.max(260, 420 + waveT * 8800 + (rand() - 0.5) * 620);
      maturityDays = 1750 + rand() * 1150;
      lifespanDays = 15000 + rand() * 9500; // 41–67 years
      maxGrowthScale = 1.18 + rand() * 0.22;
    } else if (cohortRoll < 0.18) {
      // Young Year-1 sapling visibly shooting tall across Years 1–12
      maturityDays = 2400 + rand() * 1000;
      birthDay = -260 + rand() * 340;
      lifespanDays = 14500 + rand() * 8000;
    } else if (cohortRoll < 0.25) {
      // Small ~7% natural ancient elder cohort (already 30+ years old, naturally reaching end-of-life across Years 4–26)
      lifespanDays = 11500 + rand() * 5500;
      const remainingDays = 1050 + rand() * 8200;
      birthDay = INITIAL_WORLD_DAY - (lifespanDays - remainingDays);
      maxGrowthScale = 1.24 + rand() * 0.14;
    } else {
      // Actively growing Year-1 woodland canopy (36–68% along youth curve at Year 1, continuing to grow for decades)
      lifespanDays = 15000 + rand() * 11000;
      const startT = 0.36 + rand() * 0.32;
      birthDay = INITIAL_WORLD_DAY - maturityDays * startT;
    }

    const blossomColorHex =
      isDeciduous && rand() < 0.22
        ? BLOSSOM_PALETTE[Math.floor(rand() * BLOSSOM_PALETTE.length)]
        : 0;

    return {
      id: nextId++,
      category: 'bush',
      isDeciduous,
      birthDay,
      maturityDays,
      lifespanDays,
      snagDurationDays: 680 + rand() * 440,
      logDecayDays: 480 + rand() * 300,
      regenerates: true,
      phenologyOffsetDays: (rand() - 0.5) * 32,
      autumnColorHex: AUTUMN_LEAF_PALETTE[Math.floor(rand() * AUTUMN_LEAF_PALETTE.length)],
      blossomColorHex,
      summerColorHex,
      winterEvergreenHex,
      fallDirectionRad: rand() * Math.PI * 2,
      maxGrowthScale,
    };
  });

  // 2. Tall Cypress Spires — 100% Evergreen conifers with authentic 50–85 year lifespans!
  //    Core spires stand in Year 1 while ~38% extra recruitment spires sprout across Years 2–25.
  const fallbackInitialCypressCount = Math.min(
    cypresses.length,
    Math.max(40, Math.round(cypresses.length * 0.64)),
  );
  const totalCypressRecruits = Math.max(
    1,
    cypresses.reduce(
      (acc, c, i) => acc + ((c.isRecruitment ?? i >= fallbackInitialCypressCount) ? 1 : 0),
      0,
    ),
  );
  let cypressRecruitSeen = 0;

  const cypressSpecs: PlantLifecycleSpec[] = cypresses.map((c, i) => {
    const isSignature = i === 0;
    const isExpansion = c.isRecruitment ?? i >= fallbackInitialCypressCount;
    const summerColorHex = CYPRESS_SUMMER_PALETTE[c.colorIndex % CYPRESS_SUMMER_PALETTE.length];
    const winterEvergreenHex = CYPRESS_WINTER_PALETTE[c.colorIndex % CYPRESS_WINTER_PALETTE.length];

    const cohortRoll = rand();
    let birthDay: number;
    let lifespanDays: number;
    let maturityDays = 3200 + rand() * 1500;
    let maxGrowthScale = 1.28 + rand() * 0.18;

    if (isSignature) {
      maturityDays = 4200;
      birthDay = INITIAL_WORLD_DAY - maturityDays * 0.48;
      lifespanDays = 29000; // ~80 years
      maxGrowthScale = 1.38;
    } else if (isExpansion) {
      const waveT = cypressRecruitSeen++ / totalCypressRecruits;
      birthDay = Math.max(380, 560 + waveT * 8400 + (rand() - 0.5) * 580);
      maturityDays = 2200 + rand() * 1200;
      lifespanDays = 20000 + rand() * 11000; // 55–85 years
      maxGrowthScale = 1.18 + rand() * 0.18;
    } else if (cohortRoll < 0.18) {
      // Young Year-1 cypress sapling shooting skyward over Years 1–12
      maturityDays = 2600 + rand() * 1100;
      birthDay = -260 + rand() * 340;
      lifespanDays = 19000 + rand() * 10000;
    } else if (cohortRoll < 0.25) {
      // Rare ~7% ancient elder cypresses naturally becoming weathered needle-stripped snags across Years 5–26
      lifespanDays = 16000 + rand() * 6500;
      const remainingDays = 1450 + rand() * 7800;
      birthDay = INITIAL_WORLD_DAY - (lifespanDays - remainingDays);
      maxGrowthScale = 1.22 + rand() * 0.14;
    } else {
      lifespanDays = 20000 + rand() * 12000;
      const startT = 0.36 + rand() * 0.32;
      birthDay = INITIAL_WORLD_DAY - maturityDays * startT;
    }

    return {
      id: nextId++,
      category: 'cypress',
      isDeciduous: false,
      birthDay,
      maturityDays,
      lifespanDays,
      snagDurationDays: 820 + rand() * 480,
      logDecayDays: 540 + rand() * 320,
      regenerates: true,
      phenologyOffsetDays: (rand() - 0.5) * 20,
      autumnColorHex: summerColorHex,
      blossomColorHex: 0,
      summerColorHex,
      winterEvergreenHex,
      fallDirectionRad: rand() * Math.PI * 2,
      maxGrowthScale,
    };
  });

  // 3. Solitary Trees on the Sunlit Middle Hill (long-lived trees + randomized natural hillside recruitment!):
  //    Indices 0..7 present in Year 1 (1 ancient elder reaching end-of-life ~Year 4.7, 2 evergreens, saplings & thriving adults);
  //    Recruitment saplings sprout at randomized hillside locations across Years 2–21!
  const totalHillRecruits = Math.max(
    1,
    smallTrees.reduce((acc, t, i) => acc + ((t.isRecruitment ?? i >= 8) ? 1 : 0), 0),
  );
  let hillRecruitSeen = 0;

  const smallTreeSpecs: PlantLifecycleSpec[] = smallTrees.map((t, i) => {
    const isRecruit = t.isRecruitment ?? i >= 8;
    const isDeciduous = isRecruit ? rand() < 0.72 : i !== 4 && i !== 7;
    const summerColorHex = t.colorIndex === 0 ? 0x6f9d52 : 0x89b15e;
    const winterEvergreenHex = t.colorIndex === 0 ? 0x305338 : 0x3b6040;

    let birthDay: number;
    let lifespanDays: number;
    let maturityDays = 3000;
    let maxGrowthScale = isRecruit ? 1.18 + rand() * 0.22 : 1.34;

    if (isRecruit) {
      const waveT = hillRecruitSeen++ / totalHillRecruits;
      birthDay = Math.max(420, 620 + waveT * 7200 + (rand() - 0.5) * 420);
      maturityDays = 1650 + rand() * 650;
      lifespanDays = 17500 + rand() * 6500;
    } else if (i === 0) {
      // Thriving long-lived blossoming deciduous tree (~52 years), visibly growing taller & broader from Year 1
      maturityDays = 3200;
      birthDay = INITIAL_WORLD_DAY - maturityDays * 0.44;
      lifespanDays = 19000;
      maxGrowthScale = 1.38;
    } else if (i === 1) {
      // Ancient 40-year-old hillside elder: grand in Year 1, senesces gracefully, dies around Year 4.7 (standing snag at Day 1635), then regenerates!
      lifespanDays = 14600;
      birthDay = INITIAL_WORLD_DAY - (lifespanDays - 1220);
      maxGrowthScale = 1.18;
    } else if (i === 2) {
      // Young Year-1 sapling visibly growing tall across Years 1–10
      birthDay = -120;
      maturityDays = 2400;
      lifespanDays = 17500;
      maxGrowthScale = 1.34;
    } else if (i === 5) {
      // Young spring sapling sprouting in Year 2 on the open hillside!
      birthDay = 420;
      maturityDays = 2200;
      lifespanDays = 17500;
      maxGrowthScale = 1.32;
    } else {
      // Staggered active-growth Year-1 hillside trees (36–62% along youth curve at Year 1 -> strong multi-decade growth!)
      maturityDays = 2900 + (i % 3) * 550;
      const startT = 0.36 + ((i * 7) % 5) * 0.065;
      birthDay = INITIAL_WORLD_DAY - maturityDays * startT;
      lifespanDays = 18500 + (i % 12) * 1100;
      maxGrowthScale = 1.32 + (i % 3) * 0.08;
    }

    return {
      id: nextId++,
      category: 'smallTree',
      isDeciduous,
      birthDay,
      maturityDays,
      lifespanDays,
      snagDurationDays: 760,
      logDecayDays: 460,
      regenerates: true,
      phenologyOffsetDays: isRecruit ? (rand() - 0.5) * 26 : (i - 5.5) * 4.2,
      autumnColorHex: isRecruit
        ? AUTUMN_LEAF_PALETTE[Math.floor(rand() * AUTUMN_LEAF_PALETTE.length)]
        : AUTUMN_LEAF_PALETTE[i % AUTUMN_LEAF_PALETTE.length],
      blossomColorHex: isRecruit
        ? isDeciduous && rand() < 0.34
          ? BLOSSOM_PALETTE[Math.floor(rand() * BLOSSOM_PALETTE.length)]
          : 0
        : isDeciduous && (i === 0 || i === 5)
          ? BLOSSOM_PALETTE[i % BLOSSOM_PALETTE.length]
          : 0,
      summerColorHex,
      winterEvergreenHex,
      fallDirectionRad: isRecruit ? rand() * Math.PI * 2 : 0.7 + i * 1.15,
      maxGrowthScale,
    };
  });

  // 4. Hero Lone Tree in the Foreground Clearing (~88-year lifespan):
  //    Grows steadily into a grander mature tree across 30 years, buds lushly in spring,
  //    thins organically in golden autumn revealing its exquisite 3-tier boughs & twigs, and stands bare in winter!
  const loneTreeSpec: PlantLifecycleSpec = {
    id: nextId++,
    category: 'loneTree',
    isDeciduous: true,
    birthDay: -1580,
    maturityDays: 3800,
    lifespanDays: 32000,
    snagDurationDays: 800,
    logDecayDays: 500,
    regenerates: false,
    phenologyOffsetDays: -3,
    autumnColorHex: 0xd49a3c,
    blossomColorHex: 0xf7cdd3,
    summerColorHex: 0x52824e,
    winterEvergreenHex: 0x355c3c,
    fallDirectionRad: 0.4,
    maxGrowthScale: 1.40,
  };

  // 5. Storybook Orchard Apple Trees (~42–60 year lifespans, staggered Year-1 growth so initial trees visibly
  //    grow taller/fuller across decades while already mature enough to blossom & bear fruit in Year 1–2,
  //    plus randomized recruitment apple saplings that sprout and mature later!)
  const APPLE_SUMMER_PALETTE = [0x548b44, 0x62964a, 0x4b7f40];
  const APPLE_AUTUMN_PALETTE = [0xd4a442, 0xc88d3a, 0xc99c3e];
  const totalAppleRecruits = Math.max(
    1,
    appleTrees.reduce((acc, t) => acc + (t.isRecruitment ? 1 : 0), 0),
  );
  let appleRecruitSeen = 0;

  const appleTreeSpecs: PlantLifecycleSpec[] = appleTrees.map((t, i) => {
    const isRecruit = Boolean(t.isRecruitment);
    let birthDay: number;
    let maturityDays: number;
    let lifespanDays: number;
    let maxGrowthScale: number;

    if (isRecruit) {
      const waveT = appleRecruitSeen++ / totalAppleRecruits;
      birthDay = Math.max(320, 480 + waveT * 6200 + (rand() - 0.5) * 380);
      maturityDays = 1750 + rand() * 650;
      lifespanDays = 15500 + rand() * 5500;
      maxGrowthScale = 1.18 + rand() * 0.2;
    } else if (i === 2) {
      // One charming foreground young apple sapling (~growing into fruiting age by Year 3–4!)
      birthDay = -240;
      maturityDays = 2200;
      lifespanDays = 18500;
      maxGrowthScale = 1.32;
    } else {
      // Thriving bearing-age Year-1 orchard apple trees (~48–64% along youth curve -> blossom & bear apples right away AND visibly grow larger across decades!)
      maturityDays = 2800 + (i % 3) * 420;
      const startT = 0.48 + (i % 4) * 0.055;
      birthDay = INITIAL_WORLD_DAY - maturityDays * startT;
      lifespanDays = 17500 + (i % 3) * 2400;
      maxGrowthScale = 1.34 + (i % 3) * 0.06;
    }

    return {
      id: nextId++,
      category: 'appleTree',
      isDeciduous: true,
      birthDay,
      maturityDays,
      lifespanDays,
      snagDurationDays: 720,
      logDecayDays: 440,
      regenerates: true,
      // Slight natural stagger (-7..+7 days) so the orchard blooms & ripens together organically without robotic unison
      phenologyOffsetDays: isRecruit ? (rand() - 0.5) * 16 : ((i % 5) - 2) * 3.2,
      autumnColorHex: APPLE_AUTUMN_PALETTE[i % APPLE_AUTUMN_PALETTE.length],
      // Dedicated 3D blossom clusters handle spring flowers; keep leaf crown tender spring green for crisp contrast!
      blossomColorHex: 0,
      summerColorHex: APPLE_SUMMER_PALETTE[i % APPLE_SUMMER_PALETTE.length],
      winterEvergreenHex: 0x35583a,
      fallDirectionRad: isRecruit ? rand() * Math.PI * 2 : 0.9 + i * 1.35,
      maxGrowthScale,
    };
  });

  // 6. Graceful Weeping Willows (垂柳): early spring tender chartreuse-jade, lush emerald summer,
  //    luminous golden-yellow autumn curtains (~50–70 year lifespans, regenerating naturally)
  const WILLOW_SUMMER_PALETTE = [0x6fa850, 0x7cb456, 0x61994c];
  const WILLOW_AUTUMN_PALETTE = [0xd8be4b, 0xceb042, 0xe0c858];
  const totalWillowRecruits = Math.max(
    1,
    willowTrees.reduce((acc, w) => acc + (w.isRecruitment ? 1 : 0), 0),
  );
  let willowRecruitSeen = 0;

  const willowTreeSpecs: PlantLifecycleSpec[] = willowTrees.map((w, i) => {
    const isRecruit = Boolean(w.isRecruitment);
    let birthDay: number;
    let maturityDays: number;
    let lifespanDays: number;
    let maxGrowthScale: number;

    if (isRecruit) {
      const waveT = willowRecruitSeen++ / totalWillowRecruits;
      birthDay = Math.max(360, 520 + waveT * 5800 + (rand() - 0.5) * 340);
      maturityDays = 1700 + rand() * 600;
      lifespanDays = 17500 + rand() * 5500;
      maxGrowthScale = 1.18 + rand() * 0.18;
    } else {
      maturityDays = 2700 + (i % 2) * 450;
      const startT = 0.50 + (i % 3) * 0.06;
      birthDay = INITIAL_WORLD_DAY - maturityDays * startT;
      lifespanDays = 19500 + (i % 3) * 2600;
      maxGrowthScale = 1.34 + (i % 2) * 0.08;
    }

    return {
      id: nextId++,
      category: 'willowTree',
      isDeciduous: true,
      birthDay,
      maturityDays,
      lifespanDays,
      snagDurationDays: 740,
      logDecayDays: 460,
      regenerates: true,
      // Willows bud early in spring (+10..+16 days ahead) and hold golden fronds late into autumn
      phenologyOffsetDays: isRecruit ? 8 + (rand() - 0.5) * 14 : 11 + (i % 3) * 2.5,
      autumnColorHex: WILLOW_AUTUMN_PALETTE[i % WILLOW_AUTUMN_PALETTE.length],
      blossomColorHex: 0,
      summerColorHex: WILLOW_SUMMER_PALETTE[i % WILLOW_SUMMER_PALETTE.length],
      winterEvergreenHex: 0x3b6340,
      fallDirectionRad: isRecruit ? rand() * Math.PI * 2 : 1.1 + i * 1.45,
      maxGrowthScale,
    };
  });

  // 7. Mountain Sakura Trees (山樱树): iconic spring cherry-blossom clouds (dedicated 3D blossom mesh),
  //    vibrant emerald summer leaves, glowing coral-crimson & amber autumn foliage (~45–65 year lifespans)
  const SAKURA_SUMMER_PALETTE = [0x4c7e45, 0x588a4b, 0x467642];
  const SAKURA_AUTUMN_PALETTE = [0xc95a3d, 0xd4713e, 0xb8463a];
  const totalSakuraRecruits = Math.max(
    1,
    sakuraTrees.reduce((acc, s) => acc + (s.isRecruitment ? 1 : 0), 0),
  );
  let sakuraRecruitSeen = 0;

  const sakuraTreeSpecs: PlantLifecycleSpec[] = sakuraTrees.map((s, i) => {
    const isRecruit = Boolean(s.isRecruitment);
    let birthDay: number;
    let maturityDays: number;
    let lifespanDays: number;
    let maxGrowthScale: number;

    if (isRecruit) {
      const waveT = sakuraRecruitSeen++ / totalSakuraRecruits;
      birthDay = Math.max(380, 560 + waveT * 6000 + (rand() - 0.5) * 360);
      maturityDays = 1750 + rand() * 620;
      lifespanDays = 16500 + rand() * 5200;
      maxGrowthScale = 1.18 + rand() * 0.18;
    } else {
      maturityDays = 2850 + (i % 2) * 400;
      const startT = 0.50 + (i % 4) * 0.05;
      birthDay = INITIAL_WORLD_DAY - maturityDays * startT;
      lifespanDays = 18500 + (i % 3) * 2400;
      maxGrowthScale = 1.34 + (i % 2) * 0.08;
    }

    return {
      id: nextId++,
      category: 'sakuraTree',
      isDeciduous: true,
      birthDay,
      maturityDays,
      lifespanDays,
      snagDurationDays: 720,
      logDecayDays: 450,
      regenerates: true,
      phenologyOffsetDays: isRecruit ? (rand() - 0.5) * 14 : ((i % 4) - 1.5) * 3.0,
      autumnColorHex: SAKURA_AUTUMN_PALETTE[i % SAKURA_AUTUMN_PALETTE.length],
      // Dedicated 3D pink cherry-blossom clouds handle spring bloom cleanly!
      blossomColorHex: 0,
      summerColorHex: SAKURA_SUMMER_PALETTE[i % SAKURA_SUMMER_PALETTE.length],
      winterEvergreenHex: 0x35583a,
      fallDirectionRad: isRecruit ? rand() * Math.PI * 2 : 0.6 + i * 1.28,
      maxGrowthScale,
    };
  });

  return {
    bushSpecs,
    cypressSpecs,
    smallTreeSpecs,
    appleTreeSpecs,
    willowTreeSpecs,
    sakuraTreeSpecs,
    loneTreeSpec,
  };
}
