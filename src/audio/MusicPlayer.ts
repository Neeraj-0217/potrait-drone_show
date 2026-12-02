import gsap from 'gsap';
import { config } from '../config';

export interface MusicState {
  playing: boolean;
  muted: boolean;
  hasSong: boolean;
}

export class MusicPlayer {
  private readonly audio: HTMLAudioElement;
  private tracks: string[];
  private loopPlaylist: boolean;
  private targetVolume: number;
  private fadeInSeconds: number;
  private readonly volumeState = { value: 0 };
  private volumeTween: gsap.core.Tween | null = null;
  private trackIndex = 0;
  private playing = false;
  private muted = false;
  private pausedByVisibility = false;
  private disposed = false;

  private readonly onStateChange?: (state: MusicState) => void;
  private readonly onPlaybackError?: () => void;
  private readonly onPlaylistEnded?: () => void;
  private readonly onEndedBound: () => void;
  private readonly onErrorBound: () => void;

  constructor(
    onStateChange?: (state: MusicState) => void,
    onPlaybackError?: () => void,
    onPlaylistEnded?: () => void
  ) {
    this.tracks = config.music.tracks.filter((t) => t.trim().length > 0);
    this.loopPlaylist = config.music.loop;
    this.targetVolume = config.music.volume;
    this.fadeInSeconds = config.music.fadeInSeconds;
    this.onStateChange = onStateChange;
    this.onPlaybackError = onPlaybackError;
    this.onPlaylistEnded = onPlaylistEnded;

    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.audio.volume = 0;

    this.onEndedBound = () => {
      if (this.disposed || this.tracks.length === 0) return;
      const nextIndex = this.trackIndex + 1;
      if (nextIndex >= this.tracks.length) {
        if (!this.loopPlaylist) {
          this.playing = false;
          this.emitState();
          this.onPlaylistEnded?.();
          return;
        }
        this.trackIndex = 0;
      } else {
        this.trackIndex = nextIndex;
      }
      this.startTrack(this.trackIndex, false);
    };

    this.onErrorBound = () => {
      if (this.disposed || !this.audio.getAttribute('src')) return;
      this.playing = false;
      this.emitState();
      this.onPlaybackError?.();
    };

    this.audio.addEventListener('ended', this.onEndedBound);
    this.audio.addEventListener('error', this.onErrorBound);
  }

  hasTracks(): boolean {
    return this.tracks.length > 0;
  }

  getState(): MusicState {
    return {
      playing: this.playing,
      muted: this.muted,
      hasSong: this.hasTracks(),
    };
  }

  /**
   * Prepare an uploaded song object URL and wait for canplaythrough (or error/timeout)
   * so audio.play() can run synchronously in the Start button click handler.
   */
  prepareUploadedTrack(objectUrl: string | null): Promise<boolean> {
    this.stop();
    if (!objectUrl) {
      this.tracks = [];
      this.emitState();
      return Promise.resolve(false);
    }

    this.tracks = [objectUrl];
    this.loopPlaylist = false;
    this.targetVolume = 1.0;
    this.fadeInSeconds = config.upload.audioFadeInSeconds;
    this.muted = false;
    this.trackIndex = 0;
    this.emitState();

    return new Promise<boolean>((resolve) => {
      let settled = false;
      let timerId = 0;

      const finish = (ok: boolean): void => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timerId);
        this.audio.removeEventListener('canplaythrough', onReady);
        this.audio.removeEventListener('loadeddata', onLoadedData);
        this.audio.removeEventListener('error', onFail);
        if (!ok) {
          this.tracks = [];
          this.audio.removeAttribute('src');
          this.audio.load();
          this.emitState();
        }
        resolve(ok);
      };

      const onReady = (): void => finish(true);
      const onLoadedData = (): void => {
        if (this.audio.readyState >= 2) {
          finish(true);
        }
      };
      const onFail = (): void => finish(false);

      this.audio.addEventListener('canplaythrough', onReady);
      this.audio.addEventListener('loadeddata', onLoadedData);
      this.audio.addEventListener('error', onFail);

      timerId = window.setTimeout(() => {
        finish(this.audio.readyState >= 1);
      }, 4500);

      this.audio.src = objectUrl;
      this.audio.currentTime = 0;
      this.audio.volume = 0;
      this.audio.load();
    });
  }

  configureDemoTracks(): void {
    this.stop();
    this.tracks = config.music.enabled
      ? config.music.tracks.filter((t) => t.trim().length > 0)
      : [];
    this.loopPlaylist = config.music.loop;
    this.targetVolume = config.music.volume;
    this.fadeInSeconds = config.music.fadeInSeconds;
    this.muted = false;
    this.emitState();
  }

  /**
   * Must be called synchronously inside a user click/gesture handler so browsers allow playback.
   */
  playFromStart(): void {
    if (this.disposed || !this.hasTracks()) return;
    this.trackIndex = 0;
    this.startTrack(0, true);
  }

  toggleMute(): void {
    if (this.disposed || !this.hasTracks()) return;
    this.muted = !this.muted;

    if (this.muted) {
      this.audio.muted = true;
      this.fadeTo(0, 0.2);
    } else {
      this.audio.muted = false;
      if (this.playing && !this.audio.paused) {
        this.fadeTo(this.targetVolume, 0.25);
      } else if (this.audio.getAttribute('src')) {
        const playPromise = this.audio.play();
        if (playPromise) {
          void playPromise
            .then(() => {
              if (this.disposed || this.muted) return;
              this.playing = true;
              this.fadeTo(this.targetVolume, 0.35);
              this.emitState();
            })
            .catch(() => {
              this.playing = false;
              this.emitState();
              this.onPlaybackError?.();
            });
        }
      } else {
        this.playFromStart();
      }
    }

    this.emitState();
  }

  pauseForVisibility(): void {
    if (this.disposed || !this.playing || this.audio.paused) return;
    this.pausedByVisibility = true;
    this.audio.pause();
  }

  resumeFromVisibility(): void {
    if (this.disposed || !this.pausedByVisibility) return;
    this.pausedByVisibility = false;
    if (this.audio.getAttribute('src')) {
      const playPromise = this.audio.play();
      if (playPromise) {
        void playPromise.catch(() => {
          this.playing = false;
          this.emitState();
        });
      }
    }
  }

  stop(): void {
    if (this.disposed) return;
    if (this.volumeTween) {
      this.volumeTween.kill();
      this.volumeTween = null;
    }
    this.audio.pause();
    this.audio.muted = false;
    this.audio.removeAttribute('src');
    this.audio.load();
    this.playing = false;
    this.muted = false;
    this.pausedByVisibility = false;
    this.emitState();
  }

  private startTrack(index: number, withFadeIn: boolean): void {
    const src = this.tracks[index];
    if (!src) return;

    // Only assign src if not already prepared with this exact URL (keeps play() in gesture stack)
    if (this.audio.getAttribute('src') !== src) {
      this.audio.src = src;
    }

    try {
      this.audio.currentTime = 0;
    } catch {
      // Ignore if media isn't seekable yet
    }

    this.audio.muted = this.muted;
    this.audio.volume = this.muted ? 0 : withFadeIn ? 0 : this.targetVolume;
    this.volumeState.value = this.audio.volume;

    const playPromise = this.audio.play();
    this.playing = true;
    if (!this.muted && withFadeIn) {
      this.fadeTo(this.targetVolume, this.fadeInSeconds);
    }
    this.emitState();

    if (playPromise) {
      void playPromise.catch(() => {
        if (this.disposed) return;
        this.playing = false;
        this.emitState();
        this.onPlaybackError?.();
      });
    }
  }

  private fadeTo(targetVolume: number, duration: number, onComplete?: () => void): void {
    if (this.volumeTween) {
      this.volumeTween.kill();
      this.volumeTween = null;
    }

    if (duration <= 0) {
      this.volumeState.value = targetVolume;
      this.audio.volume = targetVolume;
      onComplete?.();
      return;
    }

    this.volumeTween = gsap.to(this.volumeState, {
      value: targetVolume,
      duration,
      ease: 'sine.out',
      onUpdate: () => {
        this.audio.volume = Math.min(1, Math.max(0, this.volumeState.value));
      },
      onComplete: () => {
        this.volumeTween = null;
        onComplete?.();
      },
    });
  }

  private emitState(): void {
    this.onStateChange?.(this.getState());
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.volumeTween) {
      this.volumeTween.kill();
      this.volumeTween = null;
    }
    this.audio.pause();
    this.audio.removeEventListener('ended', this.onEndedBound);
    this.audio.removeEventListener('error', this.onErrorBound);
    this.audio.removeAttribute('src');
    this.audio.load();
  }
}
