import { config, type QualityTier } from '../config';

function isQualityTier(value: string | null): value is QualityTier {
  return value === 'low' || value === 'medium' || value === 'high';
}

export function resolveQualityTier(search: string = window.location.search): QualityTier {
  const params = new URLSearchParams(search);
  const override = params.get('q');
  if (isQualityTier(override)) {
    return override;
  }

  const area = window.innerWidth * window.innerHeight;
  const dpr = window.devicePixelRatio || 1;
  const cores = navigator.hardwareConcurrency || 4;

  if (cores <= 2 || area < 550_000) {
    return 'low';
  }

  if (cores >= 8 && area >= 1_800_000 && dpr >= 1.5) {
    return 'high';
  }

  return 'medium';
}

export function getDotCountForTier(tier: QualityTier): number {
  return config.dots[tier];
}
