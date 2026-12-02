import './style.css';
import { config } from './config';
import { strings } from './app/strings';
import { SceneManager } from './scene/SceneManager';
import { ParticleSystem } from './particles/ParticleSystem';
import { FireworksSystem } from './fireworks/FireworksSystem';
import { TextSystem } from './text/TextSystem';
import { MusicPlayer } from './audio/MusicPlayer';
import { AppController } from './app/AppController';
import { UploadScreen } from './ui/UploadScreen';
import { DebugOverlay, type SliderHandle } from './utils/debugOverlay';
import { FpsCounter } from './utils/fpsCounter';
import { FpsGovernor } from './utils/fpsGovernor';
import { createMasterTimeline } from './timeline/masterTimeline';
import { getDotCountForTier, resolveQualityTier } from './utils/qualityTier';

declare global {
  interface Window {
    __setPortrait?: (file: File) => Promise<void>;
  }
}

function createSpeakerSvg(muted: boolean): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '18');
  svg.setAttribute('height', '18');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  const body = document.createElementNS(ns, 'polygon');
  body.setAttribute('points', '11 5 6 9 2 9 2 15 6 15 11 19 11 5');
  svg.appendChild(body);

  if (muted) {
    const l1 = document.createElementNS(ns, 'line');
    l1.setAttribute('x1', '22');
    l1.setAttribute('y1', '9');
    l1.setAttribute('x2', '16');
    l1.setAttribute('y2', '15');
    const l2 = document.createElementNS(ns, 'line');
    l2.setAttribute('x1', '16');
    l2.setAttribute('y1', '9');
    l2.setAttribute('x2', '22');
    l2.setAttribute('y2', '15');
    svg.append(l1, l2);
  } else {
    const w1 = document.createElementNS(ns, 'path');
    w1.setAttribute('d', 'M15.54 8.46a5 5 0 0 1 0 7.07');
    const w2 = document.createElementNS(ns, 'path');
    w2.setAttribute('d', 'M19.07 4.93a10 10 0 0 1 0 14.14');
    svg.append(w1, w2);
  }
  return svg;
}

function initApp(): () => void {
  const appEl = document.getElementById('app');
  if (!appEl) {
    throw new Error('Missing #app container element');
  }

  const searchParams = new URLSearchParams(window.location.search);
  const previewMode = searchParams.get('preview');
  const isDemoMode = searchParams.get('demo') === '1';
  const isPreviewPortrait = previewMode === 'portrait';
  const isPreviewFinale = previewMode === 'finale';
  const isShortcutFlow = isDemoMode || isPreviewPortrait || isPreviewFinale;
  const isFxDisabled = searchParams.get('fx') === 'off';
  const isMusicDisabled = searchParams.get('music') === 'off';
  const fireworksEnabled = config.fireworks.enabled && !isFxDisabled;

  const qualityTier = resolveQualityTier(window.location.search);
  const dotCount = getDotCountForTier(qualityTier);

  const sceneManager = new SceneManager(appEl);
  const particleSystem = new ParticleSystem(dotCount);
  sceneManager.formationGroup.add(particleSystem.points);

  const fireworksSystem = fireworksEnabled ? new FireworksSystem(qualityTier) : null;
  if (fireworksSystem) {
    sceneManager.scene.add(fireworksSystem.points);
  }

  const textSystem = config.text.enabled ? new TextSystem(qualityTier) : null;
  if (textSystem) {
    sceneManager.scene.add(textSystem.points);
  }

  // Demo loading indicator
  const loadingEl = document.createElement('div');
  loadingEl.className = 'loading-indicator';
  loadingEl.textContent = 'Loading';
  if (!isShortcutFlow) {
    loadingEl.classList.add('is-hidden');
  }
  document.body.appendChild(loadingEl);

  // Preparing progress panel
  const preparingScreen = document.createElement('div');
  preparingScreen.className = 'preparing-screen';
  const preparingCard = document.createElement('div');
  preparingCard.className = 'preparing-card';
  const preparingStatus = document.createElement('p');
  preparingStatus.className = 'preparing-status';
  preparingStatus.textContent = strings.preparing.reading;
  const preparingTrack = document.createElement('div');
  preparingTrack.className = 'preparing-track';
  const preparingFill = document.createElement('div');
  preparingFill.className = 'preparing-fill';
  preparingTrack.appendChild(preparingFill);
  const preparingBackBtn = document.createElement('button');
  preparingBackBtn.type = 'button';
  preparingBackBtn.className = 'text-link-btn';
  preparingBackBtn.textContent = strings.preparing.backBtn;
  preparingCard.append(preparingStatus, preparingTrack, preparingBackBtn);
  preparingScreen.appendChild(preparingCard);
  document.body.appendChild(preparingScreen);

  // Ready screen ("Start the show")
  const readyScreen = document.createElement('div');
  readyScreen.className = 'ready-screen';
  const startBtn = document.createElement('button');
  startBtn.type = 'button';
  startBtn.className = 'start-btn';
  startBtn.textContent = strings.ready.startBtn;
  const readyBackBtn = document.createElement('button');
  readyBackBtn.type = 'button';
  readyBackBtn.className = 'text-link-btn';
  readyBackBtn.textContent = strings.ready.backBtn;
  readyScreen.append(startBtn, readyBackBtn);
  if (isShortcutFlow) {
    readyBackBtn.style.display = 'none';
  }
  document.body.appendChild(readyScreen);

  // Mute button (top-right, visible only when a song is loaded)
  const musicBtn = document.createElement('button');
  musicBtn.type = 'button';
  musicBtn.className = 'music-btn';
  musicBtn.setAttribute('aria-label', strings.controls.muteAria);
  musicBtn.appendChild(createSpeakerSvg(false));
  document.body.appendChild(musicBtn);

  // Done actions ("Replay" and "New show")
  const doneActions = document.createElement('div');
  doneActions.className = 'done-actions';
  const replayBtn = document.createElement('button');
  replayBtn.type = 'button';
  replayBtn.className = 'replay-btn';
  replayBtn.textContent = strings.controls.replayBtn;
  const newShowBtn = document.createElement('button');
  newShowBtn.type = 'button';
  newShowBtn.className = 'secondary-pill-btn';
  newShowBtn.textContent = strings.controls.newShowBtn;
  doneActions.append(replayBtn);
  if (!isShortcutFlow) {
    doneActions.append(newShowBtn);
  }
  document.body.appendChild(doneActions);

  // Unobtrusive toast notice
  const noticeToast = document.createElement('div');
  noticeToast.className = 'notice-toast';
  noticeToast.setAttribute('role', 'status');
  noticeToast.setAttribute('aria-live', 'polite');
  document.body.appendChild(noticeToast);

  let noticeTimerId = 0;
  function showNotice(message: string): void {
    noticeToast.textContent = message;
    noticeToast.classList.add('is-visible');
    window.clearTimeout(noticeTimerId);
    noticeTimerId = window.setTimeout(() => {
      noticeToast.classList.remove('is-visible');
    }, 4500);
  }

  function updateMusicButtonUI(hasSong: boolean, muted: boolean, showButton: boolean): void {
    musicBtn.classList.toggle('is-visible', hasSong && showButton);
    musicBtn.classList.toggle('is-muted', muted);
    musicBtn.setAttribute(
      'aria-label',
      muted ? strings.controls.unmuteAria : strings.controls.muteAria
    );
    musicBtn.replaceChildren(createSpeakerSvg(muted));
  }

  let controller: AppController;

  const musicPlayer = new MusicPlayer(
    (state) => {
      const appState = controller ? controller.getState() : 'upload';
      const showBtn =
        appState === 'ready' || appState === 'playing' || appState === 'done';
      updateMusicButtonUI(state.hasSong, state.muted, showBtn);
    },
    () => {
      showNotice(strings.controls.audioFailedNotice);
    },
    () => {
      controller?.onSongEnded();
    }
  );
  const demoMusicEnabled = !isMusicDisabled && config.music.enabled && config.music.tracks.length > 0;

  const initialMetrics = sceneManager.getMetrics();
  particleSystem.setViewportMetrics(
    initialMetrics.pixelRatio,
    initialMetrics.viewScale,
    initialMetrics.originY,
    initialMetrics.originHalfWidth,
    initialMetrics.portraitScale,
    initialMetrics.portraitOffsetY
  );
  fireworksSystem?.setViewportMetrics(
    initialMetrics.pixelRatio,
    initialMetrics.viewScale,
    initialMetrics.viewWidthWorld,
    initialMetrics.viewHeightWorld
  );
  textSystem?.setViewportMetrics(
    initialMetrics.pixelRatio,
    initialMetrics.viewScale,
    initialMetrics.viewWidthWorld,
    initialMetrics.viewHeightWorld
  );

  const unsubscribeResize = sceneManager.onResize((metrics) => {
    particleSystem.setViewportMetrics(
      metrics.pixelRatio,
      metrics.viewScale,
      metrics.originY,
      metrics.originHalfWidth,
      metrics.portraitScale,
      metrics.portraitOffsetY
    );
    fireworksSystem?.setViewportMetrics(
      metrics.pixelRatio,
      metrics.viewScale,
      metrics.viewWidthWorld,
      metrics.viewHeightWorld
    );
    textSystem?.setViewportMetrics(
      metrics.pixelRatio,
      metrics.viewScale,
      metrics.viewWidthWorld,
      metrics.viewHeightWorld
    );
  });

  const debugOverlay = new DebugOverlay();
  const riseSlider = debugOverlay.addSlider({
    label: 'uRise',
    min: 0,
    max: 1,
    step: 0.01,
    value: particleSystem.uniforms.uRise.value,
    onChange: (v) => {
      particleSystem.uniforms.uRise.value = v;
    },
  });
  const morphSlider = debugOverlay.addSlider({
    label: 'uMorph',
    min: 0,
    max: 1,
    step: 0.01,
    value: particleSystem.uniforms.uMorph.value,
    onChange: (v) => {
      particleSystem.uniforms.uMorph.value = v;
    },
  });
  const spinSlider = debugOverlay.addSlider({
    label: 'uSpin',
    min: 0,
    max: 1,
    step: 0.01,
    value: particleSystem.uniforms.uSpin.value,
    onChange: (v) => {
      particleSystem.uniforms.uSpin.value = v;
    },
  });
  debugOverlay.addSlider({
    label: 'uSize',
    min: 0.02,
    max: 0.25,
    step: 0.005,
    value: particleSystem.uniforms.uSize.value,
    onChange: (v) => {
      particleSystem.uniforms.uSize.value = v;
    },
  });
  const streakSlider = debugOverlay.addSlider({
    label: 'uStreak',
    min: 0,
    max: 1,
    step: 0.01,
    value: particleSystem.uniforms.uStreak.value,
    onChange: (v) => {
      particleSystem.uniforms.uStreak.value = v;
    },
  });

  let textSlider: SliderHandle | null = null;
  if (textSystem) {
    textSlider = debugOverlay.addSlider({
      label: 'uText',
      min: 0,
      max: 1,
      step: 0.01,
      value: textSystem.uniforms.uText.value,
      onChange: (v) => {
        textSystem.uniforms.uText.value = v;
      },
    });
  }

  let fxSlider: SliderHandle | null = null;
  if (fireworksSystem) {
    fxSlider = debugOverlay.addSlider({
      label: 'uFxTime',
      min: 0,
      max: Number(fireworksSystem.totalDuration.toFixed(2)),
      step: 0.05,
      value: fireworksSystem.uniforms.uFxTime.value,
      onChange: (v) => {
        fireworksSystem.uniforms.uFxTime.value = v;
        fireworksSystem.setVisible(v > 0 && v < fireworksSystem.totalDuration);
      },
    });
  }

  function syncDebugSliders(): void {
    riseSlider.setValue(particleSystem.uniforms.uRise.value);
    morphSlider.setValue(particleSystem.uniforms.uMorph.value);
    spinSlider.setValue(particleSystem.uniforms.uSpin.value);
    streakSlider.setValue(particleSystem.uniforms.uStreak.value);
    if (textSlider && textSystem) {
      textSlider.setValue(textSystem.uniforms.uText.value);
    }
    if (fxSlider && fireworksSystem) {
      fxSlider.setValue(fireworksSystem.uniforms.uFxTime.value);
    }
  }

  const timeline = createMasterTimeline(particleSystem, fireworksSystem, textSystem, {
    onStateUpdate: () => {
      if (debugOverlay.isVisible()) {
        syncDebugSliders();
      }
    },
    onShowComplete: () => {
      controller.markDone();
    },
  });

  controller = new AppController({
    sceneManager,
    particleSystem,
    fireworksSystem,
    textSystem,
    musicPlayer,
    timeline,
  });

  const uploadScreen = new UploadScreen({
    onCreateShow: ({ photoFile, audioFile, captionText }) => {
      void controller.prepareUserShow(photoFile, audioFile, captionText);
    },
  });

  const unsubscribeState = controller.onStateChange((state) => {
    uploadScreen.setVisible(!isShortcutFlow && state === 'upload');
    preparingScreen.classList.toggle('is-visible', !isShortcutFlow && state === 'preparing');
    readyScreen.classList.toggle(
      'is-visible',
      state === 'ready' && !isPreviewPortrait && !isPreviewFinale
    );
    doneActions.classList.toggle(
      'is-visible',
      state === 'done' && !isPreviewPortrait && !isPreviewFinale
    );

    const mState = musicPlayer.getState();
    const showMusicToggle = state === 'ready' || state === 'playing' || state === 'done';
    updateMusicButtonUI(mState.hasSong, mState.muted, showMusicToggle);

    if (state === 'playing' || state === 'done' || state === 'upload') {
      syncDebugSliders();
    }
  });

  const unsubscribeProgress = controller.onProgress(({ progress, message }) => {
    preparingStatus.textContent = message;
    preparingFill.style.width = `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%`;
  });

  const unsubscribeError = controller.onError((message) => {
    if (controller.getState() === 'preparing' || controller.getState() === 'upload') {
      uploadScreen.setPhotoError(message);
    } else {
      showNotice(message);
    }
  });

  if (import.meta.env.DEV) {
    window.__setPortrait = async (file: File) => {
      await controller.swapPortrait(file);
    };
  }

  // Click handlers (call audio.play() directly inside click handler stack)
  const onStartClick = (): void => {
    controller.startPlaying(musicPlayer.hasTracks());
  };
  startBtn.addEventListener('click', onStartClick);

  const onPreparingBackClick = (): void => {
    controller.backToUpload(false);
  };
  preparingBackBtn.addEventListener('click', onPreparingBackClick);

  const onReadyBackClick = (): void => {
    controller.backToUpload(false);
  };
  readyBackBtn.addEventListener('click', onReadyBackClick);

  const onMusicClick = (): void => {
    if (!musicPlayer.hasTracks()) return;
    musicPlayer.toggleMute();
  };
  musicBtn.addEventListener('click', onMusicClick);

  const onReplayClick = (): void => {
    controller.replay(musicPlayer.hasTracks());
  };
  replayBtn.addEventListener('click', onReplayClick);

  const onNewShowClick = (): void => {
    uploadScreen.clear();
    controller.backToUpload(true);
  };
  newShowBtn.addEventListener('click', onNewShowClick);

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'TEXTAREA' ||
        (target.tagName === 'INPUT' && (target as HTMLInputElement).type !== 'range'))
    ) {
      return;
    }
    if ((e.key === 'm' || e.key === 'M') && musicPlayer.hasTracks()) {
      const state = controller.getState();
      if (state === 'ready' || state === 'playing' || state === 'done') {
        musicPlayer.toggleMute();
      }
    }
  };
  window.addEventListener('keydown', onKeyDown);

  let disposed = false;

  if (isShortcutFlow) {
    void controller
      .runDemo(isDemoMode ? null : previewMode, {
        requireStartClick: config.music.requireStartClick,
        musicEnabled: demoMusicEnabled,
      })
      .then(() => {
        if (disposed) return;
        loadingEl.classList.add('is-hidden');
        syncDebugSliders();
      });
  } else {
    uploadScreen.setVisible(true);
  }

  const fpsCounter = new FpsCounter();
  const fpsGovernor = new FpsGovernor(Math.min(window.devicePixelRatio || 1, 1.5));
  let lastTime = performance.now();
  let elapsedTime = 0;
  let rafId = 0;

  function animate(now: number): void {
    if (disposed || document.hidden) {
      rafId = 0;
      return;
    }

    rafId = requestAnimationFrame(animate);
    const delta = Math.min(Math.max((now - lastTime) / 1000, 0), 0.1);
    lastTime = now;
    elapsedTime += delta;

    particleSystem.update(delta, elapsedTime);
    fireworksSystem?.update(elapsedTime);

    const hold = particleSystem.uniforms.uHold.value;
    textSystem?.update(elapsedTime, hold);
    if (hold > 0) {
      const breath = 1.0 + 0.012 * hold * Math.sin(elapsedTime * 0.9);
      sceneManager.formationGroup.scale.setScalar(breath);
    } else {
      sceneManager.formationGroup.scale.setScalar(1.0);
    }

    const fps = fpsCounter.update(delta);
    if (fps !== null) {
      debugOverlay.setFps(fps);
    }

    const nextPixelRatio = fpsGovernor.update(delta);
    if (nextPixelRatio !== null) {
      sceneManager.setMaxPixelRatio(nextPixelRatio);
      if (debugOverlay.isVisible()) {
        console.log(`[FPS Governor] Lowered max pixelRatio to ${nextPixelRatio}`);
      }
    }

    sceneManager.render();
  }

  const startLoop = (): void => {
    if (!disposed && !document.hidden && rafId === 0) {
      lastTime = performance.now();
      fpsCounter.reset();
      fpsGovernor.resetWindow();
      rafId = requestAnimationFrame(animate);
    }
  };

  const stopLoop = (): void => {
    if (rafId !== 0) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  const onVisibilityChange = (): void => {
    if (document.hidden) {
      stopLoop();
      timeline.pause();
      musicPlayer.pauseForVisibility();
    } else {
      timeline.resume();
      musicPlayer.resumeFromVisibility();
      startLoop();
    }
  };
  document.addEventListener('visibilitychange', onVisibilityChange);

  if (!document.hidden) {
    startLoop();
  }

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    stopLoop();
    window.clearTimeout(noticeTimerId);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('keydown', onKeyDown);
    startBtn.removeEventListener('click', onStartClick);
    preparingBackBtn.removeEventListener('click', onPreparingBackClick);
    readyBackBtn.removeEventListener('click', onReadyBackClick);
    musicBtn.removeEventListener('click', onMusicClick);
    replayBtn.removeEventListener('click', onReplayClick);
    newShowBtn.removeEventListener('click', onNewShowClick);
    if (import.meta.env.DEV) {
      delete window.__setPortrait;
    }
    unsubscribeState();
    unsubscribeProgress();
    unsubscribeError();
    controller.dispose();
    uploadScreen.dispose();
    loadingEl.remove();
    preparingScreen.remove();
    readyScreen.remove();
    musicBtn.remove();
    doneActions.remove();
    noticeToast.remove();
    timeline.dispose();
    unsubscribeResize();
    particleSystem.dispose();
    fireworksSystem?.dispose();
    textSystem?.dispose();
    musicPlayer.dispose();
    debugOverlay.dispose();
    sceneManager.dispose();
  };

  return dispose;
}

const disposeApp = initApp();
window.addEventListener('beforeunload', disposeApp, { once: true });
