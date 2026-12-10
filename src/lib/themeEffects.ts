// UI Effects: a finish layered on top of any color theme (see index.css,
// `html[data-cadence-effect]`). Saved on the user's profile so it follows a
// student to any device; localStorage only caches it for the first paint.

export const UI_EFFECTS = ['none', 'glass', 'neon', 'embossed', 'grain', 'matte'] as const;
export type UiEffect = (typeof UI_EFFECTS)[number];

export interface EffectOption {
  id: UiEffect;
  name: string;
  description: string;
}

export const EFFECT_OPTIONS: EffectOption[] = [
  { id: 'none', name: 'None', description: 'The standard Cadence look' },
  {
    id: 'glass',
    name: 'Glass',
    description: 'Frosted see-through lanes and a thin rim of light in your accent color',
  },
  {
    id: 'neon',
    name: 'Neon',
    description: 'Glowing outlines, buttons and focus rings in your accent color',
  },
  {
    id: 'embossed',
    name: 'Embossed',
    description: 'Raised, beveled cards and buttons that pop off the screen and lift on hover',
  },
  { id: 'grain', name: 'Grain', description: 'A soft film-grain texture over the whole app' },
  {
    id: 'matte',
    name: 'Matte',
    description: 'Flat, no shadows or blur. The lightest option for slower laptops',
  },
];

export const EFFECT_STORAGE_KEY = 'cadence_ui_effect';

export function isUiEffect(value: unknown): value is UiEffect {
  return typeof value === 'string' && (UI_EFFECTS as readonly string[]).includes(value);
}

export function loadStoredEffect(): UiEffect {
  if (typeof window === 'undefined') return 'none';
  try {
    const raw = window.localStorage.getItem(EFFECT_STORAGE_KEY);
    return isUiEffect(raw) ? raw : 'none';
  } catch {
    return 'none';
  }
}

export function saveStoredEffect(effect: UiEffect): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(EFFECT_STORAGE_KEY, effect);
  } catch {
    // Ignore storage errors
  }
}

export function applyEffectToDocument(effect: UiEffect): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (effect === 'none') {
    root.removeAttribute('data-cadence-effect');
  } else {
    root.setAttribute('data-cadence-effect', effect);
  }
}
