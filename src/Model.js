import * as THREE from 'three';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader';
import { MTLLoader } from 'three/addons/loaders/MTLLoader';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader';
import { logger } from './Bindings';
import { Image } from './Image';
import { FileManager } from './FileManager';
import { CubeMap } from './CubeMap';
import { Instancer } from './Instancer';
import { Settings } from './Settings';
import { Utils } from './Utils';
import { Matrix44 } from './Matrix44';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils';

const settings = new Settings();

const cache = {};
const loading = {};

const Model = function (animationDefinition) {
  this.ptr = undefined;
  this.filename = undefined;
  this.camera = 'Camera 01';
  this.fps = 0;

  if (!animationDefinition) {
    animationDefinition = {};
  }

  this.materialProperties = animationDefinition.material || {};
  this.castShadow = animationDefinition.castShadow ?? true;
  this.receiveShadow = animationDefinition.receiveShadow ?? this.castShadow;
  this.additive = animationDefinition.additive === true;
  this.instancer = new Instancer(this, animationDefinition.instancer);
  this.customProcessing =
    animationDefinition.objectOnLoadFunction !== undefined;

  if (animationDefinition.cubeMap) {
    this.cubeMap = new CubeMap(animationDefinition.cubeMap);
  }
};

Model.clearCache = function () {
  Object.keys(cache).forEach((key) => delete cache[key]);
};

Model.prototype.getCacheKey = function (path) {
  const instancerDefinition = this.instancer?.instancer;
  if (!instancerDefinition) {
    return `${path}|instancer:none${this.customProcessing ? '|custom' : ''}`;
  }

  return `${path}|instancer:${instancerDefinition.count ?? 1}`;
};

Model.prototype.getMeshNames = function () {
  const names = [];
  if (this.mesh) {
    this.mesh.traverse((obj) => {
      if (obj.isMesh && obj.name) {
        names.push(obj.name);
      }
    });
  }
  return names;
};

Model.prototype.setShape = function (shape) {
  this.shape = shape;
};

Model.prototype.cloneAnimations = function (srcAnimations) {
  if (!srcAnimations) {
    srcAnimations = this.animations;
  }

  if (srcAnimations) {
    const animations = [];
    srcAnimations.forEach((clip) => {
      animations.push(clip.clone());
    });
    return animations;
  }

  return undefined;
};

// Filtering originally by CasualKyle https://discourse.threejs.org/t/creating-a-dynamic-run-walk-animation/442/23
Model.prototype.filterIdentityTracks = function (animations) {
  if (!settings.demo.model.animation.filterIdentityTracks || !animations) {
    return animations;
  }

  const e = 0.000001;

  animations.forEach((clip) => {
    for (let t = clip.tracks.length - 1; t >= 0; t--) {
      const track = clip.tracks[t];
      let isStatic = true;
      const inc = track.getValueSize();

      for (let i = 0; i < track.values.length - inc; i += inc) {
        for (let j = 0; j < inc; j++) {
          if (Math.abs(track.values[i + j] - track.values[i + j + inc]) > e) {
            isStatic = false;
            break;
          }
        }
        if (!isStatic) break;
      }

      if (isStatic) {
        clip.tracks.splice(t, 1);
      }
    }
  });

  return animations;
};

Model.prototype.saveToCache = function (path) {
  const cacheKey = this.getCacheKey(path);
  const mesh = SkeletonUtils.clone(this.mesh);

  cache[cacheKey] = {
    mesh,
    ptr: mesh,
    animations: this.cloneAnimations()
  };
};

Model.prototype.loadFromCache = function (path) {
  const cacheObject = cache[this.getCacheKey(path)];
  if (cacheObject) {
    this.mesh = SkeletonUtils.clone(cacheObject.mesh);
    this.ptr = this.mesh;
    this.animations = this.cloneAnimations(cacheObject.animations);

    this.setDefaults();
    return true;
  }
  return false;
};

Model.prototype.load = function (filename) {
  this.filename = filename;
  const instance = this;

  if (instance.shape || filename === null) {
    return new Promise((resolve, reject) => {
      let object = filename;
      let shapeMaterialSettings;

      if (instance.shape) {
        const shapeTypeDefaultSettings =
          settings.demo.model.shape[instance.shape.type.toLowerCase()] || {};

        const shapeMaterial = {};
        shapeMaterial.transparent = true;
        shapeMaterial.castShadow = true;
        shapeMaterial.receiveShadow = true;
        if (instance.shape.type === 'SKYSPHERE') {
          shapeMaterial.transparent = false;
          shapeMaterial.depthWrite = false;
          shapeMaterial.depthTest = true;
          shapeMaterial.castShadow = false;
          shapeMaterial.receiveShadow = false;
          shapeMaterial.side = 'BackSide';
          shapeMaterial.type = 'Basic';
        }

        shapeMaterialSettings = {
          ...settings.demo.model.shape.material,
          ...shapeTypeDefaultSettings.material,
          ...this.materialProperties,
          ...shapeMaterial
        };

        const material = settings.createMaterial(shapeMaterialSettings);

        const defaultSize = instance.shape.size || 0.4;
        if (instance.shape.type === 'SKYSPHERE') {
          object = instance.instancer.createMesh(
            new THREE.SphereGeometry(
              instance.shape.radius || settings.demo.camera.far * 0.9,
              instance.shape.widthSegments || 64,
              instance.shape.heightSegments || 64
            ),
            material
          );
        } else if (
          instance.shape.type === 'LINE' ||
          instance.shape.type === 'SPLINE' ||
          instance.shape.type === 'TUBE'
        ) {
          const isSpline = instance.shape.type === 'SPLINE';
          const isTube = instance.shape.type === 'TUBE';

          const splinePoints = [];
          instance.shape.points.forEach((point) => {
            let p = point;
            if (point instanceof Array) {
              p = { x: point[0], y: point[1], z: point[2] };
            }
            splinePoints.push(new THREE.Vector3(p.x, p.y, p.z));
          });

          const splinePath = new THREE.CatmullRomCurve3(
            splinePoints,
            instance.shape.closed || false,
            instance.shape.curveType || 'centripetal',
            instance.shape.tension || 0.5
          );

          let geometry = undefined;

          if (isSpline) {
            const shapePrecision = instance.shape.precision || 2;
            const shapePointArray = Utils.isFunction(instance.shape.function)
              ? instance.shape.function(instance.shape)
              : (() => {
                  const pointArray = [];
                  for (let i = 0; i < shapePrecision; i++) {
                    const angleRad = (i / shapePrecision) * 2 * Math.PI;
                    pointArray.push([
                      Math.sin(angleRad) * defaultSize,
                      Math.cos(angleRad) * defaultSize
                    ]);
                  }

                  return pointArray;
                })();

            const shapePoints = [];
            shapePointArray.forEach((point) => {
              let p = point;
              if (point instanceof Array) {
                p = { x: point[0], y: point[1], z: point[2] || 0 };
              }

              shapePoints.push(new THREE.Vector3(p.x, p.y, p.z));
            });

            geometry = new THREE.ExtrudeGeometry(new THREE.Shape(shapePoints), {
              curveSegments: instance.shape.extrudeSettings.curveSegments || 12,
              steps: instance.shape.extrudeSettings.steps || 1,
              depth: instance.shape.extrudeSettings.depth || 1,
              bevelEnabled:
                instance.shape.extrudeSettings.bevelEnabled || false,
              bevelThickness:
                instance.shape.extrudeSettings.bevelThickness || 0.0,
              bevelSize: instance.shape.extrudeSettings.bevelSize || 0.0,
              bevelOffset: instance.shape.extrudeSettings.bevelOffset || 0,
              bevelSegments: instance.shape.extrudeSettings.bevelSegments || 0,
              extrudePath: splinePath
              // UVGenerator -  object that provides UV generator functions
            });
          } else if (isTube) {
            geometry = new THREE.TubeGeometry(
              splinePath,
              instance.shape.tubularSegments ??
                instance.shape.extrudeSettings?.steps ??
                64,
              instance.shape.radius ?? defaultSize,
              instance.shape.radialSegments ?? instance.shape.precision ?? 8,
              instance.shape.closed || false
            );
          } else {
            const smoothPoints = [];

            const shapePrecision = instance.shape.precision || 1;
            const divisions = Math.round(shapePrecision * splinePoints.length);

            for (let i = 0; i < divisions; i++) {
              const t = i / divisions;

              const point = new THREE.Vector3();
              splinePath.getPoint(t, point);
              smoothPoints.push(point.x, point.y, point.z);
            }

            geometry = new LineGeometry();
            geometry.setPositions(smoothPoints);
          }

          object = instance.instancer.createMesh(geometry, material);
        } else if (instance.shape.type === 'SPHERE') {
          object = instance.instancer.createMesh(
            new THREE.SphereGeometry(
              instance.shape.radius || defaultSize,
              instance.shape.widthSegments || 64,
              instance.shape.heightSegments || 64
            ),
            material
          );
        } else if (instance.shape.type === 'CAPSULE') {
          object = instance.instancer.createMesh(
            new THREE.CapsuleGeometry(
              instance.shape.radius ?? defaultSize,
              instance.shape.height ?? defaultSize,
              instance.shape.capSegments ?? 8,
              instance.shape.radialSegments ?? 32,
              instance.shape.heightSegments ?? 1
            ),
            material
          );
        } else if (instance.shape.type === 'CUBE') {
          object = instance.instancer.createMesh(
            new THREE.BoxGeometry(
              instance.shape.width || defaultSize,
              instance.shape.height || defaultSize,
              instance.shape.depth || defaultSize,
              instance.shape.widthSegments || 1,
              instance.shape.heightSegments || 1,
              instance.shape.depthSegments || 1
            ),
            material
          );
        } else if (instance.shape.type === 'PLANE') {
          object = instance.instancer.createMesh(
            new THREE.PlaneGeometry(
              instance.shape.width || defaultSize,
              instance.shape.height || defaultSize,
              instance.shape.widthSegments || 1,
              instance.shape.heightSegments || 1
            ),
            material
          );
        } else if (instance.shape.type === 'RING') {
          object = instance.instancer.createMesh(
            new THREE.RingGeometry(
              instance.shape.innerRadius !== undefined
                ? instance.shape.innerRadius
                : 0.5,
              instance.shape.outerRadius !== undefined
                ? instance.shape.outerRadius
                : 1,
              instance.shape.thetaSegments !== undefined
                ? instance.shape.thetaSegments
                : 8,
              instance.shape.phiSegments !== undefined
                ? instance.shape.phiSegments
                : 1,
              instance.shape.thetaStart !== undefined
                ? instance.shape.thetaStart
                : 0,
              instance.shape.thetaLength !== undefined
                ? instance.shape.thetaLength
                : Math.PI * 2
            ),
            material
          );
        } else if (instance.shape.type === 'TORUSKNOT') {
          object = instance.instancer.createMesh(
            new THREE.TorusKnotGeometry(
              instance.shape.radius !== undefined ? instance.shape.radius : 1,
              instance.shape.tube !== undefined ? instance.shape.tube : 0.4,
              instance.shape.tubularSegments !== undefined
                ? instance.shape.tubularSegments
                : 64,
              instance.shape.radialSegments !== undefined
                ? instance.shape.radialSegments
                : 8,
              instance.shape.p !== undefined ? instance.shape.p : 2,
              instance.shape.q !== undefined ? instance.shape.q : 3
            ),
            material
          );
        } else {
          logger.warn('Unsupported shape: ' + instance.shape.type);
          reject(instance);
        }
      } else if (!(object instanceof THREE.Object3D)) {
        object = new THREE.Object3D();
      }

      instance.mesh = object;
      instance.ptr = instance.mesh;
      instance.setDefaults();

      const material = instance.mesh.material;
      if (shapeMaterialSettings) {
        settings.toThreeJsProperties(shapeMaterialSettings, material);
        material.needsUpdate = true;
      }

      const image = new Image();
      if (image.isFileSupported(filename)) {
        image
          .load(filename, false)
          .then(() => {
            image.texture.forEach((texture) => {
              if (material.side === THREE.BackSide) {
                // flip texture for objects that are rendered from inside/backside (e.g., skysphere)
                texture.wrapT = THREE.RepeatWrapping;
                texture.wrapS = THREE.RepeatWrapping;
                texture.repeat.x = -1;
                texture.needsUpdate = true;
              }
            });

            material.map = image.texture[0];
            material.needsUpdate = true;

            return resolve(instance);
          })
          .catch(() => {
            return reject(instance);
          });
      } else {
        resolve(instance);
      }
    });
  }

  if (!/\.(obj|gltf|glb)$/i.test(filename)) {
    throw new Error('Fileformat not supported: ' + filename);
  }

  return new FileManager().resolveFile(filename).then((resolvedFilename) => {
    this.filename = resolvedFilename;
    return this.loadFile();
  });
};

Model.prototype.loadFile = function () {
  if (this.instancer.instancer || this.customProcessing) {
    return this.loadFileData();
  }

  const cacheKey = this.getCacheKey(new FileManager().getPath(this.filename));
  if (loading[cacheKey]) {
    const loadFile = () => this.loadFile();
    return loading[cacheKey].then(loadFile, loadFile);
  }

  loading[cacheKey] = this.loadFileData().finally(() => {
    delete loading[cacheKey];
  });
  return loading[cacheKey];
};

Model.prototype.loadFileData = function () {
  const instance = this;
  const fileManager = new FileManager();
  const path = fileManager.getPath(this.filename);

  if (this.loadFromCache(path)) {
    return new Promise((resolve) => {
      logger.debug(
        `Loaded model from cache: ${instance.filename}. Animations: ${Object.keys(instance.clips || {}).join(', ')}. Mesh names: ${instance.getMeshNames().join(', ')}`
      );
      resolve(instance);
    });
  }

  fileManager.monitorFile(this.filename);

  if (this.filename.toUpperCase().endsWith('.OBJ')) {
    const materialFilename = this.filename
      .replace('.obj', '.mtl')
      .replace('.OBJ', '.MTL');
    fileManager.monitorFile(materialFilename);

    return new Promise((resolve, reject) => {
      const mtlLoader = new MTLLoader();
      mtlLoader.setResourcePath(fileManager.getPathDirectory(materialFilename));
      mtlLoader.load(
        fileManager.getPath(materialFilename),
        (materials) => {
          materials.preload();

          const objLoader = new OBJLoader();
          objLoader.setMaterials(materials);
          objLoader.load(
            path,
            (object) => {
              instance.mesh = instance.instancer.createMesh(object);
              instance.ptr = instance.mesh;
              instance.saveToCache(path);
              instance.setDefaults();

              logger.debug(
                `Loaded OBJ: ${this.filename}, Mesh names: ${instance.getMeshNames().join(', ')}`
              );
              resolve(instance);
            },
            undefined,
            (error) => {
              logger.warn(`Could not load model ${this.filename}: ${error}`);
              instance.error = true;
              reject(instance);
            }
          );
        },
        undefined,
        (error) => {
          logger.warn(`Could not load MTL ${materialFilename}: ${error}`);
          instance.error = true;
          reject(instance);
        }
      );
    });
  } else if (
    this.filename.toUpperCase().endsWith('.GLTF') ||
    this.filename.toUpperCase().endsWith('.GLB')
  ) {
    const loader = new GLTFLoader();

    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath('./');
    dracoLoader.setDecoderConfig({ type: 'js' });
    loader.setDRACOLoader(dracoLoader);

    return new Promise((resolve, reject) => {
      loader.load(
        path,
        (gltf) => {
          instance.mesh = instance.instancer.createMesh(gltf.scene);
          instance.ptr = instance.mesh;
          instance.animations = gltf.animations;

          // gltf.animations = null;
          // gltf.animations; // Array<THREE.AnimationClip>
          // gltf.scene; // THREE.Group
          // gltf.scenes; // Array<THREE.Group>
          // gltf.cameras; // Array<THREE.Camera>
          // gltf.asset; // Object

          instance.saveToCache(path);
          instance.setDefaults();

          logger.debug(
            `Loaded GLTF: ${this.filename}. Animations: ${Object.keys(instance.clips || {}).join(', ')}. Mesh names: ${instance.getMeshNames().join(', ')}`
          );
          resolve(instance);
        },
        undefined,
        (error) => {
          logger.warn(`Could not load model ${this.filename}: ${error}`);
          instance.error = true;
          reject(instance);
        }
      );
    });
  } else {
    throw new Error('Fileformat not supported: ' + this.filename);
  }
};

Model.prototype.setAnimationTime = function (time) {
  if (this.mixer) {
    // TODO: technically this time could be different for each instance of the model but currently such behavior is not supported
    this.mixer.setTime(time);
  }
};

Model.prototype.setCameraName = function (cameraName) {
  this.cameraName = cameraName;
};

Model.prototype.setFps = function (fps) {
  this.fps = fps;
};

Model.prototype.cloneMatrix = function (world = true) {
  if (world) {
    return new Matrix44(this.mesh.matrixWorld.clone().elements);
  }

  return new Matrix44(this.mesh.matrix.clone().elements);
};

Model.prototype.setPosition = function (x, y, z) {
  this.mesh.position.x = x;
  this.mesh.position.y = y;
  this.mesh.position.z = z;
};

Model.prototype.setRotation = function (
  degreesX,
  degreesY,
  degreesZ,
  x,
  y,
  z,
  order
) {
  this.mesh.rotation.order = order || 'XYZ';

  this.mesh.rotation.x = (degreesX * Math.PI) / 180;
  this.mesh.rotation.y = (degreesY * Math.PI) / 180;
  this.mesh.rotation.z = (degreesZ * Math.PI) / 180;
  if (settings.demo.compatibility.oldRotation) {
    this.mesh.rotation.x *= -1;
    this.mesh.rotation.y *= -1;
    this.mesh.rotation.z *= -1;
  }
};

Model.prototype.setScale = function (x, y, z) {
  this.mesh.scale.x = x;
  this.mesh.scale.y = y;
  this.mesh.scale.z = z;
};

Model.prototype.cloneMaterials = function () {
  this.mesh.traverse((obj) => {
    if (obj.isMesh && obj.material) {
      // material changes (e.g., color tweaking) should not affect other objects
      if (obj.material instanceof Array) {
        obj.material = obj.material.map((material) => {
          return material.clone();
        });
      } else {
        obj.material = obj.material.clone();
      }
    }
  });
};

Model.prototype.setMaterialDefaultValues = function (material) {
  material.transparent = false;
  material.opacity = 1;
  material.depthWrite = true;
  material.depthTest = true;
  material.side = THREE.FrontSide;
  material.flatShading = false;
  material.needsUpdate = true;

  if (settings.demo.compatibility.oldMaterials) {
    material.side = THREE.DoubleSide;
  }

  if (this.additive) {
    material.depthWrite = false;
    material.blending = THREE.AdditiveBlending;
  }
};

Model.prototype.processMaterial = function (material, functionToApply) {
  if (material instanceof Array) {
    material.forEach((material) => {
      functionToApply(material);
    });
  } else {
    functionToApply(material);
  }
};

Model.prototype.setMaterialDefaults = function () {
  const model = this;
  this.mesh.traverse((obj) => {
    if (obj.isMesh && obj.material) {
      model.processMaterial(obj.material, (material) => {
        model.setMaterialDefaultValues(material);
      });
    }
  });
};

Model.prototype.customModelProcessing = function (
  animationDefinition,
  processingCallback
) {
  if (!(typeof processingCallback === 'function')) {
    logger.warn('callback is not a function in customModelProcessing');
    return;
  }

  if (!this.mesh) {
    logger.warn('mesh not defined in customModelProcessing');
    return;
  }

  const meshData = { filename: this.filename, mesh: [] };
  this.mesh.traverse((obj) => {
    if (obj.isMesh && obj.geometry) {
      const meshSubData = { name: obj.name };
      const keys = Object.keys(obj.geometry.attributes);

      const index = obj.geometry.index;
      if (index) {
        meshSubData.index = {
          array: index.array,
          count: index.count
        };
      }

      for (let i = 0; i < keys.length; i++) {
        const attributeName = keys[i];
        const attribute = obj.geometry.getAttribute(attributeName);
        meshSubData[attributeName] = {
          array: attribute.array,
          count: attribute.count
        };
      }

      meshData.mesh.push(meshSubData);
    }
  });

  processingCallback(meshData, animationDefinition);
};

Model.prototype.setMaterial = function (material) {
  if (!(material instanceof THREE.Material)) {
    logger.warn('not material, cannot add to mesh');
    return;
  }
  const model = this;
  this.mesh.traverse((obj) => {
    if (obj.isMesh && obj.material) {
      model.processMaterial(obj.material, (mat) => {
        if (mat.map && material.uniforms && material.uniforms.texture0) {
          material.uniforms.texture0.value = mat.map;
        }
      });
      obj.material = material;
    }
  });

  this.setMaterialDefaults();
};

Model.prototype.setDefaults = function () {
  this.cloneMaterials();
  this.setShadow(this.castShadow, this.receiveShadow);
  this.setMaterialDefaults();
  // this.setColor(1,1,1,1);
  this.setPosition(0, 0, 0);
  this.setRotation(0, 0, 0);
  this.setScale(1, 1, 1);
  if (this.animations && this.animations.length > 0) {
    this.animations = this.filterIdentityTracks(this.animations);

    this.mixer = new THREE.AnimationMixer(this.mesh);
    this.clips = {};
    this.animations.forEach((clip) => {
      const clipAction = this.mixer.clipAction(clip);
      // clipAction.play();
      clipAction.enabled = true;
      clipAction.setEffectiveTimeScale(
        settings.demo.model.animation.timeScale ?? 1
      );
      clipAction.setEffectiveWeight(settings.demo.model.animation.weight ?? 0);
      clipAction.setLoop(
        settings.getThreeVariableValue(
          'Loop' + (settings.demo.model.animation.loop.mode ?? 'Once')
        ),
        settings.demo.model.animation.loop.repetitions ?? 0
      );
      clipAction.clampWhenFinished =
        settings.demo.model.animation.clampWhenFinished ?? true;
      clipAction.blendMode = settings.getThreeVariableValue(
        (settings.demo.model.animation.blendMode ?? 'Normal') +
          'AnimationBlendMode'
      );
      this.clips[clip.name] = clipAction;
    });
    this.mixer.clipAction(this.animations[0]).setEffectiveWeight(0);
  }
};

Model.prototype.setShadow = function (castShadow, receiveShadow) {
  castShadow = castShadow ?? true;
  receiveShadow = receiveShadow ?? castShadow;
  this.mesh.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = castShadow;
      obj.receiveShadow = receiveShadow;
    }
  });
};

Model.prototype.setColor = function (r, g, b, a) {
  // setObjectColor(this.ptr, r/255, g/255, b/255, a/255);
  let nr = r;
  let ng = g;
  let nb = b;
  let na = a;
  if (settings.demo.compatibility.oldColors) {
    nr = r / 0xff;
    ng = g / 0xff;
    nb = b / 0xff;
    na = a / 0xff;
  }

  const model = this;
  this.mesh.traverse(function (obj) {
    if (obj.isMesh && obj.material) {
      model.processMaterial(obj.material, (material) => {
        if (material instanceof THREE.ShaderMaterial) {
          if (material.uniforms && material.uniforms.color) {
            material.uniforms.color.value = new THREE.Vector4(nr, ng, nb, na);
          }
        } else {
          material.color.set(new THREE.Color(nr, ng, nb));
          material.opacity = na;
        }
      });
    }
  });
};

Model.prototype.draw = function (time) {
  if (this.parent) {
    // this is a hack to get the correct world position, rotation and scale in cases where the parent is a child object of some Mesh, i.e., "parent":"modelId.meshName"

    const meshPosition = this.mesh.position.clone();
    const meshRotation = this.mesh.rotation.clone();
    // const meshScale = this.mesh.scale.clone();

    const worldQuaternion = new THREE.Quaternion();
    this.parent.getWorldQuaternion(worldQuaternion);
    this.mesh.rotation.setFromQuaternion(worldQuaternion);

    const worldPosition = new THREE.Vector3();
    this.parent.getWorldPosition(worldPosition);
    this.mesh.position.copy(worldPosition);

    // const worldScale = new THREE.Vector3();
    // this.parent.getWorldScale(worldScale);
    // this.mesh.scale.copy(worldScale); // scale is not working correctly in testing, so we don't use it for now

    this.mesh.position.add(meshPosition);
    this.mesh.rotation.x += meshRotation.x;
    this.mesh.rotation.y += meshRotation.y;
    this.mesh.rotation.z += meshRotation.z;

    this.mesh.updateMatrixWorld(true);
    this.mesh.updateMatrix(true);
  }

  this.instancer.draw(time);
};

Model.prototype.getClip = function (clipName) {
  if (this.clips && this.clips[clipName]) {
    return this.clips[clipName];
  }
  return undefined;
};

Model.prototype.setParent = function (object) {
  this.parent = object;
};

Model.prototype.play = function (clipName) {
  const clip = this.getClip(clipName);
  if (clip) {
    clip.play().reset();
  }
};

Model.prototype.stop = function (clipName) {
  const clip = this.getClip(clipName);
  if (clip) {
    clip.stop();
  }
};

Model.prototype.pause = function (clipName) {
  const clip = this.getClip(clipName);
  if (clip) {
    clip.paused = !clip.paused;
  }
};

Model.prototype.setWeight = function (clipName, weight) {
  const clip = this.getClip(clipName);
  if (clip) {
    clip.setEffectiveWeight(weight);
  }
};

Model.prototype.setBlendMode = function (clipName, blendMode) {
  const clip = this.getClip(clipName);
  if (clip) {
    clip.blendMode = settings.getThreeVariableValue(
      (blendMode ?? settings.demo.model.animation.blendMode) +
        'AnimationBlendMode'
    );
  }
};

Model.prototype.setTimeScale = function (clipName, speed) {
  const clip = this.getClip(clipName);
  if (clip) {
    clip.setEffectiveTimeScale(speed);
  }
};

Model.prototype.setLoop = function (clipName, loop) {
  const clip = this.getClip(clipName);
  if (clip) {
    clip.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce);
  }
};

Model.prototype.setEnabled = function (clipName, enabled) {
  const clip = this.getClip(clipName);
  if (clip) {
    clip.enabled = enabled;
  }
};

export { Model };
