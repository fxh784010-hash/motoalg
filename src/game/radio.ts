export interface RadioTrack {
  id: string;
  title: string;
  url: string;
}

export interface RadioState {
  tracks: RadioTrack[];
  currentIndex: number;
  isPlaying: boolean;
  volume: number;
}

type RadioListener = (state: RadioState) => void;

class LocalRadioEngine {
  private audio: HTMLAudioElement | null = null;
  private tracks: RadioTrack[] = [];
  private currentIndex = 0;
  private isPlaying = false;
  private volume = 0.7;
  private listeners = new Set<RadioListener>();

  private ensureAudio(): HTMLAudioElement | null {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    if (!this.audio) {
      this.audio = new Audio();
      this.audio.volume = this.volume;
      this.audio.preload = 'auto';
      this.audio.addEventListener('ended', () => {
        if (this.tracks.length > 0) {
          this.nextTrack(true);
        } else {
          this.isPlaying = false;
          this.emit();
        }
      });
      this.audio.addEventListener('pause', () => {
        if (this.audio && this.audio.ended) return;
        this.isPlaying = false;
        this.emit();
      });
      this.audio.addEventListener('play', () => {
        this.isPlaying = true;
        this.emit();
      });
    }
    return this.audio;
  }

  public subscribe(listener: RadioListener): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getState(): RadioState {
    return {
      tracks: [...this.tracks],
      currentIndex: this.currentIndex,
      isPlaying: this.isPlaying,
      volume: this.volume,
    };
  }

  private emit(): void {
    const snap = this.getState();
    for (const fn of this.listeners) {
      fn(snap);
    }
  }

  public addLocalFiles(files: FileList | File[]): void {
    const fileArr = Array.from(files);
    if (fileArr.length === 0) return;

    const wasEmpty = this.tracks.length === 0;
    for (const file of fileArr) {
      const cleanName = file.name.replace(/\.[^/.]+$/, '');
      const url = URL.createObjectURL(file);
      this.tracks.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        title: cleanName || 'Local Track',
        url,
      });
    }

    if (wasEmpty && this.tracks.length > 0) {
      this.currentIndex = 0;
      this.loadTrack(0, true);
    } else {
      this.emit();
    }
  }

  public removeTrack(id: string): void {
    const idx = this.tracks.findIndex((t) => t.id === id);
    if (idx === -1) return;

    const removed = this.tracks[idx];
    URL.revokeObjectURL(removed.url);
    this.tracks.splice(idx, 1);

    if (this.tracks.length === 0) {
      this.audio?.pause();
      if (this.audio) this.audio.src = '';
      this.currentIndex = 0;
      this.isPlaying = false;
      this.emit();
      return;
    }

    if (idx === this.currentIndex) {
      this.currentIndex = idx % this.tracks.length;
      this.loadTrack(this.currentIndex, this.isPlaying);
    } else if (idx < this.currentIndex) {
      this.currentIndex = Math.max(0, this.currentIndex - 1);
      this.emit();
    } else {
      this.emit();
    }
  }

  public playIndex(index: number): void {
    if (index < 0 || index >= this.tracks.length) return;
    this.currentIndex = index;
    this.loadTrack(index, true);
  }

  public togglePlay(): void {
    if (this.tracks.length === 0) return;
    const audio = this.ensureAudio();
    if (!audio) return;

    if (!audio.src) {
      this.loadTrack(this.currentIndex, true);
      return;
    }

    if (this.isPlaying) {
      audio.pause();
      this.isPlaying = false;
      this.emit();
    } else {
      void audio.play().then(() => {
        this.isPlaying = true;
        this.emit();
      }).catch(() => {
        this.isPlaying = false;
        this.emit();
      });
    }
  }

  public nextTrack(forcePlay = this.isPlaying): void {
    if (this.tracks.length === 0) return;
    this.currentIndex = (this.currentIndex + 1) % this.tracks.length;
    this.loadTrack(this.currentIndex, forcePlay);
  }

  public prevTrack(forcePlay = this.isPlaying): void {
    if (this.tracks.length === 0) return;
    this.currentIndex = (this.currentIndex - 1 + this.tracks.length) % this.tracks.length;
    this.loadTrack(this.currentIndex, forcePlay);
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.audio) {
      this.audio.volume = this.volume;
    }
    this.emit();
  }

  private loadTrack(index: number, autoPlay: boolean): void {
    const track = this.tracks[index];
    if (!track) return;
    const audio = this.ensureAudio();
    if (!audio) return;

    audio.src = track.url;
    audio.volume = this.volume;
    if (autoPlay) {
      void audio.play().then(() => {
        this.isPlaying = true;
        this.emit();
      }).catch(() => {
        this.isPlaying = false;
        this.emit();
      });
    } else {
      this.isPlaying = false;
      this.emit();
    }
  }
}

export const radioEngine = new LocalRadioEngine();
