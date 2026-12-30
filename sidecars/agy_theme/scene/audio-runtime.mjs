export function createSceneAudioRuntime() {
  let audio, source = '', pending = null, blocked = false, failed = false;
  let allowed = false, hasPlayed = false, intentionalPause = false, pauseRecoveryUsed = false;
  let listen;
  function release() {
    listen?.abort();
    listen = null;
    pending = null;
    if (audio) {
      intentionalPause = true;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      audio.remove();
    }
    audio = null;
    source = '';
    blocked = failed = hasPlayed = intentionalPause = pauseRecoveryUsed = false;
  }
  function updatePlayback() {
    if (!audio) return;
    if (!allowed || document.hidden || !document.hasFocus()) {
      pending = null;
      intentionalPause = true;
      audio.pause();
      return;
    }
    if (pending || blocked || failed || !audio.paused) return;
    intentionalPause = false;
    const attempt = audio;
    const request = {};
    pending = request;
    void attempt.play().catch(error => {
      if (pending !== request) return;
      if (error.name === 'NotAllowedError') blocked = true;
      else if (error.name !== 'AbortError') failed = true;
    }).finally(() => {
      if (pending === request) pending = null;
    });
  }
  function attach(layer, url) {
    audio = document.createElement('audio');
    audio.dataset.agySceneAudio = '';
    audio.hidden = true;
    audio.loop = true;
    audio.preload = 'none';
    audio.src = url;
    source = url;
    layer.append(audio);
    listen = new AbortController();
    const { signal } = listen;
    const unlock = event => {
      if (!event.isTrusted || !blocked) return;
      blocked = false;
      pauseRecoveryUsed = false;
      updatePlayback();
    };
    const onResumeHint = () => {
      if (!document.hidden && document.hasFocus()) pauseRecoveryUsed = false;
      updatePlayback();
    };
    document.addEventListener('pointerdown', unlock, { signal, capture:true });
    document.addEventListener('keydown', unlock, { signal, capture:true });
    document.addEventListener('visibilitychange', onResumeHint, { signal });
    window.addEventListener('focus', onResumeHint, { signal });
    window.addEventListener('blur', updatePlayback, { signal });
    audio.addEventListener('playing', () => {
      hasPlayed = true;
      intentionalPause = false;
    }, { signal });
    audio.addEventListener('pause', () => {
      if (intentionalPause || !hasPlayed || !allowed || blocked || failed ||
          document.hidden || !document.hasFocus() || pauseRecoveryUsed) return;
      pauseRecoveryUsed = true;
      updatePlayback();
    }, { signal });
    audio.addEventListener('error', () => { failed = true; }, { signal });
  }

  return {
    sync(layer, url, muted, volume, paused) {
      if (!url || url !== source || !audio?.isConnected) release();
      if (!layer || !url) return;
      if (!audio) attach(layer, url);
      const nextAllowed = !paused && !muted && volume > 0;
      if (nextAllowed && !allowed) pauseRecoveryUsed = false;
      audio.volume = volume;
      audio.muted = muted;
      allowed = nextAllowed;
      updatePlayback();
    },
    release,
  };
}
