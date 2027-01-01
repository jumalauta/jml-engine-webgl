import { Midi } from '@tonejs/midi';
import * as THREE from 'three';
import { TTFLoader } from 'three/addons/loaders/TTFLoader';
import { OBJLoader } from 'three/addons/loaders/OBJLoader';
import { MTLLoader } from 'three/addons/loaders/MTLLoader';
import { logger } from './Bindings';
import { Image } from './Image';
import { Text } from './Text';
import { Model } from './Model';
import { ToolClient } from './ToolClient';
import { Settings } from './Settings';
import { Utils } from './Utils';

import embeddedDefaultFsUrl from './_embedded/default.fs?url';
import embeddedDefaultVsUrl from './_embedded/default.vs?url';
import embeddedDefault2dFsUrl from './_embedded/default2d.fs?url';
import embeddedDefault2dVsUrl from './_embedded/default2d.vs?url';
import embeddedBillboardVsUrl from './_embedded/billboard.vs?url';
import embeddedDefaultFixedViewVsUrl from './_embedded/defaultFixedView.vs?url';
import embeddedDefaultPlainFsUrl from './_embedded/defaultPlain.fs?url';
import embeddedDefaultTransparentPngUrl from './_embedded/defaultTransparent.png?url';
import embeddedDefaultWhitePngUrl from './_embedded/defaultWhite.png?url';
import embeddedTestUvMapPngUrl from './_embedded/testUvMap.png?url';
import { Shader } from './Shader';
import { SharedTextureLoader } from './SharedTextureLoader';

THREE.Cache.enabled = true;

const settings = new Settings();

const FileManager = function () {
  return this.getInstance();
};

FileManager.prototype.getInstance = function () {
  if (!FileManager.prototype._singletonInstance) {
    this.clearCache();
    this.init();
    FileManager.prototype._singletonInstance = this;
  }

  return FileManager.prototype._singletonInstance;
};

FileManager.prototype.clearCache = function () {
  this.files = {};
  this.fileReferences = {};
  this.fileExists = {};
  this.promises = [];
  Text.clearCache();
};

FileManager.prototype.addFileToWait = function (promise) {
  if (!(promise instanceof Promise)) {
    throw new Error('Invalid promise provided to FileManager');
  }
  this.promises.push(promise);
};

FileManager.prototype.waitForFilesToLoad = async function () {
  const promises = this.promises;
  this.promises = [];
  if (promises.length === 0) {
    return true;
  }

  return Promise.all(promises)
    .then(() => {
      logger.trace('All files loaded: ' + promises.length);
      return this.waitForFilesToLoad();
    })
    .catch((e) => {
      logger.warn('Encountered issues when loading files: ' + e);
      return false;
    });
};

FileManager.prototype.init = function () {
  this.fileReferences = {};
  if (!this.needsUpdateFiles) {
    this.needsUpdateFiles = [];
  }

  this.staticUrls = {
    '_embedded/default.fs': embeddedDefaultFsUrl,
    '_embedded/default.vs': embeddedDefaultVsUrl,
    '_embedded/default2d.fs': embeddedDefault2dFsUrl,
    '_embedded/default2d.vs': embeddedDefault2dVsUrl,
    '_embedded/billboard.vs': embeddedBillboardVsUrl,
    '_embedded/defaultFixedView.vs': embeddedDefaultFixedViewVsUrl,
    '_embedded/defaultPlain.fs': embeddedDefaultPlainFsUrl,
    '_embedded/defaultTransparent.png': embeddedDefaultTransparentPngUrl,
    '_embedded/defaultWhite.png': embeddedDefaultWhitePngUrl,
    '_embedded/testUvMap.png': embeddedTestUvMapPngUrl
  };
};

FileManager.prototype.stopWatchFileChanges = async function () {
  if (!settings.engine.tool) return;
  try {
    const toolClient = new ToolClient();
    await toolClient.request('fs.stopWatch');
  } catch (e) {
    logger.info('Failed to stop file watching: ' + e);
  }
};

FileManager.prototype.loadJavaScriptFile = async function (filePath) {
  return new Promise(async (resolve, reject) => {
    const path = this.getPath(filePath);
    const cacheBuster = Date.now();

    try {
      const response = await fetch(`${path}?t=${cacheBuster}`);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const sourceCode = await response.text();

      const transformedCode = this._transformJavaScriptCode(sourceCode);

      const preprocessedCode =
        await this._preprocessJavaScriptCode(transformedCode);

      const script = document.createElement('script');
      script.type = 'text/javascript';
      const sourceUrl = `${path}?t=${cacheBuster}`;
      const blobUrl = URL.createObjectURL(
        new Blob([`${preprocessedCode}\n//# sourceURL=${sourceUrl}`], {
          type: 'text/javascript'
        })
      );
      Utils.scriptUrls[blobUrl] = sourceUrl;
      script.src = blobUrl;

      script.onload = () => {
        URL.revokeObjectURL(blobUrl);
        logger.debug(`Loaded JavaScript file: ${path}`);
        resolve(preprocessedCode);
      };

      script.onerror = () => {
        logger.warn(`Failed to load script: ${path}`);
        reject(`Failed to load script: ${path}`);
      };

      const existingScript = document.querySelector(
        `script[data-file-path="${path}"]`
      );
      if (existingScript) {
        existingScript.remove();
      }

      script.setAttribute('data-file-path', path);
      document.head.appendChild(script);
    } catch (error) {
      logger.warn(`Failed to load JavaScript file: ${path} - ${error.message}`);
      reject(error);
    }
  });
};

// trying to avoid "Identifier has already been declared" type of errors
// other way would be to wrap and call the source code using eval()
// but that would make stack traces more difficult to read - we want to maintain readability
FileManager.prototype._transformJavaScriptCode = function (sourceCode) {
  const lines = sourceCode.split('\n');
  const transformedLines = [];

  // remove first line if it contains HTML tag (starts with "<")
  // this is some persistent issue with MacOS users
  let startIndex = 0;
  if (lines.length > 0 && lines[0].trim().startsWith('<')) {
    startIndex = 1;
  }

  let inTemplateString = false;
  let inSingleQuoteString = false;
  let inDoubleQuoteString = false;
  let inBlockComment = false;
  let braceDepth = 0;

  for (let i = startIndex; i < lines.length; i++) {
    let line = lines[i];
    let transformedLine = line;

    const stringState = this._updateStringAndBraceState(line, {
      inTemplateString,
      inSingleQuoteString,
      inDoubleQuoteString,
      inBlockComment,
      braceDepth
    });

    // only transform if we're not inside any string, comment, or brace block
    if (
      !stringState.inAnyString &&
      !stringState.inBlockComment &&
      stringState.braceDepth === 0 &&
      this._isJavaScriptDeclarationLine(line)
    ) {
      transformedLine = transformedLine
        .replace(/^(\s*)const\s+/, '$1var ')
        .replace(/^(\s*)let\s+/, '$1var ');

      transformedLine = transformedLine.replace(
        /^(\s*)class\s+(\w+)/,
        '$1var $2 = class $2'
      );

      transformedLine = transformedLine.replace(
        /^(\s*)function\s+(\w+)/,
        '$1var $2 = function $2'
      );
    }

    inTemplateString = stringState.inTemplateString;
    inSingleQuoteString = stringState.inSingleQuoteString;
    inDoubleQuoteString = stringState.inDoubleQuoteString;
    inBlockComment = stringState.inBlockComment;
    braceDepth = stringState.braceDepth;

    transformedLines.push(transformedLine);
  }

  return transformedLines.join('\n');
};

FileManager.prototype._preprocessJavaScriptCode = function (sourceCode) {
  // This mimics Sweet.js macro preprocessing, ref. https://www.sweetjs.org/
  const macroPattern =
    /(^|\n)\s*syntax\s+(\w+)\s*=\s*function\s*\([^)]*\)\s*\{\s*return\s+#`([^`]+)`;\s*\};?/gm;

  const macroMap = {};

  let codeWithoutDefinitions = sourceCode.replace(
    macroPattern,
    (_match, linePrefix, macroName, expansion) => {
      macroMap[macroName] = expansion.trim();
      return linePrefix;
    }
  );

  Object.entries(macroMap).forEach(([macroName, expansion]) => {
    const keywordPattern = new RegExp(`\\b${macroName}\\b`, 'g');
    codeWithoutDefinitions = codeWithoutDefinitions.replace(
      keywordPattern,
      expansion
    );
  });

  return codeWithoutDefinitions;
};

FileManager.prototype._updateStringAndBraceState = function (
  line,
  currentState
) {
  let {
    inTemplateString,
    inSingleQuoteString,
    inDoubleQuoteString,
    inBlockComment,
    braceDepth
  } = currentState;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    const nextChar = i < line.length - 1 ? line[i + 1] : '';
    const prevChar = i > 0 ? line[i - 1] : '';

    if (prevChar === '\\' && !inBlockComment) {
      continue;
    }

    if (inBlockComment) {
      if (char === '*' && nextChar === '/') {
        inBlockComment = false;
        i++;
      }
    } else if (inTemplateString) {
      if (char === '`') {
        inTemplateString = false;
      }
    } else if (inSingleQuoteString) {
      if (char === "'") {
        inSingleQuoteString = false;
      }
    } else if (inDoubleQuoteString) {
      if (char === '"') {
        inDoubleQuoteString = false;
      }
    } else {
      if (char === '/' && nextChar === '/') {
        break; // rest of the line is a comment
      } else if (char === '/' && nextChar === '*') {
        inBlockComment = true;
        i++;
      } else if (char === '`') {
        inTemplateString = true;
      } else if (char === "'") {
        inSingleQuoteString = true;
      } else if (char === '"') {
        inDoubleQuoteString = true;
      } else if (char === '{') {
        braceDepth++;
      } else if (char === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
      }
    }
  }

  return {
    inTemplateString,
    inSingleQuoteString,
    inDoubleQuoteString,
    inBlockComment,
    braceDepth,
    inAnyString: inTemplateString || inSingleQuoteString || inDoubleQuoteString
  };
};

FileManager.prototype._isJavaScriptDeclarationLine = function (line) {
  const trimmed = line.trim();

  if (
    !trimmed ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('/*') ||
    trimmed.startsWith('*')
  ) {
    return false;
  }

  const declarationPatterns = [
    /^(\s*)const\s+\w+/,
    /^(\s*)let\s+\w+/,
    /^(\s*)class\s+\w+/,
    /^(\s*)function\s+\w+/
  ];

  return declarationPatterns.some((pattern) => pattern.test(line));
};

FileManager.prototype.loadUpdatedFiles = async function () {
  this.fileExists = {};

  for (const filePath of this.needsUpdateFiles) {
    if (this.getFileFromCache(filePath)) {
      logger.trace('File updated: ' + filePath);
      if (filePath.toUpperCase().endsWith('.JS')) {
        try {
          await this.loadJavaScriptFile(filePath);
        } catch (e) {
          logger.warn('Error loading JavaScript file: ' + filePath + ' ' + e);
        }
      }
    }
  }

  this.markAsUpdated();
};

FileManager.prototype.setReference = function (filePath, reference) {
  if (!(reference instanceof Shader)) {
    throw new Error('Internal error: invalid reference provided: ' + filePath);
  }

  const path = filePath;
  this.monitorFile(path);

  if (this.fileReferences[path]) {
    let newReference = true;
    this.fileReferences[path].forEach((ref) => {
      if (ref === reference) {
        newReference = false;
      }
    });

    if (newReference) {
      this.fileReferences[path].push(reference);
    }
  } else {
    this.fileReferences[path] = [reference];
  }
};

FileManager.prototype.updateReferences = function (filePath) {
  let updated = false;

  const path = filePath;

  if (this.fileReferences[path]) {
    this.fileReferences[path].forEach((ref) => {
      if (ref instanceof Shader) {
        if (ref.hotreload(path)) {
          updated = true;
        }
      } else {
        logger.debug(
          `Unrecognized reference type for: ${path} - ${ref.constructor?.name}`
        );
      }
    });
  }

  return updated;
};

FileManager.prototype.setFileChanged = function (
  filePath,
  content,
  diffContent
) {
  if (!content) {
    logger.trace(`File changed but no content provided: ${filePath}`);
    return;
  }

  if (this.writtenFiles?.[filePath] === content) {
    logger.trace(`File written by the engine, not reloading: ${filePath}`);
    return;
  }

  logger.info(`File changed: ${filePath}`);

  if (diffContent) {
    logger.info(`File change diff: ${filePath}\n${diffContent}`);
  }

  const data = atob(content);

  const loaderPath = this.getUrl(filePath);
  THREE.Cache.remove('file:' + loaderPath);
  THREE.Cache.remove('image:' + loaderPath);

  if (/\.(obj|mtl|gltf|glb)$/i.test(filePath)) {
    Model.clearCache();
  }

  this.setFileFromCache(filePath, data);
  this.setFileNeedsUpdate(filePath);

  if (!this.updateReferences(filePath)) {
    this.needsDeepUpdate = true;
  }
};

FileManager.prototype.setFileNeedsUpdate = function (filePath) {
  this.needsUpdateFiles.push(filePath);
};

FileManager.prototype.isNeedsUpdate = function () {
  return this.needsUpdateFiles.length > 0;
};

FileManager.prototype.isNeedsDeepUpdate = function () {
  return this.needsDeepUpdate || false;
};

FileManager.prototype.markAsUpdated = function () {
  this.needsDeepUpdate = undefined;
  this.needsUpdateFiles = [];
};

FileManager.prototype.setFileData = function (filePath, data) {
  if (filePath instanceof Array) {
    for (let i = 0; i < filePath.length; i++) {
      this.setFileFromCache(filePath[i], data[i]);
    }
  } else {
    this.setFileFromCache(filePath, data);
  }
};

FileManager.prototype.getFileData = function (filePath) {
  return this.getFileFromCache(filePath);
};

FileManager.prototype.getInstanceName = function (instance) {
  if (instance) {
    return instance.constructor.name;
  }
  return 'Unknown';
};

FileManager.prototype.processPromise = function (
  resolve,
  reject,
  filePath,
  instance,
  data,
  callback
) {
  let filePathString = filePath;
  if (filePathString instanceof Array) {
    filePathString = filePathString.join(', ');
  }

  let rejectPromise = true;

  if (callback) {
    try {
      if (callback(instance, data)) {
        rejectPromise = false;
      } else {
        logger.warn('Callback failed');
      }
    } catch (e) {
      logger.warn(`Received exception: ${e}`);
    }
  } else {
    rejectPromise = false;
  }

  if (!rejectPromise) {
    logger.debug(
      `${this.getInstanceName(instance)} file(s) loaded: ${filePathString}`
    );
    rejectPromise = false;
    resolve(data);
  } else {
    logger.warn(
      `${this.getInstanceName(instance)} file(s) could not be loaded: ${filePathString}`
    );

    if (instance) {
      instance.error = true;
    }
    reject(data);
  }
};

FileManager.prototype.getPath = function (filePath) {
  if (filePath.startsWith('/')) {
    return settings.engine.demoPathPrefix + filePath.substring(1);
  }

  if (!filePath.startsWith('_embedded/') && !filePath.startsWith('./')) {
    return settings.engine.demoPathPrefix + filePath;
  }
  return filePath;
};

FileManager.prototype.checkFileExists = function (filePath) {
  const path = this.getPath(filePath);
  if (!this.fileExists[path]) {
    const abortController = new AbortController();
    this.fileExists[path] = fetch(path, { signal: abortController.signal })
      .then((response) => {
        abortController.abort();
        const contentType = response.headers.get('content-type') || '';
        return response.ok && !contentType.startsWith('text/html');
      })
      .catch(() => false);
  }

  return this.fileExists[path];
};

FileManager.prototype.isScriptRelative = function (filePath, scriptDirectory) {
  return (
    settings.engine.relativePaths &&
    scriptDirectory !== undefined &&
    !!filePath &&
    !/^(_embedded)?\//.test(filePath) &&
    !/\.(fbo|map)$/.test(filePath)
  );
};

FileManager.prototype.resolveFile = async function (
  filePath,
  scriptDirectory = Utils.getCallerDirectory()
) {
  if (filePath?.startsWith('/')) {
    return filePath.substring(1);
  }

  if (!this.isScriptRelative(filePath, scriptDirectory)) {
    return filePath;
  }

  if (filePath.startsWith('./')) {
    return scriptDirectory + filePath.substring(2);
  }

  if (scriptDirectory === '' || filePath.startsWith(scriptDirectory)) {
    return filePath;
  }

  const scriptRelativePath = scriptDirectory + filePath;
  if (await this.checkFileExists(scriptRelativePath)) {
    logger.trace(`Resolved file ${filePath} to ${scriptRelativePath}`);
    return scriptRelativePath;
  }

  return filePath;
};

FileManager.prototype.getPathDirectory = function (filePath) {
  const path = this.getPath(filePath);
  const lastSlash = path.lastIndexOf('/');
  if (lastSlash === -1) {
    return '';
  }
  return path.substring(0, lastSlash + 1);
};

FileManager.prototype.loadFiles = function (filePaths, instance, callback) {
  const fileManager = this;
  if (!(filePaths instanceof Array)) {
    filePaths = [filePaths];
  }

  return new Promise((resolve, reject) => {
    const promises = [];
    for (let i = 0; i < filePaths.length; i++) {
      promises.push(
        this.load(filePaths[i], instance, () => {
          return true;
        })
      );
    }

    Promise.all(promises)
      .then((values) => {
        fileManager.processPromise(
          resolve,
          reject,
          filePaths,
          instance,
          values,
          callback
        );

        return true;
      })
      .catch((e) => {
        logger.warn(
          `File(s) could not be loaded: ${filePaths.join(', ')}: ${e}`
        );
        reject(e);
      });
  });
};

FileManager.prototype.getUrl = function (filePath) {
  if (this.staticUrls[filePath]) {
    return this.staticUrls[filePath];
  }

  return this.getPath(filePath);
};

FileManager.prototype.getFileFromCache = function (filePath) {
  return this.files[this.getPath(filePath)];
};

FileManager.prototype.setFileFromCache = function (filePath, data) {
  this.files[this.getPath(filePath)] = data;
};

FileManager.prototype.monitorFile = function (filePath) {
  if (
    settings.engine.tool &&
    !filePath.startsWith('_embedded/') &&
    !filePath.endsWith('.fbo') &&
    !filePath.endsWith('.map') &&
    filePath !== './playlist.js'
  ) {
    try {
      const toolClient = new ToolClient();
      toolClient.notify('fs.monitorFile', { path: filePath });
    } catch (err) {
      logger.debug(`Failed to start monitoring file: ${filePath}`, err);
    }
  }
};

FileManager.prototype.writeFile = async function (filePath, text) {
  const toolClient = new ToolClient();
  if (!toolClient.isConnected()) {
    throw new Error('Tool server is not connected');
  }

  const bytes = new TextEncoder().encode(text);
  const content = btoa(
    Array.from(bytes, (byte) => String.fromCharCode(byte)).join('')
  );

  this.writtenFiles = { ...this.writtenFiles, [filePath]: content };
  await toolClient.request('fs.writeFile', { path: filePath, content });
};

FileManager.prototype.load = function (filePath, instance, callback) {
  const fileManager = this;
  return new Promise(async (resolve, reject) => {
    const path = fileManager.getPath(filePath);
    fileManager.monitorFile(filePath);

    const fileSuffix = filePath
      .substring(filePath.lastIndexOf('.') + 1)
      .toUpperCase();

    let assetLoaderClass = THREE.FileLoader;
    if (instance instanceof Image) {
      assetLoaderClass = SharedTextureLoader;
    } else if (instance instanceof Text) {
      assetLoaderClass = TTFLoader;
    } else if (instance instanceof Model) {
      if (fileSuffix === 'OBJ') {
        assetLoaderClass = OBJLoader;
      } else if (fileSuffix === 'MTL') {
        assetLoaderClass = MTLLoader;
      } else {
        throw new Error('3D Model fileformat not supported: ' + filePath);
      }
    }

    const cacheData = this.getFileFromCache(filePath);
    if (assetLoaderClass === THREE.FileLoader) {
      try {
        if (fileSuffix === 'JS') {
          await this.loadJavaScriptFile(filePath);
        } else if (fileSuffix === 'MID') {
          const midi = await Midi.fromUrl(this.getUrl(filePath));
          fileManager.processPromise(
            resolve,
            reject,
            filePath,
            instance,
            midi,
            callback
          );
          return;
        }
      } catch (err) {
        logger.warn(`Failed to load file: ${filePath}: ${err}`);
        reject(instance);
      }

      if (cacheData) {
        fileManager.processPromise(
          resolve,
          reject,
          filePath,
          instance,
          cacheData,
          callback
        );
        return;
      }
    }

    const assetLoader = new assetLoaderClass();
    const fileType = settings.engine.fileTypes[fileSuffix];
    if (fileType) {
      if (fileType.responseType) {
        assetLoader.setResponseType(fileType.responseType);
      }
    }

    assetLoader.load(
      this.getUrl(filePath),
      // onLoad callback
      (data) => {
        fileManager.processPromise(
          resolve,
          reject,
          filePath,
          instance,
          data,
          callback
        );
      },
      // onProgress callback
      undefined,
      // onError callback
      (err) => {
        // spectogram.png is an info message not a warning
        const instanceName = fileManager.getInstanceName(instance);
        const logMethod =
          (instanceName === 'Image' &&
            path.endsWith(`/${settings.demo.music.spectogramFile}`)) ||
          path == './playlist.js'
            ? logger.info
            : logger.warn;
        logMethod(`${instanceName} file could not be loaded: ${path}`, err);
        if (instance) {
          instance.error = true;
        }
        reject(instance);
      }
    );
  });
};

window.DemoEngine = window.DemoEngine || {};
window.DemoEngine.FileManager = FileManager;

export { FileManager };
