// MV-07 の選曲と再生位置。src のある曲だけ audio を読み、仮の曲は表示用の時計で進める。
export class MusicPlayback {
  constructor(tracks, advance, isMuted) {
    this.tracks = tracks;
    this.advance = advance;
    this.isMuted = isMuted;
    this.audio = null;
    this.request = 0;
    this.reset();
  }

  reset() {
    this.request++; // 以前の play() の中断通知が、次に開いた時に届くことがある。
    if (this.audio) {
      this.audio.onended = null;
      this.audio.onerror = null;
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.audio.load();
      this.audio = null;
    }
    this.sel = 0;
    this.playing = -1;
    this.paused = true;
    this.notice = '';
    this.visible = false;
    this.demoTime = 0;
    this.source = '';
  }

  get pos() {
    return this.source ? this.audio.currentTime : this.demoTime;
  }

  get duration() {
    const seconds = this.source && this.audio.duration;
    return Number.isFinite(seconds) && seconds > 0 ? seconds : this.tracks[this.playing]?.len || 0;
  }

  play(index) {
    const src = this.tracks[index].src || '';
    if (index !== this.playing || src !== this.source) {
      this.request++;
      this.playing = index;
      this.demoTime = 0;
      this.source = src;
      this.audio?.pause();
      if (src) {
        if (!this.audio) {
          this.audio = new Audio();
          this.audio.onended = () => {
            if (this.audio.ended && this.source && this.visible && !this.paused) this.advance();
          };
          this.audio.onerror = () => {
            if (this.audio.error && this.source && !this.paused) this.failed();
          };
        }
        this.audio.src = src;
      } else if (this.audio) {
        this.audio.removeAttribute('src');
        this.audio.load();
      }
    }
    this.paused = false;
    this.notice = '';
    if (this.visible && src) this.startAudio();
  }

  startAudio() {
    const request = ++this.request;
    this.audio.muted = this.isMuted();
    if (this.audio.error) this.audio.load();
    this.audio.play().catch(error => {
      if (request === this.request) this.failed(error.name);
    });
  }

  failed(reason) {
    this.pause();
    this.notice = reason === 'NotAllowedError' ? 'PRESS ENTER TO PLAY' : 'AUDIO ERROR · RETRY PLAY';
  }

  pause() {
    this.request++;
    this.audio?.pause();
    this.paused = true;
  }

  setVisible(visible) {
    if (this.visible === visible) return;
    this.visible = visible;
    if (!visible) {
      this.request++;
      this.audio?.pause();
    } else if (this.source && !this.paused) {
      this.startAudio();
    }
  }

  tick(dt) {
    if (this.source) this.audio.muted = this.isMuted();
    if (this.visible && !this.source && !this.paused) {
      this.demoTime += dt;
      if (this.demoTime >= this.duration) this.advance();
    }
  }
}
