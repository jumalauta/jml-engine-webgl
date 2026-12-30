import * as THREE from 'three';

const sources = new WeakMap();

class SharedTextureLoader extends THREE.TextureLoader {
  load(url, onLoad, onProgress, onError) {
    return super.load(
      url,
      (texture) => {
        const source = sources.get(texture.image);
        if (source) {
          texture.source = source;
        } else {
          sources.set(texture.image, texture.source);
        }

        if (onLoad) {
          onLoad(texture);
        }
      },
      onProgress,
      onError
    );
  }
}

THREE.DefaultLoadingManager.addHandler(
  /\.(png|jpe?g)$/i,
  new SharedTextureLoader()
);

export { SharedTextureLoader };
