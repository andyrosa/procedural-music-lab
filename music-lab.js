(function () {
  'use strict';

  const PERCENT_SCALE = 100;
  const VOLUME_STORAGE_KEY = 'procedural-music-lab.volumePercent';
  const BYTES_PER_KB = 1024;
  const DEFAULT_CATALOG_PATH = 'songs/catalog.js';
  const VIEW_MODE_SHEET = 'sheet';
  const VIEW_MODE_PERFORMANCE = 'performance';
  const CAMERA_PARAM = 'cam';
  const PLAY_ALL_PARAM = 'playall';
  const PLAY_ALL_ENABLED_VALUE = '1';
  const STEPS_PER_BAR = 16;
  const AUTOPLAY_CHECK_DELAY_MS = 120;
  const START_PROMPT_TEXT = 'Click or press a key to start';
  const audioEngine = window.AudioEngine;
  if (!audioEngine) {
    throw new Error('AudioEngine failed to load.');
  }
  if (!window.PerformanceView) {
    throw new Error('PerformanceView failed to load.');
  }
  const pageParams = new URLSearchParams(window.location.search);
  const requestedCatalogParam = pageParams.get('catalog');
  const requestedGhParam = pageParams.get('gh');
  const requestedSongParam = pageParams.get('song');
  const requestedViewParam = (pageParams.get('view') || '').trim().toLowerCase();
  const localLab = ['127.0.0.1', 'localhost', '[::1]'].includes(window.location.hostname);
  let localCatalogText = null;
  let activeSourceKind = 'builtin';
  let activeCatalogParam = requestedCatalogParam || '';
  let activeGhParam = requestedGhParam || '';
  const songSources = [];
  const activeBlobUrls = [];

  const topbar = document.querySelector('.topbar');
  const appTitle = document.getElementById('appTitle');
  const diagPanel = document.getElementById('diagPanel');
  const diagContext = document.getElementById('diagContext');
  const diagSession = document.getElementById('diagSession');
  const diagRate = document.getElementById('diagRate');
  const diagClock = document.getElementById('diagClock');
  const diagMeterFill = document.getElementById('diagMeterFill');
  const diagPeak = document.getElementById('diagPeak');
  const transportPrimaryBtn = document.getElementById('transportPrimaryBtn');
  const transportNextBtn = document.getElementById('transportNextBtn');
  const transportPlayAllBtn = document.getElementById('transportPlayAllBtn');
  const sourceInput = document.getElementById('sourceInput');
  const sourceLoadBtn = document.getElementById('sourceLoadBtn');
  const folderBrowseBtn = document.getElementById('folderBrowseBtn');
  const sourceResetBtn = document.getElementById('sourceResetBtn');
  const folderInput = document.getElementById('folderInput');
  const volumeControl = document.getElementById('volumeControl');
  const volumeValue = document.getElementById('volumeValue');
  const bpmControl = document.getElementById('bpmControl');
  const bpmValue = document.getElementById('bpmValue');
  const pitchControl = document.getElementById('pitchControl');
  const pitchValue = document.getElementById('pitchValue');
  const statusTitle = document.getElementById('statusTitle');
  const statusSection = document.getElementById('statusSection');
  const elapsedTime = document.getElementById('elapsedTime');
  const seekControl = document.getElementById('seekControl');
  const totalTime = document.getElementById('totalTime');
  const errorBanner = document.getElementById('errorBanner');
  const songTableBody = document.getElementById('songTableBody');
  const shareMenu = document.getElementById('shareMenu');
  const shareMenuLink = document.getElementById('shareMenuLink');
  const shareMenuMp3 = document.getElementById('shareMenuMp3');
  const shareMenuOpenSheet = document.getElementById('shareMenuOpenSheet');
  const shareMenuSheet = document.getElementById('shareMenuSheet');
  const shareMenuPerformanceLink = document.getElementById('shareMenuPerformanceLink');
  const shareMenuOpenPerformance = document.getElementById('shareMenuOpenPerformance');
  const performanceSection = document.getElementById('performanceSection');
  const performanceCameras = document.getElementById('performanceCameras');
  const performanceCanvas = document.getElementById('performanceCanvas');
  const performancePrompt = document.getElementById('performancePrompt');
  const performanceCopyLinkBtn = document.getElementById('performanceCopyLinkBtn');
  const performanceScoreBtn = document.getElementById('performanceScoreBtn');
  const performanceScore = document.getElementById('performanceScore');
  const performanceCloseBtn = document.getElementById('performanceCloseBtn');
  const instMenu = document.getElementById('instMenu');
  const instMenuRestart = document.getElementById('instMenuRestart');
  const instMenuBack = document.getElementById('instMenuBack');
  const instMenuPause = document.getElementById('instMenuPause');
  const instMenuForward = document.getElementById('instMenuForward');
  const instMenuAll = document.getElementById('instMenuAll');
  const instMenuNone = document.getElementById('instMenuNone');
  const instMenuList = document.getElementById('instMenuList');
  const INST_SEEK_STEP_SECONDS = 5;
  instMenuBack.textContent = '-' + INST_SEEK_STEP_SECONDS + ' s';
  instMenuForward.textContent = '+' + INST_SEEK_STEP_SECONDS + ' s';
  instMenuBack.title = 'Back ' + INST_SEEK_STEP_SECONDS + ' seconds';
  instMenuForward.title = 'Forward ' + INST_SEEK_STEP_SECONDS + ' seconds';
  const ACTIVE_ROW_SCROLL_GAP_PX = 10;
  const songRows = [];

  let activeShareTarget = null;
  let activeInstTarget = null;

  let lastSeekMax = -1;
  let lastSeekValue = -1;
  let lastBpmValue = -1;
  let lastPitchValue = null;
  let lastActiveSongIndex = -1;
  let pendingScrollToActiveRow = false;
  let isUserSeeking = false;
  let isAwaitingStartGesture = false;
  let isPerformanceViewOpen = false;
  let performanceSongIndex = -1;
  // getSongPerformance of performanceSongIndex.
  let performanceSong = null;
  let loadedSourceInputValue = '';

  function setTextIfChanged(element, nextText) {
    if (element.textContent !== nextText) {
      element.textContent = nextText;
    }
  }

  function showError(message) {
    setTextIfChanged(errorBanner, message);
    errorBanner.classList.remove('is-hidden');
  }

  function clearError() {
    errorBanner.classList.add('is-hidden');
    setTextIfChanged(errorBanner, '');
  }

  function updateRowHighlight(activeIndex, highlightRowPlayButton) {
    for (let rowIndex = 0; rowIndex < songRows.length; rowIndex++) {
      const isCurrent = rowIndex === activeIndex;
      const isRowButtonActive = isCurrent && Boolean(highlightRowPlayButton);
      songRows[rowIndex].tableRow.classList.toggle('is-playing', isCurrent);
      songRows[rowIndex].playButton.classList.toggle('is-active', isRowButtonActive);
      songRows[rowIndex].playButton.setAttribute('aria-pressed', isRowButtonActive ? 'true' : 'false');
    }
  }

  function scrollActiveRowIntoView(songIndex) {
    const rowElement = songRows[songIndex]?.tableRow;
    if (!rowElement || isPerformanceViewOpen) {
      return;
    }
    const rowRect = rowElement.getBoundingClientRect();
    let topInset = ACTIVE_ROW_SCROLL_GAP_PX;
    if (topbar) {
      const topbarPosition = window.getComputedStyle(topbar).position;
      if (topbarPosition === 'sticky' || topbarPosition === 'fixed') {
        topInset = Math.ceil(topbar.getBoundingClientRect().bottom) + ACTIVE_ROW_SCROLL_GAP_PX;
      }
    }
    const viewportBottom = window.innerHeight - ACTIVE_ROW_SCROLL_GAP_PX;
    const availableHeight = viewportBottom - topInset;
    let deltaY = 0;
    if (rowRect.top < topInset || rowRect.height > availableHeight) {
      deltaY = rowRect.top - topInset;
    } else if (rowRect.bottom > viewportBottom) {
      deltaY = rowRect.bottom - viewportBottom;
    }
    if (Math.abs(deltaY) < 1) {
      return;
    }
    const prefersReducedMotion = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({
      top: Math.max(0, Math.round(window.scrollY + deltaY)),
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  }

  function formatTime(seconds) {
    const whole = Math.floor(seconds);
    return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
  }

  function showSeekTime(seconds) {
    const label = formatTime(seconds);
    if (elapsedTime.textContent !== label) {
      elapsedTime.textContent = label;
      seekControl.setAttribute('aria-valuetext', label);
    }
  }

  function updateInstrumentControls(state) {
    if (!activeInstTarget) return;
    const active = (state.playing || state.paused) && state.songIndex === activeInstTarget.songIndex;
    instMenuBack.disabled = instMenuForward.disabled = !active;
    setTextIfChanged(instMenuPause, active ? (state.paused ? 'Resume' : 'Pause') : 'Play');
  }

  function renderPlayerState(playerState) {
    updateInstrumentControls(playerState);
    const isActive = playerState.playing || playerState.paused;

    if (!isActive) {
      isUserSeeking = false;
      lastActiveSongIndex = -1;
      pendingScrollToActiveRow = false;
      updateRowHighlight(-1, false);
      setTextIfChanged(transportPrimaryBtn, 'Play All');
      transportPrimaryBtn.classList.add('primary');
      transportPrimaryBtn.classList.remove('stop-btn');
      transportNextBtn.classList.add('is-hidden');
      transportPlayAllBtn.classList.add('is-hidden');
      seekControl.disabled = true;
      bpmControl.disabled = true;
      pitchControl.disabled = true;
      setTextIfChanged(statusTitle, 'Idle');
      setTextIfChanged(statusSection, '');
      if (lastSeekValue !== 0) {
        seekControl.value = '0';
        lastSeekValue = 0;
      }
      showSeekTime(0);
      setTextIfChanged(totalTime, '0:00');
      return;
    }

    const isPlayAll = Boolean(playerState.playAllMode);
    const songChanged = playerState.songIndex !== lastActiveSongIndex;
    lastActiveSongIndex = playerState.songIndex;
    updateRowHighlight(playerState.songIndex, !isPlayAll);
    if (isPerformanceViewOpen && playerState.songIndex !== performanceSongIndex) {
      showPerformanceSong(playerState.songIndex);
    }
    if (songChanged || pendingScrollToActiveRow) {
      pendingScrollToActiveRow = false;
      if (!activeInstTarget || activeInstTarget.songIndex !== playerState.songIndex) {
        scrollActiveRowIntoView(playerState.songIndex);
      }
    }
    setTextIfChanged(transportPrimaryBtn, playerState.paused ? 'Resume' : 'Pause');
    transportPrimaryBtn.classList.toggle('primary', playerState.paused);
    transportPrimaryBtn.classList.toggle('stop-btn', !playerState.paused);
    transportNextBtn.classList.remove('is-hidden');
    transportPlayAllBtn.classList.toggle('is-hidden', isPlayAll);
    seekControl.disabled = false;
    bpmControl.disabled = false;
    pitchControl.disabled = false;

    if (playerState.bpm > 0 && playerState.bpm !== lastBpmValue) {
      bpmControl.value = String(playerState.bpm);
      setTextIfChanged(bpmValue, String(playerState.bpm));
      lastBpmValue = playerState.bpm;
    }
    const nextPitch = playerState.transposeSemitones || 0;
    if (nextPitch !== lastPitchValue) {
      pitchControl.value = String(nextPitch);
      setTextIfChanged(pitchValue, (nextPitch > 0 ? '+' : '') + nextPitch + ' st');
      lastPitchValue = nextPitch;
    }

    const loopDuration = Math.max(0.1, playerState.loopDurationSeconds || 60);
    const nextSeekMax = Math.round(loopDuration * 10) / 10;
    const rawProgress = playerState.loop === false
      ? Math.min(loopDuration, playerState.elapsedSeconds)
      : (playerState.elapsedSeconds % loopDuration);
    const nextProgress = Math.round(rawProgress * 10) / 10;

    if (nextSeekMax !== lastSeekMax) {
      seekControl.max = String(nextSeekMax);
      lastSeekMax = nextSeekMax;
    }
    if (!isUserSeeking && nextProgress !== lastSeekValue) {
      seekControl.value = String(nextProgress);
      lastSeekValue = nextProgress;
    }

    if (!isUserSeeking) showSeekTime(rawProgress);
    setTextIfChanged(totalTime, formatTime(Math.round(loopDuration)));

    const nextTitle = playerState.title || '';
    // Older cached engines provide elapsed time and tempo but no bar number.
    const barNumber = playerState.barNumber ?? Math.min(
      audioEngine.SONGS[playerState.songIndex].totalBars,
      Math.floor(rawProgress / (4 * 60 / playerState.bpm)) + 1
    );
    const nextSection = 'Bar ' + barNumber
      + (playerState.sectionLabel ? ' · ' + playerState.sectionLabel : '');

    setTextIfChanged(statusTitle, nextTitle);
    setTextIfChanged(statusSection, nextSection);
  }

  try {
    const savedVolume = (localStorage.getItem(VOLUME_STORAGE_KEY) || '').trim();
    const percent = Number(savedVolume);
    if (savedVolume && Number.isInteger(percent) && percent >= 0 && percent <= PERCENT_SCALE) {
      volumeControl.value = String(percent);
    }
  } catch (_) {
    // Keep the default volume when storage is unavailable.
  }
  const initialPercent = Number(volumeControl.value);
  const player = audioEngine.createPlayer({
    audioCtx: null,
    destination: null,
    volume: initialPercent / PERCENT_SCALE,
    onStateChange: renderPlayerState,
    onError: function (error) {
      showError('Audio initialization failed: ' + (error && error.message ? error.message : String(error)));
    },
  });

  function closeShareMenu() {
    if (activeShareTarget && activeShareTarget.button) {
      activeShareTarget.button.setAttribute('aria-expanded', 'false');
    }
    activeShareTarget = null;
    shareMenu.classList.add('is-hidden');
  }

  function buildMp3FileName(songIndex, song) {
    const mutedList = player.getMutedInstruments(songIndex);
    if (mutedList.length === 0 || !Array.isArray(song.instruments)) {
      return song.id + '.mp3';
    }
    const mutedSet = new Set(mutedList);
    const selectedInstruments = song.instruments.filter(function (instName) {
      return !mutedSet.has(instName);
    });
    const suffix = selectedInstruments.length > 0 ? selectedInstruments.join('-') : 'none';
    return song.id + '-' + suffix + '.mp3';
  }

  function buildSongShareUrl(songIndex, song, includeInst, viewMode) {
    if (activeSourceKind === 'folder') {
      return null;
    }
    const shareUrl = new URL(window.location.href);
    shareUrl.search = '';
    shareUrl.hash = '';
    const directSongUrl = songSources[songIndex]?.shareUrl;
    if (directSongUrl) {
      shareUrl.searchParams.set('song', directSongUrl);
    } else {
      if (activeCatalogParam) {
        shareUrl.searchParams.set('catalog', activeCatalogParam);
      }
      shareUrl.searchParams.set('song', song.title);
    }
    if (includeInst) {
      const mutedList = player.getMutedInstruments(songIndex);
      if (mutedList.length > 0 && Array.isArray(song.instruments)) {
        const mutedSet = new Set(mutedList);
        const selectedInstruments = song.instruments.filter(function (instName) {
          return !mutedSet.has(instName);
        });
        shareUrl.searchParams.set('inst', selectedInstruments.length > 0 ? selectedInstruments.join(',') : 'none');
      }
    }
    if (viewMode) {
      shareUrl.searchParams.set('view', viewMode);
    }
    return shareUrl.toString();
  }

  function buildPerformanceShareUrl(songIndex, song, cameraId, continuesWithFollowingSongs) {
    const urlText = buildSongShareUrl(songIndex, song, true, VIEW_MODE_PERFORMANCE);
    if (!urlText) {
      return null;
    }
    const performanceUrl = new URL(urlText);
    performanceUrl.searchParams.set(CAMERA_PARAM, cameraId);
    if (continuesWithFollowingSongs) {
      performanceUrl.searchParams.set(PLAY_ALL_PARAM, PLAY_ALL_ENABLED_VALUE);
    }
    return performanceUrl.toString();
  }

  const performanceView = window.PerformanceView.create({
    canvas: performanceCanvas,
    getPlayback: function () {
      const playerState = player.getState();
      const stepSeconds = 60 / playerState.bpm / 4;
      return {
        started: !isAwaitingStartGesture && (playerState.playing || playerState.paused),
        loops: playerState.loop,
        elapsedSteps: playerState.elapsedSeconds / stepSeconds,
        stepSeconds: stepSeconds,
      };
    },
    onLiveCameraChange: function (cameraId) {
      updateCameraButtons(cameraId);
      scoreState.cameraId = cameraId;
      updateScore();
    },
    onLiveBarChange: function (barIndex) {
      scoreState.barIndex = barIndex;
      updateScore();
    },
  });

  // The score follows the live camera, so the director's cuts change it too.
  const scoreState = { isShown: false, cameraId: '', barIndex: -1, renderedKey: '' };

  function updateScore() {
    if (!scoreState.isShown || scoreState.barIndex < 0 || !performanceSong) {
      return;
    }
    const totalBars = performanceSong.totalSteps / STEPS_PER_BAR;
    const barIndexes = [scoreState.barIndex];
    if (scoreState.barIndex + 1 < totalBars) {
      barIndexes.push(scoreState.barIndex + 1);
    } else if (player.getState().loop) {
      barIndexes.push(0);
    }
    const camera = performanceView.getCameras().find(function (candidate) { return candidate.id === scoreState.cameraId; });
    const instrumentNames = camera && camera.instrumentNames
      ? camera.instrumentNames
      : performanceSong.instruments.map(function (instrument) { return instrument.name; });
    const renderKey = [performanceSongIndex, scoreState.cameraId, barIndexes.join(',')].join('|');
    if (renderKey === scoreState.renderedKey) {
      return;
    }
    scoreState.renderedKey = renderKey;
    const sheet = audioEngine.renderSongBarsSheetMarkup(performanceSongIndex, barIndexes, instrumentNames);
    performanceScore.innerHTML = sheet.markup;
    if (sheet.staffCount === 0) {
      const silence = document.createElement('p');
      silence.className = 'performance-score-silence';
      const barNumbers = barIndexes.map(function (barIndex) { return barIndex + 1; }).join(' and ');
      const playsOnlySoundEffects = performanceSong.instruments.every(function (instrument) {
        return instrument.isSoundEffect || !instrumentNames.includes(instrument.name);
      });
      const silenceReason = playsOnlySoundEffects
        ? ' plays sound effects, which have no sheet music.'
        : ' plays no notes in ' + (barIndexes.length > 1 ? 'bars ' : 'bar ') + barNumbers + '.';
      silence.textContent = (camera && camera.instrumentNames ? camera.label : 'The band') + silenceReason;
      performanceScore.insertBefore(silence, performanceScore.firstChild);
    }
  }

  function setScoreShown(isShown) {
    scoreState.isShown = isShown;
    scoreState.renderedKey = '';
    performanceScore.classList.toggle('is-hidden', !isShown);
    performanceScoreBtn.classList.toggle('is-mode-active', isShown);
    performanceScoreBtn.setAttribute('aria-pressed', isShown ? 'true' : 'false');
    if (isShown) {
      updateScore();
    } else {
      performanceScore.textContent = '';
    }
  }

  performanceScoreBtn.addEventListener('click', function () { setScoreShown(!scoreState.isShown); });

  function updateCameraButtons(liveCameraId) {
    const selectedCameraId = performanceView.getCamera();
    const cameraButtons = performanceCameras.querySelectorAll('button');
    for (let buttonIndex = 0; buttonIndex < cameraButtons.length; buttonIndex++) {
      const buttonCameraId = cameraButtons[buttonIndex].getAttribute('data-camera');
      const isSelected = buttonCameraId === selectedCameraId;
      cameraButtons[buttonIndex].classList.toggle('is-mode-active', isSelected);
      cameraButtons[buttonIndex].classList.toggle('is-live', buttonCameraId === liveCameraId);
      cameraButtons[buttonIndex].setAttribute('aria-pressed', isSelected ? 'true' : 'false');
    }
  }

  // The address bar follows the performance view only on a page that a performance link opened; elsewhere it names the song list.
  function updatePerformanceAddress(applyChange) {
    const pageUrl = new URL(window.location.href);
    if (pageUrl.searchParams.get('view') !== VIEW_MODE_PERFORMANCE) {
      return;
    }
    applyChange(pageUrl.searchParams);
    window.history.replaceState(null, '', pageUrl.href);
  }

  function selectCamera(cameraId) {
    performanceView.setCamera(cameraId);
    updateCameraButtons(cameraId);
    updatePerformanceAddress(function (searchParams) { searchParams.set(CAMERA_PARAM, cameraId); });
  }

  function showPerformanceSong(songIndex) {
    performanceSongIndex = songIndex;
    performanceSong = audioEngine.getSongPerformance(songIndex);
    scoreState.renderedKey = '';
    performanceView.setSong(performanceSong, player.getMutedInstruments(songIndex));
    performanceCanvas.setAttribute('aria-label', 'Stick figure band playing ' + audioEngine.SONGS[songIndex].title);
    performanceCameras.textContent = 'Camera';
    performanceView.getCameras().forEach(function (camera) {
      const cameraButton = document.createElement('button');
      cameraButton.type = 'button';
      cameraButton.title = camera.title;
      cameraButton.setAttribute('data-camera', camera.id);
      if (camera.color) {
        const swatch = document.createElement('span');
        swatch.className = 'performance-swatch';
        swatch.style.backgroundColor = camera.color;
        cameraButton.appendChild(swatch);
      }
      cameraButton.appendChild(document.createTextNode(camera.label));
      cameraButton.addEventListener('click', function () { selectCamera(camera.id); });
      performanceCameras.appendChild(cameraButton);
    });
    updateCameraButtons(performanceView.getCamera());
  }

  function openPerformanceView(songIndex, cameraId) {
    isPerformanceViewOpen = true;
    document.body.classList.add('is-performance-view');
    performanceSection.classList.remove('is-hidden');
    showPerformanceSong(songIndex);
    if (performanceView.hasCamera(cameraId)) {
      selectCamera(cameraId);
    } else {
      showError('Unknown camera: ' + cameraId);
    }
    performanceView.start();
  }

  function closePerformanceView() {
    isPerformanceViewOpen = false;
    performanceView.stop();
    performanceSection.classList.add('is-hidden');
    document.body.classList.remove('is-performance-view');
    updatePerformanceAddress(function (searchParams) {
      searchParams.delete('view');
      searchParams.delete(CAMERA_PARAM);
    });
    if (lastActiveSongIndex !== -1) {
      scrollActiveRowIntoView(lastActiveSongIndex);
    }
  }

  function positionMenu(menu, triggerButton) {
    const buttonRect = triggerButton.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const viewportMargin = 8;
    let leftPos = buttonRect.right - menuRect.width;
    if (leftPos < viewportMargin) {
      leftPos = viewportMargin;
    }
    if (leftPos + menuRect.width > window.innerWidth - viewportMargin) {
      leftPos = Math.max(viewportMargin, window.innerWidth - menuRect.width - viewportMargin);
    }
    let topPos = buttonRect.bottom + 4;
    if (topPos + menuRect.height > window.innerHeight - viewportMargin) {
      topPos = Math.max(viewportMargin, buttonRect.top - menuRect.height - 4);
    }
    menu.style.left = Math.round(leftPos) + 'px';
    menu.style.top = Math.round(topPos) + 'px';
  }

  function openShareMenu(songIndex, song, triggerButton) {
    if (activeShareTarget && activeShareTarget.button === triggerButton) {
      closeShareMenu();
      return;
    }
    closeShareMenu();
    activeShareTarget = { songIndex: songIndex, song: song, button: triggerButton };
    triggerButton.setAttribute('aria-expanded', 'true');
    const sheetShareUrl = buildSongShareUrl(songIndex, song, false, VIEW_MODE_SHEET);
    shareMenuLink.title = 'Copy link for ' + song.title;
    shareMenuMp3.title = 'Download ' + buildMp3FileName(songIndex, song);
    shareMenuOpenSheet.href = sheetShareUrl || '#open-sheet';
    shareMenuOpenSheet.title = 'Open sheet music for ' + song.title;
    shareMenuSheet.title = 'Download ' + song.id + '-sheet-music.html';
    shareMenuPerformanceLink.title = 'Copy a link to a stick figure band playing ' + song.title;
    shareMenuOpenPerformance.title = 'Watch a stick figure band play ' + song.title;
    shareMenu.classList.remove('is-hidden');

    positionMenu(shareMenu, triggerButton);
  }

  function showShareIcon(shareButton) {
    shareButton.replaceChildren(createActionIconSvg('share'));
  }

  function copyLink(urlText, feedbackButton, showIdleContent) {
    if (!urlText) {
      showError('Cannot copy a share link for a local folder. Open the sheet or the performance, download the MP3 or the sheet, or load the songs from a public GitHub repo.');
      return;
    }
    const copyPromise = (navigator.clipboard && typeof navigator.clipboard.writeText === 'function')
      ? navigator.clipboard.writeText(urlText)
      : new Promise(function (resolve, reject) {
        const helper = document.createElement('textarea');
        helper.value = urlText;
        document.body.appendChild(helper);
        helper.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(helper);
        if (ok) {
          resolve();
        } else {
          reject(new Error('Clipboard copy failed.'));
        }
      });
    copyPromise.then(function () {
      setTextIfChanged(feedbackButton, 'Copied');
      window.setTimeout(function () {
        if (!feedbackButton.disabled) {
          showIdleContent(feedbackButton);
        }
      }, 1200);
    }).catch(function (copyError) {
      showError('Copy failed: ' + (copyError && copyError.message ? copyError.message : String(copyError)));
    });
  }

  shareMenuLink.addEventListener('click', function () {
    if (!activeShareTarget) {
      return;
    }
    const boundIndex = activeShareTarget.songIndex;
    const boundSong = activeShareTarget.song;
    const boundButton = activeShareTarget.button;
    closeShareMenu();
    clearError();
    copyLink(buildSongShareUrl(boundIndex, boundSong, true, ''), boundButton, showShareIcon);
  });

  shareMenuPerformanceLink.addEventListener('click', function () {
    if (!activeShareTarget) {
      return;
    }
    const boundIndex = activeShareTarget.songIndex;
    const boundSong = activeShareTarget.song;
    const boundButton = activeShareTarget.button;
    closeShareMenu();
    clearError();
    copyLink(buildPerformanceShareUrl(boundIndex, boundSong, window.PerformanceView.DEFAULT_CAMERA, false), boundButton, showShareIcon);
  });

  shareMenuOpenPerformance.addEventListener('click', function () {
    if (!activeShareTarget) {
      return;
    }
    const boundIndex = activeShareTarget.songIndex;
    closeShareMenu();
    clearError();
    const currentState = player.getState();
    const isCurrentSong = currentState.songIndex === boundIndex;
    if (isCurrentSong && currentState.paused) {
      player.resume();
    } else if (!isCurrentSong || !currentState.playing) {
      player.play(boundIndex);
    }
    openPerformanceView(boundIndex, window.PerformanceView.DEFAULT_CAMERA);
  });

  performanceCopyLinkBtn.addEventListener('click', function () {
    clearError();
    const isPlayAllRunning = Boolean(player.getState().playAllMode);
    copyLink(buildPerformanceShareUrl(performanceSongIndex, audioEngine.SONGS[performanceSongIndex], performanceView.getCamera(), isPlayAllRunning), performanceCopyLinkBtn, function (copyButton) {
      setTextIfChanged(copyButton, 'Copy performance link');
    });
  });

  performanceCloseBtn.addEventListener('click', function () {
    clearError();
    closePerformanceView();
  });

  shareMenuMp3.addEventListener('click', function () {
    if (!activeShareTarget) {
      return;
    }
    const boundIndex = activeShareTarget.songIndex;
    const boundSong = activeShareTarget.song;
    const boundButton = activeShareTarget.button;
    closeShareMenu();
    clearError();
    boundButton.disabled = true;
    setTextIfChanged(boundButton, '...');
    const mutedInstruments = player.getMutedInstruments(boundIndex);
    const mp3FileName = buildMp3FileName(boundIndex, boundSong);
    audioEngine.renderSongMp3Blob(boundIndex, mutedInstruments).then(function (mp3Blob) {
      const objectUrl = URL.createObjectURL(mp3Blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = mp3FileName;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      window.setTimeout(function () {
        URL.revokeObjectURL(objectUrl);
      }, 1000);
    }).catch(function (renderError) {
      showError('MP3 export failed: ' + (renderError && renderError.message ? renderError.message : String(renderError)));
    }).finally(function () {
      boundButton.disabled = false;
      showShareIcon(boundButton);
    });
  });

  shareMenuOpenSheet.addEventListener('click', function (clickEvent) {
    if (!activeShareTarget) {
      return;
    }
    const boundIndex = activeShareTarget.songIndex;
    closeShareMenu();
    clearError();
    if (activeSourceKind !== 'folder') {
      return;
    }
    clickEvent.preventDefault();
    try {
      const htmlText = audioEngine.renderSongSheetMusicHtml(boundIndex);
      const sheetBlob = new Blob([htmlText], { type: 'text/html;charset=utf-8' });
      const objectUrl = URL.createObjectURL(sheetBlob);
      activeBlobUrls.push(objectUrl);
      const openedWindow = window.open(objectUrl, '_blank', 'noopener');
      if (!openedWindow) {
        showError('Browser blocked opening the sheet music tab. Allow pop-ups or download the sheet.');
      }
    } catch (sheetError) {
      showError('Sheet open failed: ' + (sheetError && sheetError.message ? sheetError.message : String(sheetError)));
    }
  });

  shareMenuSheet.addEventListener('click', function () {
    if (!activeShareTarget) {
      return;
    }
    const boundIndex = activeShareTarget.songIndex;
    const boundSong = activeShareTarget.song;
    closeShareMenu();
    clearError();
    try {
      const htmlText = audioEngine.renderSongSheetMusicHtml(boundIndex);
      const sheetBlob = new Blob([htmlText], { type: 'text/html;charset=utf-8' });
      const objectUrl = URL.createObjectURL(sheetBlob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = boundSong.id + '-sheet-music.html';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      window.setTimeout(function () {
        URL.revokeObjectURL(objectUrl);
      }, 1000);
    } catch (sheetError) {
      showError('Sheet export failed: ' + (sheetError && sheetError.message ? sheetError.message : String(sheetError)));
    }
  });

  function updateInstButtonLabel(songIndex) {
    const song = audioEngine.SONGS[songIndex];
    if (!song || !songRows[songIndex]) return;
    const { instButton, instCountSpan } = songRows[songIndex];
    const totalInstruments = song.instruments ? song.instruments.length : 0;
    const mutedCount = player.getMutedInstruments(songIndex).length;
    const hasMuted = mutedCount > 0 && totalInstruments > 0;
    instButton.classList.toggle('has-muted', hasMuted);
    setTextIfChanged(instCountSpan, hasMuted ? ((totalInstruments - mutedCount) + '/' + totalInstruments) : '');
  }

  function closeInstMenu() {
    activeInstTarget = null;
    instMenu.classList.add('is-hidden');
  }

  function renderInstMenuRows() {
    if (!activeInstTarget) {
      return;
    }
    const boundIndex = activeInstTarget.songIndex;
    const boundSong = activeInstTarget.song;
    const instrumentNames = boundSong.instruments || [];
    const mutedSet = new Set(player.getMutedInstruments(boundIndex));
    instMenuList.innerHTML = '';

    for (let instIdx = 0; instIdx < instrumentNames.length; instIdx++) {
      const instName = instrumentNames[instIdx];
      const rowEl = document.createElement('div');
      rowEl.className = 'inst-row';

      const labelEl = document.createElement('label');
      const checkboxEl = document.createElement('input');
      checkboxEl.type = 'checkbox';
      checkboxEl.checked = !mutedSet.has(instName);
      checkboxEl.addEventListener('change', function () {
        player.setInstrumentMuted(boundIndex, instName, !checkboxEl.checked);
        updateInstButtonLabel(boundIndex);
      });

      const nameSpan = document.createElement('span');
      nameSpan.textContent = instName;
      labelEl.appendChild(checkboxEl);
      labelEl.appendChild(nameSpan);

      const soloBtn = document.createElement('button');
      soloBtn.type = 'button';
      soloBtn.className = 'inst-row-solo';
      soloBtn.textContent = 'Solo';
      soloBtn.title = 'Hear only ' + instName + ' (click again for all)';
      soloBtn.addEventListener('click', function () {
        const currentMuted = new Set(player.getMutedInstruments(boundIndex));
        const isAlreadySolo = !currentMuted.has(instName) && currentMuted.size === instrumentNames.length - 1;
        if (isAlreadySolo) {
          player.setMutedInstruments(boundIndex, []);
        } else {
          const others = instrumentNames.filter(function (candidate) { return candidate !== instName; });
          player.setMutedInstruments(boundIndex, others);
        }
        updateInstButtonLabel(boundIndex);
        renderInstMenuRows();
      });

      rowEl.appendChild(labelEl);
      rowEl.appendChild(soloBtn);
      instMenuList.appendChild(rowEl);
    }
  }

  function openInstMenu(songIndex, song, triggerButton) {
    closeShareMenu();
    activeInstTarget = { songIndex: songIndex, song: song, button: triggerButton };
    renderInstMenuRows();
    instMenu.classList.remove('is-hidden');

    updateInstrumentControls(player.getState());
    positionMenu(instMenu, triggerButton);
  }

  instMenuRestart.addEventListener('click', function () {
    if (!activeInstTarget) {
      return;
    }
    clearError();
    const currentState = player.getState();
    if ((currentState.playing || currentState.paused) && currentState.songIndex === activeInstTarget.songIndex) {
      player.seek(0);
      if (currentState.paused) {
        player.resume();
      }
    } else {
      player.play(activeInstTarget.songIndex);
    }
  });

  function seekInstrumentSong(offsetSeconds) {
    if (!activeInstTarget) return;
    const state = player.getState();
    if (!(state.playing || state.paused) || state.songIndex !== activeInstTarget.songIndex) return;
    clearError();
    const duration = state.loopDurationSeconds;
    const elapsed = duration > 0 ? state.elapsedSeconds % duration : state.elapsedSeconds;
    const target = elapsed + offsetSeconds;
    const end = duration > 0 && offsetSeconds > 0 ? duration - Number(seekControl.step) : target;
    player.seek(Math.max(0, Math.min(target, end)));
  }

  instMenuBack.addEventListener('click', () => seekInstrumentSong(-INST_SEEK_STEP_SECONDS));
  instMenuForward.addEventListener('click', () => seekInstrumentSong(INST_SEEK_STEP_SECONDS));

  instMenuPause.addEventListener('click', function () {
    if (!activeInstTarget) {
      return;
    }
    clearError();
    const currentState = player.getState();
    if (currentState.playing && currentState.songIndex === activeInstTarget.songIndex) {
      player.pause();
    } else if (currentState.paused && currentState.songIndex === activeInstTarget.songIndex) {
      player.resume();
    } else {
      player.play(activeInstTarget.songIndex);
    }
  });

  instMenuAll.addEventListener('click', function () {
    if (!activeInstTarget) {
      return;
    }
    player.setMutedInstruments(activeInstTarget.songIndex, []);
    updateInstButtonLabel(activeInstTarget.songIndex);
    renderInstMenuRows();
  });

  instMenuNone.addEventListener('click', function () {
    if (!activeInstTarget) {
      return;
    }
    const allInstruments = activeInstTarget.song.instruments || [];
    player.setMutedInstruments(activeInstTarget.songIndex, allInstruments);
    updateInstButtonLabel(activeInstTarget.songIndex);
    renderInstMenuRows();
  });

  // Keep clicks inside instMenu from reaching the outside-click handler even when Solo rebuilds rows and detaches the clicked node.
  instMenu.addEventListener('click', function (clickEvent) {
    clickEvent.stopPropagation();
  });

  document.addEventListener('click', function (clickEvent) {
    if (activeShareTarget && !shareMenu.contains(clickEvent.target) && !activeShareTarget.button.contains(clickEvent.target)) {
      closeShareMenu();
    }
    if (activeInstTarget && !instMenu.contains(clickEvent.target) && !activeInstTarget.button.contains(clickEvent.target)) {
      closeInstMenu();
    }
  });

  document.addEventListener('keydown', function (keyEvent) {
    if (keyEvent.key === 'Escape') {
      if (activeShareTarget) {
        const triggerButton = activeShareTarget.button;
        closeShareMenu();
        triggerButton.focus();
      }
      if (activeInstTarget) {
        const triggerButton = activeInstTarget.button;
        closeInstMenu();
        triggerButton.focus();
      }
    }
  });

  window.addEventListener('resize', function () {
    closeShareMenu();
    closeInstMenu();
  });
  window.addEventListener('scroll', function (scrollEvent) {
    closeShareMenu();
    if (activeInstTarget && scrollEvent.target && instMenu.contains(scrollEvent.target)) {
      return;
    }
    closeInstMenu();
  }, true);

  function createActionIconSvg(iconName) {
    const svgNs = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNs, 'svg');
    svg.setAttribute('class', 'action-icon');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');

    function addShape(tagName, attrs) {
      const shape = document.createElementNS(svgNs, tagName);
      const keys = Object.keys(attrs);
      for (let keyIdx = 0; keyIdx < keys.length; keyIdx++) {
        shape.setAttribute(keys[keyIdx], attrs[keys[keyIdx]]);
      }
      svg.appendChild(shape);
    }

    if (iconName === 'loop') {
      addShape('polyline', { points: '17 2 21 6 17 10' });
      addShape('path', { d: 'M3 11v-1a4 4 0 0 1 4-4h14' });
      addShape('polyline', { points: '7 22 3 18 7 14' });
      addShape('path', { d: 'M21 13v1a4 4 0 0 1-4 4H3' });
    } else if (iconName === 'inst') {
      addShape('line', { x1: '4', y1: '21', x2: '4', y2: '14' });
      addShape('line', { x1: '4', y1: '10', x2: '4', y2: '3' });
      addShape('line', { x1: '12', y1: '21', x2: '12', y2: '12' });
      addShape('line', { x1: '12', y1: '8', x2: '12', y2: '3' });
      addShape('line', { x1: '20', y1: '21', x2: '20', y2: '16' });
      addShape('line', { x1: '20', y1: '12', x2: '20', y2: '3' });
      addShape('line', { x1: '1', y1: '14', x2: '7', y2: '14' });
      addShape('line', { x1: '9', y1: '8', x2: '15', y2: '8' });
      addShape('line', { x1: '17', y1: '16', x2: '23', y2: '16' });
    } else if (iconName === 'share') {
      addShape('circle', { cx: '18', cy: '5', r: '3' });
      addShape('circle', { cx: '6', cy: '12', r: '3' });
      addShape('circle', { cx: '18', cy: '19', r: '3' });
      addShape('line', { x1: '8.59', y1: '13.51', x2: '15.42', y2: '17.49' });
      addShape('line', { x1: '15.41', y1: '6.51', x2: '8.59', y2: '10.49' });
    } else {
      throw new Error('Unknown action icon: ' + iconName);
    }
    return svg;
  }

  function createMetricCell(label) {
    const cell = document.createElement('td');
    cell.className = 'col-bpm col-spec';
    cell.dataset.label = label;
    return cell;
  }

  function buildTableRows() {
    const fragment = document.createDocumentFragment();
    const songs = audioEngine.SONGS;
    for (let songIndex = 0; songIndex < songs.length; songIndex++) {
      const song = songs[songIndex];
      const tableRow = document.createElement('tr');

      const numCell = document.createElement('td');
      numCell.className = 'col-num';
      numCell.textContent = String(songIndex + 1);

      const titleCell = document.createElement('td');
      titleCell.className = 'col-title';
      titleCell.textContent = song.title;

      const descCell = document.createElement('td');
      descCell.className = 'col-description';
      descCell.appendChild(document.createTextNode(song.description));
      if (activeSourceKind === 'builtin' && song.id === 'electric-guitar-smoke-test') {
        const compareLink = document.createElement('a');
        compareLink.className = 'desc-paper-link';
        compareLink.href = 'guitar-compare/';
        compareLink.textContent = 'Compare amp off and on';
        descCell.append(' ', compareLink);
      }
      if (Array.isArray(song.instrumentCitations) && song.instrumentCitations.length > 0) {
        for (let citeIdx = 0; citeIdx < song.instrumentCitations.length; citeIdx++) {
          const cite = song.instrumentCitations[citeIdx];
          if (!cite || !/^https?:\/\//i.test(cite.url)) {
            continue;
          }
          const metaLine = document.createElement('span');
          metaLine.className = 'desc-meta';
          if (cite.description) {
            metaLine.appendChild(document.createTextNode(cite.description + ' '));
          }
          const paperLink = document.createElement('a');
          paperLink.className = 'desc-paper-link';
          paperLink.href = cite.url;
          paperLink.target = '_blank';
          paperLink.rel = 'noopener noreferrer';
          paperLink.textContent = cite.label || cite.url;
          metaLine.appendChild(paperLink);
          descCell.appendChild(metaLine);
        }
      }

      const bpmCell = createMetricCell('BPM');
      bpmCell.textContent = String(song.bpm);

      const lengthCell = createMetricCell('Length');
      const fullSec = Math.round(song.loopDurationSeconds);
      lengthCell.appendChild(document.createTextNode(formatTime(fullSec)));
      if (song.playPercent && song.playPercent < 100) {
        const partialSec = Math.round(song.loopDurationSeconds * (song.playPercent / 100));
        const partialBadge = document.createElement('span');
        partialBadge.className = 'partial-badge';
        partialBadge.textContent = song.playPercent + '%';
        partialBadge.title = 'A game plays ' + song.playPercent + '% of the song, ' + formatTime(partialSec) + '. Loop and Play All play all of it.';
        lengthCell.appendChild(partialBadge);
      }

      const sizeCell = createMetricCell('KB');

      const averageLoadCell = createMetricCell('MFLOPS');

      const peakLoadCell = createMetricCell('Peak');

      const actionCell = document.createElement('td');
      actionCell.className = 'col-action col-play';
      const playButton = document.createElement('button');
      playButton.type = 'button';
      playButton.appendChild(createActionIconSvg('loop'));
      playButton.title = 'Loop ' + song.title;
      playButton.setAttribute('aria-label', playButton.title);
      playButton.addEventListener('click', function () {
        clearError();
        const currentState = player.getState();
        const isLoopingThisSong = (currentState.playing || currentState.paused) && !currentState.playAllMode && currentState.songIndex === songIndex;
        if (isLoopingThisSong) {
          player.stop();
        } else {
          player.play(songIndex);
        }
      });
      actionCell.appendChild(playButton);

      const instCell = document.createElement('td');
      instCell.className = 'col-action col-inst';
      const instButton = document.createElement('button');
      instButton.type = 'button';
      instButton.appendChild(createActionIconSvg('inst'));
      const instCountSpan = document.createElement('span');
      instCountSpan.className = 'inst-count';
      instButton.appendChild(instCountSpan);
      instButton.title = 'Toggle instruments for ' + song.title;
      instButton.setAttribute('aria-label', instButton.title);
      instButton.addEventListener('click', function () {
        if (activeInstTarget && activeInstTarget.button === instButton) {
          closeInstMenu();
          return;
        }
        clearError();
        const currentState = player.getState();
        if (!currentState.playing || currentState.songIndex !== songIndex) {
          player.play(songIndex);
        }
        openInstMenu(songIndex, song, instButton);
      });
      instCell.appendChild(instButton);

      const shareCell = document.createElement('td');
      shareCell.className = 'col-action col-share';
      const shareButton = document.createElement('button');
      shareButton.type = 'button';
      showShareIcon(shareButton);
      shareButton.title = 'Share link, MP3, sheet music, or performance for ' + song.title;
      shareButton.setAttribute('aria-label', shareButton.title);
      shareButton.setAttribute('aria-haspopup', 'menu');
      shareButton.setAttribute('aria-expanded', 'false');
      shareButton.addEventListener('click', function () {
        openShareMenu(songIndex, song, shareButton);
      });
      shareCell.appendChild(shareButton);

      tableRow.append(numCell, titleCell, actionCell, instCell, shareCell, descCell,
        bpmCell, lengthCell, sizeCell, averageLoadCell, peakLoadCell);

      songRows.push({ tableRow, playButton, instButton, instCountSpan,
        bpmCell, lengthCell, sizeCell, averageLoadCell, peakLoadCell });
      fragment.appendChild(tableRow);
    }
    songTableBody.appendChild(fragment);
  }

  function getResourceByteSize(scriptUrl) {
    if (typeof performance === 'undefined' || typeof performance.getEntriesByType !== 'function') {
      return 0;
    }
    const entries = performance.getEntriesByType('resource');
    for (let entryIndex = entries.length - 1; entryIndex >= 0; entryIndex--) {
      const entry = entries[entryIndex];
      if (entry.name === scriptUrl && entry.decodedBodySize > 0) {
        return entry.decodedBodySize;
      }
    }
    return 0;
  }

  const LOAD_CLUSTER_HALF_BAND_MFLOPS = 100;
  const FLOPS_PER_MFLOPS = 1e6;
  let loadEstimateTimer = 0;
  const BPM_CLUSTER_HALF_BAND = 15;
  const LENGTH_CLUSTER_HALF_BAND_SECONDS = 5;
  const KB_CLUSTER_HALF_BAND = 2.0;

  function computeMedian(values) {
    if (values.length === 0) {
      return null;
    }
    const sorted = values.slice().sort(function (leftVal, rightVal) {
      return leftVal - rightVal;
    });
    const midIndex = Math.floor(sorted.length / 2);
    if (sorted.length % 2 === 1) {
      return sorted[midIndex];
    }
    return (sorted[midIndex - 1] + sorted[midIndex]) / 2;
  }

  function applyMetricClusterClass(cell, value, median, halfBand) {
    cell.classList.remove('cluster-under', 'cluster-center', 'cluster-over');
    if (median === null) {
      return '';
    }
    if (value < median - halfBand) {
      cell.classList.add('cluster-under');
      return 'Under';
    }
    if (value > median + halfBand) {
      cell.classList.add('cluster-over');
      return 'Over';
    }
    cell.classList.add('cluster-center');
    return 'Center';
  }

  function populateTempoAndLengthClusters() {
    const songs = audioEngine.SONGS;
    const bpmValues = [];
    const lengthValues = [];
    for (let songIndex = 0; songIndex < songs.length; songIndex++) {
      bpmValues.push(songs[songIndex].bpm);
      lengthValues.push(Math.round(songs[songIndex].loopDurationSeconds));
    }
    const bpmMedian = computeMedian(bpmValues);
    const lengthMedian = computeMedian(lengthValues);

    for (let songIndex = 0; songIndex < songs.length; songIndex++) {
      const bpmValue = bpmValues[songIndex];
      const bpmCluster = applyMetricClusterClass(songRows[songIndex].bpmCell, bpmValue, bpmMedian, BPM_CLUSTER_HALF_BAND);
      songRows[songIndex].bpmCell.title = bpmValue + ' BPM (' + bpmCluster + '; catalog median '
        + bpmMedian + ' +/- ' + BPM_CLUSTER_HALF_BAND + ' BPM).';

      const lengthValue = lengthValues[songIndex];
      const lengthCluster = applyMetricClusterClass(songRows[songIndex].lengthCell, lengthValue, lengthMedian, LENGTH_CLUSTER_HALF_BAND_SECONDS);
      songRows[songIndex].lengthCell.title = formatTime(lengthValue) + ' (' + lengthCluster + '). Catalog median '
        + formatTime(Math.round(lengthMedian)) + ' ± ' + formatTime(LENGTH_CLUSTER_HALF_BAND_SECONDS) + '.';
    }
  }

  function populateSongSizes() {
    const songs = audioEngine.SONGS;
    const sizesKb = new Array(songs.length).fill(null);

    function refreshSizeClusters() {
      const validSizes = sizesKb.filter(function (sizeVal) {
        return sizeVal !== null;
      });
      const sizeMedian = computeMedian(validSizes);
      for (let songIndex = 0; songIndex < songs.length; songIndex++) {
        const sizeVal = sizesKb[songIndex];
        if (sizeVal !== null) {
          const sizeCluster = applyMetricClusterClass(songRows[songIndex].sizeCell, sizeVal, sizeMedian, KB_CLUSTER_HALF_BAND);
          songRows[songIndex].sizeCell.title = sizeVal.toFixed(1) + ' KB (' + sizeCluster + '; catalog median '
            + sizeMedian.toFixed(1) + ' +/- ' + KB_CLUSTER_HALF_BAND.toFixed(1) + ' KB).';
        } else {
          applyMetricClusterClass(songRows[songIndex].sizeCell, 0, null, KB_CLUSTER_HALF_BAND);
        }
      }
    }

    for (let songIndex = 0; songIndex < songs.length; songIndex++) {
      const song = songs[songIndex];
      const sizeCell = songRows[songIndex].sizeCell;
      const knownBytes = songSources[songIndex]?.byteSize;
      if (typeof knownBytes === 'number' && knownBytes > 0) {
        const kbValue = knownBytes / BYTES_PER_KB;
        sizesKb[songIndex] = kbValue;
        setTextIfChanged(sizeCell, kbValue.toFixed(1));
        continue;
      }
      const scriptPath = songSources[songIndex]?.scriptUrl || ('songs/' + song.id + '.js');
      const cachedBytes = getResourceByteSize(new URL(scriptPath, window.location.href).href);
      if (cachedBytes > 0) {
        const kbValue = cachedBytes / BYTES_PER_KB;
        sizesKb[songIndex] = kbValue;
        setTextIfChanged(sizeCell, kbValue.toFixed(1));
        continue;
      }
      if (typeof fetch !== 'function') {
        setTextIfChanged(sizeCell, 'Not available');
        continue;
      }
      fetch(scriptPath).then(function (response) {
        if (!response.ok) {
          throw new Error('HTTP ' + response.status);
        }
        return response.arrayBuffer();
      }).then(function (buffer) {
        const kbValue = buffer.byteLength / BYTES_PER_KB;
        sizesKb[songIndex] = kbValue;
        setTextIfChanged(sizeCell, kbValue.toFixed(1));
        refreshSizeClusters();
      }).catch(function () {
        setTextIfChanged(sizeCell, 'Not available');
      });
    }

    refreshSizeClusters();
  }

  transportPrimaryBtn.addEventListener('click', function () {
    clearError();
    const currentState = player.getState();
    if (!currentState.playing && !currentState.paused) {
      pendingScrollToActiveRow = true;
      player.playAll();
    } else if (currentState.paused) {
      player.resume();
    } else {
      player.pause();
    }
  });

  transportNextBtn.addEventListener('click', function () {
    clearError();
    pendingScrollToActiveRow = true;
    player.next();
  });

  transportPlayAllBtn.addEventListener('click', function () {
    clearError();
    pendingScrollToActiveRow = true;
    player.playAll();
  });

  volumeControl.addEventListener('input', function () {
    const parsedPercent = Number(volumeControl.value);
    if (!Number.isNaN(parsedPercent)) {
      setTextIfChanged(volumeValue, parsedPercent + '%');
      player.setVolume(parsedPercent / PERCENT_SCALE);
      try {
        localStorage.setItem(VOLUME_STORAGE_KEY, volumeControl.value);
      } catch (_) {
        // Volume still works for this session if storage is blocked or full.
      }
    }
  });

  bpmControl.addEventListener('input', function () {
    const parsedBpm = Number(bpmControl.value);
    if (!Number.isNaN(parsedBpm)) {
      lastBpmValue = parsedBpm;
      setTextIfChanged(bpmValue, String(parsedBpm));
      player.setBpm(parsedBpm);
    }
  });

  pitchControl.addEventListener('input', function () {
    const parsedPitch = Number(pitchControl.value);
    if (!Number.isNaN(parsedPitch)) {
      lastPitchValue = parsedPitch;
      setTextIfChanged(pitchValue, (parsedPitch > 0 ? '+' : '') + parsedPitch + ' st');
      player.setTranspose(parsedPitch);
    }
  });

  seekControl.addEventListener('pointerdown', function () {
    isUserSeeking = true;
  });

  seekControl.addEventListener('input', function () {
    showSeekTime(seekControl.valueAsNumber);
  });

  seekControl.addEventListener('pointerup', function () {
    isUserSeeking = false;
  });

  seekControl.addEventListener('blur', function () {
    isUserSeeking = false;
  });

  seekControl.addEventListener('change', function () {
    isUserSeeking = false;
    const parsedSeconds = Number(seekControl.value);
    if (!Number.isNaN(parsedSeconds)) {
      clearError();
      player.seek(parsedSeconds);
    }
  });

  function findSongIndexByTitle(songTitle) {
    const normalizedTarget = songTitle.trim().toLowerCase();
    const songs = audioEngine.SONGS;
    for (let songIndex = 0; songIndex < songs.length; songIndex++) {
      if (songs[songIndex].title.toLowerCase() === normalizedTarget) {
        return songIndex;
      }
    }
    return -1;
  }

  function isDirectSongUrl(songValue) {
    const trimmed = (songValue || '').trim();
    return /^https?:\/\//i.test(trimmed) || /\.js(\?.*)?$/i.test(trimmed);
  }

  function renderSheetFromQuery(forceSongIndex) {
    const params = new URLSearchParams(window.location.search);
    const requestedSong = params.get('song');
    let matchedIndex = -1;
    if (typeof forceSongIndex === 'number' && forceSongIndex >= 0) {
      matchedIndex = forceSongIndex;
    } else {
      if (requestedSong === null) {
        showError('Missing song parameter for sheet view.');
        return false;
      }
      matchedIndex = findSongIndexByTitle(requestedSong);
      if (matchedIndex === -1) {
        showError('Unknown song: ' + requestedSong);
        return false;
      }
    }
    try {
      const htmlText = audioEngine.renderSongSheetMusicHtml(matchedIndex);
      document.open();
      document.write(htmlText);
      document.close();
      return true;
    } catch (sheetError) {
      showError('Sheet render failed: ' + (sheetError && sheetError.message ? sheetError.message : String(sheetError)));
      return false;
    }
  }

  function parseStartTime(value) {
    const text = (value || '').trim();
    if (/^\d+(?:\.\d+)?$/.test(text)) return Number(text);
    const clock = /^(\d+):([0-5]\d(?:\.\d+)?)$/.exec(text);
    return clock ? Number(clock[1]) * 60 + Number(clock[2]) : null;
  }

  function autoPlayFromQuery(forceSongIndex) {
    const params = new URLSearchParams(window.location.search);
    const requestedSong = params.get('song');
    const requestedPlayAll = params.get(PLAY_ALL_PARAM);
    if (requestedPlayAll !== null && requestedPlayAll !== PLAY_ALL_ENABLED_VALUE) {
      showError('Unknown ' + PLAY_ALL_PARAM + ' value: ' + requestedPlayAll + '. Use ' + PLAY_ALL_PARAM + '=' + PLAY_ALL_ENABLED_VALUE + '.');
      return;
    }
    const isPlayAllRequested = requestedPlayAll === PLAY_ALL_ENABLED_VALUE;
    let matchedIndex = -1;
    if (typeof forceSongIndex === 'number' && forceSongIndex >= 0) {
      matchedIndex = forceSongIndex;
    } else if (requestedSong !== null) {
      matchedIndex = findSongIndexByTitle(requestedSong);
      if (matchedIndex === -1) {
        showError('Unknown song: ' + requestedSong);
        return;
      }
    } else if (isPlayAllRequested) {
      if (audioEngine.SONGS.length === 0) {
        showError('The catalog has no songs to play.');
        return;
      }
      matchedIndex = 0;
    } else {
      if (requestedViewParam === VIEW_MODE_PERFORMANCE) {
        showError('Missing song parameter for performance view.');
      }
      return;
    }
    const requestedInstParam = params.get('inst');
    if (requestedInstParam !== null) {
      const matchedSong = audioEngine.SONGS[matchedIndex];
      const allInstruments = matchedSong && Array.isArray(matchedSong.instruments) ? matchedSong.instruments : [];
      if (requestedInstParam.trim().toLowerCase() === 'none') {
        player.setMutedInstruments(matchedIndex, allInstruments);
      } else {
        const selectedSet = new Set(
          requestedInstParam.split(',').map(function (item) { return item.trim(); }).filter(Boolean)
        );
        const mutedFromQuery = allInstruments.filter(function (instName) {
          return !selectedSet.has(instName);
        });
        player.setMutedInstruments(matchedIndex, mutedFromQuery);
      }
      updateInstButtonLabel(matchedIndex);
    }
    const barParam = (params.get('bar') || '').trim();
    const startBar = /^\d+$/.test(barParam) ? Number(barParam) : 1;
    const startSeconds = parseStartTime(params.get('t') || params.get('time'));
    function playFromQuery() {
      if (isPlayAllRequested) {
        player.playAllFrom(matchedIndex, startBar, startSeconds);
      } else {
        player.play(matchedIndex, null, startBar, startSeconds);
      }
    }
    clearError();
    if (requestedViewParam === VIEW_MODE_PERFORMANCE) {
      openPerformanceView(matchedIndex, pageParams.get(CAMERA_PARAM) || window.PerformanceView.DEFAULT_CAMERA);
    }
    // A shared link names one song: bring its row into view even when the browser blocks autoplay until a click.
    scrollActiveRowIntoView(matchedIndex);
    playFromQuery();

    function stopAwaitingGesture() {
      isAwaitingStartGesture = false;
      window.removeEventListener('click', startOnGesture, true);
      window.removeEventListener('keydown', startOnGesture, true);
      performancePrompt.classList.add('is-hidden');
    }

    function startOnGesture(gestureEvent) {
      // A key such as Escape or Ctrl reaches this listener but does not unlock audio.
      if (navigator.userActivation && !navigator.userActivation.isActive) {
        return;
      }
      const startsMatchedSong = transportPrimaryBtn.contains(gestureEvent.target)
        || songRows[matchedIndex].playButton.contains(gestureEvent.target);
      if (startsMatchedSong) {
        // The song starts here, so the button's own handler would pause or stop it again.
        gestureEvent.preventDefault();
        gestureEvent.stopPropagation();
      }
      stopAwaitingGesture();
      playFromQuery();
    }

    // Autoplay policies leave the AudioContext suspended while the player already reports "playing",
    // so only the context state shows whether the song started.
    window.setTimeout(function () {
      if (player.getDiagnostics().contextState === 'running') {
        return;
      }
      isAwaitingStartGesture = true;
      window.addEventListener('click', startOnGesture, true);
      window.addEventListener('keydown', startOnGesture, true);
      performancePrompt.classList.remove('is-hidden');
      const songTitle = audioEngine.SONGS[matchedIndex].title;
      updateRowHighlight(matchedIndex, true);
      setTextIfChanged(statusTitle, songTitle);
      setTextIfChanged(statusSection, START_PROMPT_TEXT);
    }, AUTOPLAY_CHECK_DELAY_MS);
  }

  // Estimates one song per timer tick, because all songs at once would freeze the page.
  function populateSongLoads() {
    const songs = audioEngine.SONGS;
    const averages = [];
    const peaks = [];

    function showLoads(cellName, values, description) {
      const median = computeMedian(values.filter(Number.isFinite));
      for (let songIndex = 0; songIndex < songs.length; songIndex++) {
        if (!Number.isFinite(values[songIndex])) {
          continue;
        }
        const cluster = applyMetricClusterClass(songRows[songIndex][cellName], values[songIndex], median, LOAD_CLUSTER_HALF_BAND_MFLOPS);
        songRows[songIndex][cellName].title = description + ': ' + values[songIndex].toFixed(0) + ' MFLOPS (' + cluster
          + '; catalog median ' + median.toFixed(0) + ' +/- ' + LOAD_CLUSTER_HALF_BAND_MFLOPS + ' MFLOPS).';
      }
    }

    function estimateNextSong() {
      const songIndex = averages.length;
      if (songIndex === songs.length) {
        showLoads('averageLoadCell', averages, 'Estimated average load');
        showLoads('peakLoadCell', peaks, 'Estimated load of the busiest 10 ms');
        return;
      }
      try {
        const load = audioEngine.estimateSongLoad(songIndex);
        averages.push(load.averageFlops / FLOPS_PER_MFLOPS);
        peaks.push(load.peakFlops / FLOPS_PER_MFLOPS);
        setTextIfChanged(songRows[songIndex].averageLoadCell, averages[songIndex].toFixed(0));
        setTextIfChanged(songRows[songIndex].peakLoadCell, peaks[songIndex].toFixed(0));
      } catch (estimateError) {
        // One song that cannot be estimated, such as a song with an unknown instrument quality, shows its
        // error in its own row, and the other songs still get their estimates.
        averages.push(NaN);
        peaks.push(NaN);
        for (const cell of [songRows[songIndex].averageLoadCell, songRows[songIndex].peakLoadCell]) {
          setTextIfChanged(cell, 'Error');
          cell.title = estimateError.message;
        }
        console.error(estimateError);
      }
      loadEstimateTimer = setTimeout(estimateNextSong, 0);
    }

    clearTimeout(loadEstimateTimer);
    if (songs.length > 0) {
      loadEstimateTimer = setTimeout(estimateNextSong, 0);
    }
  }

  function loadScript(scriptUrl) {
    return new Promise(function (resolve, reject) {
      const scriptEl = document.createElement('script');
      scriptEl.src = scriptUrl;
      scriptEl.async = false;
      scriptEl.setAttribute('data-catalog-script', 'true');
      scriptEl.onload = function () { resolve(); };
      scriptEl.onerror = function () { reject(new Error('Failed to load script: ' + scriptUrl)); };
      document.body.appendChild(scriptEl);
    });
  }

  function resetLoadedCatalog() {
    localCatalogText = null;
    player.stop();
    lastActiveSongIndex = -1;
    pendingScrollToActiveRow = false;
    closeShareMenu();
    closeInstMenu();
    clearError();
    audioEngine.clearSongs();
    window.MUSIC_LAB_CATALOG = undefined;
    songTableBody.textContent = '';
    songRows.length = 0;
    clearTimeout(loadEstimateTimer);
    songSources.length = 0;
    while (activeBlobUrls.length > 0) {
      URL.revokeObjectURL(activeBlobUrls.pop());
    }
    const dynamicScripts = document.querySelectorAll('script[data-catalog-script="true"]');
    for (let scriptIdx = 0; scriptIdx < dynamicScripts.length; scriptIdx++) {
      dynamicScripts[scriptIdx].remove();
    }
  }

  function updateUrlQuery(paramsMap) {
    if (typeof window.history !== 'object' || typeof window.history.replaceState !== 'function') {
      return;
    }
    try {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.delete('catalog');
      nextUrl.searchParams.delete('gh');
      nextUrl.searchParams.delete('view');
      nextUrl.searchParams.delete(CAMERA_PARAM);
      const keys = Object.keys(paramsMap);
      for (let keyIdx = 0; keyIdx < keys.length; keyIdx++) {
        const key = keys[keyIdx];
        if (paramsMap[key]) {
          nextUrl.searchParams.set(key, paramsMap[key]);
        }
      }
      window.history.replaceState(null, '', nextUrl.href);
    } catch (_) {}
  }

  function finishCatalogRender(runAutoPlay, forceSongIndex) {
    if (runAutoPlay && requestedViewParam === VIEW_MODE_SHEET) {
      if (renderSheetFromQuery(forceSongIndex)) {
        return;
      }
    }
    buildTableRows();
    populateTempoAndLengthClusters();
    populateSongSizes();
    populateSongLoads();
    renderPlayerState(player.getState());
    if (runAutoPlay && requestedViewParam !== VIEW_MODE_SHEET) {
      autoPlayFromQuery(forceSongIndex);
    }
  }

  async function fetchAndLoadJsBlob(fetchUrl, options) {
    const response = await fetch(fetchUrl, options);
    if (!response.ok) {
      throw new Error('HTTP ' + response.status + ' loading ' + fetchUrl);
    }
    const scriptText = await response.text();
    const byteSize = new TextEncoder().encode(scriptText).length;
    const blobUrl = URL.createObjectURL(new Blob([scriptText], { type: 'application/javascript' }));
    activeBlobUrls.push(blobUrl);
    await loadScript(blobUrl);
    return { blobUrl: blobUrl, byteSize: byteSize, scriptText };
  }

  function parseSourceSpec(rawInput) {
    const trimmed = (rawInput || '').trim();
    if (!trimmed || trimmed === DEFAULT_CATALOG_PATH) {
      return { kind: 'builtin', path: DEFAULT_CATALOG_PATH };
    }
    const blobMatch = /^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+\.js)(?:\?.*)?$/i.exec(trimmed);
    if (blobMatch) {
      const owner = blobMatch[1];
      const repo = blobMatch[2];
      const ref = blobMatch[3];
      const filePath = blobMatch[4];
      return {
        kind: 'single-url',
        fetchUrl: 'https://raw.githubusercontent.com/' + owner + '/' + repo + '/' + ref + '/' + filePath,
        shareUrl: 'https://github.com/' + owner + '/' + repo + '/blob/' + ref + '/' + filePath,
        label: owner + '/' + repo + '/' + filePath,
      };
    }
    const treeMatch = /^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/tree\/([^/]+)(?:\/(.*))?$/i.exec(trimmed);
    if (treeMatch) {
      return {
        kind: 'github-dir',
        owner: treeMatch[1],
        repo: treeMatch[2],
        ref: treeMatch[3],
        dirPath: (treeMatch[4] || '').replace(/^\/+|\/+$/g, ''),
        ghParam: treeMatch[1] + '/' + treeMatch[2] + (treeMatch[4] ? ('/' + treeMatch[4].replace(/^\/+|\/+$/g, '')) : ''),
      };
    }
    const repoUrlMatch = /^https?:\/\/github\.com\/([^/]+)\/([^/?#]+?)(?:\.git)?\/?$/i.exec(trimmed);
    if (repoUrlMatch) {
      return {
        kind: 'github-dir',
        owner: repoUrlMatch[1],
        repo: repoUrlMatch[2],
        ref: '',
        dirPath: '',
        ghParam: repoUrlMatch[1] + '/' + repoUrlMatch[2],
      };
    }
    if (/^https?:\/\//i.test(trimmed)) {
      if (/catalog\.js(\?.*)?$/i.test(trimmed)) {
        return { kind: 'catalog-url', path: trimmed };
      }
      return { kind: 'single-url', fetchUrl: trimmed, shareUrl: trimmed, label: trimmed };
    }
    if (/catalog\.js(\?.*)?$/i.test(trimmed) || trimmed.startsWith('./') || trimmed.startsWith('../')) {
      if (/\.js(\?.*)?$/i.test(trimmed) && !/catalog\.js(\?.*)?$/i.test(trimmed)) {
        const resolvedUrl = new URL(trimmed, window.location.href).href;
        return { kind: 'single-url', fetchUrl: resolvedUrl, shareUrl: trimmed, label: trimmed };
      }
      return { kind: 'catalog-url', path: trimmed };
    }
    const shortParts = trimmed.replace(/^\/+|\/+$/g, '').split('/');
    if (shortParts.length >= 2 && /^[A-Za-z0-9_.-]+$/.test(shortParts[0]) && /^[A-Za-z0-9_.-]+$/.test(shortParts[1])) {
      const owner = shortParts[0];
      const repo = shortParts[1];
      const restPath = shortParts.slice(2).join('/');
      if (/\.js$/i.test(restPath)) {
        return {
          kind: 'single-url',
          fetchUrl: 'https://raw.githubusercontent.com/' + owner + '/' + repo + '/HEAD/' + restPath,
          shareUrl: 'https://github.com/' + owner + '/' + repo + '/blob/main/' + restPath,
          label: owner + '/' + repo + '/' + restPath,
        };
      }
      return {
        kind: 'github-dir',
        owner: owner,
        repo: repo,
        ref: '',
        dirPath: restPath,
        ghParam: trimmed.replace(/^\/+|\/+$/g, ''),
      };
    }
    return { kind: 'catalog-url', path: trimmed };
  }

  function canLoadSourceInput() {
    const trimmedValue = sourceInput.value.trim();
    if (!trimmedValue) {
      return false;
    }
    if (activeSourceKind === 'builtin' && trimmedValue === DEFAULT_CATALOG_PATH) {
      return false;
    }
    return trimmedValue !== loadedSourceInputValue;
  }

  function updateSourceLoadButtonState() {
    sourceLoadBtn.disabled = !canLoadSourceInput();
  }

  function normalizeCatalogEntry(entry) {
    if (typeof entry === 'string') {
      return { path: entry, playPercent: 100 };
    }
    if (entry && typeof entry === 'object' && typeof entry.file === 'string') {
      const pct = typeof entry.playPercent === 'number' && Number.isFinite(entry.playPercent)
        ? entry.playPercent
        : 100;
      return { path: entry.file, playPercent: pct };
    }
    return null;
  }

  // Give the Lab's own catalog and scores fresh browser and CDN cache keys.
  // Keep these keys out of share links, external sources and file:// paths.
  const labSongsRoot = new URL('./songs/', window.location.href).href;
  function songRequestUrl(path, base = window.location.href) {
    const url = new URL(path, base);
    if ((url.protocol === 'https:' || url.protocol === 'http:') && url.href.startsWith(labSongsRoot)) {
      url.searchParams.set('_lab', Date.now());
    }
    return url.href;
  }

  async function loadCatalogSong(scriptUrl, byteSize, playPercent) {
    songSources.push({ scriptUrl, shareUrl: null, byteSize });
    const prevCount = audioEngine.SONGS.length;
    await loadScript(scriptUrl);
    if (audioEngine.SONGS.length > prevCount && typeof audioEngine.setSongPlayPercent === 'function') {
      audioEngine.setSongPlayPercent(audioEngine.SONGS.length - 1, playPercent);
    }
  }

  async function loadCatalogFromUrl(targetPath, updateHistory, runAutoPlay) {
    const cleanPath = (targetPath || '').trim() || DEFAULT_CATALOG_PATH;
    const isDefault = cleanPath === DEFAULT_CATALOG_PATH;
    resetLoadedCatalog();
    activeSourceKind = isDefault ? 'builtin' : 'catalog';
    activeCatalogParam = isDefault ? '' : cleanPath;
    activeGhParam = '';
    sourceInput.value = isDefault ? '' : cleanPath;
    loadedSourceInputValue = sourceInput.value.trim();
    updateSourceLoadButtonState();
    sourceResetBtn.classList.toggle('is-hidden', isDefault);
    if (updateHistory) {
      updateUrlQuery({ catalog: activeCatalogParam });
    }
    try {
      const catalogUrl = songRequestUrl(cleanPath);
      let catalogText = null;
      if (isDefault && localLab) {
        const catalog = await fetchAndLoadJsBlob(catalogUrl, { cache: 'no-store' });
        catalogText = catalog.scriptText;
      } else {
        await loadScript(catalogUrl);
      }
      if (!Array.isArray(window.MUSIC_LAB_CATALOG)) {
        throw new Error('Catalog did not define window.MUSIC_LAB_CATALOG: ' + cleanPath);
      }
      for (let entryIndex = 0; entryIndex < window.MUSIC_LAB_CATALOG.length; entryIndex++) {
        const spec = normalizeCatalogEntry(window.MUSIC_LAB_CATALOG[entryIndex]);
        if (!spec) continue;
        const resolvedUrl = songRequestUrl(spec.path, catalogUrl);
        await loadCatalogSong(resolvedUrl, null, spec.playPercent);
      }
      finishCatalogRender(runAutoPlay, -1);
      localCatalogText = catalogText;
    } catch (loadError) {
      loadedSourceInputValue = '';
      updateSourceLoadButtonState();
      showError(loadError && loadError.message ? loadError.message : String(loadError));
    }
  }

  // Local static servers do not notify open tabs about new songs. Only
  // refresh an idle built-in list, without replaying the URL's song.
  function catalogIsIdle() {
    const state = player.getState();
    return localCatalogText !== null && !document.hidden && !state.playing && !state.paused
      && !activeInstTarget && !activeShareTarget && !isPerformanceViewOpen && !sourceInput.value.trim();
  }

  async function checkLocalCatalog() {
    if (!catalogIsIdle()) return;
    const previous = localCatalogText;
    try {
      const response = await fetch(DEFAULT_CATALOG_PATH, { cache: 'no-store' });
      if (!response.ok) return;
      const text = await response.text();
      if (text !== previous && localCatalogText === previous && catalogIsIdle()) {
        await loadCatalogFromUrl(DEFAULT_CATALOG_PATH, false, false);
      }
    } catch (_) {
      // Keep the current list available while the local server is offline.
    }
  }

  async function loadSingleSongFromUrl(spec, updateHistory, runAutoPlay) {
    resetLoadedCatalog();
    activeSourceKind = 'remote';
    activeCatalogParam = '';
    activeGhParam = '';
    sourceInput.value = spec.label || spec.shareUrl;
    loadedSourceInputValue = sourceInput.value.trim();
    updateSourceLoadButtonState();
    sourceResetBtn.classList.remove('is-hidden');
    if (updateHistory) {
      updateUrlQuery({ song: spec.shareUrl });
    }
    try {
      const loaded = await fetchAndLoadJsBlob(songRequestUrl(spec.fetchUrl));
      songSources.push({ scriptUrl: loaded.blobUrl, shareUrl: spec.shareUrl, byteSize: loaded.byteSize });
      finishCatalogRender(runAutoPlay, 0);
    } catch (loadError) {
      loadedSourceInputValue = '';
      updateSourceLoadButtonState();
      showError(loadError && loadError.message ? loadError.message : String(loadError));
    }
  }

  async function loadGitHubDirectory(spec, updateHistory, runAutoPlay) {
    resetLoadedCatalog();
    activeSourceKind = 'github';
    activeCatalogParam = '';
    activeGhParam = spec.ghParam;
    sourceInput.value = spec.ghParam;
    loadedSourceInputValue = sourceInput.value.trim();
    updateSourceLoadButtonState();
    sourceResetBtn.classList.remove('is-hidden');
    if (updateHistory) {
      updateUrlQuery({ gh: spec.ghParam });
    }
    try {
      const refQuery = spec.ref ? ('?ref=' + encodeURIComponent(spec.ref)) : '';
      const candidateDirs = spec.dirPath ? [spec.dirPath] : ['songs', ''];
      let entries = null;
      let lastError = null;
      for (let dirIdx = 0; dirIdx < candidateDirs.length; dirIdx++) {
        const dirSegment = candidateDirs[dirIdx] ? ('/' + candidateDirs[dirIdx]) : '';
        const apiUrl = 'https://api.github.com/repos/' + encodeURIComponent(spec.owner) + '/' + encodeURIComponent(spec.repo) + '/contents' + dirSegment + refQuery;
        const response = await fetch(apiUrl, { headers: { Accept: 'application/vnd.github+json' } });
        if (response.ok) {
          const payload = await response.json();
          if (Array.isArray(payload)) {
            entries = payload;
            break;
          }
        } else {
          lastError = 'GitHub API HTTP ' + response.status + ' for ' + spec.owner + '/' + spec.repo + dirSegment;
        }
      }
      if (!entries) {
        throw new Error(lastError || ('Could not list files in ' + spec.owner + '/' + spec.repo));
      }
      const songEntries = entries.filter(function (item) {
        return item && item.type === 'file' && item.name.endsWith('.js') && item.name !== 'catalog.js' && item.download_url;
      }).sort(function (leftItem, rightItem) {
        return leftItem.name.localeCompare(rightItem.name);
      });
      if (songEntries.length === 0) {
        throw new Error('No song .js files found in ' + spec.ghParam);
      }
      for (let itemIdx = 0; itemIdx < songEntries.length; itemIdx++) {
        const item = songEntries[itemIdx];
        const loaded = await fetchAndLoadJsBlob(item.download_url);
        songSources.push({ scriptUrl: loaded.blobUrl, shareUrl: item.html_url || item.download_url, byteSize: typeof item.size === 'number' ? item.size : loaded.byteSize });
      }
      finishCatalogRender(runAutoPlay, -1);
    } catch (loadError) {
      loadedSourceInputValue = '';
      updateSourceLoadButtonState();
      showError(loadError && loadError.message ? loadError.message : String(loadError));
    }
  }

  async function loadCatalogFromFolder(fileList) {
    const jsFiles = [];
    for (let fileIdx = 0; fileIdx < fileList.length; fileIdx++) {
      const fileObj = fileList[fileIdx];
      if (fileObj.name.endsWith('.js')) {
        jsFiles.push(fileObj);
      }
    }
    if (jsFiles.length === 0) {
      showError('Selected folder contains no .js song files.');
      return;
    }
    resetLoadedCatalog();
    activeSourceKind = 'folder';
    activeCatalogParam = '';
    activeGhParam = '';
    const fileByName = new Map();
    for (let fileIdx = 0; fileIdx < jsFiles.length; fileIdx++) {
      fileByName.set(jsFiles[fileIdx].name, jsFiles[fileIdx]);
    }
    const firstRel = jsFiles[0].webkitRelativePath || jsFiles[0].name;
    const folderLabel = firstRel.indexOf('/') !== -1 ? firstRel.split('/')[0] : 'Local folder';
    sourceInput.value = folderLabel;
    loadedSourceInputValue = sourceInput.value.trim();
    updateSourceLoadButtonState();
    sourceResetBtn.classList.remove('is-hidden');
    updateUrlQuery({});

    try {
      let orderedFiles = [];
      const catalogFile = fileByName.get('catalog.js');
      if (catalogFile) {
        const catalogBlobUrl = URL.createObjectURL(catalogFile);
        activeBlobUrls.push(catalogBlobUrl);
        await loadScript(catalogBlobUrl);
        if (Array.isArray(window.MUSIC_LAB_CATALOG)) {
          for (let entryIdx = 0; entryIdx < window.MUSIC_LAB_CATALOG.length; entryIdx++) {
            const spec = normalizeCatalogEntry(window.MUSIC_LAB_CATALOG[entryIdx]);
            if (!spec) continue;
            const entryName = spec.path.split('/').pop();
            const matchedFile = fileByName.get(entryName);
            if (matchedFile) {
              orderedFiles.push({ file: matchedFile, playPercent: spec.playPercent });
            }
          }
        }
      }
      if (orderedFiles.length === 0) {
        orderedFiles = jsFiles.filter(function (fileObj) {
          return fileObj.name !== 'catalog.js';
        }).sort(function (leftFile, rightFile) {
          return leftFile.name.localeCompare(rightFile.name);
        });
      }

      for (let fileIdx = 0; fileIdx < orderedFiles.length; fileIdx++) {
        const entry = orderedFiles[fileIdx];
        const songFile = entry && entry.file ? entry.file : entry;
        const playPercent = entry && typeof entry.playPercent === 'number' ? entry.playPercent : 100;
        const songBlobUrl = URL.createObjectURL(songFile);
        activeBlobUrls.push(songBlobUrl);
        await loadCatalogSong(songBlobUrl, songFile.size, playPercent);
      }
      finishCatalogRender(false, -1);
    } catch (loadError) {
      loadedSourceInputValue = '';
      updateSourceLoadButtonState();
      showError(loadError && loadError.message ? loadError.message : String(loadError));
    }
  }

  function loadFromSourceInput(rawValue, updateHistory, runAutoPlay) {
    const spec = parseSourceSpec(rawValue);
    if (spec.kind === 'builtin') {
      loadCatalogFromUrl(DEFAULT_CATALOG_PATH, updateHistory, runAutoPlay);
    } else if (spec.kind === 'single-url') {
      loadSingleSongFromUrl(spec, updateHistory, runAutoPlay);
    } else if (spec.kind === 'github-dir') {
      loadGitHubDirectory(spec, updateHistory, runAutoPlay);
    } else {
      loadCatalogFromUrl(spec.path, updateHistory, runAutoPlay);
    }
  }

  sourceLoadBtn.addEventListener('click', function () {
    if (!canLoadSourceInput()) {
      return;
    }
    loadFromSourceInput(sourceInput.value, true, false);
  });

  sourceInput.addEventListener('input', updateSourceLoadButtonState);

  sourceInput.addEventListener('keydown', function (keyEvent) {
    if (keyEvent.key === 'Enter' && canLoadSourceInput()) {
      loadFromSourceInput(sourceInput.value, true, false);
    }
  });

  folderBrowseBtn.addEventListener('click', function () {
    folderInput.value = '';
    folderInput.click();
  });

  folderInput.addEventListener('change', function () {
    if (folderInput.files && folderInput.files.length > 0) {
      loadCatalogFromFolder(folderInput.files);
    }
  });

  sourceResetBtn.addEventListener('click', function () {
    loadCatalogFromUrl(DEFAULT_CATALOG_PATH, true, false);
  });

  const DIAG_TAP_COUNT_REQUIRED = 3;
  const DIAG_TAP_WINDOW_MS = 1200;
  const DIAG_REFRESH_INTERVAL_MS = 150;
  const DIAG_METER_MIN_DB = -60;
  let diagTapCount = 0;
  let diagLastTapMs = 0;
  let diagRefreshTimerId = null;

  function updateDiagnostics() {
    const diag = player.getDiagnostics();
    setTextIfChanged(diagContext, diag.contextState);
    diagContext.classList.toggle('is-ok', diag.contextState === 'running');
    diagContext.classList.toggle('is-warn', diag.contextState !== 'running' && diag.contextState !== 'uninitialized');

    setTextIfChanged(diagSession, diag.audioSessionType);
    diagSession.classList.toggle('is-ok', diag.audioSessionType === 'playback');
    diagSession.classList.toggle('is-warn', diag.audioSessionType === 'ambient');

    setTextIfChanged(diagRate, diag.sampleRate > 0 ? (diag.sampleRate + ' Hz') : 'Not available');
    setTextIfChanged(diagClock, formatTime(diag.currentTime));

    if (diag.peakDbfs === null) {
      setTextIfChanged(diagPeak, '-inf dBFS');
      diagMeterFill.style.width = '0%';
    } else {
      setTextIfChanged(diagPeak, diag.peakDbfs.toFixed(1) + ' dBFS');
      const meterRatio = Math.max(0, Math.min(1, (diag.peakDbfs - DIAG_METER_MIN_DB) / (-DIAG_METER_MIN_DB)));
      diagMeterFill.style.width = Math.round(meterRatio * PERCENT_SCALE) + '%';
    }
  }

  appTitle.addEventListener('click', function () {
    const nowMs = Date.now();
    if (nowMs - diagLastTapMs > DIAG_TAP_WINDOW_MS) {
      diagTapCount = 0;
    }
    diagTapCount += 1;
    diagLastTapMs = nowMs;
    if (diagTapCount >= DIAG_TAP_COUNT_REQUIRED) {
      diagTapCount = 0;
      diagLastTapMs = 0;
      const isOpen = diagPanel.classList.toggle('is-hidden') === false;
      if (isOpen) {
        updateDiagnostics();
        if (diagRefreshTimerId === null) {
          diagRefreshTimerId = window.setInterval(updateDiagnostics, DIAG_REFRESH_INTERVAL_MS);
        }
      } else if (diagRefreshTimerId !== null) {
        window.clearInterval(diagRefreshTimerId);
        diagRefreshTimerId = null;
      }
    }
  });

  setTextIfChanged(volumeValue, initialPercent + '%');
  renderPlayerState(player.getState());
  if (localLab && requestedViewParam !== VIEW_MODE_SHEET) {
    window.setInterval(checkLocalCatalog, 5000);
    document.addEventListener('visibilitychange', checkLocalCatalog);
  }
  if (requestedGhParam) {
    loadFromSourceInput(requestedGhParam, false, true);
  } else if (requestedSongParam && isDirectSongUrl(requestedSongParam)) {
    loadSingleSongFromUrl(parseSourceSpec(requestedSongParam), false, true);
  } else {
    loadCatalogFromUrl(requestedCatalogParam || DEFAULT_CATALOG_PATH, false, true);
  }
}());
