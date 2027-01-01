import type {
  CalendarWeatherState,
  FestivalKind,
  SeasonId,
  WeatherKind,
} from '../types';

export const LUNAR_MARKET_DAYS: readonly number[] = [1, 6, 11, 15, 21, 26];

export const SEASON_LABELS_VI: Readonly<Record<SeasonId, string>> = {
  spring: 'Mùa Xuân',
  summer: 'Mùa Hạ',
  autumn: 'Mùa Thu',
  winter: 'Mùa Đông',
};

export const WEATHER_LABELS_VI: Readonly<Record<WeatherKind, string>> = {
  sunny: 'Nắng ấm',
  rain: 'Mưa rào',
  flood: 'Mùa Nước Nổi',
  harvest: 'Nắng mùa gặt',
};

export const FESTIVAL_LABELS_VI: Readonly<Record<FestivalKind, string>> = {
  none: 'Ngày thường',
  tet: 'Tết Nguyên Đán',
  ram_thang_bay: 'Rằm Tháng Bảy',
};

export function isLunarMarketDay(day: number): boolean {
  const d = Math.floor(day);
  return LUNAR_MARKET_DAYS.includes(d);
}

export function deriveSeason(month: number): SeasonId {
  const m = ((((Math.floor(month) - 1) % 12) + 12) % 12) + 1;
  if (m <= 3) return 'spring';
  if (m <= 6) return 'summer';
  if (m <= 9) return 'autumn';
  return 'winter';
}

export function deriveFestival(month: number, day: number): FestivalKind {
  const m = Math.floor(month);
  const d = Math.floor(day);
  if (m === 1 && d >= 1 && d <= 5) return 'tet';
  if (m === 7 && d >= 13 && d <= 17) return 'ram_thang_bay';
  return 'none';
}

export function computeRainIntensity(weather: WeatherKind): number {
  switch (weather) {
    case 'flood':
      return 0.92;
    case 'rain':
      return 0.65;
    case 'sunny':
    case 'harvest':
    default:
      return 0;
  }
}

export function createInitialCalendarState(
  overrides?: Partial<CalendarWeatherState>,
): CalendarWeatherState {
  const lunarDay = clampLunarDay(overrides?.lunarDay ?? 1);
  const lunarMonth = clampLunarMonth(overrides?.lunarMonth ?? 1);
  const season = overrides?.season ?? deriveSeason(lunarMonth);
  const festival = overrides?.festival ?? deriveFestival(lunarMonth, lunarDay);
  const weather = overrides?.weather ?? 'sunny';
  const floodActive = overrides?.floodActive ?? weather === 'flood';
  const rainIntensity = overrides?.rainIntensity ?? computeRainIntensity(weather);
  const autoCycle = overrides?.autoCycle ?? true;

  return {
    lunarDay,
    lunarMonth,
    season,
    weather,
    festival,
    isMarketDay: overrides?.isMarketDay ?? isLunarMarketDay(lunarDay),
    floodActive,
    autoCycle,
    rainIntensity,
  };
}

function clampLunarDay(day: number): number {
  if (!Number.isFinite(day)) return 1;
  return Math.max(1, Math.min(30, Math.floor(day)));
}

function clampLunarMonth(month: number): number {
  if (!Number.isFinite(month)) return 1;
  return Math.max(1, Math.min(12, Math.floor(month)));
}

function pickWeatherForSeason(
  season: SeasonId,
  festival: FestivalKind,
  rng: () => number,
): WeatherKind {
  if (festival === 'tet') {
    return rng() < 0.8 ? 'sunny' : 'rain';
  }
  const r = rng();
  switch (season) {
    case 'spring':
      return r < 0.65 ? 'sunny' : 'rain';
    case 'summer':
      if (r < 0.45) return 'sunny';
      if (r < 0.78) return 'rain';
      return 'flood';
    case 'autumn':
      if (r < 0.42) return 'harvest';
      if (r < 0.7) return 'sunny';
      if (r < 0.88) return 'rain';
      return 'flood';
    case 'winter':
    default:
      if (r < 0.52) return 'sunny';
      if (r < 0.84) return 'harvest';
      return 'rain';
  }
}

/**
 * Pure transition advancing the lunar calendar by 1 day and updating season,
 * festival, market day, and weather (if `autoCycle` is enabled).
 */
export function advanceCalendarDay(
  state: CalendarWeatherState,
  rng: () => number = Math.random,
): CalendarWeatherState {
  let nextDay = Math.floor(state.lunarDay) + 1;
  let nextMonth = Math.floor(state.lunarMonth);
  if (nextDay > 30) {
    nextDay = 1;
    nextMonth = (nextMonth % 12) + 1;
  }
  nextDay = clampLunarDay(nextDay);
  nextMonth = clampLunarMonth(nextMonth);

  const season = deriveSeason(nextMonth);
  const festival = deriveFestival(nextMonth, nextDay);
  const isMarketDay = isLunarMarketDay(nextDay);

  const weather = state.autoCycle
    ? pickWeatherForSeason(season, festival, rng)
    : state.weather;
  const floodActive = weather === 'flood';
  const rainIntensity = computeRainIntensity(weather);

  return {
    lunarDay: nextDay,
    lunarMonth: nextMonth,
    season,
    weather,
    festival,
    isMarketDay,
    floodActive,
    autoCycle: state.autoCycle,
    rainIntensity,
  };
}

/**
 * Applies a manual calendar/weather override and keeps derived fields consistent.
 */
export function setManualWeather(
  state: CalendarWeatherState,
  partial: Partial<CalendarWeatherState>,
): CalendarWeatherState {
  const lunarDay =
    partial.lunarDay !== undefined ? clampLunarDay(partial.lunarDay) : state.lunarDay;
  const lunarMonth =
    partial.lunarMonth !== undefined
      ? clampLunarMonth(partial.lunarMonth)
      : state.lunarMonth;

  const season =
    partial.season ??
    (partial.lunarMonth !== undefined ? deriveSeason(lunarMonth) : state.season);

  const festival =
    partial.festival ??
    (partial.lunarDay !== undefined || partial.lunarMonth !== undefined
      ? deriveFestival(lunarMonth, lunarDay)
      : state.festival);

  const isMarketDay =
    partial.isMarketDay ??
    (partial.lunarDay !== undefined ? isLunarMarketDay(lunarDay) : state.isMarketDay);

  const weather = partial.weather ?? state.weather;
  const floodActive =
    partial.floodActive !== undefined ? partial.floodActive : weather === 'flood';
  const rainIntensity =
    partial.rainIntensity !== undefined
      ? Math.max(0, Math.min(1, partial.rainIntensity))
      : computeRainIntensity(weather);
  const autoCycle = partial.autoCycle ?? state.autoCycle;

  return {
    lunarDay,
    lunarMonth,
    season,
    weather,
    festival,
    isMarketDay,
    floodActive,
    autoCycle,
    rainIntensity,
  };
}
