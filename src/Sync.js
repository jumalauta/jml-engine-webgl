import { JSRocket } from './rocket/jsRocket';
import { logger } from './Bindings';
import { Timer } from './Timer';
import { FileManager } from './FileManager';
import { Spectogram } from './Spectogram';
import { MidiManager } from './MidiManager';
import { Settings } from './Settings';
const settings = new Settings();

const rowTimeOffset = 0.000001;
let trackCache = {};

const Sync = function () {
  return this.getInstance();
};

Sync.prototype.getInstance = function () {
  if (!Sync.prototype._singletonInstance) {
    this.midiManager = new MidiManager();
    Sync.prototype._singletonInstance = this;
  }

  return Sync.prototype._singletonInstance;
};

Sync.prototype.initRocket = async function () {
  if (settings.demo.sync.rocketFile === undefined) {
    logger.trace('Rocket file not defined, GNU Rocket not enabled');
    return;
  }

  const rocketPath = new FileManager().getPath(settings.demo.sync.rocketFile);
  if (this.rocketPath !== rocketPath && !this.syncDevice?.isEditorConnected()) {
    this.rocketReady = false;
    trackCache = {};
  }
  this.rocketPath = rocketPath;

  if (settings.engine.tool) {
    try {
      await this.initDevice(true);
    } catch (e) {
      logger.debug(`Error initializing GNU Rocket WebSocket connection: ${e}`);
    }
  }

  try {
    if (!this.rocketReady) {
      await this.initDevice(false);
    }
  } catch (e) {
    logger.error('Error initializing GNU Rocket from XML file');
    throw e;
  }
};

Sync.prototype.initMidi = async function () {
  if (settings.demo.sync.midi.sync === undefined) {
    logger.trace('Midi sync not defined, MIDI not enabled');
    return;
  }

  await this.midiManager.init();

  this.midiReady = true;
};

Sync.prototype.getBpmSegments = function () {
  const bpm = settings.demo.sync.beatsPerMinute;
  if (Array.isArray(bpm)) {
    return bpm;
  }
  return [[0, bpm]];
};

Sync.prototype.timeToRow = function (time) {
  const segments = this.getBpmSegments();
  const rowsPerBeat = settings.demo.sync.rowsPerBeat;
  let row = 0;
  for (let i = 0; i < segments.length; i++) {
    const segEnd = i + 1 < segments.length ? segments[i + 1][0] : Infinity;
    if (time <= segments[i][0]) break;
    const deltaTime = Math.min(time, segEnd) - segments[i][0];
    row += deltaTime * (segments[i][1] / 60) * rowsPerBeat;
  }
  return row;
};

Sync.prototype.rowToTime = function (row) {
  const segments = this.getBpmSegments();
  const rowsPerBeat = settings.demo.sync.rowsPerBeat;
  let remainingRows = row;
  for (let i = 0; i < segments.length; i++) {
    const rate = (segments[i][1] / 60) * rowsPerBeat;
    const segEnd = i + 1 < segments.length ? segments[i + 1][0] : Infinity;
    const segRows =
      segEnd === Infinity ? Infinity : (segEnd - segments[i][0]) * rate;
    if (remainingRows <= segRows) {
      return segments[i][0] + remainingRows / rate;
    }
    remainingRows -= segRows;
  }
  return 0;
};

Sync.prototype.init = async function () {
  this.rowRate =
    (this.getBpmSegments()[0][1] / 60) * settings.demo.sync.rowsPerBeat;

  await this.initMidi();

  await this.initRocket();
};

Sync.prototype.initDevice = function (webSocket) {
  if (this.rocketReady && webSocket) {
    logger.trace('GNU Rocket already loaded, not reinitializing');
    return;
  }

  this.syncDevice = new JSRocket.SyncDevice();
  this.previousIntRow = undefined;
  this.timer = new Timer();
  this.rocketReady = false;

  const instance = this;
  return new Promise((resolve, reject) => {
    instance.syncDevice.on('ready', () => {
      logger.debug('GNU Rocket loaded');
      instance.rocketReady = true;
      resolve();
    });
    instance.syncDevice.on('update', function (row) {
      if (!instance.timer.isPaused()) {
        instance.timer.pause(false);
      }
      const time = instance.rowToTime(row) * 1000;
      instance.timer.setTime(time);
    });
    instance.syncDevice.on('play', function () {
      instance.timer.pause(false);
    });
    instance.syncDevice.on('pause', function () {
      instance.timer.pause(true);
    });
    instance.syncDevice.on('error', function () {
      logger.debug('Error loading GNU Rocket');
      reject(new Error('Error loading GNU Rocket'));
    });

    if (webSocket) {
      // syncDevice.setConfig({'socketURL':'ws://192.168.0.100:1339'});
      logger.debug('Loading GNU Rocket via WebSocket');
      instance.syncDevice.init();
    } else {
      const fileManager = new FileManager();
      const filePath = settings.demo.sync.rocketFile;
      const path = fileManager.getPath(filePath);
      fileManager.monitorFile(filePath);

      logger.debug('Loading GNU Rocket from XML: ' + path);
      instance.syncDevice.setConfig({
        rocketXML: path
      });
      instance.syncDevice.init('demo');
    }
  });
};

Sync.prototype.getRow = function (time) {
  const currentTime = time !== undefined ? time : this.timer.getTimeInSeconds();
  return this.timeToRow(currentTime);
};

Sync.prototype.setRocketXmlKey = function (
  xml,
  name,
  row,
  value,
  interpolation
) {
  const tracks = xml.querySelector('tracks');
  let track = Array.from(tracks.children).find(
    (element) => element.getAttribute('name') === name
  );
  if (!track) {
    track = xml.createElement('track');
    track.setAttribute('name', name);
    if (tracks.lastElementChild) {
      tracks.lastElementChild.after('\n\t\t', track);
    } else {
      tracks.replaceChildren('\n\t\t', track, '\n\t');
    }
  }

  const setValue = (key) => {
    const isText = typeof value === 'string';
    key.setAttribute('value', isText ? 0 : value);
    key.setAttribute('interpolation', interpolation);
    if (isText) {
      key.setAttribute('text', value);
    } else {
      key.removeAttribute('text');
    }
  };

  const previousKey = Array.from(track.children)
    .filter((element) => Number(element.getAttribute('row')) <= row)
    .pop();

  if (Number(previousKey?.getAttribute('row')) === row) {
    setValue(previousKey);
  } else {
    const key = xml.createElement('key');
    key.setAttribute('row', row);
    setValue(key);

    if (previousKey) {
      previousKey.after('\n\t\t\t', key);
    } else {
      if (!track.hasChildNodes()) {
        track.append('\n\t\t');
      }
      track.prepend('\n\t\t\t', key);
    }
  }
};

Sync.prototype.removeRocketXmlKey = function (xml, name, row) {
  const track = Array.from(xml.querySelector('tracks').children).find(
    (element) => element.getAttribute('name') === name
  );
  const key = Array.from(track?.children || []).find(
    (element) => Number(element.getAttribute('row')) === row
  );
  if (!key) {
    return;
  }

  if (track.children.length === 1) {
    track.replaceChildren();
    return;
  }

  if (key.previousSibling?.nodeType === Node.TEXT_NODE) {
    key.previousSibling.remove();
  }
  key.remove();
};

Sync.prototype.setRocketXmlBookmarks = function (xml, rows) {
  let bookmarks = xml.querySelector('bookmarks');
  if (!bookmarks) {
    bookmarks = xml.createElement('bookmarks');
    xml.querySelector('tracks').after('\n\t', bookmarks);
  }

  bookmarks.replaceChildren();
  rows.forEach((row) => {
    const bookmark = xml.createElement('bookmark');
    bookmark.setAttribute('row', row);
    bookmarks.append('\n\t\t', bookmark);
  });
  if (rows.length > 0) {
    bookmarks.append('\n\t');
  }
};

Sync.prototype.setRocketXmlTrackOrder = function (xml, names) {
  const getOrder = (track) => {
    const index = names.indexOf(track.getAttribute('name'));
    return index === -1 ? names.length : index;
  };
  const tracks = Array.from(xml.querySelector('tracks').children);
  const placeholders = tracks.map((track) => {
    const placeholder = xml.createTextNode('');
    track.replaceWith(placeholder);
    return placeholder;
  });

  tracks
    .sort((a, b) => getOrder(a) - getOrder(b))
    .forEach((track, index) => placeholders[index].replaceWith(track));
};

Sync.prototype.readRocketXml = async function () {
  const filePath = settings.demo.sync.rocketFile;
  if (!this.rocketReady || filePath === undefined) {
    throw new Error('GNU Rocket is not enabled');
  }

  const response = await fetch(new FileManager().getPath(filePath), {
    cache: 'no-store'
  });
  if (!response.ok) {
    throw new Error(`Could not read ${filePath}: HTTP ${response.status}`);
  }

  const source = await response.text();
  const xml = new DOMParser().parseFromString(source, 'text/xml');
  if (xml.querySelector('parsererror') || !xml.querySelector('tracks')) {
    throw new Error(`Invalid Rocket XML: ${filePath}`);
  }

  return { filePath, source, xml };
};

Sync.prototype.writeRocketXml = async function ({ filePath, source, xml }) {
  let content =
    new XMLSerializer().serializeToString(xml) + source.match(/\s*$/)[0];
  if (source.includes('\r\n')) {
    content = content.replace(/\r?\n/g, '\r\n');
  }
  await new FileManager().writeFile(filePath, content);

  if (this.syncDevice.isEditorConnected()) {
    logger.warn(
      `GNU Rocket editor is connected. Reopen ${filePath} in the editor to avoid overwriting the saved data`
    );
  }
};

Sync.prototype.getRocketTrack = function (name) {
  return this.syncDevice.getTrack(name);
};

Sync.prototype.getRocketTracks = function () {
  return this.syncDevice.getTracks();
};

Sync.prototype.setRow = function (row) {
  this.timer.setTime(this.rowToTime(row) * 1000 + rowTimeOffset);
};

Sync.prototype.loadRocketDocument = async function () {
  const { xml } = await this.readRocketXml();

  return {
    rows: Number(xml.documentElement.getAttribute('rows')) || 0,
    bookmarks: Array.from(xml.querySelectorAll('bookmark'), (bookmark) =>
      Number(bookmark.getAttribute('row'))
    )
  };
};

Sync.prototype.saveRocketDocument = async function ({
  rows,
  keys,
  bookmarks,
  trackOrder
}) {
  const rocketXml = await this.readRocketXml();
  const { xml } = rocketXml;

  keys.forEach(({ name, row, key }) => {
    if (key) {
      this.setRocketXmlKey(xml, name, row, key.value, key.interpolation);
    } else {
      this.removeRocketXmlKey(xml, name, row);
    }
  });

  const savedRows = keys.reduce(
    (max, { row, key }) => (key ? Math.max(max, row + 1) : max),
    rows ?? (Number(xml.documentElement.getAttribute('rows')) || 0)
  );
  if (savedRows > 0) {
    xml.documentElement.setAttribute('rows', savedRows);
  }

  if (bookmarks) {
    this.setRocketXmlBookmarks(xml, bookmarks);
  }
  if (trackOrder) {
    this.setRocketXmlTrackOrder(xml, trackOrder);
  }

  await this.writeRocketXml(rocketXml);
  logger.info(`Saved ${keys.length} key changes to ${rocketXml.filePath}`);

  return savedRows;
};

Sync.prototype.update = function () {
  if (this.rocketReady) {
    const row = this.getRow();
    this.syncDevice.update(row);
  }

  if (this.midiReady) {
    this.midiManager.update();
  }
};

Sync.syncDefinitions = {};

Sync.getFftRaw = function () {
  return new Spectogram().readBuffer;
};

Sync.getFft = function (start, end) {
  const buffer = new Spectogram().readBuffer;
  if (buffer === undefined) {
    return 0.0;
  }

  end = end || 1.0;
  start = Math.min(start || 0.0, end);

  let avg = 0;
  const startI = Math.floor(start * buffer.length);
  const endI = Math.floor(end * buffer.length);
  for (let i = startI; i < endI; i++) {
    avg += buffer[i];
  }
  avg /= endI - startI;
  avg /= 255.0;

  return avg;
};

Sync.setMidiSync = function (variable, callback, options) {
  const sync = new Sync();

  if (sync.midiManager) {
    sync.midiManager.setSync(variable, callback, options);
  } else {
    logger.warn(`MIDI not enabled, not setting MIDI sync for ${variable}`);
  }
};

Sync.getInterpolations = function () {
  return JSRocket.interpolations;
};

Sync.setInterpolation = function (interpolation, interpolate, name) {
  JSRocket.interpolations[interpolation] = {
    name: name || JSRocket.interpolations[interpolation]?.name || 'Custom',
    interpolate
  };
};

Sync.resetInterpolations = function () {
  JSRocket.resetInterpolations();
};

Sync.get = function (name, defaultValue = 0.0) {
  const sync = new Sync();

  if (sync.rocketReady) {
    let track = trackCache[name];
    if (track === undefined) {
      track = sync.syncDevice.getTrack(name);
      trackCache[name] = track;
    }

    if (track) {
      const row = sync.getRow();
      const value = track.getValue(row);
      if (value !== undefined) {
        return value;
      } else {
        return defaultValue;
      }
    }
  }

  if (sync.midiReady) {
    const value = sync.midiManager.callSync(name);
    if (value !== undefined) {
      return value;
    } else {
      return defaultValue;
    }
  }

  return defaultValue;
};

Sync.getSyncValue = Sync.get;

export { Sync };
