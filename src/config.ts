export type QualityTier = 'low' | 'medium' | 'high';
export type FireworkColorKey = 'purple' | 'lightBlue' | 'yellow';

export interface FireworkBurstConfig {
  launchAt: number;
  x: number;
  y: number;
  color: FireworkColorKey;
  radius: number;
  droop: number;
}

export interface DroneShowConfig {
  dots: Record<QualityTier, number>;
  colors: {
    dot: string;
  };
  sphere: {
    radius: number;
    spinSpeed: number;
  };
  timing: {
    idle: number;
    rise: number;
    sphereHold: number;
    morph: number;
  };
  portrait: {
    gridSpacing: 'auto' | number;
    gamma: number;
    contrast: number;
    minLuma: number;
    sizeMin: number;
    sizeMax: number;
    heightWorld: number;
    maxAspect: number;
    screenHeight: number;
    centerFromBottom: number;
    maxWidthFraction: number;
    bottomFade: number;
  };
  camera: {
    fov: number;
    formationScreenHeight: number;
    formationCenterFromBottom: number;
  };
  skyline: {
    heightFraction: number;
  };
  fireworks: {
    enabled: boolean;
    startDelay: number;
    loopPause: number;
    palette: Record<FireworkColorKey, string>;
    bursts: FireworkBurstConfig[];
    particlesPerBurst: Record<QualityTier, number>;
    launchDuration: number;
    burstLife: number;
    peakIntensity: number;
    gravity: number;
    drag: number;
  };
  music: {
    enabled: boolean;
    requireStartClick: boolean;
    tracks: string[];
    volume: number;
    fadeInSeconds: number;
    loop: boolean;
  };
  text: {
    enabled: boolean;
    content: string;
    maxLength: number;
    centerFromBottom: number;
    heightFraction: number;
    maxWidthFraction: number;
    dotCount: Record<QualityTier, number>;
    startDelay: number;
    duration: number;
    dotSize: number;
  };
  upload: {
    /** Maximum allowed uploaded photo size in megabytes. */
    maxImageMB: number;
    /** Maximum allowed uploaded .mp3 audio size in megabytes. */
    maxAudioMB: number;
    /** Maximum longest side (px) used when downscaling photos for browser processing. */
    workingSize: number;
    /** Whether to run MediaPipe background removal on opaque photos (can be toggled in UI). */
    removeBackground: boolean;
    /** Duration (seconds) of the GSAP volume fade-in when starting an uploaded song. */
    audioFadeInSeconds: number;
  };
  autoplay: boolean;
}

export const config: DroneShowConfig = {
  dots: {
    low: 8000,
    medium: 18000,
    high: 24000,
  },
  colors: {
    dot: '#fff4e0',
  },
  sphere: {
    radius: 2,
    spinSpeed: 0.35,
  },
  timing: {
    idle: 1,
    rise: 4,
    sphereHold: 1.5,
    morph: 5.2,
  },
  portrait: {
    gridSpacing: 'auto',
    gamma: 1.0,
    contrast: 1.2,
    minLuma: 0.08,
    sizeMin: 0.5,
    sizeMax: 1.2,
    heightWorld: 5,
    maxAspect: 1.1,
    screenHeight: 0.78,
    centerFromBottom: 0.56,
    maxWidthFraction: 0.92,
    bottomFade: 0.07,
  },
  camera: {
    fov: 45,
    formationScreenHeight: 0.62,
    formationCenterFromBottom: 0.56,
  },
  skyline: {
    heightFraction: 0.15,
  },
  fireworks: {
    enabled: true,
    startDelay: 0.6,
    loopPause: 1.5,
    palette: {
      purple: '#b388ff',
      lightBlue: '#7fd8ff',
      yellow: '#ffd966',
    },
    bursts: [
      { launchAt: 0.0, x: 0.16, y: 0.66, color: 'purple', radius: 0.11, droop: 0.35 },
      { launchAt: 1.2, x: 0.85, y: 0.74, color: 'lightBlue', radius: 0.12, droop: 0.35 },
      { launchAt: 2.6, x: 0.24, y: 0.82, color: 'yellow', radius: 0.10, droop: 0.85 },
      { launchAt: 3.8, x: 0.80, y: 0.58, color: 'purple', radius: 0.10, droop: 0.35 },
      { launchAt: 5.2, x: 0.12, y: 0.50, color: 'lightBlue', radius: 0.09, droop: 0.35 },
      { launchAt: 6.4, x: 0.90, y: 0.66, color: 'yellow', radius: 0.11, droop: 0.85 },
    ],
    particlesPerBurst: {
      low: 180,
      medium: 320,
      high: 450,
    },
    launchDuration: 0.9,
    burstLife: 2.4,
    peakIntensity: 0.7,
    gravity: 0.45,
    drag: 2.2,
  },
  music: {
    enabled: true,
    requireStartClick: true,
    tracks: ['/music.mp3'],
    volume: 0.65,
    fadeInSeconds: 1.5,
    loop: true,
  },
  text: {
    enabled: true,
    content: 'KAJUU',
    maxLength: 24,
    centerFromBottom: 0.185,
    heightFraction: 0.065,
    maxWidthFraction: 0.55,
    dotCount: {
      low: 700,
      medium: 1200,
      high: 1700,
    },
    startDelay: 0.4,
    duration: 2.6,
    dotSize: 0.046,
  },
  upload: {
    maxImageMB: 12,          // Max photo file size (MB)
    maxAudioMB: 20,          // Max .mp3 file size (MB)
    workingSize: 1024,       // Max longest side (px) during browser preparation
    removeBackground: true,  // Run MediaPipe selfie segmentation on opaque photos
    audioFadeInSeconds: 1.2, // Volume fade-in duration (s) on Start / Replay
  },
  autoplay: true,
};
