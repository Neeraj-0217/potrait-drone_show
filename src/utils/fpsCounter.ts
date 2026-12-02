export class FpsCounter {
  private frames = 0;
  private elapsed = 0;
  private currentFps = 60;
  private readonly sampleInterval: number;

  constructor(sampleIntervalSeconds = 0.25) {
    this.sampleInterval = sampleIntervalSeconds;
  }

  /**
   * Accumulate frame delta and return updated FPS when the sample window elapses,
   * or null if still accumulating.
   */
  update(deltaSeconds: number): number | null {
    if (deltaSeconds <= 0) return null;
    this.frames += 1;
    this.elapsed += deltaSeconds;

    if (this.elapsed >= this.sampleInterval) {
      this.currentFps = this.frames / this.elapsed;
      this.frames = 0;
      this.elapsed = 0;
      return this.currentFps;
    }
    return null;
  }

  getFps(): number {
    return this.currentFps;
  }

  reset(): void {
    this.frames = 0;
    this.elapsed = 0;
  }
}
