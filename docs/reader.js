async function startReader() {
  const [response, listening] = await Promise.all([
    fetch('./book-data.json'),
    fetch('./listening.json').then(result => result.ok ? result.json() : []).catch(() => [])
  ]);
  if (!response.ok) throw new Error("Book data could not be loaded");
  const book = await response.json();
  'use strict';

  const byId = id => document.getElementById(id);
  const paper = byId('paper');
  const panel = byId('answer-panel');
  const pageInput = byId('page');
  const dialog = byId('toc');
  pageInput.max = book.pages.length;
  byId('page-count').textContent = '/ ' + book.pages.length;
  const popup = byId('answer-pop');
  const zoomButton = byId('zoom');
  const models = new Map();
  const revealed = new Set();
  const players = byId('listening-players');
  let current = 1;
  let zoomed = false;
  let popped = null;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }
  function pageFromLocation() {
    const hash = location.hash.match(/^#page-(\d+)$/);
    if (hash && Number(hash[1]) >= 1 && Number(hash[1]) <= book.pages.length) return Number(hash[1]);
    try {
      const saved = Number(localStorage.getItem('go-movers-2018-page'));
      if (saved >= 1 && saved <= book.pages.length) return saved;
    } catch {}
    return 1;
  }
  function setZoom(value) {
    zoomed = value;
    zoomButton.setAttribute('aria-pressed', value);
    zoomButton.setAttribute('aria-label', value ? 'Fit page to width' : 'Zoom in');
    zoomButton.firstChild.textContent = value ? '−' : '＋';
    paper.style.width = value ? 'max(150%, 720px)' : '100%';
  }
  function dismiss() {
    popup.hidden = true;
    popped = null;
  }
  function updateAnswer(key) {
    const model = models.get(key);
    const open = revealed.has(key);
    for (const button of model.buttons) button.setAttribute('aria-pressed', open);
    model.row.hidden = !open;
  }
  function toggle(key) {
    if (revealed.has(key)) {
      revealed.delete(key);
      if (popped === key) dismiss();
    } else {
      revealed.add(key);
      const {label, value} = models.get(key);
      byId('answer-label').textContent = label;
      byId('answer-value').textContent = value;
      popup.hidden = false;
      popped = key;
    }
    updateAnswer(key);
  }
  function togglePage(open) {
    dismiss();
    for (const key of models.keys()) {
      if (open) revealed.add(key);
      else revealed.delete(key);
      updateAnswer(key);
    }
  }
  function answerButton(className, text, label, key) {
    const button = element('button', className, text);
    button.type = 'button';
    button.setAttribute('aria-label', label);
    button.addEventListener('click', () => toggle(key));
    return button;
  }
  function addOverlay(model, key, position, kind, hiddenText, revealedText, imageSize) {
    const [width, height] = imageSize;
    const [x, y, w, h] = position;
    const button = answerButton('target', '', model.label, key);
    button.dataset.kind = kind;
    button.style.left = (100*x/width) + '%';
    button.style.top = (100*y/height) + '%';
    button.style.width = (100*w/width) + '%';
    button.style.height = (100*h/height) + '%';
    button.append(element('span', 'dot', hiddenText), element('span', 'inline', revealedText));
    paper.append(button);
    model.buttons.push(button);
    return button;
  }
  function renderAnswers(item) {
    const {groups, coords, key: keyPage} = item;
    panel.replaceChildren();
    models.clear();
    groups.forEach((group, groupIndex) => {
      const section = element('section', 'answer-group');
      section.append(element('h3', '', group.title));
      const choices = element('div', 'answer-list');
      section.append(choices);
      group.items.forEach(([number, value, position, kind, circles], itemIndex) => {
        const key = [current, groupIndex, itemIndex].join('/');
        const label = [group.title, number].join(' · ');
        const row = element('div', 'answer-text');
        row.append(element('strong', '', number), document.createTextNode(value));
        const chip = answerButton('answer-chip', number, label, key);
        choices.append(chip);
        section.append(row);
        const model = {label, value, row, buttons:[chip]};
        models.set(key, model);
        if (position) {
          const displayText = value.length <= (kind === 'number' ? 3 : Math.max(5, position[2] / 11)) ? value : '✓';
          addOverlay(model, key, position, kind, kind === 'number' ? number : '·', displayText, coords);
        }
        if (circles) {
          for (const [rect, correct] of circles) {
            const button = addOverlay(model, key, rect, 'circle', '·', correct ? '✓' : '×', coords);
            button.dataset.correct = correct;
          }
        }
        updateAnswer(key);
      });
      panel.append(section);
    });
    const hasAnswers = models.size > 0;
    byId('check-title').textContent = hasAnswers ? 'Check your answers' : 'About this page';
    byId('check-button').hidden = !hasAnswers;
    const keyLink = byId('key-link');
    keyLink.hidden = !keyPage;
    if (keyPage) keyLink.href = '#page-' + keyPage;
    byId('show').hidden = !hasAnswers;
    byId('hide').hidden = !hasAnswers;
    byId('instruction').textContent = hasAnswers
      ? 'Try first. Tap a green blank or a question button to reveal the answer. Tap again to hide it.'
      : current <= 3 ? 'Use Contents to jump to a unit, practice test, word list, or answer key.'
      : item.photo ? 'Photographed answer key. Use Zoom to enlarge the page.'
      : 'Read this page alongside the rest of the section.';
  }
  function setJumpLinks(container, links) {
    for (const [number, title] of links) {
      const link = element('a', 'page-link', title);
      link.href = '#page-' + number;
      link.addEventListener('click', event => {
        event.preventDefault();
        showPage(number, true);
      });
      container.append(link);
    }
  }
  function audioTime(seconds) {
    const whole = Math.floor(seconds);
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
  }
  function createPlayer({id, label, file}) {
    const card = element('section', 'listening-player');
    card.dataset.exercise = id;
    const title = element('h3', '', label);
    title.id = 'listening-' + id;
    card.setAttribute('aria-labelledby', title.id);

    const audio = element('audio');
    audio.hidden = true;
    audio.preload = 'none';
    audio.src = file;
    const playPause = element('button', 'btn', 'Play');
    playPause.type = 'button';
    playPause.setAttribute('aria-label', 'Play ' + label);
    const replay = element('button', 'btn', 'Replay');
    replay.type = 'button';
    replay.setAttribute('aria-label', 'Replay ' + label);
    const status = element('p', 'listening-error');
    status.setAttribute('role', 'status');
    status.hidden = true;
    const time = element('span', 'listening-time', '0:00');
    time.setAttribute('aria-hidden', 'true');
    const seek = element('input', 'listening-seek');
    seek.type = 'range';
    seek.min = '0';
    seek.step = 'any';
    seek.value = '0';
    seek.setAttribute('aria-label', 'Seek ' + label);

    function showTime() {
      const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
      const elapsed = audioTime(audio.currentTime);
      const position = duration ? `${elapsed} / ${audioTime(duration)}` : elapsed;
      time.textContent = position;
      seek.disabled = duration === 0 || Boolean(audio.error);
      seek.max = String(duration);
      seek.value = String(audio.currentTime);
      seek.setAttribute('aria-valuetext', position);
    }
    function showPlaybackState() {
      const action = audio.paused ? 'Play' : 'Pause';
      playPause.textContent = action;
      playPause.setAttribute('aria-label', `${action} ${label}`);
    }

    function playbackError() {
      status.textContent = 'Audio could not play. Check your connection, then try again.';
      status.hidden = false;
      showPlaybackState();
      showTime();
    }
    function play(restart = false) {
      if (audio.error) audio.load();
      if (restart) audio.currentTime = 0;
      audio.play().catch(error => {
        if (error.name !== 'AbortError') playbackError();
      });
    }
    for (const event of ['durationchange', 'timeupdate', 'emptied']) audio.addEventListener(event, showTime);
    audio.addEventListener('pause', showPlaybackState);
    audio.addEventListener('ended', showPlaybackState);
    audio.addEventListener('error', playbackError);
    audio.addEventListener('play', () => {
      if (audio.paused) return;
      for (const other of players.querySelectorAll('audio')) {
        if (other !== audio) other.pause();
      }
      status.hidden = true;
      showPlaybackState();
    });
    playPause.addEventListener('click', () => {
      if (audio.paused) play();
      else audio.pause();
    });
    replay.addEventListener('click', () => play(true));
    seek.addEventListener('input', () => {
      audio.currentTime = seek.valueAsNumber;
      showTime();
    });

    const controls = element('div', 'listening-controls');
    controls.append(playPause, replay, time);
    card.append(title, audio, controls, seek, status);
    showTime();
    return card;
  }
  function renderListening(page) {
    const exercises = listening.filter(exercise => exercise.pages.includes(page));
    const ids = new Set(exercises.map(exercise => exercise.id));
    for (const card of [...players.children]) {
      if (!ids.has(card.dataset.exercise)) {
        card.querySelector('audio').pause();
        card.remove();
      }
    }
    for (const [index, exercise] of exercises.entries()) {
      if (players.children[index]?.dataset.exercise !== exercise.id) {
        players.insertBefore(createPlayer(exercise), players.children[index] ?? null);
      }
    }
    byId('listening').hidden = exercises.length === 0;
  }
  function showPage(number, save) {
    if (!Number.isInteger(number) || number < 1 || number > book.pages.length) return;
    current = number;
    const item = book.pages[number - 1];
    pageInput.value = number;
    byId('title').textContent = item.title;
    byId('section').textContent = item.photo ? 'Answer key' : 'Student book';
    for (const id of ['previous','previous-bottom']) byId(id).disabled = number === 1;
    for (const id of ['next','next-bottom']) byId(id).disabled = number === book.pages.length;
    const img = element('img');
    img.alt = item.title + ', page ' + number;
    img.src = item.image;
    img.addEventListener('error', () => {
      if (current === number) byId('page-error').hidden = false;
    });
    byId('page-error').hidden = true;
    paper.style.aspectRatio = item.size.join('/');
    paper.replaceChildren(img);
    byId('surface').scrollLeft = 0;
    dismiss();
    renderAnswers(item);
    renderListening(number);
    const resources = byId('page-links');
    resources.replaceChildren();
    setJumpLinks(resources, item.links);
    if (item.listening) setJumpLinks(resources, [[101, 'View the CD track list']]);
    if (save) {
      if (location.hash !== '#page-' + number) history.pushState({page: number}, '', '#page-' + number);
      try { localStorage.setItem('go-movers-2018-page', number); } catch {}
      window.scrollTo(0, 0);
    }
    for (const button of byId('toc-list').querySelectorAll('button')) {
      if (Number(button.dataset.page) === current) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
  }
  for (const [heading, entries] of book.contents) {
    const toc = byId('toc-list');
    toc.append(element('h3', '', heading));
    for (const [number, label] of entries) {
      const button = element('button', 'btn');
      button.type = 'button';
      button.dataset.page = number;
      button.append(element('span', '', label), element('span', '', String(number)));
      button.addEventListener('click', () => {
        dialog.close();
        showPage(number, true);
      });
      toc.append(button);
    }
  }
  byId('contents').onclick = () => dialog.showModal();
  byId('check-button').onclick = () => byId('check').scrollIntoView({block: 'center'});
  byId('key-link').onclick = event => {
    event.preventDefault();
    showPage(book.pages[current - 1].key, true);
  };
  byId('zoom').onclick = () => setZoom(!zoomed);
  byId('close-answer').onclick = dismiss;
  byId('show').onclick = () => togglePage(true);
  byId('hide').onclick = () => togglePage(false);
  for (const id of ['next','next-bottom']) byId(id).onclick = () => showPage(current + 1, true);
  for (const id of ['previous','previous-bottom']) byId(id).onclick = () => showPage(current - 1, true);
  byId('jump').addEventListener('submit', event => {
    event.preventDefault();
    showPage(Number(pageInput.value), true);
  });
  pageInput.addEventListener('change', () => showPage(Number(pageInput.value), true));
  window.addEventListener('popstate', event => showPage(event.state?.page ?? pageFromLocation(), false));
  document.addEventListener('keydown', event => {
    if (dialog.open || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.target.closest('input,button,textarea,select,audio')) return;
    if (event.key === 'ArrowLeft') showPage(current - 1, true);
    if (event.key === 'ArrowRight') showPage(current + 1, true);
    if (event.key === 'Escape') dismiss();
  });
  const initialPage = pageFromLocation();
  showPage(initialPage, false);
  history.replaceState({page: initialPage}, '');
  setupDownloads();
}
startReader().catch(() => {
  document.getElementById("page-error").hidden = false;
});
