export const PERIODS = ['3m', '6m', '1y', '2y', 'max'];

export const SECTORS = [
  'Technology', 'Healthcare', 'Finance', 'Consumer Discretionary',
  'Consumer Staples', 'Energy', 'Materials', 'Industrials',
  'Utilities', 'Real Estate', 'Communication Services',
];

export const COUNTRIES = [
  { code: 'FR', name: 'France',           flag: '🇫🇷' },
  { code: 'US', name: 'United States',    flag: '🇺🇸' },
  { code: 'DE', name: 'Germany',          flag: '🇩🇪' },
  { code: 'NL', name: 'Netherlands',      flag: '🇳🇱' },
  { code: 'IT', name: 'Italy',            flag: '🇮🇹' },
  { code: 'ES', name: 'Spain',            flag: '🇪🇸' },
  { code: 'CH', name: 'Switzerland',      flag: '🇨🇭' },
  { code: 'GB', name: 'United Kingdom',   flag: '🇬🇧' },
  { code: 'JP', name: 'Japan',            flag: '🇯🇵' },
  { code: 'CN', name: 'China',            flag: '🇨🇳' },
];

export const MARKET_CAP_RANGES = {
  small: { label: 'Small (<2B)',  min: 0,    max: 2e9  },
  mid:   { label: 'Mid (2-10B)', min: 2e9,  max: 10e9 },
  large: { label: 'Large (>10B)', min: 10e9, max: null },
};

export const RISK_PROFILES = [
  { value: 'conservative', label: 'Conservateur', benchmark: '^FCHI'   },
  { value: 'balanced',     label: 'Équilibré',    benchmark: 'IWDA.AS' },
  { value: 'aggressive',   label: 'Agressif',     benchmark: '^IXIC'   },
  { value: 'custom',       label: 'Personnalisé', benchmark: null       },
];
