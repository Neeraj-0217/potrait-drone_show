export interface SliderOptions {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
}

export interface SliderHandle {
  setValue: (value: number) => void;
}

export class DebugOverlay {
  private readonly root: HTMLDivElement;
  private readonly fpsValueEl: HTMLSpanElement;
  private readonly slidersContainer: HTMLDivElement;
  private visible = false;
  private readonly onKeyDownBound: (e: KeyboardEvent) => void;

  constructor(parent: HTMLElement = document.body) {
    this.root = document.createElement('div');
    this.root.className = 'debug-overlay';

    const fpsRow = document.createElement('div');
    fpsRow.className = 'debug-fps';

    const fpsLabel = document.createElement('span');
    fpsLabel.textContent = 'FPS';

    this.fpsValueEl = document.createElement('span');
    this.fpsValueEl.textContent = '--';

    fpsRow.append(fpsLabel, this.fpsValueEl);

    this.slidersContainer = document.createElement('div');
    this.slidersContainer.className = 'debug-sliders';

    this.root.append(fpsRow, this.slidersContainer);
    parent.appendChild(this.root);

    this.onKeyDownBound = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'TEXTAREA' ||
          (target.tagName === 'INPUT' && (target as HTMLInputElement).type !== 'range'))
      ) {
        return;
      }
      if (e.key === 'd' || e.key === 'D') {
        this.toggle();
      }
    };

    window.addEventListener('keydown', this.onKeyDownBound);
  }

  toggle(): void {
    this.setVisible(!this.visible);
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.root.classList.toggle('is-visible', visible);
  }

  isVisible(): boolean {
    return this.visible;
  }

  setFps(fps: number): void {
    this.fpsValueEl.textContent = Math.round(fps).toString();
  }

  addSlider(options: SliderOptions): SliderHandle {
    const row = document.createElement('div');
    row.className = 'debug-slider-row';

    const labelEl = document.createElement('label');
    labelEl.textContent = options.label;
    labelEl.title = options.label;

    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(options.min);
    input.max = String(options.max);
    input.step = String(options.step);
    input.value = String(options.value);

    const valueEl = document.createElement('span');
    valueEl.className = 'debug-slider-value';
    valueEl.textContent = this.formatValue(options.value, options.step);

    input.addEventListener('input', () => {
      const numeric = parseFloat(input.value);
      valueEl.textContent = this.formatValue(numeric, options.step);
      options.onChange(numeric);
    });

    row.append(labelEl, input, valueEl);
    this.slidersContainer.appendChild(row);

    return {
      setValue: (value: number) => {
        input.value = String(value);
        valueEl.textContent = this.formatValue(value, options.step);
      },
    };
  }

  private formatValue(value: number, step: number): string {
    if (step >= 1) return Math.round(value).toString();
    const decimals = Math.min(3, Math.max(1, Math.ceil(-Math.log10(step))));
    return value.toFixed(decimals);
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDownBound);
    this.root.remove();
  }
}
