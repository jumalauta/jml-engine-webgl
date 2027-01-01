import { JSRocket } from './rocket/jsRocket';
import { logger } from './Bindings';
import { DemoRenderer } from './DemoRenderer';
import { FileManager } from './FileManager';
import { Music } from './Music';
import { Settings } from './Settings';
import { Sync } from './Sync';
import { Timer } from './Timer';

const settings = new Settings();

const font = '13px Menlo, Consolas, "DejaVu Sans Mono", monospace';
const rowHeight = 17;
const headerHeight = rowHeight * 2 + 4;
const trackCharacters = 16;
const marginCharacters = 8;
const pageRows = 16;
const scrollbarSize = 10;
const scrollbarMinimumLength = 20;
const rowTolerance = 0.0001;
const maximumDecimals = 6;
const maximumTextCharacters = 32;
const defaultPage = 'default';

const colors = {
  cell: 'rgba(16, 16, 16, 0.55)',
  cellHighlight: 'rgba(56, 56, 56, 0.65)',
  selected: 'rgba(48, 96, 192, 0.6)',
  selectedHighlight: 'rgba(40, 80, 160, 0.7)',
  separator: 'rgba(255, 255, 255, 0.25)',
  grid: 'rgba(0, 0, 0, 0.6)',
  header: 'rgba(64, 64, 64, 0.8)',
  edit: '#ffff00',
  bookmark: '#8080ff',
  cursor: '#ffffff',
  text: '#ffffff',
  textInactive: '#b0b0b0',
  textEmpty: 'rgba(255, 255, 255, 0.45)',
  textOnBright: '#000000',
  interpolations: [undefined, '#ff0000', '#00ff00', '#4060ff'],
  customInterpolation: '#ff9000',
  scrollbar: 'rgba(32, 32, 32, 0.8)',
  scrollbarThumb: '#a0a0a0'
};

const rowSteps = {
  ArrowUp: -1,
  ArrowDown: 1,
  PageUp: -pageRows,
  PageDown: pageRows,
  Home: -Infinity,
  End: Infinity
};

const biasSteps = {
  ArrowUp: [1, 0.1],
  ArrowDown: [-1, -0.1],
  PageUp: [10, 100],
  PageDown: [-10, -100]
};

const defaultFillCode = `(row, column, trackName, key) => {
  return { value: 0.0, interpolation: 0 };
}`;

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const isSameKey = (a, b) =>
  a?.value === b?.value && a?.interpolation === b?.interpolation;
const roundValue = (value) => Number(value.toFixed(maximumDecimals));
const isText = (value) => typeof value === 'string';
const normalizeText = (text) =>
  text
    .replace(/\r\n?/g, '\n')
    .replace(/[^\t\n\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '');
const formatText = (text) =>
  JSON.stringify(
    text.length > maximumTextCharacters
      ? `${text.substring(0, maximumTextCharacters)}…`
      : text
  );
const formatValue = (value) =>
  isText(value)
    ? formatText(value)
    : value.toFixed(maximumDecimals).replace(/0{1,4}$/, '');

const RocketEditor = function (toolUi) {
  this.toolUi = toolUi;
  this.visible = false;
  this.fillCode = defaultFillCode;
  this.reset();
  this.createElements();

  window.addEventListener('beforeunload', (event) => {
    if (this.isModified()) {
      event.preventDefault();
    }
  });
};

RocketEditor.prototype.reset = function () {
  this.tracks = undefined;
  this.trackCount = 0;
  this.pages = [];
  this.page = undefined;
  this.documentRows = 0;
  this.savedRows = 0;
  this.bookmarks = new Set();
  this.changedKeys = new Map();
  this.savedBookmarks = '';
  this.undoStack = [];
  this.redoStack = [];
  this.message = undefined;
  this.timerRow = undefined;
  this.cursorTrack = 0;
  this.cursorRow = 0;
  this.scrollTrack = 0;
  this.selection = { startTrack: 0, startRow: 0, stopTrack: 0, stopRow: 0 };
};

RocketEditor.prototype.createElements = function () {
  const createElement = (tag, className, parent) => {
    const element = document.createElement(tag);
    element.className = className;
    parent.appendChild(element);
    return element;
  };

  this.element = createElement('div', 'rocket-editor', document.body);
  this.element.tabIndex = 0;

  const toolbar = createElement('div', 'rocket-editor-toolbar', this.element);
  this.tabs = createElement('div', 'rocket-editor-tabs', toolbar);
  const menuButton = createElement('button', 'rocket-editor-button', toolbar);
  menuButton.textContent = '☰';
  menuButton.title = 'Rocket editor menu';
  menuButton.addEventListener('click', (event) => this.openMenu(event));

  this.grid = createElement('div', 'rocket-editor-grid', this.element);
  this.canvas = createElement('canvas', 'rocket-editor-canvas', this.grid);
  this.context = this.canvas.getContext('2d');
  this.input = createElement('input', 'rocket-editor-input', this.grid);
  this.input.hidden = true;
  this.status = createElement('div', 'rocket-editor-status', this.element);

  this.context.font = font;
  const characterWidth = this.context.measureText('0').width;
  this.trackWidth = Math.ceil(characterWidth * trackCharacters);
  this.marginWidth = Math.ceil(characterWidth * marginCharacters);
  this.input.style.font = font;
  this.input.style.width = `${this.trackWidth}px`;
  this.input.style.height = `${rowHeight}px`;

  toolbar.addEventListener('mousedown', (event) => {
    event.preventDefault();
    this.closeInput(true);
    this.element.focus({ preventScroll: true });
  });
  this.element.addEventListener('keydown', (event) => this.onKeyDown(event));
  this.element.addEventListener('focusin', () => this.requestDraw());
  this.element.addEventListener('focusout', () => this.requestDraw());
  this.input.addEventListener('blur', () => this.closeInput(true));
  this.input.addEventListener('input', () => {
    this.input.value = this.input.value.replace(',', '.');
  });
  this.canvas.addEventListener('pointerdown', (event) =>
    this.onPointerDown(event)
  );
  this.canvas.addEventListener('pointermove', (event) =>
    this.onPointerMove(event)
  );
  this.canvas.addEventListener('lostpointercapture', () => {
    this.drag = undefined;
  });
  this.grid.addEventListener('wheel', (event) => this.onWheel(event), {
    passive: false
  });
  new ResizeObserver(() => this.resize()).observe(this.grid);
};

RocketEditor.prototype.openMenu = function (event) {
  if (this.toolUi.activeMenu) {
    return;
  }

  event.stopPropagation();
  const { left, bottom } = event.currentTarget.getBoundingClientRect();
  this.toolUi.showContextMenu(left, bottom, [
    {
      label: 'Save (Ctrl+S)',
      disabled: !this.isModified(),
      action: () => this.save()
    },
    {
      label: 'Add current camera position (Shift+C)',
      action: () => this.toolUi.addCameraPositionToRocket()
    },
    {
      label: 'Edit text (T)',
      disabled: !this.page || this.isReadOnly(),
      action: () => this.openText()
    },
    {
      label: 'Code fill',
      disabled: !this.page || this.isReadOnly(),
      action: () => this.openCodeFill()
    },
    {
      label: 'Set rows',
      disabled: !this.page || this.isReadOnly(),
      action: () => this.openSetRows()
    },
    {
      label: 'Sort tracks',
      disabled: !this.page || this.isReadOnly(),
      action: () => this.sortTracks()
    },
    {
      label: 'Close (Shift+E or Esc)',
      action: () => this.close()
    }
  ]);
  this.toolUi.activeMenu.addEventListener('mousedown', (event) =>
    event.preventDefault()
  );
};

RocketEditor.prototype.isAvailable = function () {
  return !!settings.demo.sync.rocketFile && !!new Sync().rocketReady;
};

RocketEditor.prototype.isVisible = function () {
  return this.visible;
};

RocketEditor.prototype.setVisible = function (visible) {
  this.visible = visible;
  if (visible) {
    this.focusOnShow = true;
  } else {
    this.update(false);
  }
};

RocketEditor.prototype.close = function () {
  this.confirmUnsaved('closing the editor', () => this.setVisible(false));
};

RocketEditor.prototype.confirmUnsaved = function (action, callback) {
  this.closeInput(true);
  if (!this.isModified()) {
    callback();
    return;
  }

  const focused = this.isFocused();
  const closeDialog = () => {
    this.toolUi.closeModalDialog();
    if (focused) {
      this.element.focus({ preventScroll: true });
    }
  };

  this.element.blur();
  this.toolUi.createModalDialog({
    overlayId: 'rocketEditorCloseOverlay',
    title: 'Unsaved Rocket changes',
    text: `Save changes to ${settings.demo.sync.rocketFile} before ${action}?`,
    enterButton: 'Save',
    escapeButton: 'Cancel',
    buttons: [
      {
        text: 'Save',
        callback: async () => {
          closeDialog();
          await this.save();
          if (!this.isModified()) {
            callback();
          }
        }
      },
      {
        text: "Don't save",
        callback: () => {
          closeDialog();
          callback();
        }
      },
      {
        text: 'Cancel',
        callback: closeDialog
      }
    ]
  });
};

RocketEditor.prototype.isFocused = function () {
  return this.element.contains(document.activeElement);
};

RocketEditor.prototype.isReadOnly = function () {
  return !new Timer().isPaused() || new Sync().syncDevice.isEditorConnected();
};

RocketEditor.prototype.isModified = function () {
  return (
    this.changedKeys.size > 0 ||
    this.isBookmarksChanged() ||
    this.isTrackOrderChanged() ||
    this.documentRows !== this.savedRows
  );
};

RocketEditor.prototype.isBookmarksChanged = function () {
  return this.getSortedBookmarks().join() !== this.savedBookmarks;
};

RocketEditor.prototype.isTrackOrderChanged = function () {
  return this.pages.some(({ tracks }) =>
    tracks.some(({ order }, index) => order < tracks[index - 1]?.order)
  );
};

RocketEditor.prototype.requestDraw = function () {
  this.drawnState = undefined;
};

RocketEditor.prototype.resize = function () {
  const { clientWidth, clientHeight } = this.grid;
  this.width = clientWidth - scrollbarSize;
  this.height = clientHeight - scrollbarSize;
  this.canvas.width = clientWidth * window.devicePixelRatio;
  this.canvas.height = clientHeight * window.devicePixelRatio;
  this.scrollToCursor();
  this.requestDraw();
};

RocketEditor.prototype.updateSize = function () {
  const { width, height } = settings.tool.rocket.editor;
  const size = `${width} ${height}`;
  if (this.size !== size) {
    this.size = size;
    this.element.style.width = width;
    this.element.style.height = height;
  }
};

RocketEditor.prototype.update = function (toolVisible) {
  if (this.path && this.isAvailable()) {
    this.updateDocument();
  }

  const shown = toolVisible && this.visible && this.isAvailable();
  if (!shown) {
    if (this.element.classList.contains('visible')) {
      this.closeInput(true);
      this.focusOnShow = this.visible && this.isFocused();
      this.element.blur();
      this.element.classList.remove('visible');
    }
    return;
  }

  this.updateSize();
  this.element.classList.add('visible');
  if (this.focusOnShow) {
    this.focusOnShow = false;
    this.element.focus({ preventScroll: true });
  }

  this.updateDocument();
  this.updateTracks();
  this.followTimer();

  const state = [
    new Timer().getTime(),
    new Timer().isPaused(),
    new Sync().syncDevice.isEditorConnected(),
    JSRocket.revision
  ].join();
  if (this.drawnState !== state && this.page) {
    this.drawnState = state;
    this.draw();
    this.updateStatus();
  }
};

RocketEditor.prototype.updateDocument = function () {
  const path = new FileManager().getPath(settings.demo.sync.rocketFile);
  const { syncDevice } = new Sync();
  if (this.path === path && this.syncDevice === syncDevice) {
    return;
  }

  if (this.isModified()) {
    logger.warn(`Unsaved Rocket changes discarded: ${this.path}`);
  }
  this.reset();
  this.path = path;
  this.syncDevice = syncDevice;

  new Sync()
    .loadRocketDocument()
    .then(({ rows, bookmarks }) => {
      if (this.path === path && this.syncDevice === syncDevice) {
        this.documentRows = rows;
        this.savedRows = rows;
        this.bookmarks = new Set(bookmarks);
        this.savedBookmarks = this.getSortedBookmarks().join();
        this.requestDraw();
      }
      return true;
    })
    .catch((e) => {
      logger.warn(`Could not load Rocket document: ${e.message}`);
    });
};

RocketEditor.prototype.updateTracks = function () {
  const tracks = new Sync().getRocketTracks();
  if (this.tracks === tracks && this.trackCount === tracks.length) {
    return;
  }

  if (this.tracks !== tracks) {
    this.pages = [];
    this.page = undefined;
    this.trackCount = 0;
    this.tracks = tracks;
  }

  tracks.slice(this.trackCount).forEach((track, index) => {
    const separator = track.name.indexOf(':');
    const name =
      separator === -1 ? defaultPage : track.name.substring(0, separator);
    let page = this.pages.find((page) => page.name === name);
    if (!page) {
      page = { name, tracks: [] };
      if (name === defaultPage) {
        this.pages.unshift(page);
      } else {
        this.pages.push(page);
      }
    }
    page.tracks.push({
      label: track.name.substring(separator + 1),
      track,
      order: this.trackCount + index
    });
  });
  this.trackCount = tracks.length;

  if (!this.page && this.pages.length > 0) {
    this.setPage(0);
  }
  this.updateTabs();
  this.requestDraw();
};

RocketEditor.prototype.updateTabs = function () {
  this.tabs.replaceChildren(
    ...this.pages.map((page, index) => {
      const tab = document.createElement('button');
      tab.className = 'rocket-editor-tab';
      tab.classList.toggle('active', page === this.page);
      tab.textContent = page.name;
      tab.addEventListener('click', () => this.setPage(index));
      return tab;
    })
  );
};

RocketEditor.prototype.setPage = function (index) {
  if (!this.pages[index]) {
    return;
  }

  this.page = this.pages[index];
  this.updateTabs();
  this.tabs.children[index].scrollIntoView({
    block: 'nearest',
    inline: 'nearest'
  });
  this.scrollTrack = 0;
  this.setCursor(this.cursorTrack, this.cursorRow, false, false);
};

RocketEditor.prototype.getRowCount = function () {
  const endTime = new Timer().getEndTime() || 0;
  return Math.max(
    this.documentRows,
    Math.ceil(new Sync().timeToRow(endTime / 1000)),
    (this.timerRow || 0) + 1
  );
};

RocketEditor.prototype.getTimerRow = function () {
  return Math.max(Math.floor(new Sync().getRow()), 0);
};

RocketEditor.prototype.followTimer = function () {
  const row = this.getTimerRow();
  if (this.timerRow !== row) {
    this.timerRow = row;
    if (this.cursorRow !== row) {
      this.setCursor(this.cursorTrack, row, false, false);
    }
  }
};

RocketEditor.prototype.setCursor = function (
  track,
  row,
  select = false,
  seek = true
) {
  if (!this.page) {
    return;
  }

  const previousRow = this.cursorRow;
  this.cursorTrack = clamp(track, 0, this.page.tracks.length - 1);
  this.cursorRow = clamp(row, 0, this.getRowCount() - 1);
  this.selection.stopTrack = this.cursorTrack;
  this.selection.stopRow = this.cursorRow;
  if (!select) {
    this.selection.startTrack = this.cursorTrack;
    this.selection.startRow = this.cursorRow;
  }

  const betweenRows =
    new Timer().isPaused() &&
    Math.abs(new Sync().getRow() - this.cursorRow) > rowTolerance;
  if (seek && (this.cursorRow !== previousRow || betweenRows)) {
    new Sync().setRow(this.cursorRow);
    this.timerRow = this.getTimerRow();
  }

  this.message = undefined;
  this.scrollToCursor();
  this.requestDraw();
};

RocketEditor.prototype.setSelection = function (
  startTrack,
  startRow,
  stopTrack,
  stopRow
) {
  this.selection = { startTrack, startRow, stopTrack, stopRow };
  this.requestDraw();
};

RocketEditor.prototype.getSelection = function () {
  const { startTrack, startRow, stopTrack, stopRow } = this.selection;
  return {
    left: Math.min(startTrack, stopTrack),
    right: Math.max(startTrack, stopTrack),
    top: Math.min(startRow, stopRow),
    bottom: Math.max(startRow, stopRow)
  };
};

RocketEditor.prototype.selectAll = function () {
  this.setSelection(0, 0, this.page.tracks.length - 1, this.getRowCount() - 1);
};

RocketEditor.prototype.selectTrack = function (startTrack = this.cursorTrack) {
  this.setSelection(startTrack, 0, this.cursorTrack, this.getRowCount() - 1);
};

RocketEditor.prototype.selectRow = function (startRow = this.cursorRow) {
  this.setSelection(0, startRow, this.page.tracks.length - 1, this.cursorRow);
};

RocketEditor.prototype.getVisibleTracks = function () {
  return Math.max(
    Math.floor(((this.width || 0) - this.marginWidth) / this.trackWidth),
    1
  );
};

RocketEditor.prototype.setScrollTrack = function (track) {
  const trackCount = this.page?.tracks.length || 0;
  this.scrollTrack = clamp(
    track,
    0,
    Math.max(trackCount - this.getVisibleTracks(), 0)
  );
  this.requestDraw();
};

RocketEditor.prototype.scrollToCursor = function () {
  this.setScrollTrack(
    clamp(
      this.scrollTrack,
      this.cursorTrack - this.getVisibleTracks() + 1,
      this.cursorTrack
    )
  );
};

RocketEditor.prototype.createScrollbar = function (
  start,
  end,
  visible,
  total,
  position,
  maximum
) {
  const length = Math.max(end - start, 0);
  const thumbLength = clamp(
    (length * visible) / total,
    Math.min(scrollbarMinimumLength, length),
    length
  );
  const range = length - thumbLength;
  return {
    start,
    length,
    thumbLength,
    thumbStart: start + (maximum > 0 ? (position / maximum) * range : 0),
    getPosition: (thumbStart) =>
      range > 0
        ? Math.round(clamp((thumbStart - start) / range, 0, 1) * maximum)
        : 0
  };
};

RocketEditor.prototype.getScrollbar = function (horizontal) {
  if (horizontal) {
    const trackCount = this.page.tracks.length;
    const visibleTracks = this.getVisibleTracks();
    return this.createScrollbar(
      this.marginWidth,
      this.width,
      visibleTracks,
      trackCount,
      this.scrollTrack,
      Math.max(trackCount - visibleTracks, 0)
    );
  }

  const rowCount = this.getRowCount();
  return this.createScrollbar(
    headerHeight,
    this.height,
    (this.height - headerHeight) / rowHeight,
    rowCount,
    this.cursorRow,
    rowCount - 1
  );
};

RocketEditor.prototype.scrollTo = function (horizontal, position) {
  if (horizontal) {
    this.setScrollTrack(position);
  } else if (position !== this.cursorRow) {
    this.setCursor(this.cursorTrack, position);
  }
};

RocketEditor.prototype.startScrollbarDrag = function (event, horizontal) {
  const pointer = horizontal ? event.offsetX : event.offsetY;
  const scrollbar = this.getScrollbar(horizontal);
  const { thumbStart, thumbLength } = scrollbar;
  const onThumb = pointer >= thumbStart && pointer <= thumbStart + thumbLength;
  const grabOffset = onThumb ? pointer - thumbStart : thumbLength / 2;

  this.drag = { scrollbar: true, horizontal, grabOffset };
  this.canvas.setPointerCapture(event.pointerId);
  if (!onThumb) {
    this.scrollTo(horizontal, scrollbar.getPosition(pointer - grabOffset));
  }
};

RocketEditor.prototype.getSelectedKeys = function () {
  const { left, right, top, bottom } = this.getSelection();
  return this.page.tracks
    .slice(left, right + 1)
    .flatMap(({ track }, trackOffset) => {
      const keys = track.getKeys();
      return Object.keys(keys)
        .map(Number)
        .filter((row) => row >= top && row <= bottom)
        .map((row) => ({
          track,
          row,
          key: keys[row],
          trackOffset,
          rowOffset: row - top
        }));
    });
};

RocketEditor.prototype.createChange = function (track, row, after) {
  return { track, row, before: track.getKeys()[row], after };
};

RocketEditor.prototype.edit = function (changes) {
  if (changes.length === 0) {
    return;
  }

  this.undoStack.push(changes);
  this.redoStack = [];
  this.applyChanges(changes, 'after');
};

RocketEditor.prototype.applyChanges = function (changes, state) {
  changes.forEach((change) => {
    const { track, row } = change;
    const key = change[state];
    const id = `${row}:${track.name}`;
    const changed = this.changedKeys.get(id);
    const saved = changed ? changed.saved : track.getKeys()[row];
    if (key) {
      track.add(row, key.value, key.interpolation);
    } else {
      track.remove(row);
    }
    if (isSameKey(key, saved)) {
      this.changedKeys.delete(id);
    } else {
      this.changedKeys.set(id, { track, row, saved });
    }
  });

  this.message = undefined;
  new DemoRenderer().setRenderNeedsUpdate(true);
};

RocketEditor.prototype.undo = function () {
  const changes = this.undoStack.pop();
  if (changes) {
    this.redoStack.push(changes);
    this.applyChanges(changes, 'before');
  }
};

RocketEditor.prototype.redo = function () {
  const changes = this.redoStack.pop();
  if (changes) {
    this.undoStack.push(changes);
    this.applyChanges(changes, 'after');
  }
};

RocketEditor.prototype.setValue = function (track, row, value) {
  const interpolation = isText(value)
    ? 0
    : track.getKeys()[row]?.interpolation || 0;
  this.edit([this.createChange(track, row, { value, interpolation })]);
};

RocketEditor.prototype.addKeys = function (values, interpolation) {
  this.closeInput(true);
  this.updateDocument();

  const row = this.getTimerRow();
  const tracks = Object.keys(values).map((name) =>
    new Sync().getRocketTrack(name)
  );
  this.updateTracks();
  this.followTimer();
  this.edit(
    tracks.map((track) =>
      this.createChange(track, row, {
        value: roundValue(values[track.name]),
        interpolation
      })
    )
  );

  const isAdded = ({ track }) => tracks.includes(track);
  const pageIndex = this.pages.findIndex((page) => page.tracks.some(isAdded));
  this.setPage(pageIndex);
  this.setCursor(this.page.tracks.findIndex(isAdded), row);
};

RocketEditor.prototype.clearSelection = function () {
  this.edit(
    this.getSelectedKeys().map(({ track, row }) =>
      this.createChange(track, row, undefined)
    )
  );
};

RocketEditor.prototype.bias = function (amount) {
  this.edit(
    this.getSelectedKeys()
      .filter(({ key }) => !isText(key.value))
      .map(({ track, row, key }) =>
        this.createChange(track, row, {
          ...key,
          value: roundValue(key.value + amount)
        })
      )
  );
};

RocketEditor.prototype.promptBias = function () {
  const amount = parseFloat(prompt('Bias selection', '0')?.replace(',', '.'));
  if (Number.isFinite(amount)) {
    this.bias(amount);
  }
};

RocketEditor.prototype.createFillKey = function (result, key) {
  if (result === null) {
    return undefined;
  }
  if (typeof result !== 'object') {
    throw new Error('return value must be a key object, null or undefined');
  }

  const value = result.value ?? key?.value ?? 0.0;
  if (isText(value)) {
    return { value: normalizeText(value), interpolation: 0 };
  }

  const interpolation = result.interpolation ?? key?.interpolation ?? 0;
  if (!Number.isFinite(value)) {
    throw new Error(`invalid value: ${value}`);
  }
  if (
    !Object.keys(Sync.getInterpolations()).map(Number).includes(interpolation)
  ) {
    throw new Error(`invalid interpolation: ${interpolation}`);
  }
  return { value: roundValue(value), interpolation };
};

RocketEditor.prototype.codeFill = function (code) {
  const fill = window.eval(code);
  if (typeof fill !== 'function') {
    throw new Error('Code must be a function');
  }

  const { left, right, top, bottom } = this.getSelection();
  const changes = [];
  this.page.tracks.slice(left, right + 1).forEach(({ track }, trackOffset) => {
    const keys = track.getKeys();
    for (let row = top; row <= bottom; row++) {
      const key = keys[row];
      try {
        const result = fill(
          row,
          left + trackOffset,
          track.name,
          key && { ...key }
        );
        if (result !== undefined && (result !== null || key)) {
          changes.push(
            this.createChange(track, row, this.createFillKey(result, key))
          );
        }
      } catch (e) {
        throw new Error(`${track.name}, row ${row}: ${e?.message ?? e}`);
      }
    }
  });
  this.edit(changes);
};

RocketEditor.prototype.openDialog = function (config, submit) {
  this.element.blur();
  const { overlay, elements } = this.toolUi.createModalDialog(config);
  overlay.tabIndex = -1;
  overlay.style.outline = 'none';
  overlay.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      return;
    }

    event.stopPropagation();
    if (
      event.key === 'Enter' &&
      (event.ctrlKey || event.metaKey || event.target.tagName === 'INPUT')
    ) {
      event.preventDefault();
      submit();
    }
  });
  return elements;
};

RocketEditor.prototype.closeDialog = function () {
  this.toolUi.closeModalDialog();
  this.element.focus({ preventScroll: true });
};

RocketEditor.prototype.openText = function () {
  if (!this.page || this.isReadOnly()) {
    return;
  }

  const { track } = this.page.tracks[this.cursorTrack];
  const row = this.cursorRow;
  const value = track.getKeys()[row]?.value;
  const setText = () => {
    this.setValue(track, row, normalizeText(elements.text.value));
    this.closeDialog();
  };

  const elements = this.openDialog(
    {
      overlayId: 'rocketEditorTextOverlay',
      title: 'Edit text',
      maxWidth: '700px',
      content: [
        {
          type: 'text',
          value: `${track.name}, row ${row}. Ctrl+Enter sets the text.`
        },
        {
          type: 'textarea',
          name: 'text',
          value: isText(value) ? value : '',
          rows: 6,
          style: { font, whiteSpace: 'pre' }
        }
      ],
      enterButton: 'Set',
      escapeButton: 'Cancel',
      buttons: [
        { text: 'Set', callback: setText },
        { text: 'Cancel', callback: () => this.closeDialog() }
      ]
    },
    setText
  );
  elements.text.spellcheck = false;
};

RocketEditor.prototype.openCodeFill = function () {
  if (!this.page || this.isReadOnly()) {
    return;
  }

  const closeDialog = () => {
    this.fillCode = elements.code.value;
    this.closeDialog();
  };
  const fill = () => {
    try {
      this.codeFill(elements.code.value);
      closeDialog();
    } catch (e) {
      elements.error.textContent = e?.message ?? e;
    }
  };
  const resetCode = () => {
    elements.code.value = defaultFillCode;
    elements.error.textContent = '';
    elements.code.focus();
  };

  const { left, right, top, bottom } = this.getSelection();
  const elements = this.openDialog(
    {
      overlayId: 'rocketEditorCodeFillOverlay',
      title: 'Code fill',
      maxWidth: '700px',
      content: [
        {
          type: 'text',
          value: `Rows ${top}-${bottom}, columns ${left}-${right}. Return a key object, null to remove the key or undefined to keep the cell as it is.`
        },
        {
          type: 'textarea',
          name: 'code',
          value: this.fillCode,
          rows: 12,
          style: { font, whiteSpace: 'pre', tabSize: 2 }
        },
        { type: 'text', name: 'error', style: { color: '#ff6060' } }
      ],
      enterButton: 'Fill',
      escapeButton: 'Cancel',
      buttons: [
        { text: 'Fill', callback: fill },
        { text: 'Reset code', callback: resetCode },
        { text: 'Cancel', callback: closeDialog }
      ]
    },
    fill
  );
  elements.code.spellcheck = false;
};

RocketEditor.prototype.getMusicRows = function () {
  const duration = settings.demo.music.musicFile && new Music().getDuration();
  if (!duration) {
    throw new Error('Music is not available');
  }
  return Math.ceil(new Sync().timeToRow(duration) - rowTolerance);
};

RocketEditor.prototype.setRows = function (rows) {
  if (!Number.isInteger(rows) || rows < 1) {
    throw new Error('Rows must be a positive integer');
  }

  const minimumRows = this.tracks.reduce(
    (max, track) =>
      Math.max(max, Number(Object.keys(track.getKeys()).at(-1) ?? -1) + 1),
    0
  );
  if (rows < minimumRows) {
    throw new Error(
      `Rows must be at least ${minimumRows}, last key is on row ${minimumRows - 1}`
    );
  }

  this.documentRows = rows;
  this.message = undefined;
  this.requestDraw();
};

RocketEditor.prototype.openSetRows = function () {
  if (!this.page || this.isReadOnly()) {
    return;
  }

  const tryAction = (action) => () => {
    try {
      elements.error.textContent = '';
      action();
    } catch (e) {
      elements.error.textContent = e.message;
    }
  };
  const setRows = tryAction(() => {
    this.setRows(Number(elements.rows.value));
    this.closeDialog();
  });
  const setMusicRows = tryAction(() => {
    elements.rows.value = this.getMusicRows();
    elements.rows.focus();
  });

  const elements = this.openDialog(
    {
      overlayId: 'rocketEditorSetRowsOverlay',
      title: 'Set Rows',
      content: [
        {
          type: 'input',
          inputType: 'number',
          name: 'rows',
          label: 'Number of rows',
          value: this.documentRows,
          min: 1,
          step: 1
        },
        { type: 'text', name: 'error', style: { color: '#ff6060' } }
      ],
      enterButton: 'Set',
      escapeButton: 'Cancel',
      buttons: [
        { text: 'Set', callback: setRows },
        { text: 'Rows to music length', callback: setMusicRows },
        { text: 'Cancel', callback: () => this.closeDialog() }
      ]
    },
    setRows
  );
  elements.rows.select();
};

RocketEditor.prototype.getActiveKeyRow = function (track, row) {
  return Object.keys(track.getKeys())
    .map(Number)
    .findLast((keyRow) => keyRow <= row);
};

RocketEditor.prototype.toggleInterpolation = function () {
  const { track } = this.page.tracks[this.cursorTrack];
  const row = this.getActiveKeyRow(track, this.cursorRow);
  if (row === undefined) {
    return;
  }

  const key = track.getKeys()[row];
  if (isText(key.value)) {
    return;
  }

  const interpolations = Object.keys(Sync.getInterpolations()).map(Number);
  const index = interpolations.indexOf(key.interpolation) + 1;
  const interpolation = interpolations[index % interpolations.length];
  this.edit([this.createChange(track, row, { ...key, interpolation })]);
};

RocketEditor.prototype.copy = function () {
  const { left, right, top, bottom } = this.getSelection();
  this.clipboard = {
    width: right - left + 1,
    height: bottom - top + 1,
    keys: this.getSelectedKeys()
  };
};

RocketEditor.prototype.paste = function () {
  if (!this.clipboard) {
    return;
  }

  const { width, height, keys } = this.clipboard;
  const { cursorRow, cursorTrack } = this;
  const tracks = this.page.tracks.slice(cursorTrack, cursorTrack + width);

  const changes = tracks.flatMap(({ track }, trackOffset) => {
    const pasted = new Map(
      keys
        .filter((entry) => entry.trackOffset === trackOffset)
        .map((entry) => [cursorRow + entry.rowOffset, entry.key])
    );
    const removed = Object.keys(track.getKeys())
      .map(Number)
      .filter(
        (row) =>
          row >= cursorRow && row < cursorRow + height && !pasted.has(row)
      );

    return [
      ...removed.map((row) => this.createChange(track, row, undefined)),
      ...Array.from(pasted, ([row, key]) => this.createChange(track, row, key))
    ];
  });
  this.edit(changes);
};

RocketEditor.prototype.toggleBookmark = function () {
  if (!this.bookmarks.delete(this.cursorRow)) {
    this.bookmarks.add(this.cursorRow);
  }
  this.requestDraw();
};

RocketEditor.prototype.getSortedBookmarks = function () {
  return Array.from(this.bookmarks).sort((a, b) => a - b);
};

RocketEditor.prototype.moveToBookmark = function (direction) {
  const bookmarks = this.getSortedBookmarks();
  const row =
    direction < 0
      ? bookmarks.findLast((bookmark) => bookmark < this.cursorRow)
      : bookmarks.find((bookmark) => bookmark > this.cursorRow);
  if (row !== undefined) {
    this.setCursor(this.cursorTrack, row);
  }
};

RocketEditor.prototype.moveTrack = function (direction) {
  const { tracks } = this.page;
  const from = this.cursorTrack;
  const to = from + direction;
  if (!tracks[to]) {
    return;
  }

  [tracks[from], tracks[to]] = [tracks[to], tracks[from]];
  this.setCursor(to, this.cursorRow);
};

RocketEditor.prototype.sortTracks = function () {
  if (!this.page || this.isReadOnly()) {
    return;
  }

  const { tracks } = this.page;
  const cursorTrack = tracks[this.cursorTrack];
  const sorted = tracks.toSorted((a, b) =>
    a.label.localeCompare(b.label, 'en', { numeric: true })
  );
  if (sorted.every((track, index) => track === tracks[index])) {
    return;
  }

  this.page.tracks = sorted;
  this.trackOrderChanged = true;
  this.setCursor(sorted.indexOf(cursorTrack), this.cursorRow);
};

RocketEditor.prototype.save = async function () {
  this.updateDocument();
  if (this.saving || !this.isModified()) {
    return;
  }

  const { syncDevice, changedKeys, documentRows } = this;
  const bookmarks = this.isBookmarksChanged()
    ? this.getSortedBookmarks()
    : undefined;
  const tracks = this.isTrackOrderChanged()
    ? this.pages.flatMap((page) => page.tracks)
    : undefined;
  this.saving = true;
  this.changedKeys = new Map();

  let message = 'Saved';
  try {
    const savedRows = await new Sync().saveRocketDocument({
      rows: documentRows !== this.savedRows ? documentRows : undefined,
      keys: Array.from(changedKeys.values(), ({ track, row }) => ({
        name: track.name,
        row,
        key: track.getKeys()[row]
      })),
      bookmarks,
      trackOrder: tracks?.map(({ track }) => track.name)
    });
    if (this.syncDevice === syncDevice) {
      this.savedRows = savedRows;
      this.savedBookmarks = bookmarks?.join() ?? this.savedBookmarks;
      tracks?.forEach((track, index) => {
        track.order = index;
      });
      if (this.documentRows === documentRows) {
        this.documentRows = savedRows;
      }
    }
  } catch (e) {
    message = `Save failed: ${e.message}`;
    logger.warn(`Could not save Rocket document: ${e.message}`);
    if (this.syncDevice === syncDevice) {
      this.changedKeys = new Map([...this.changedKeys, ...changedKeys]);
      this.changedKeys.forEach(({ track, row, saved }, id) => {
        if (isSameKey(track.getKeys()[row], saved)) {
          this.changedKeys.delete(id);
        }
      });
    }
  } finally {
    this.saving = false;
  }

  this.message = message;
  this.requestDraw();
};

RocketEditor.prototype.openInput = function (value) {
  if (this.isReadOnly()) {
    return;
  }

  const { track } = this.page.tracks[this.cursorTrack];
  if (value === undefined && isText(track.getKeys()[this.cursorRow]?.value)) {
    this.openText();
    return;
  }

  this.editing = { track, row: this.cursorRow };
  this.scrollToCursor();
  this.requestDraw();
  this.input.style.left = `${this.getTrackX(this.cursorTrack)}px`;
  this.input.style.top = `${this.getRowY(this.cursorRow)}px`;
  this.input.hidden = false;
  this.input.focus({ preventScroll: true });
  this.input.value = value ?? track.getKeys()[this.cursorRow]?.value ?? '';
  if (value === undefined) {
    this.input.select();
  }
};

RocketEditor.prototype.closeInput = function (commit) {
  if (this.input.hidden) {
    return;
  }

  const { track, row } = this.editing;
  const focused = document.activeElement === this.input;
  const text = this.input.value.trim();
  const value = Number(text);
  this.input.hidden = true;
  if (focused) {
    this.element.focus({ preventScroll: true });
  }

  if (
    commit &&
    text !== '' &&
    Number.isFinite(value) &&
    value !== track.getKeys()[row]?.value
  ) {
    this.setValue(track, row, roundValue(value));
  }
  this.requestDraw();
};

RocketEditor.prototype.onKeyDown = function (event) {
  if (!this.page) {
    return;
  }

  const handled =
    event.target === this.input
      ? this.handleInputKey(event)
      : this.handleKey(event);
  if (handled) {
    event.preventDefault();
  }
};

RocketEditor.prototype.handleInputKey = function (event) {
  if (event.key === 'Escape') {
    this.closeInput(false);
    return true;
  }

  if (
    [
      'Enter',
      'Tab',
      ' ',
      'ArrowUp',
      'ArrowDown',
      'PageUp',
      'PageDown'
    ].includes(event.key)
  ) {
    this.closeInput(true);
    return true;
  }

  return (
    event.key.length === 1 &&
    !event.ctrlKey &&
    !event.metaKey &&
    !/[0-9.,+-]/.test(event.key)
  );
};

RocketEditor.prototype.handleKey = function (event) {
  const { key, shiftKey } = event;
  const { cursorTrack, cursorRow } = this;

  if (event.ctrlKey || event.metaKey) {
    return this.handleCommandKey(event);
  }

  if (event.altKey) {
    if (key === 'PageUp' || key === 'PageDown') {
      this.moveToBookmark(key === 'PageUp' ? -1 : 1);
      return true;
    }
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      if (!this.isReadOnly()) {
        this.moveTrack(key === 'ArrowLeft' ? -1 : 1);
      }
      return true;
    }
    return false;
  }

  if (rowSteps[key]) {
    this.setCursor(cursorTrack, cursorRow + rowSteps[key], shiftKey);
  } else if (key === 'ArrowLeft') {
    this.setCursor(cursorTrack - 1, cursorRow, shiftKey);
  } else if (key === 'ArrowRight') {
    this.setCursor(cursorTrack + 1, cursorRow, shiftKey);
  } else if (key === 'Tab') {
    this.setCursor(cursorTrack + (shiftKey ? -1 : 1), cursorRow);
  } else if (key === ' ') {
    if (!event.repeat) {
      new Timer().pause();
    }
  } else if (key.toLowerCase() === 'k') {
    this.toggleBookmark();
  } else if (this.isReadOnly()) {
    return false;
  } else if (key === 'Enter') {
    this.openInput();
  } else if (/^[0-9.,+-]$/.test(key)) {
    this.openInput(key.replace(',', '.'));
  } else if (key === 'Delete' || key === 'Backspace') {
    this.clearSelection();
  } else if (key.toLowerCase() === 't') {
    this.openText();
  } else if (key.toLowerCase() === 'i') {
    this.toggleInterpolation();
  } else {
    return false;
  }

  return true;
};

RocketEditor.prototype.handleCommandKey = function (event) {
  const { shiftKey } = event;
  const key = event.key.toLowerCase();
  const { cursorRow } = this;
  const readOnly = this.isReadOnly();
  const edit = (action) => {
    if (!readOnly) {
      action();
    }
  };

  if (biasSteps[event.key]) {
    edit(() => this.bias(biasSteps[event.key][shiftKey ? 1 : 0]));
  } else if (event.metaKey && key === 'arrowleft') {
    this.setCursor(0, cursorRow, shiftKey);
  } else if (event.metaKey && key === 'arrowright') {
    this.setCursor(this.page.tracks.length - 1, cursorRow, shiftKey);
  } else if (key === 'arrowleft') {
    edit(() => this.moveTrack(-1));
  } else if (key === 'arrowright') {
    edit(() => this.moveTrack(1));
  } else if (key === 'home') {
    this.setCursor(0, cursorRow);
  } else if (key === 'end') {
    this.setCursor(this.page.tracks.length - 1, cursorRow);
  } else if (key === 'a') {
    this.selectAll();
  } else if (key === 't') {
    this.selectTrack();
  } else if (key === 'b') {
    edit(() => this.promptBias());
  } else if (key === 'c') {
    this.copy();
  } else if (key === 'x') {
    edit(() => {
      this.copy();
      this.clearSelection();
    });
  } else if (key === 'v') {
    edit(() => this.paste());
  } else if (key === 'y' || (key === 'z' && shiftKey)) {
    edit(() => this.redo());
  } else if (key === 'z') {
    edit(() => this.undo());
  } else if (key === 's') {
    this.save();
  } else if (key === '9') {
    this.setPage(this.pages.length - 1);
  } else if (/^[1-8]$/.test(key)) {
    this.setPage(Number(key) - 1);
  } else {
    return false;
  }

  return true;
};

RocketEditor.prototype.onPointerDown = function (event) {
  if (event.button !== 0 || !this.page) {
    return;
  }

  event.preventDefault();
  this.closeInput(true);
  this.element.focus({ preventScroll: true });

  const { offsetX, offsetY, shiftKey } = event;
  const track =
    Math.floor((offsetX - this.marginWidth) / this.trackWidth) +
    this.scrollTrack;
  const row =
    this.cursorRow +
    Math.floor((offsetY - this.getRowY(this.cursorRow)) / rowHeight);

  const startDrag = (header) => {
    this.drag = { offsetX, offsetY, track, row, header };
    this.canvas.setPointerCapture(event.pointerId);
  };

  if (offsetX >= this.width || offsetY >= this.height) {
    this.startScrollbarDrag(event, offsetX < this.width);
  } else if (offsetY < headerHeight) {
    if (offsetX >= this.marginWidth && track < this.page.tracks.length) {
      this.setCursor(track, this.cursorRow);
      this.selectTrack();
      startDrag('track');
    }
  } else if (row >= 0 && row < this.getRowCount()) {
    if (offsetX < this.marginWidth) {
      this.setCursor(this.cursorTrack, row);
      this.selectRow();
      startDrag('row');
    } else if (track < this.page.tracks.length) {
      this.setCursor(track, row, shiftKey);
      startDrag();
    }
  }
};

RocketEditor.prototype.onPointerMove = function (event) {
  if (!this.drag) {
    return;
  }

  if (this.drag.scrollbar) {
    const { horizontal, grabOffset } = this.drag;
    const pointer = horizontal ? event.offsetX : event.offsetY;
    this.scrollTo(
      horizontal,
      this.getScrollbar(horizontal).getPosition(pointer - grabOffset)
    );
    return;
  }

  const { header } = this.drag;
  const track =
    header === 'row'
      ? this.cursorTrack
      : this.drag.track +
        Math.round((event.offsetX - this.drag.offsetX) / this.trackWidth);
  const row =
    header === 'track'
      ? this.cursorRow
      : this.drag.row +
        Math.round((event.offsetY - this.drag.offsetY) / rowHeight);
  if (track !== this.cursorTrack || row !== this.cursorRow) {
    this.setCursor(track, row, !header);
    if (header === 'track') {
      this.selectTrack(this.drag.track);
    } else if (header === 'row') {
      this.selectRow(this.drag.row);
    }
  }
};

RocketEditor.prototype.onWheel = function (event) {
  event.preventDefault();
  if (!this.page) {
    return;
  }

  this.closeInput(true);
  const scale = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? rowHeight : 1;
  const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
  const size = horizontal ? this.trackWidth : rowHeight;
  this.wheelDelta =
    (this.wheelHorizontal === horizontal ? this.wheelDelta : 0) +
    (horizontal ? event.deltaX : event.deltaY) * scale;
  this.wheelHorizontal = horizontal;

  const steps = Math.trunc(this.wheelDelta / size);
  if (steps === 0) {
    return;
  }

  this.wheelDelta -= steps * size;
  if (horizontal) {
    this.setScrollTrack(this.scrollTrack + steps);
  } else {
    this.setCursor(this.cursorTrack, this.cursorRow + steps);
  }
};

RocketEditor.prototype.getTrackX = function (track) {
  return this.marginWidth + (track - this.scrollTrack) * this.trackWidth;
};

RocketEditor.prototype.getRowY = function (row) {
  const cursorY =
    headerHeight + Math.floor((this.height - headerHeight - rowHeight) / 2);
  return cursorY + (row - this.cursorRow) * rowHeight;
};

RocketEditor.prototype.drawText = function (text, x, y, width, color) {
  const { context } = this;
  context.save();
  context.beginPath();
  context.rect(x, y, width, rowHeight);
  context.clip();
  context.fillStyle = color;
  context.fillText(text, x + 4, y + rowHeight / 2 + 1);
  context.restore();
};

RocketEditor.prototype.draw = function () {
  const { context, width, height } = this;
  const { tracks } = this.page;
  context.setTransform(
    window.devicePixelRatio,
    0,
    0,
    window.devicePixelRatio,
    0,
    0
  );
  context.clearRect(0, 0, width + scrollbarSize, height + scrollbarSize);
  context.font = font;
  context.textBaseline = 'middle';

  const cursorY = this.getRowY(this.cursorRow);
  const firstRow = Math.max(
    this.cursorRow - Math.ceil((cursorY - headerHeight) / rowHeight),
    0
  );
  const lastRow = Math.min(
    this.cursorRow + Math.ceil((height - cursorY) / rowHeight),
    this.getRowCount() - 1
  );
  const lastTrack = Math.min(
    this.scrollTrack +
      Math.ceil((width - this.marginWidth) / this.trackWidth) -
      1,
    tracks.length - 1
  );

  context.save();
  context.beginPath();
  context.rect(0, headerHeight, width, height - headerHeight);
  context.clip();
  this.drawRowNumbers(firstRow, lastRow);
  for (let track = this.scrollTrack; track <= lastTrack; track++) {
    this.drawTrack(track, firstRow, lastRow);
  }
  context.restore();

  context.save();
  context.beginPath();
  context.rect(0, 0, width, headerHeight);
  context.clip();
  context.fillStyle = colors.header;
  context.fillRect(0, 0, this.marginWidth - 1, headerHeight - 1);
  for (let track = this.scrollTrack; track <= lastTrack; track++) {
    this.drawHeader(track);
  }
  context.restore();

  this.drawScrollbars();
};

RocketEditor.prototype.drawScrollbars = function () {
  const { context, width, height } = this;
  context.fillStyle = colors.scrollbar;
  context.fillRect(width, 0, scrollbarSize, height + scrollbarSize);
  context.fillRect(0, height, width, scrollbarSize);

  const vertical = this.getScrollbar(false);
  const horizontal = this.getScrollbar(true);
  const thumbSize = scrollbarSize - 4;
  context.fillStyle = colors.scrollbarThumb;
  if (vertical.thumbLength < vertical.length) {
    context.fillRect(
      width + 2,
      vertical.thumbStart,
      thumbSize,
      vertical.thumbLength
    );
  }
  if (horizontal.thumbLength < horizontal.length) {
    context.fillRect(
      horizontal.thumbStart,
      height + 2,
      horizontal.thumbLength,
      thumbSize
    );
  }
};

RocketEditor.prototype.drawRowNumbers = function (firstRow, lastRow) {
  const { context, marginWidth } = this;
  const { rowsPerBeat } = settings.demo.sync;
  for (let row = firstRow; row <= lastRow; row++) {
    const y = this.getRowY(row);
    let background = colors.header;
    let color = colors.textEmpty;
    if (row === this.cursorRow) {
      background = colors.edit;
      color = colors.textOnBright;
    } else if (this.bookmarks.has(row)) {
      background = colors.bookmark;
      color = colors.textOnBright;
    } else if (row % rowsPerBeat === 0) {
      color = colors.text;
    } else if (rowsPerBeat % 2 === 0 && row % (rowsPerBeat / 2) === 0) {
      color = colors.textInactive;
    }

    context.fillStyle = background;
    context.fillRect(0, y, marginWidth - 1, rowHeight);
    const number = row.toString().padStart(5, '0');
    this.drawText(number, 0, y, marginWidth, color);
  }
};

RocketEditor.prototype.drawHeader = function (index) {
  const { context, trackWidth } = this;
  const { label, track } = this.page.tracks[index];
  const x = this.getTrackX(index);
  const active = index === this.cursorTrack;
  const value = track.getValue(new Sync().getRow());

  context.fillStyle = active ? colors.edit : colors.header;
  context.fillRect(x, 0, trackWidth - 1, headerHeight - 1);
  this.drawText(
    label,
    x,
    1,
    trackWidth - 1,
    active ? colors.textOnBright : colors.textInactive
  );
  this.drawText(
    value === undefined ? '---' : formatValue(value),
    x,
    rowHeight + 1,
    trackWidth - 1,
    active ? colors.textOnBright : colors.text
  );
};

RocketEditor.prototype.drawTrack = function (index, firstRow, lastRow) {
  const { context, trackWidth } = this;
  const { rowsPerBeat } = settings.demo.sync;
  const { track } = this.page.tracks[index];
  const { left, right, top, bottom } = this.getSelection();
  const x = this.getTrackX(index);
  const keys = track.getKeys();
  let activeKey = keys[this.getActiveKeyRow(track, firstRow)];

  for (let row = firstRow; row <= lastRow; row++) {
    const y = this.getRowY(row);
    const key = keys[row];
    const highlight = row % rowsPerBeat === 0;
    const selected =
      index >= left && index <= right && row >= top && row <= bottom;
    activeKey = key || activeKey;

    if (selected) {
      context.fillStyle = highlight
        ? colors.selectedHighlight
        : colors.selected;
    } else {
      context.fillStyle = highlight ? colors.cellHighlight : colors.cell;
    }
    context.fillRect(x, y, trackWidth, rowHeight);
    if (highlight) {
      context.fillStyle = colors.separator;
      context.fillRect(x, y, trackWidth, 1);
    }

    this.drawText(
      key ? formatValue(key.value) : '  ---',
      x,
      y,
      trackWidth - 4,
      key ? colors.text : colors.textEmpty
    );

    if (activeKey && activeKey.interpolation !== 0) {
      context.fillStyle =
        colors.interpolations[activeKey.interpolation] ||
        colors.customInterpolation;
      context.fillRect(x + trackWidth - 3, y, 2, rowHeight);
    }

    if (row === this.cursorRow && index === this.cursorTrack) {
      context.strokeStyle = colors.cursor;
      context.lineWidth = this.isFocused() ? 2 : 1;
      context.strokeRect(x + 1, y + 1, trackWidth - 3, rowHeight - 2);
    }
  }

  context.fillStyle = colors.grid;
  context.fillRect(x + trackWidth - 1, headerHeight, 1, this.height);
};

RocketEditor.prototype.updateStatus = function () {
  const { track } = this.page.tracks[this.cursorTrack];
  const keyRow = this.getActiveKeyRow(track, this.cursorRow);
  const interpolation = track.getKeys()[keyRow]?.interpolation;
  const value = track.getValue(this.cursorRow);

  let state = this.isModified() ? 'Modified' : '';
  if (new Sync().syncDevice.isEditorConnected()) {
    state = 'External Rocket client connected, read-only';
  } else if (!new Timer().isPaused()) {
    state = 'Playing, pause to edit (Space)';
  }

  this.status.textContent = [
    `Row ${this.cursorRow}, Col ${this.cursorTrack}`,
    value === undefined ? '---' : formatValue(value),
    Sync.getInterpolations()[interpolation]?.name || '---',
    this.message || state
  ]
    .filter(Boolean)
    .join(' | ');
  this.element.classList.toggle('focused', this.isFocused());
};

export { RocketEditor };
