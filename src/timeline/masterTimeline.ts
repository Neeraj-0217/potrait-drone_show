import gsap from 'gsap';
import { config } from '../config';
import type { ParticleSystem } from '../particles/ParticleSystem';
import type { FireworksSystem } from '../fireworks/FireworksSystem';
import type { TextSystem } from '../text/TextSystem';

export interface TimelineState {
  rise: number;
  morph: number;
  spin: number;
  streak: number;
  hold: number;
  textProgress: number;
  fx: number;
}

export interface MasterTimelineCallbacks {
  onStateUpdate?: (state: Readonly<TimelineState>) => void;
  onShowComplete?: () => void;
}

export interface MasterTimelineController {
  readonly state: TimelineState;
  start: () => void;
  startFinaleLoop: () => void;
  stopFireworksLoop: () => void;
  replay: () => void;
  stop: () => void;
  pause: () => void;
  resume: () => void;
  dispose: () => void;
}

export function createMasterTimeline(
  particleSystem: ParticleSystem,
  fireworksSystem: FireworksSystem | null,
  textSystem: TextSystem | null,
  callbacks: MasterTimelineCallbacks = {}
): MasterTimelineController {
  const state: TimelineState = {
    rise: 0,
    morph: 0,
    spin: 1,
    streak: 1,
    hold: 0,
    textProgress: 0,
    fx: 0,
  };

  let timeline: gsap.core.Timeline | null = null;
  let fxLoopTween: gsap.core.Tween | null = null;
  let started = false;
  let fireworksLoopAllowed = true;

  const syncUniforms = (): void => {
    particleSystem.uniforms.uRise.value = state.rise;
    particleSystem.uniforms.uMorph.value = state.morph;
    particleSystem.uniforms.uSpin.value = state.spin;
    particleSystem.uniforms.uStreak.value = state.streak;
    particleSystem.uniforms.uHold.value = state.hold;
    if (textSystem) {
      textSystem.uniforms.uText.value = state.textProgress;
    }
    if (fireworksSystem) {
      fireworksSystem.uniforms.uFxTime.value = state.fx;
    }
    callbacks.onStateUpdate?.(state);
  };

  const killFxLoop = (): void => {
    if (fxLoopTween) {
      fxLoopTween.kill();
      fxLoopTween = null;
    }
  };

  const resetState = (): void => {
    state.rise = 0;
    state.morph = 0;
    state.spin = 1;
    state.streak = 1;
    state.hold = 0;
    state.textProgress = 0;
    state.fx = 0;
    fireworksLoopAllowed = true;
    particleSystem.resetAngle();
    fireworksSystem?.setVisible(false);
    syncUniforms();
  };

  const stopAndReset = (): void => {
    killFxLoop();
    if (timeline) {
      timeline.kill();
      timeline = null;
    }
    started = false;
    resetState();
  };

  const launchFireworksLoop = (): void => {
    if (!fireworksSystem || !fireworksLoopAllowed) return;
    killFxLoop();
    state.fx = 0;
    fireworksSystem.setVisible(true);

    fxLoopTween = gsap.to(state, {
      fx: fireworksSystem.totalDuration,
      duration: fireworksSystem.totalDuration,
      ease: 'none',
      repeat: -1,
      repeatDelay: config.fireworks.loopPause,
      onUpdate: syncUniforms,
      onRepeat: () => {
        if (!fireworksLoopAllowed) {
          killFxLoop();
          fireworksSystem.setVisible(false);
          return;
        }
        state.fx = 0;
        fireworksSystem.setVisible(true);
      },
      onComplete: () => {
        fxLoopTween = null;
        fireworksSystem.setVisible(false);
      },
    });
  };

  const buildTimeline = (): gsap.core.Timeline => {
    const tl = gsap.timeline({
      onUpdate: syncUniforms,
    });

    const { idle, rise, sphereHold, morph } = config.timing;

    // 1. Idle: quiet scene
    tl.addLabel('idle', 0);

    // 2. Rise: dots lift off from skyline with vertical streaks easing out
    tl.addLabel('rise', idle);
    tl.to(
      state,
      {
        rise: 1,
        duration: rise,
        ease: 'none',
      },
      'rise'
    );
    tl.to(
      state,
      {
        streak: 0,
        duration: rise,
        ease: 'power1.in',
      },
      'rise'
    );

    // 3. Sphere hold: rotating globe
    tl.addLabel('sphereHold', idle + rise);

    // 4. Morph: linear uMorph so per-particle shader stagger & easing control the curve smoothly
    const morphStart = idle + rise + sphereHold;
    tl.addLabel('morph', morphStart);
    tl.to(
      state,
      {
        morph: 1,
        duration: morph,
        ease: 'none',
      },
      'morph'
    );
    tl.to(
      state,
      {
        spin: 0,
        duration: morph * 0.85,
        ease: 'power2.inOut',
      },
      'morph'
    );

    // 5. Portrait hold: fade in shimmer and breathing
    const holdStart = morphStart + morph;
    const hasActiveText = Boolean(textSystem && textSystem.hasActiveText());
    tl.addLabel('hold', holdStart);
    tl.to(
      state,
      {
        hold: 1,
        duration: 1.2,
        ease: 'sine.inOut',
        onComplete: () => {
          if (!hasActiveText && !fireworksSystem) {
            callbacks.onShowComplete?.();
          }
        },
      },
      'hold'
    );

    // 6. Dot-matrix name reveal below the portrait (only if user provided text)
    let nextPhaseStart = holdStart;
    if (hasActiveText && textSystem) {
      const textStart = holdStart + config.text.startDelay;
      tl.addLabel('text', textStart);
      tl.to(
        state,
        {
          textProgress: 1,
          duration: config.text.duration,
          ease: 'none',
          onComplete: () => {
            if (!fireworksSystem) {
              callbacks.onShowComplete?.();
            }
          },
        },
        'text'
      );
      nextPhaseStart = textStart + config.text.duration;
    }

    // 7. Looping skyshots after portrait and text form; show Replay / New show right as finale begins
    if (fireworksSystem) {
      const fxStart = nextPhaseStart + config.fireworks.startDelay;
      tl.addLabel('fireworks', fxStart);
      tl.call(
        () => {
          callbacks.onShowComplete?.();
          launchFireworksLoop();
        },
        undefined,
        'fireworks'
      );
    }

    return tl;
  };

  const start = (): void => {
    killFxLoop();
    if (timeline) {
      timeline.kill();
      timeline = null;
    }
    started = true;
    resetState();
    timeline = buildTimeline();
  };

  const startFinaleLoop = (): void => {
    killFxLoop();
    if (timeline) {
      timeline.kill();
      timeline = null;
    }
    started = true;
    fireworksLoopAllowed = true;
    state.rise = 1;
    state.morph = 1;
    state.spin = 0;
    state.streak = 0;
    state.hold = 1;
    state.textProgress = textSystem && textSystem.hasActiveText() ? 1 : 0;
    state.fx = 0;
    particleSystem.resetAngle();
    syncUniforms();

    if (!fireworksSystem) return;

    const tl = gsap.timeline({
      repeat: -1,
      repeatDelay: 2.0,
      onUpdate: syncUniforms,
      onRepeat: () => {
        state.fx = 0;
        fireworksSystem.setVisible(true);
      },
    });

    tl.to(state, {
      fx: fireworksSystem.totalDuration,
      duration: fireworksSystem.totalDuration,
      ease: 'none',
      onStart: () => {
        fireworksSystem.setVisible(true);
      },
      onComplete: () => {
        fireworksSystem.setVisible(false);
      },
    });

    timeline = tl;
  };

  const stopFireworksLoop = (): void => {
    fireworksLoopAllowed = false;
    if (!fxLoopTween || !fireworksSystem) return;

    // If sitting in the pause between loops, end immediately; if mid-burst, finish current cycle smoothly
    if (state.fx >= fireworksSystem.totalDuration - 0.05) {
      killFxLoop();
      fireworksSystem.setVisible(false);
    } else {
      fxLoopTween.repeat(0);
    }
  };

  const replay = (): void => {
    start();
  };

  const pause = (): void => {
    if (started && timeline) {
      timeline.pause();
    }
    if (fxLoopTween) {
      fxLoopTween.pause();
    }
  };

  const resume = (): void => {
    if (started && timeline && timeline.paused()) {
      timeline.resume();
    }
    if (fxLoopTween && fxLoopTween.paused()) {
      fxLoopTween.resume();
    }
  };

  const dispose = (): void => {
    killFxLoop();
    if (timeline) {
      timeline.kill();
      timeline = null;
    }
    started = false;
  };

  return {
    state,
    start,
    startFinaleLoop,
    stopFireworksLoop,
    replay,
    stop: stopAndReset,
    pause,
    resume,
    dispose,
  };
}
