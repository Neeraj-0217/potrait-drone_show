const PIXEL_RATIO_STEPS = [1.5, 1.25, 1.0] as const;
const FPS_THRESHOLD = 40;
const SUSTAINED_LOW_SECONDS = 3.0;
const SAMPLE_WINDOW_SECONDS = 0.5;

export class FpsGovernor {
  private currentMaxRatio: number;
  private frames = 0;
  private sampleElapsed = 0;
  private lowFpsDuration = 0;

  constructor(initialMaxRatio = 1.5) {
    this.currentMaxRatio = Math.max(1.0, initialMaxRatio);
  }

  /**
   * Track frame times and return a lower max pixelRatio if average FPS stays
   * below 40 for 3 consecutive seconds. Never lowers below 1.0 or raises again.
   */
  update(deltaSeconds: number): number | null {
    if (this.currentMaxRatio <= 1.0 || deltaSeconds <= 0) {
      return null;
    }

    this.frames += 1;
    this.sampleElapsed += deltaSeconds;

    if (this.sampleElapsed < SAMPLE_WINDOW_SECONDS) {
      return null;
    }

    const avgFps = this.frames / this.sampleElapsed;
    const windowDuration = this.sampleElapsed;
    this.frames = 0;
    this.sampleElapsed = 0;

    if (avgFps < FPS_THRESHOLD) {
      this.lowFpsDuration += windowDuration;
      if (this.lowFpsDuration >= SUSTAINED_LOW_SECONDS) {
        this.lowFpsDuration = 0;
        const nextStep = this.getNextLowerStep();
        if (nextStep !== null && nextStep < this.currentMaxRatio) {
          this.currentMaxRatio = nextStep;
          return nextStep;
        }
      }
    } else {
      this.lowFpsDuration = 0;
    }

    return null;
  }

  resetWindow(): void {
    this.frames = 0;
    this.sampleElapsed = 0;
    this.lowFpsDuration = 0;
  }

  private getNextLowerStep(): number | null {
    for (let i = 0; i < PIXEL_RATIO_STEPS.length; i++) {
      const step = PIXEL_RATIO_STEPS[i];
      if (step < this.currentMaxRatio - 0.001) {
        return step;
      }
    }
    return null;
  }
}
