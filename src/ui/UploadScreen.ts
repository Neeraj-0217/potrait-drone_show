import { config } from '../config';
import { strings } from '../app/strings';

export interface UploadSelection {
  photoFile: File;
  audioFile: File | null;
  captionText: string;
}

export interface UploadScreenCallbacks {
  onCreateShow: (selection: UploadSelection) => void;
}

const VALID_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const VALID_IMAGE_EXT = /\.(jpe?g|png|webp)$/i;
const VALID_AUDIO_TYPES = new Set(['audio/mpeg', 'audio/mp3', 'audio/x-mp3']);
const VALID_AUDIO_EXT = /\.mp3$/i;

function formatBytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '--:--';
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function isSupportedImageFile(file: File): boolean {
  if (VALID_IMAGE_TYPES.has(file.type.toLowerCase())) return true;
  if (!file.type && VALID_IMAGE_EXT.test(file.name)) return true;
  return VALID_IMAGE_EXT.test(file.name) && file.type === '';
}

function isSupportedAudioFile(file: File): boolean {
  if (file.type) {
    return VALID_AUDIO_TYPES.has(file.type.toLowerCase());
  }
  return VALID_AUDIO_EXT.test(file.name);
}

async function verifyImageDecodable(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      bitmap.close();
      return url;
    }

    await new Promise<void>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        if (img.naturalWidth > 0 && img.naturalHeight > 0) resolve();
        else reject(new Error('Zero dimensions'));
      };
      img.onerror = () => reject(new Error('Decode failed'));
      img.src = url;
    });
    return url;
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

function probeAudioDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = 'metadata';
    let done = false;

    const finish = (duration: number | null): void => {
      if (done) return;
      done = true;
      window.clearTimeout(timerId);
      audio.removeEventListener('loadedmetadata', onMeta);
      audio.removeEventListener('error', onErr);
      audio.removeAttribute('src');
      audio.load();
      URL.revokeObjectURL(url);
      resolve(duration);
    };

    const onMeta = (): void => {
      finish(Number.isFinite(audio.duration) ? audio.duration : null);
    };
    const onErr = (): void => finish(null);

    const timerId = window.setTimeout(() => finish(null), 2500);
    audio.addEventListener('loadedmetadata', onMeta);
    audio.addEventListener('error', onErr);
    audio.src = url;
  });
}

function createAudioIconSvg(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '28');
  svg.setAttribute('height', '28');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M9 18V5l12-2v13');
  const c1 = document.createElementNS(ns, 'circle');
  c1.setAttribute('cx', '6');
  c1.setAttribute('cy', '18');
  c1.setAttribute('r', '3');
  const c2 = document.createElementNS(ns, 'circle');
  c2.setAttribute('cx', '18');
  c2.setAttribute('cy', '16');
  c2.setAttribute('r', '3');
  svg.append(path, c1, c2);
  return svg;
}

export class UploadScreen {
  private readonly root: HTMLDivElement;
  private readonly photoZone: HTMLDivElement;
  private readonly photoInput: HTMLInputElement;
  private readonly photoEmpty: HTMLDivElement;
  private readonly photoPreview: HTMLDivElement;
  private readonly photoThumb: HTMLImageElement;
  private readonly photoName: HTMLSpanElement;
  private readonly photoMeta: HTMLSpanElement;
  private readonly photoError: HTMLParagraphElement;

  private readonly songZone: HTMLDivElement;
  private readonly songInput: HTMLInputElement;
  private readonly songEmpty: HTMLDivElement;
  private readonly songPreview: HTMLDivElement;
  private readonly songName: HTMLSpanElement;
  private readonly songMeta: HTMLSpanElement;
  private readonly songError: HTMLParagraphElement;

  private readonly createBtn: HTMLButtonElement;
  private readonly removeBgCheckbox: HTMLInputElement;
  private readonly captionInput: HTMLInputElement;
  private readonly callbacks: UploadScreenCallbacks;

  private selectedPhoto: File | null = null;
  private photoPreviewUrl: string | null = null;
  private photoSelectionToken = 0;

  private selectedSong: File | null = null;
  private songSelectionToken = 0;

  private visible = false;
  private disposed = false;
  private readonly onWindowDragOverBound: (e: DragEvent) => void;
  private readonly onWindowDropBound: (e: DragEvent) => void;

  constructor(callbacks: UploadScreenCallbacks, parent: HTMLElement = document.body) {
    this.callbacks = callbacks;

    this.root = document.createElement('div');
    this.root.className = 'upload-screen';

    const panel = document.createElement('section');
    panel.className = 'upload-panel';
    panel.setAttribute('aria-label', strings.upload.title);

    const header = document.createElement('header');
    header.className = 'upload-header';
    const title = document.createElement('h1');
    title.className = 'upload-title';
    title.textContent = strings.upload.title;
    const subtitle = document.createElement('p');
    subtitle.className = 'upload-subtitle';
    subtitle.textContent = strings.upload.subtitle;
    header.append(title, subtitle);

    const zones = document.createElement('div');
    zones.className = 'upload-zones';

    // Photo drop zone
    const photoWrapper = document.createElement('div');
    photoWrapper.className = 'drop-zone-col';

    this.photoZone = document.createElement('div');
    this.photoZone.className = 'drop-zone';
    this.photoZone.tabIndex = 0;
    this.photoZone.setAttribute('role', 'button');
    this.photoZone.setAttribute('aria-label', `${strings.upload.photoLabel}: ${strings.upload.photoHint}`);

    this.photoInput = document.createElement('input');
    this.photoInput.type = 'file';
    this.photoInput.accept = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp';
    this.photoInput.className = 'visually-hidden-input';
    this.photoInput.tabIndex = -1;

    this.photoEmpty = document.createElement('div');
    this.photoEmpty.className = 'drop-zone-empty';
    const photoTitleRow = document.createElement('div');
    photoTitleRow.className = 'drop-zone-heading';
    photoTitleRow.textContent = strings.upload.photoLabel;
    const photoHint = document.createElement('p');
    photoHint.className = 'drop-zone-hint';
    photoHint.textContent = strings.upload.photoHint;
    this.photoEmpty.append(photoTitleRow, photoHint);

    this.photoPreview = document.createElement('div');
    this.photoPreview.className = 'drop-zone-preview is-hidden';
    this.photoThumb = document.createElement('img');
    this.photoThumb.className = 'photo-thumb';
    this.photoThumb.alt = 'Selected portrait preview';
    const photoInfo = document.createElement('div');
    photoInfo.className = 'preview-info';
    this.photoName = document.createElement('span');
    this.photoName.className = 'preview-name';
    this.photoMeta = document.createElement('span');
    this.photoMeta.className = 'preview-meta';
    photoInfo.append(this.photoName, this.photoMeta);
    const photoActions = this.createActionButtons(
      () => this.photoInput.click(),
      () => this.clearPhoto()
    );
    this.photoPreview.append(this.photoThumb, photoInfo, photoActions);

    this.photoZone.append(this.photoInput, this.photoEmpty, this.photoPreview);
    this.photoError = document.createElement('p');
    this.photoError.className = 'drop-zone-error';
    this.photoError.setAttribute('role', 'alert');
    photoWrapper.append(this.photoZone, this.photoError);

    // Song drop zone
    const songWrapper = document.createElement('div');
    songWrapper.className = 'drop-zone-col';

    this.songZone = document.createElement('div');
    this.songZone.className = 'drop-zone';
    this.songZone.tabIndex = 0;
    this.songZone.setAttribute('role', 'button');
    this.songZone.setAttribute('aria-label', `${strings.upload.songLabel}: ${strings.upload.songHint}`);

    this.songInput = document.createElement('input');
    this.songInput.type = 'file';
    this.songInput.accept = '.mp3,audio/mpeg';
    this.songInput.className = 'visually-hidden-input';
    this.songInput.tabIndex = -1;

    this.songEmpty = document.createElement('div');
    this.songEmpty.className = 'drop-zone-empty';
    const songTitleRow = document.createElement('div');
    songTitleRow.className = 'drop-zone-heading';
    songTitleRow.textContent = strings.upload.songLabel;
    const songBadge = document.createElement('span');
    songBadge.className = 'drop-zone-badge';
    songBadge.textContent = strings.upload.songOptional;
    songTitleRow.appendChild(songBadge);
    const songHint = document.createElement('p');
    songHint.className = 'drop-zone-hint';
    songHint.textContent = strings.upload.songHint;
    this.songEmpty.append(songTitleRow, songHint);

    this.songPreview = document.createElement('div');
    this.songPreview.className = 'drop-zone-preview is-hidden';
    const audioIconWrap = document.createElement('div');
    audioIconWrap.className = 'audio-icon-box';
    audioIconWrap.appendChild(createAudioIconSvg());
    const songInfo = document.createElement('div');
    songInfo.className = 'preview-info';
    this.songName = document.createElement('span');
    this.songName.className = 'preview-name';
    this.songMeta = document.createElement('span');
    this.songMeta.className = 'preview-meta';
    songInfo.append(this.songName, this.songMeta);
    const songActions = this.createActionButtons(
      () => this.songInput.click(),
      () => this.clearSong()
    );
    this.songPreview.append(audioIconWrap, songInfo, songActions);

    this.songZone.append(this.songInput, this.songEmpty, this.songPreview);
    this.songError = document.createElement('p');
    this.songError.className = 'drop-zone-error';
    this.songError.setAttribute('role', 'alert');
    songWrapper.append(this.songZone, this.songError);

    zones.append(photoWrapper, songWrapper);

    // Optional sky text input
    const captionGroup = document.createElement('div');
    captionGroup.className = 'caption-group';
    const captionHeader = document.createElement('div');
    captionHeader.className = 'caption-header';
    const captionLabel = document.createElement('label');
    captionLabel.className = 'caption-label';
    captionLabel.htmlFor = 'sky-caption-input';
    captionLabel.textContent = strings.upload.captionLabel;
    const captionBadge = document.createElement('span');
    captionBadge.className = 'drop-zone-badge';
    captionBadge.textContent = strings.upload.songOptional;
    captionHeader.append(captionLabel, captionBadge);

    this.captionInput = document.createElement('input');
    this.captionInput.id = 'sky-caption-input';
    this.captionInput.type = 'text';
    this.captionInput.className = 'caption-input';
    this.captionInput.maxLength = config.text.maxLength;
    this.captionInput.placeholder = strings.upload.captionPlaceholder;
    this.captionInput.autocomplete = 'off';

    const captionHint = document.createElement('p');
    captionHint.className = 'caption-hint';
    captionHint.textContent = strings.upload.captionHint;

    captionGroup.append(captionHeader, this.captionInput, captionHint);

    // Actions & privacy note
    const footer = document.createElement('div');
    footer.className = 'upload-footer';

    const optionsRow = document.createElement('label');
    optionsRow.className = 'remove-bg-toggle';
    this.removeBgCheckbox = document.createElement('input');
    this.removeBgCheckbox.type = 'checkbox';
    this.removeBgCheckbox.checked = config.upload.removeBackground;
    this.removeBgCheckbox.addEventListener('change', () => {
      config.upload.removeBackground = this.removeBgCheckbox.checked;
    });
    const toggleText = document.createElement('span');
    toggleText.textContent = strings.upload.removeBgLabel;
    optionsRow.append(this.removeBgCheckbox, toggleText);

    this.createBtn = document.createElement('button');
    this.createBtn.type = 'button';
    this.createBtn.className = 'create-btn';
    this.createBtn.textContent = strings.upload.createBtn;
    this.createBtn.disabled = true;

    const privacy = document.createElement('p');
    privacy.className = 'upload-privacy';
    privacy.textContent = strings.upload.privacyNote;

    footer.append(optionsRow, this.createBtn, privacy);
    panel.append(header, zones, captionGroup, footer);
    this.root.appendChild(panel);
    parent.appendChild(this.root);

    this.bindZoneEvents(this.photoZone, this.photoInput, (files, hasText) => {
      if (files && files.length > 0) {
        void this.handlePhotoFiles(files);
      } else if (hasText) {
        this.photoError.textContent = strings.upload.errors.notAFile;
      }
    });

    this.bindZoneEvents(this.songZone, this.songInput, (files, hasText) => {
      if (files && files.length > 0) {
        void this.handleSongFiles(files);
      } else if (hasText) {
        this.songError.textContent = strings.upload.errors.notAFile;
      }
    });

    this.createBtn.addEventListener('click', () => {
      if (!this.selectedPhoto) return;
      this.callbacks.onCreateShow({
        photoFile: this.selectedPhoto,
        audioFile: this.selectedSong,
        captionText: this.captionInput.value.trim(),
      });
    });

    // Prevent browser from navigating away if a file or text is dropped outside the drop zones
    this.onWindowDragOverBound = (e: DragEvent) => {
      e.preventDefault();
    };
    this.onWindowDropBound = (e: DragEvent) => {
      if (!this.root.contains(e.target as Node)) {
        e.preventDefault();
      }
    };
    window.addEventListener('dragover', this.onWindowDragOverBound);
    window.addEventListener('drop', this.onWindowDropBound);
  }

  private createActionButtons(onReplace: () => void, onRemove: () => void): HTMLDivElement {
    const row = document.createElement('div');
    row.className = 'preview-actions';

    const replaceBtn = document.createElement('button');
    replaceBtn.type = 'button';
    replaceBtn.className = 'zone-action-btn';
    replaceBtn.textContent = strings.upload.replaceBtn;
    replaceBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onReplace();
    });

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'zone-action-btn';
    removeBtn.textContent = strings.upload.removeBtn;
    removeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onRemove();
    });

    row.append(replaceBtn, removeBtn);
    return row;
  }

  private bindZoneEvents(
    zone: HTMLDivElement,
    input: HTMLInputElement,
    onFiles: (files: FileList | null, hasNonFileData: boolean) => void
  ): void {
    zone.addEventListener('click', () => {
      input.click();
    });

    zone.addEventListener('keydown', (e) => {
      if (e.target !== zone) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        input.click();
      }
    });

    input.addEventListener('change', () => {
      if (input.files && input.files.length > 0) {
        onFiles(input.files, false);
      }
      input.value = '';
    });

    let dragDepth = 0;
    zone.addEventListener('dragenter', (e) => {
      e.preventDefault();
      dragDepth += 1;
      zone.classList.add('is-dragover');
    });

    zone.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy';
      }
      zone.classList.add('is-dragover');
    });

    zone.addEventListener('dragleave', () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) {
        zone.classList.remove('is-dragover');
      }
    });

    zone.addEventListener('drop', (e) => {
      e.preventDefault();
      dragDepth = 0;
      zone.classList.remove('is-dragover');
      const dt = e.dataTransfer;
      const files = dt?.files ?? null;
      const hasNonFile = Boolean(dt && (!files || files.length === 0) && dt.items.length > 0);
      onFiles(files, hasNonFile);
    });
  }

  private async handlePhotoFiles(files: FileList): Promise<void> {
    const token = ++this.photoSelectionToken;
    this.photoError.textContent = '';

    // Pick first valid candidate if multiple dropped
    let chosen: File | null = null;
    for (let i = 0; i < files.length; i++) {
      if (isSupportedImageFile(files[i])) {
        chosen = files[i];
        break;
      }
    }

    if (!chosen) {
      this.photoError.textContent = strings.upload.errors.invalidImageType;
      return;
    }

    const maxBytes = config.upload.maxImageMB * 1024 * 1024;
    if (chosen.size > maxBytes) {
      this.photoError.textContent = strings.upload.errors.imageTooLarge(config.upload.maxImageMB);
      return;
    }

    let previewUrl: string;
    try {
      previewUrl = await verifyImageDecodable(chosen);
    } catch {
      if (this.disposed || token !== this.photoSelectionToken) return;
      this.photoError.textContent = strings.upload.errors.unreadableImage;
      return;
    }

    if (this.disposed || token !== this.photoSelectionToken) {
      URL.revokeObjectURL(previewUrl);
      return;
    }

    if (this.photoPreviewUrl) {
      URL.revokeObjectURL(this.photoPreviewUrl);
    }
    this.photoPreviewUrl = previewUrl;
    this.selectedPhoto = chosen;

    this.photoThumb.src = previewUrl;
    this.photoName.textContent = chosen.name;
    this.photoMeta.textContent = formatBytes(chosen.size);
    this.photoEmpty.classList.add('is-hidden');
    this.photoPreview.classList.remove('is-hidden');
    this.updateCreateButton();
  }

  private async handleSongFiles(files: FileList): Promise<void> {
    const token = ++this.songSelectionToken;
    this.songError.textContent = '';

    let chosen: File | null = null;
    for (let i = 0; i < files.length; i++) {
      if (isSupportedAudioFile(files[i])) {
        chosen = files[i];
        break;
      }
    }

    if (!chosen) {
      this.songError.textContent = strings.upload.errors.invalidAudioType;
      return;
    }

    const maxBytes = config.upload.maxAudioMB * 1024 * 1024;
    if (chosen.size > maxBytes) {
      this.songError.textContent = strings.upload.errors.audioTooLarge(config.upload.maxAudioMB);
      return;
    }

    this.selectedSong = chosen;
    this.songName.textContent = chosen.name;
    this.songMeta.textContent = `${formatBytes(chosen.size)} · --:--`;
    this.songEmpty.classList.add('is-hidden');
    this.songPreview.classList.remove('is-hidden');

    const duration = await probeAudioDuration(chosen);
    if (this.disposed || token !== this.songSelectionToken || this.selectedSong !== chosen) {
      return;
    }
    this.songMeta.textContent = `${formatBytes(chosen.size)} · ${formatDuration(duration ?? 0)}`;
  }

  private clearPhoto(): void {
    this.photoSelectionToken += 1;
    this.selectedPhoto = null;
    if (this.photoPreviewUrl) {
      URL.revokeObjectURL(this.photoPreviewUrl);
      this.photoPreviewUrl = null;
    }
    this.photoThumb.removeAttribute('src');
    this.photoInput.value = '';
    this.photoError.textContent = '';
    this.photoPreview.classList.add('is-hidden');
    this.photoEmpty.classList.remove('is-hidden');
    this.updateCreateButton();
  }

  private clearSong(): void {
    this.songSelectionToken += 1;
    this.selectedSong = null;
    this.songInput.value = '';
    this.songError.textContent = '';
    this.songPreview.classList.add('is-hidden');
    this.songEmpty.classList.remove('is-hidden');
  }

  private updateCreateButton(): void {
    this.createBtn.disabled = this.selectedPhoto === null;
  }

  setPhotoError(message: string): void {
    this.photoError.textContent = message;
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.root.classList.toggle('is-visible', visible);
    this.root.setAttribute('aria-hidden', String(!visible));
  }

  isVisible(): boolean {
    return this.visible;
  }

  clear(): void {
    this.clearPhoto();
    this.clearSong();
    this.captionInput.value = '';
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('dragover', this.onWindowDragOverBound);
    window.removeEventListener('drop', this.onWindowDropBound);
    this.clear();
    this.root.remove();
  }
}
