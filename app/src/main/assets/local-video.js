/* Local-only media player: never changes the existing photo/YouTube modes. */
(() => {
  const stage = document.getElementById('videoStage');
  const video = document.getElementById('localVideo');
  let list = [], index = 0, enabled = false, blocked = false, failed = 0, playing = false;
  const safe = p => typeof p?.id === 'string' && /^[a-f0-9]{32}__[A-Za-z0-9_.-]{1,80}\.mp4$/.test(p.id) && p.url === '/videos/' + p.id;
  function resume() {
    if (!enabled || blocked || !video.paused || playing || failed >= list.length) return;
    playing = true;
    Promise.resolve(video.play()).catch(() => {}).finally(() => { playing = false; });
  }
  function load() {
    if (!enabled || !list.length) return;
    video.src = list[index].url;
    video.muted = true;
    video.load();
    resume();
  }
  function stop() {
    enabled = false;
    stage.hidden = true;
    video.pause();
    if (video.hasAttribute('src')) { video.removeAttribute('src'); video.load(); }
  }
  function next() {
    if (!enabled || !list.length) return;
    index = (index + 1) % list.length;
    load();
  }
  video.addEventListener('ended', () => { failed = 0; next(); });
  video.addEventListener('error', () => {
    if (!enabled) return;
    if (++failed < list.length) next();
    else { stop(); document.getElementById('clockStage').hidden = false; document.getElementById('screen').dataset.stage = 'clock'; }
  });
  video.addEventListener('playing', () => { if (blocked) video.pause(); else failed = 0; });
  video.addEventListener('canplay', resume);
  window.MasjidVideo = {
    show(items) {
      const nextList = Array.isArray(items) ? items.filter(safe) : [];
      if (!nextList.length) { stop(); list = []; return false; }
      const old = list[index]?.id;
      const changed = JSON.stringify(nextList.map(p => p.id)) !== JSON.stringify(list.map(p => p.id));
      if (enabled && !changed) { resume(); return true; }
      list = nextList;
      index = Math.max(0, list.findIndex(p => p.id === old));
      failed = 0;
      enabled = true;
      stage.hidden = false;
      if (video.getAttribute('src') !== list[index].url) load(); else resume();
      return true;
    },
    hide: stop,
    syncPause(value) { blocked = !!value; if (blocked) video.pause(); else resume(); }
  };
})();
