import { config } from '../config';
import { strings } from './strings';
import type { SceneManager } from '../scene/SceneManager';
import type { ParticleSystem } from '../particles/ParticleSystem';
import type { FireworksSystem } from '../fireworks/FireworksSystem';
import type { TextSystem } from '../text/TextSystem';
import type { MusicPlayer } from '../audio/MusicPlayer';
import type { MasterTimelineController } from '../timeline/masterTimeline';
import { buildPortraitPoints, type PortraitSource } from '../utils/imageToPoints';
import { preparePortrait } from '../utils/preparePortrait';

export type AppState = 'upload' | 'preparing' | 'ready' | 'playing' | 'done';

export interface AppProgressEvent {
  progress: number;
  message: string;
}

export interface AppControllerDeps {
  sceneManager: SceneManager;
  particleSystem: ParticleSystem;
  fireworksSystem: FireworksSystem | null;
  textSystem: TextSystem | null;
  musicPlayer: MusicPlayer;
  timeline: MasterTimelineController;
}

export class AppController {
  private readonly deps: AppControllerDeps;
  private state: AppState = 'upload';
  private imageSource: PortraitSource | null = null;
  private audioObjectUrl: string | null = null;
  private prepareRunId = 0;
  private disposed = false;

  private readonly stateListeners = new Set<(state: AppState) => void>();
  private readonly progressListeners = new Set<(event: AppProgressEvent) => void>();
  private readonly errorListeners = new Set<(message: string) => void>();

  constructor(deps: AppControllerDeps) {
    this.deps = deps;
    this.hideParticles();
  }

  getState(): AppState {
    return this.state;
  }

  getAudioObjectUrl(): string | null {
    return this.audioObjectUrl;
  }

  onStateChange(listener: (state: AppState) => void): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  onProgress(listener: (event: AppProgressEvent) => void): () => void {
    this.progressListeners.add(listener);
    return () => {
      this.progressListeners.delete(listener);
    };
  }

  onError(listener: (message: string) => void): () => void {
    this.errorListeners.add(listener);
    return () => {
      this.errorListeners.delete(listener);
    };
  }

  private setState(next: AppState): void {
    if (this.state === next) return;
    this.state = next;
    for (const listener of this.stateListeners) {
      listener(next);
    }
  }

  protected emitProgress(progress: number, message: string): void {
    for (const listener of this.progressListeners) {
      listener({ progress, message });
    }
  }

  protected emitError(message: string): void {
    for (const listener of this.errorListeners) {
      listener(message);
    }
  }

  hideParticles(): void {
    const { particleSystem, textSystem, fireworksSystem, sceneManager } = this.deps;
    particleSystem.uniforms.uRise.value = 0.0;
    particleSystem.uniforms.uMorph.value = 0.0;
    particleSystem.uniforms.uStreak.value = 1.0;
    particleSystem.uniforms.uSpin.value = 1.0;
    particleSystem.uniforms.uHold.value = 0.0;
    particleSystem.resetAngle();
    particleSystem.setVisible(false);

    if (textSystem) {
      textSystem.uniforms.uText.value = 0.0;
      textSystem.setVisible(false);
    }
    fireworksSystem?.setVisible(false);
    sceneManager.formationGroup.scale.setScalar(1.0);
  }

  showParticles(): void {
    this.deps.particleSystem.setVisible(true);
    this.deps.textSystem?.setVisible(true);
  }

  setAudioObjectUrl(url: string | null): void {
    if (this.audioObjectUrl && this.audioObjectUrl !== url) {
      URL.revokeObjectURL(this.audioObjectUrl);
    }
    this.audioObjectUrl = url;
  }

  async swapPortrait(source: PortraitSource): Promise<void> {
    if (this.disposed) return;
    this.imageSource = source;
    const points = await buildPortraitPoints(source, this.deps.particleSystem.count);
    if (this.disposed) return;
    this.deps.sceneManager.setPortraitSize(points.widthWorld, points.heightWorld);
    this.deps.particleSystem.setPortrait(points);
  }

  async prepareUserShow(
    photoFile: File,
    audioFile: File | null,
    captionText = ''
  ): Promise<boolean> {
    if (this.disposed) return false;
    const runId = ++this.prepareRunId;

    this.setState('preparing');
    this.hideParticles();
    this.emitProgress(0.1, strings.preparing.reading);

    try {
      const prepared = await preparePortrait(photoFile, {
        onProgress: (progress, message) => {
          if (!this.disposed && runId === this.prepareRunId) {
            this.emitProgress(progress, message);
          }
        },
      });
      if (this.disposed || runId !== this.prepareRunId) return false;

      this.emitProgress(0.78, strings.preparing.drones);
      await this.swapPortrait(prepared.canvas);
      if (this.disposed || runId !== this.prepareRunId) return false;

      if (this.deps.textSystem) {
        this.deps.textSystem.setText(captionText);
        this.deps.textSystem.setVisible(false);
      }

      let audioFailed = false;
      if (audioFile) {
        this.emitProgress(0.9, strings.preparing.audio);
        const audioUrl = URL.createObjectURL(audioFile);
        this.setAudioObjectUrl(audioUrl);
        const audioOk = await this.deps.musicPlayer.prepareUploadedTrack(audioUrl);
        if (this.disposed || runId !== this.prepareRunId) return false;
        if (!audioOk) {
          this.setAudioObjectUrl(null);
          audioFailed = true;
        }
      } else {
        this.setAudioObjectUrl(null);
        await this.deps.musicPlayer.prepareUploadedTrack(null);
      }

      this.emitProgress(1.0, 'Ready');
      this.setState('ready');
      if (audioFailed) {
        this.emitError(strings.controls.audioFailedNotice);
      } else if (prepared.usedFallbackNotice) {
        this.emitError(prepared.usedFallbackNotice);
      }
      return true;
    } catch {
      if (this.disposed || runId !== this.prepareRunId) return false;
      this.setAudioObjectUrl(null);
      this.deps.musicPlayer.stop();
      this.setState('upload');
      this.emitError(strings.upload.errors.unreadableImage);
      return false;
    }
  }

  startPlaying(withMusic: boolean): void {
    if (this.disposed) return;
    this.showParticles();
    if (withMusic && this.deps.musicPlayer.hasTracks()) {
      this.deps.musicPlayer.playFromStart();
    }
    this.setState('playing');
    this.deps.timeline.start();
    if (document.hidden) {
      this.deps.timeline.pause();
      this.deps.musicPlayer.pauseForVisibility();
    }
  }

  replay(withMusic: boolean): void {
    if (this.disposed) return;
    this.deps.sceneManager.formationGroup.scale.setScalar(1.0);
    this.showParticles();
    if (withMusic && this.deps.musicPlayer.hasTracks()) {
      this.deps.musicPlayer.playFromStart();
    }
    this.setState('playing');
    this.deps.timeline.replay();
  }

  markDone(): void {
    if (this.disposed) return;
    this.setState('done');
  }

  onSongEnded(): void {
    if (this.disposed) return;
    this.deps.timeline.stopFireworksLoop();
  }

  backToUpload(clearSelection: boolean): void {
    if (this.disposed) return;
    this.prepareRunId += 1;
    this.deps.timeline.stop();
    this.deps.musicPlayer.stop();
    if (clearSelection) {
      this.setAudioObjectUrl(null);
      this.imageSource = null;
      this.deps.textSystem?.setText('');
    }
    this.hideParticles();
    this.setState('upload');
  }

  async runDemo(
    previewMode: string | null,
    options: { requireStartClick: boolean; musicEnabled: boolean }
  ): Promise<void> {
    this.setState('preparing');
    if (options.musicEnabled) {
      this.deps.musicPlayer.configureDemoTracks();
    } else {
      await this.deps.musicPlayer.prepareUploadedTrack(null);
    }

    await this.swapPortrait('/portrait-cutout.png');
    if (this.disposed) return;

    if (this.deps.textSystem) {
      this.deps.textSystem.setText(config.text.content);
    }

    if (previewMode === 'portrait') {
      const { particleSystem, textSystem, fireworksSystem } = this.deps;
      this.showParticles();
      particleSystem.uniforms.uRise.value = 1.0;
      particleSystem.uniforms.uMorph.value = 1.0;
      particleSystem.uniforms.uStreak.value = 0.0;
      particleSystem.uniforms.uSpin.value = 0.0;
      particleSystem.uniforms.uHold.value = 0.0;
      if (textSystem) {
        textSystem.uniforms.uText.value = 1.0;
      }
      particleSystem.resetAngle();
      fireworksSystem?.setVisible(false);
      this.setState('done');
      return;
    }

    if (previewMode === 'finale') {
      this.showParticles();
      this.setState('playing');
      this.deps.timeline.startFinaleLoop();
      if (document.hidden) {
        this.deps.timeline.pause();
      }
      return;
    }

    if (config.autoplay && (!options.musicEnabled || !options.requireStartClick)) {
      this.startPlaying(options.musicEnabled);
    } else if (config.autoplay) {
      this.setState('ready');
    }
  }

  getImageSource(): PortraitSource | null {
    return this.imageSource;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.prepareRunId += 1;
    this.setAudioObjectUrl(null);
    this.stateListeners.clear();
    this.progressListeners.clear();
    this.errorListeners.clear();
  }
}
