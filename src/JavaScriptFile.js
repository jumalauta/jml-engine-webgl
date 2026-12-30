import { FileManager } from './FileManager';

const JavaScriptFile = function () {};

JavaScriptFile.prototype.load = function (filename) {
  this.filename = filename;
  const fileManager = new FileManager();
  return fileManager.resolveFile(filename).then((resolvedFilename) => {
    this.filename = resolvedFilename;
    return fileManager.load(resolvedFilename, this, () => {
      return true;
    });
  });
};

function includeFile(filename) {
  const promise = new JavaScriptFile().load(filename);
  const fileManager = new FileManager();
  fileManager.addFileToWait(promise);
  return promise;
}

window.includeFile = includeFile;

export { JavaScriptFile };
