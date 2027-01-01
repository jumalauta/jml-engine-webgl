# JML Demo engine

## Table of contents

* [Settings version](#settings-version)
* [Shader uniform autobinding](#shader-uniform-autobinding)
* [Supported file formats](#supported-file-formats)
* [View tools](#view-tools)
* [Rocket editor](#rocket-editor)
* [Rocket interpolations](#rocket-interpolations)
* [Music spectogram](#music-spectogram)
* [Demo scripting](#demo-scripting)
* [Exporting animations from Blender](#exporting-animations)
* [Gamma correction](#gamma-correction)

## Having multiple projects

- Create `playlist.js` in `public/`
- Create demo projects as separate directories in `public/` and reference the projects in `playlist.js`

### Example playlist.js

```js
// Creates project items to demo start menu
// First parameter is the visible name
// Second parameter points to a directory under public/ which contains the demo
appendDemoToPlaylist('New project','data/demo-project-20xx/');
appendDemoToPlaylist('Point of No Return','data/demo-jml-ponr/');
```

## Settings version

Set the settings version at the beginning of `Demo.js` in new projects, before any other settings:

```js
const settings = new Settings();
settings.version = '20270101';
```

The version (`YYYYMMDD`) selects which default settings the demo uses. If the version is not set, the old defaults are used.

Individual settings can still be changed after the version is set.

| Version | Engine | Changes |
|---------|--------|---------|
| `20270101` | 3.10.0 | `settings.demo.image.blending.blendSrcAlpha` and `settings.demo.text.blending.blendSrcAlpha` are `'OneFactor'` instead of `'SrcAlphaFactor'`. Transparent 2D images and text no longer darken when drawn through FBOs. |

## File paths

The prefix of a file path tells where the file is loaded from. For example, when used in `sceneTvWall/tvWall.js`:

| Path | Location | Loaded file |
|------|----------|-------------|
| `/tv.obj` | Demo root directory (where `Demo.js` is) | `tv.obj` |
| `./tv.obj` | Directory of the JavaScript file | `sceneTvWall/tv.obj` |
| `tv.obj` | Directory of the JavaScript file, or demo root if the file is not found there | `sceneTvWall/tv.obj` or `tv.obj` |

`settings.engine.relativePaths = false;` restores the old (<= v3.9.0) engine logic, where paths are always relative to the demo root.

## Optimize project size

- Use OxiPNG to optimize PNG file size: `find . -type f -name '*.png'|xargs -I {} oxipng -o max --strip safe {}`
- In tool mode check unused files `right click -> Check unused files` and remove unused files

## Optimize Git repo for release

Quite common occurrence is that there may be resources that were not used and are not needed in final release.

Either create a new repo with only HEAD's content or try to delete, e.g., [bfg](https://rtyley.github.io/bfg-repo-cleaner/) and git:

```sh
# delete all files that are needed
bfg --delete-files eyetex.png

# finalize cleanup
git reflog expire --expire=now --all
git gc --prune=now --aggressive
git push --force
```

For history conservation purposes, so that people can see how demos were made and roughly in which timeline, using an approach that partially preserves commit history is recommended.

## Shader uniform autobinding

Following uniforms will be attempted to be auto-binded, if uniform is available in the shader:
```
uniform float      time;                    // Current time in seconds
uniform float      timePercent;             // Current time in percent of the total duration from 0.0 to 1.0
uniform vec4       color;                   // Main color of the vertex
uniform sampler2D  texture0;                // Samplers for input textures
uniform sampler2D  texture1;                // Samplers for input textures
uniform sampler2D  texture2;                // Samplers for input textures
uniform sampler2D  texture3;                // Samplers for input textures
```

## Supported file formats

| File format  | Description               | Hot reloadable |
|--------------|---------------------------|----------------|
| .JS          | JavaScript file           | Yes            |
| .OBJ & .MTL  | 3D Object                 | No             |
| .GLB         | 3D Object (/w animations) | No             |
| .GLTF        | 3D Object (/w animations) | No             |
| .MP3         | Music                     | No             |
| .PNG         | 2D graphics media         | Yes            |
| .MP4         | Video media               | No             |
| .TTF         | Font file                 | No             |
| .VS          | Vertex shader             | Yes            |
| .FS          | Fragment shader           | Yes            |
| .ROCKET      | GNU Rocket syncs          | No             |
| .MID & .JSON | MIDI syncs                | No             |

## Hot reloading

When you save a file that has been previously loaded the engine attempts to hot reload the changes.

Shader file reloading is very efficient and fast. JavaScript and other assets may cause larger reload.

Refresh cache (e.g., ctrl+F5) and restart the engine if you encounter issues.

## View tools

In tool mode `right click -> View tools` toggles tools that visualize where the cameras and the lights of the demo are and where they are pointing at, similarly to 3D modelling software.

| View tool | Visualization |
|-----------|---------------|
| Cameras | Show demo camera's position and direction |
| Lights  | Position and direction of the light |
| Camera direction indicator | Axes of the world in the upper right corner of the screen, showing towards which axis the active camera is currently looking at |
| Grid    | Horizontal grid plane in the origin |

Appearance can be configured with settings `settings.tool.helpers`

## Rocket editor

Press `Shift+E` or select `Rocket` > `Editor` from the tool context menu to view and edit the syncs in a GNU Rocket style tracker overlay.

The keys below work when the editor is focused. The editor is read-only when external [GNU Rocket client](https://github.com/rocket/rocket) is connected.

| Key                      | Action                    |
|--------------------------|---------------------------|
| Arrows, Tab, Page Up/Down, Home, End | Move cursor, demo time follows the row |
| Ctrl+Home/End, Cmd+Left/Right | Move to the first/last track, Cmd+Shift+Left/Right selects |
| Ctrl+1-9                 | Select tab, 9 is the last tab |
| 0-9, +, -, .             | Enter key value, Enter saves and Esc cancels |
| Enter                    | Edit current key value    |
| T                        | Edit current key as text, Enter adds a line break, Ctrl+Enter saves and Esc cancels |
| Delete, Backspace        | Delete selected keys      |
| I                        | Change interpolation      |
| Shift+move, mouse drag   | Select                    |
| Ctrl+A / Ctrl+T          | Select all / track        |
| Click or drag track names / row numbers | Select tracks / rows |
| Ctrl+Up/Down             | Bias selected keys by 1, with Shift by 0.1 |
| Ctrl+Page Up/Down        | Bias selected keys by 10, with Shift by 100 |
| Ctrl+B                   | Bias selected keys by given value |
| Ctrl+C / X / V           | Copy / cut / paste        |
| Ctrl+Z / Shift+Ctrl+Z    | Undo / redo               |
| Ctrl+Left/Right, Alt+Left/Right | Move track         |
| K                        | Toggle bookmark           |
| Alt+Page Up/Down         | Move to previous/next bookmark |
| Space                    | Pause/resume demo         |
| Ctrl+S                   | Save changes to the Rocket XML file |
| Esc                      | Close the editor          |

On macOS Cmd can be used instead of Ctrl, except for moving a track.

Some shortcuts may be reserved by the browser or the operating system.

### Engine Rocket editor extensions

There are some features that may be incompatible with vanilla GNU Rocket:
- New interpolation codes can be added to engine
- Value precision is 6 decimals instead of 3 decimals
- Key value can be text instead of a number

### Code fill

`Code fill` in the menu fills the selected cells with a JavaScript function, which is called once for each selected cell.

```javascript
(row, column, trackName, key) => {
  return { value: Math.sin(row / 8), interpolation: 1 };
}
```

| Parameter   | Description               |
|-------------|---------------------------|
| `row`       | Row number                |
| `column`    | Track number in the current tab |
| `trackName` | Full track name, e.g. `Cam:Distance` |
| `key`       | Existing key, e.g. `{ value: 0.0, interpolation: 0 }`, or `undefined` if the cell is empty |

| Return value | Action                   |
|--------------|--------------------------|
| `{ value: 1.0, interpolation: 0 }` | Add or replace the key |
| `{ value: 'text' }` | Add or replace the key with text, interpolation is always 0 |
| `{ value: 1.0 }` or `{ interpolation: 1 }` | Keep the missing property from the existing key, or default to 0 if the cell is empty |
| `null`       | Remove the key           |
| `undefined`  | Do nothing               |

## Rocket interpolations

Interpolations between the Rocket keys can be changed and new ones can be added in Demo.js with `Sync.setInterpolation(interpolation, function, name)`.

```JavaScript
// change existing
Sync.setInterpolation(3, (t, a, b) => a + (b - a) * Math.pow(t, 3.0));

// add new
Sync.setInterpolation(
  4,
  (t, a, b) => a + (b - a) * t * t * t * (t * (t * 6 - 15) + 10),
  'Smootherstep'
);
```

## Assets processing tips and tricks

### Media asset info query

```
ffmpeg -i music.mp3  -f null -
```

### Video processing

For all videos prefer MP4 H.264 videos with AAC audio or no audio to ensure best cross-browser compatibility.

```
// Cut ogg video, scale (and maintain aspect ratio) and reencode without audio to MP4 H.264:
ffmpeg -ss 00:02:29 -i source.ogv -t 00:00:03 -vf scale=1920:-1 -vcodec libx264 -crf 18 -an destination.mp4

//to make video grayscale while scaling it: -vf hue=s=0,scale=480:-1

```

### Audio file mass conversion
```
bash; for i in *.wav; do ffmpeg -i "$i" "${i%.*}.mp3"; done
```

### Vector graphics to PNG
```
convert -density 300 -colorspace sRGB vector_file.eps -resize 5076x5106 -background transparent -units PixelsPerInch vector_file_rasterized.png

```

## Music spectogram

Create a spectogram from audio track: `ffmpeg -i music.mp3 -lavfi showspectrumpic=s=1920x1080:legend=disabled spectogram.png`

- Spectogram image is expected to show time from left to right, and low to high frequencies from bottom to top
- If `spectogram.png` is found in demo data directory, it will be used in the tool mode as panel background
- `spectogram.png` can be handy for creating sync in shaders by loading spectogram texture to the shader as an image
- `spectogram.png` current values can be read in javascript code using:
  - `Sync.getFftRaw()` returns current column of Spectogram in JavaScript TypeArray. Size is `<color channels> * <spectogram pixel height>`
  - `Sync.getFft(0.0, 1.0)` returns average of frequence, first parameter is start percent and second parameter is end percent

### Spectogram shader example

Example that displays the FFT from spectogram in a shader

```JavaScript
	this.loader.addAnimation({"image": ["spectogram.png"], "shader":{"name":"spectogram.fs"}});
```

```c
// spectogram.fs
in vec2 texCoord;
out vec4 fragColor;

uniform sampler2D texture0;
uniform float timePercent;

void main()
{
    vec2 coord = texCoord.xy;
    coord.x = timePercent;
    fragColor = texture(texture0, coord);
}
```

## Demo scripting

* Demo scripting is based on JavaScript/ECMAScript
* `Demo.js` contains the actual demo code.

### Scripting language reference
* Here's documented scripting language reference.
* Scripting language should primarily be defined in scene class' init() method.

#### addAnimation
* addAnimation method adds animation definition
```JavaScript
this.loader.addAnimation(
     {/*Animation JSON 1*/}
);
```

#### Animation primitives
* First animation primitive array element omits time definitions and uses defaults always
* All animation primitives support time definitions and arrays
* After first animation primitive, the primitives always inherit the values from previous primitive
* Non-time related animation variables support [JavaScript dynamic injection](#javascript-dynamic-injection)
```JavaScript
"animationPrimitive": [
    { //animation primitive 1
        "start":<time>     //start time, default is the animation block's start time
        ,"duration":<time> //duration time, default is the animation block's duration time
        ,"end":<time>      //end time, default is the animation block's end time
        ,"time":<time or function> //to override the animation time programmatically. start and duration/end will be honored normally.
        ,"pause":<boolean or function> //to control if animation is executed or not, can be used to pause scene drawing
        ,"visible":<boolean or function> //to control if animation is visible or not, can be used to affect visibility of animation
        /*more animation variables per animation primitive*/
    }
     ,{/*animation primitive 2*/}
     ,{/*animation primitive 3*/}
     /*...*/
     ,{/*animation primitive N*/}
]
```

```JavaScript
"scale": [
    {
       "x":1.0         //scale X value 1.0 = 100% - default is 1.0
      ,"y":1.0         //scale Y value 1.0 = 100% - default is 1.0
      ,"z":1.0         //scale Z value 1.0 = 100% - default is 1.0
      ,"uniform2d":1.0 //scale X & Y = uniform2d value - default undefined
      ,"uniform3d":1.0 //scale X, Y & Z = uniform2d value - default undefined
    }
]
```

If you do not need to define more than one animation primitive you can skip array `[]` notation and define animation primitive object directly:
```JavaScript
"scale": {
   "x":1.0         //scale X value 1.0 = 100% - default is 1.0
  ,"y":1.0         //scale Y value 1.0 = 100% - default is 1.0
  ,"z":1.0         //scale Z value 1.0 = 100% - default is 1.0
  ,"uniform2d":1.0 //scale X & Y = uniform2d value - default undefined
  ,"uniform3d":1.0 //scale X, Y & Z = uniform2d value - default undefined
}
```


```JavaScript
//in case of images:
// - if position is not given then image is aligned to center
// - 2d image's origo (x:0.0,y:0.0) is middle of the screen so that image is centered to origo.
// 2d coordinates are -0.5 - 0.5
"position": [
    {
         "x":0.0  //position X - default is context specific but usually 0.0
        ,"y":0.0  //position Y - default is context specific but usually 0.0
        ,"z":0.0  //position Z - default is context specific but usually 0.0
    }
]
```

```JavaScript
"color": [
    {
         "r":1.0  //color red   - accepts values 0.0-1.0 - default is 1.0
        ,"g":1.0  //color green - accepts values 0.0-1.0 - default is 1.0
        ,"b":1.0  //color blue  - accepts values 0.0-1.0 - default is 1.0
        ,"a":1.0  //color alpha - accepts values 0.0-1.0 - default is 1.0
    }
]
```

```JavaScript
angle: [
    {
         degreesX:0  // 3d angle degrees X - default is 0
        ,degreesY:0  // 3d angle degrees Y - default is 0
        ,degreesZ:0  // 2d/3d angle degrees Z - default is 0
        ,order:'XYZ' // The order to apply rotations - default is 'XYZ', which means that the object will first be rotated around its X axis etc
    }
]
```

#### JavaScript dynamic injection
* Instead of normal JSON definition "variableName":1.0 or "variableName":getConstantValue() it's possible to inject dynamic JavaScript code by defining anonymous function.
* Example: `"variableName":()=>{return javaScriptVariable*Math.sin(getSceneTimeFromStart()/10.0);}`

### Scripting language examples

#### Debugging

```JavaScript
// Overlay debug HTML to screen, for example, to print text
DemoEngine.setDebugText('Current time: ' + getSceneTimeFromStart());
```

If you want inclusively debug certain animations without rendering anything else you can call `beginAnimationOnly` and `endAnimationOnly`, in options you can define also the scene where it's rendered.

```JavaScript
this.loader.beginAnimationOnly({scene: 'main'});

this.loader.addAnimation({
    "light": {
        "type": "Ambient",
        "properties": { "intensity": 1.0 },
    }
  });
  this.loader.addAnimation({
    "light": {
        "type": "Directional",
        "properties": { "intensity": 10.0 },
        "castShadow": true
    },
    position:[{x:-3,y:5,z:3}]
  });

this.loader.endAnimationOnly();
```

##### Viewing/editing shader uniforms in tool mode

In tool mode the shader uniforms can be exposed as a [Tweakpane](https://tweakpane.github.io/docs/) dialog with the `ui` attribute. 

```JavaScript
this.loader.addAnimation({
  "image": ["_embedded/defaultTransparent.png"]
  ,"shader":{"name":"rayMarcher.fs"
    // expose all uniforms that the engine knows of
    ,"ui": true
    ,"variable":[
      {"name":"MAX_STEPS","type":"float","value":[100.0]}
      ,{"name":"inCamPos","type":"vec3","value":[[0.0,0.0,0.0]]}
      // enable UI field with custom values (or show just individual field)
      ,{"name":"fadeEnd","value":[0.8],"ui":{"name":"Fade end","min":0.0,"max":1.0}}
      // disable UI field
      ,{"name":"seed","value":[1.0],"ui":false}
  ]}
});
```

Note: Uniforms that have a JavaScript function as a value, are read-only fields that display the current value of the uniform.

#### 2D image animation examples
```JavaScript
//Move jml_fist.png from bottom-left to top-right in 10 seconds, show image for 60 seconds
this.loader.addAnimation({
     "start": 0, "duration": 60
    ,"image": "jml_fist.png"
    ,"position": [
          {"x":-0.5, "y":-0.5}
         ,{"duration":10, "x":0.5, "y":0.5}
    ]
});
```

```JavaScript
//Move jml_fist.mp4 video from bottom-left to top-right in 10 seconds, show image for 60 seconds
this.loader.addAnimation({
     "start": 0, "duration": 60
    ,"image": "jml_fist.mp4"
    ,"position": [
          {"x":-0.5, "y":-0.5}
         ,{"duration":10, "x":0.5, "y":0.5}
    ]
});
```

```JavaScript
//Wait 2 seconds and then:
//1) vertically "flip" jml_fist.png by scaling y from 1.0 to -1.0
//2) horizontally "flip" the image
//3) "flip" image back to normal
this.loader.addAnimation({
     "start": 0, "duration": 60
    ,"image": "jml_fist.png"
    ,"scale": [
          {"x":1, "y":1}
         ,{"start":2, "duration":1, "x":1, "y":-1}
         ,{"duration":1, "x":-1, "y":-1}
         ,{"duration":1, "x":1, "y":1}
    ]
});
```
```JavaScript
//Rotate jml_fist.png clock-wise 360 degrees in 3 seconds
this.loader.addAnimation({
     "start": 0, "duration": "5:00"
    ,"layer": 1, "image": "jml_fist.png"
    ,"angle": [
         {"degreesZ":0}
        ,{"duration":3, "degreesZ":360}
    ]
});
```
```JavaScript
//1) Make jml_fist.png completely black and transparent
//2) Transition the image from completely transparent to completely opaque in 2.5 seconds
//3) Transition the image from completely black to white in 5 seconds
this.loader.addAnimation({
     "start": 0, "duration": 60
    ,"image": "jml_fist.png"
    ,"color": [
         {"r":0, "g":0, "b":0, "a":0}
        ,{"duration":2.5, "a":1}
        ,{"duration":5, "r":1, "g":1, "b":1}
    ]
});
```

#### 2D image - custom image loading

```JavaScript
// Renders single character (e.g., emoji) to HTML 2D canvas
function renderCharacterToCanvas(character) {
  const size = 128;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;

  const context = canvas.getContext('2d');
  context.font = `${size/2}px monospace`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.textRendering = 'geometricPrecision';
  context.fillText(character, size/2, size/2, size);

  return {
    image: canvas,
    properties:{
      magFilter: 'LinearFilter',
      minFilter: 'LinearMipmapLinearFilter'
    }
  };
}

Demo.prototype.scenesCommonInit = function () {
  // https://unicode.org/emoji/charts/full-emoji-list.html#1f922
  const emojiList = [
    '😂', '😃', '😎'
  ];
  emojiList.forEach((emojiChar) => {
    //create image using renderCharacterToCanvas function call
    const emoji = new DemoEngine.Image();
    emoji.loadCustomSync(emojiChar, renderCharacterToCanvas);
  });

  // Display custom loaded image (the sunglasses emoji)
  this.loader.addAnimation({
    image: '😎'
  });
};
```

#### 3D image - sprite

3D Image that faces the camera

```JavaScript
this.loader.addAnimation({
	"image": "jml_fist.png",
  "perspective":"3d", // tells that the image should be in 3D and not in default 2D
  "position":[{"x":0,"y":0,"z":-5}],
  "sprite":true, // implements billboarding using https://threejs.org/docs/#api/en/objects/Sprite - note that this is not compatible with instancing, use billboard:true for instancing
  "additive":true // disable depth write and enable additive blending
});
```

#### 3D image - billboarding

3D Image that faces the camera

```JavaScript
this.loader.addAnimation({
	"image": "jml_fist.png",
  "perspective":"3d", // tells that the image should be in 3D and not in default 2D
  "position":[{"x":0,"y":0,"z":-5}],
  "billboard":true, // spherical billboarding to adjust image orientation to face the camera
  "additive":true // disable depth write and enable additive blending
});
```

#### 3D image instancing / particles

```JavaScript
this.loader.addAnimation({
	"image": "jml_fist.png",
  "perspective":"3d",
  "position":[{"x":0,"y":0,"z":-5}],
  "color":[{"a":0.5}],
  "billboard":true,
  // instancer can be used for static objects, texts and images
  "instancer": {
    "count": 10, // adjust maximum number of instances, i.e. display 10 images of jml_fist.png
    "sort": true, // sort the instances. avoid sorting for better performance unless there is transparency involved in which case this is very much needed
    "runInstanceFunction": (properties) => {
      const i = properties.index;
      const count = properties.count;
      const time = properties.time;
      let object = properties.object;
      let color = properties.color;

      // position instance
      object.position.x = Math.sin(time + i * Math.PI * 2 / count) * 2;
      object.position.y = Math.cos(time + i * Math.PI * 2 / count) * 2;
      object.position.z = Sync.get('coolpositionz');

      // rotate instance
      object.rotation.z = time;

      // change color of instance (color changes supported only with 'image' and 'text', not 'object')
      color.r = 1;
      color.g = 0;
      color.b = 0;
      color.a = (i+1)/count;

      // Change the count between 0 and 10, how many instances are drawn
      properties.count = (Math.sin(time)+1)/2*10;
    }
  }
});
```

#### Custom shaders

Custom shaders can be defined for any meshes (image / 3d object / text).

```JavaScript
this.loader.addAnimation({
  "start": start, "duration": end
  ,"layer": layer
  // _embedded/defaultTransparent.png is a fullscreen 2D transparent image
  ,"image": ["_embedded/defaultTransparent.png"]
  // Use shader file "vignette.fs" with the image
  ,"shader":{"name":"vignette.fs",
    // define / animate the shader uniforms
    "variable":[
     {"name":"fadeStart","value":[() => Math.sin(getSceneTimeFromStart())*0.05+0.55]}
    ,{"name":"fadeEnd","value":[0.8]}
  ]}
  });
```

#### Text drawing examples
Draw 2D text to the screen:
```JavaScript
this.loader.addAnimation({
    "start": 0, "duration": 30
    ,"text":{
      "string":"Here is a 2D text string!"
      ,"name":"font.ttf"
      ,"parameters": {
        //For more parameters,ref. https://threejs.org/docs/#examples/en/geometries/TextGeometry
        "depth":0.5
      }
    }
    ,"scale": [
          {"uniform2d":0.5}
    ]
    ,"color": [
          {"g":0,"b":0}
    ]
    ,"angle": [
           {"degreesZ":0}
          ,{"duration":3, "degreesZ":360}
    ]
});
```

Draw 3D text to the screen:
```JavaScript
this.loader.addAnimation({
     "start": 0, "duration": 30
    ,"text":{"string":"Here is a 3D text string!", "name":"font.ttf", "perspective":"3d"}
    ,"scale": [
          {"x":0.4,"y":0.4}
    ]
    ,"color": [
          {"r":0}
    ]
    ,"position": [
         {"x":-5,"y":0,"z":-10}
    ]
    ,"angle": [
           {"x":1,"y":1,"z":1}
          ,{"duration":3, "degreesX":360,"degreesY":360,"degreesZ":360}
    ]
});
```

#### Use GNU Rocket syncing in an animation

```JavaScript
// define location of GNU Rocket XML file
const settings = new Settings();
settings.demo.sync.rocketFile = 'sync/fallofman.rocket'; // XML file needs to be defined also when trying to start WebSocket connection to GNU Rocket

//Create a GNU Rocket sync pattern but apply only to one variable in the animation
this.loader.addAnimation({
     "start": 0, "duration": 30
    ,"image": "vinyl_label.png"
    ,"angle": [
         {"degreesZ":()=>Sync.get('vinyl.scratch')}
    ]
});
```

It's also possible to use default values if you want defaults prior actual syncing is started, example: `Sync.get('vinyl.scratch', 2.0)` where 2.0 will be used is sync is not having any values yet.

#### Use MIDI for syncing

```JavaScript
// Define handling
Sync.setMidiSync(
  'scratch',
  (event) => {
    DemoEngine.logger.debug(`logging the received event: ${JSON.stringify(event)}`);

    return event.velocity / 127.0; // key velocity normalized to 0.0 - 1.0
  },
  {
    recordingName: 'default', // name of the MIDI recording from which sync uses the data
    single: true,  // by default callback will be array of events, this returns only first element of event array
    onlyNew: true, // returns only new events, if false previous event will be repeated until a new event is encountered
    default: 0, // default return value for callback if there are no new matching MIDI events
    acceptedStatus: ['NOTE_ON'] // defines which MIDI status codes will be passed to the callback
  }
);

//Use the MIDI sync
this.loader.addAnimation({
     "start": 0, "duration": 30
    ,"image": "vinyl_label.png"
    ,"angle": [
         {"degreesZ":()=>Sync.get('scratch') * 360.0}
    ]
});

```

Example event array that sync callback could receive:
```json
[
  {
    "statusLong": "NOTE_ON",
    "status": 144,
    "channel": 9,
    "key": 80,
    "velocity": 73
  },
  {
    "statusLong": "CHANNEL_PRESSURE",
    "status": 208,
    "channel": 9,
    "pressure": 18
  },
  {
    "statusLong": "CHANNEL_PRESSURE",
    "status": 208,
    "channel": 9,
    "pressure": 0
  },
  {
    "statusLong": "NOTE_OFF",
    "status": 128,
    "channel": 9,
    "key": 80,
    "velocity": 0
  }
]
```

#### 3D Objects

```JavaScript
// Play an animation
this.loader.addAnimation({
  "start": start, "duration":end
  "object":{
    "name":"RobotExpressive.glb",
    "animations":  {
      // Plays "Death" animation in loop with small animation weight
      "Death": {"weight":0.1, "timescale":1.0, "enabled":true, "loop":true},
      // Plays "Dance" animation in loop with bigger animation weight. I.e. mainly Dance animation with a bit of Death animation mixed together
      "Dance": {"weight":0.9, "timescale":1.0, "enabled":true, "loop":true}
    }
  }
  ,"position":[{"x":0,"y":0,"z":-10}]
});
```

```JavaScript
// Show static 3D object
this.loader.addAnimation({
   "start": start, "duration":end
  ,"object":"duck.obj"
  ,"position":[{"x":0,"y":0,"z":-10}]
  // Optional function that is called after mesh has loaded
  ,"objectOnLoadFunction":(meshData, animationDefinition) => {
    // meshData example:
    // {
    //   "filename": "duck.obj",
    //   "mesh": [
    //     {
    //       "name": "Object03.001",
    //       "position": {
    //         "array": <typed array>,
    //         "count": 1596
    //       },
    //       "uv": {
    //         "array": <typed array>,
    //         "count": 1596
    //       },
    //       "normal": {
    //         "array": <typed array>,
    //         "count": 1596
    //       }
    //     }
    //   ]
    // }
  }
});
```

##### Object pivoting

```JavaScript
// Display +50% scaled 3D object that rotates by Y axis
this.loader.addAnimation({
  "start": start, "duration":end
  ,"id":"allseeing" // give ID to object so it can be used as a parent
  ,"layer": layer
  ,"object":"obj_allseeing.obj"
  ,"position":[{"x":2,"y":-2,"z":-4}]
  ,"scale":[{"uniform3d":1.5}]
  ,"angle": [{"degreesY":()=>-20*getSceneTimeFromStart(),"degreesZ":0,"degreesX":0}]
});

// this is used to rotate this object's child object to "orbit" the original object 
this.loader.addAnimation({
  "start": start, "duration":end
  ,"parent":"allseeing" // parent object ID, object will utilize matrix of this object. If object has child meshes or bones then you can use them as parent, e.g.,  "allseeing.childmesh" (assuming object has child mesh with name 'childmesh'). NOTE: If the mesh or bone name has a dot (.) in it, the dot is omitted in the name. For example bone "allseeing.leg.L" should be "allseeing.LegL when parenting.
  ,"id": "allseeing2" // unique ID for this object
  ,"layer": layer
  ,"object":null // this is special notation, there is no object but you can do matrix transformations / animations that child objects can inherit
  ,"position":[{"x":2,"y":-2,"z":-4}]
  ,"scale":[{"uniform3d":1.5}]
  ,"angle": [{"degreesY":()=>20*getSceneTimeFromStart(),"degreesZ":0,"degreesX":0}]
});

this.loader.addAnimation({
  "start": start, "duration":end,
  ,"parent":"allseeing2" // parent object ID, object will utilize matrix of this object
  ,"layer": layer
  ,"object":"obj_allseeing.obj"
  ,"angle": [{"degreesX":()=>40*getSceneTimeFromStart(),"degreesY":0,"degreesZ":0}]
  ,"color":[{"r":1,"g":0,"b":0,"a":1}]
});
```

##### Object animation player

```JavaScript
// Dynamically change 3D animation timer
this.loader.addAnimation({
  "start": start, "duration":end
  ,"layer": layer
  ,"object":{
    "name":"animation.glb",
    "time":()=>(Math.sin(getSceneTimeFromStart())+1)/2, // this controls the animation timer dynamically
    "animations": {
      "Take 001":  {"weight":1.0, "timescale":1.0, "enabled":true, "loop":true}
    }
  }
});
```

##### Cubemap

```JavaScript
  this.loader.addAnimation({
    // cubeMap object initializes cubemap as environment map of the object's material
    // You can add settings as parameters inside the property, or go with the defaults from
    // settings.demo.cubeMap
    cubeMap: {
      name: 'cube1' // name of the texture, can be referred to as 'cube1.cube.map' image
    },
    material: {
      type: 'Standard',
      envMap: 'cube1.cube.map', // cubemap texture name
      roughness: 0.1,
      metalness: 0.8
    },
    shape: {
        type: 'SPHERE',
        radius: 2.0,
    }
  });
```

##### Lines

```JavaScript
  this.loader.addAnimation({
    material: {
        linewidth: 20
    },
    shape: {
      type: 'LINE',
      precision: 10, // catmullrom smoothing - precision 1 = no smoothing
      points: [
        { x: -1, y: 0, z: 0 },
        { x: 1, y: 0, z: 0 },
        { x: 1, y: 1, z: 0 },
        { x: 1, y: 1, z: -1 },
        { x: 2, y: 1, z: -1 },
        { x: 3, y: 0, z: 0 },
      ]
    },
    position: {
      x:0,y:0,z:0
    }
  });
```

##### Tube and Spline

```JavaScript
  this.loader.addAnimation({
    shape: {
      type: 'TUBE', // 'SPLINE' takes the same definition
      radius: 0.2,
      radialSegments: 16,
      tubularSegments: 128,
      closed: false,
      points: [
        { x: -1, y: 0, z: 0 },
        { x: 1, y: 0, z: 0 },
        { x: 1, y: 1, z: 0 },
        { x: 2, y: 1, z: -1 },
      ]
    }
  });
```

##### Capsule

```JavaScript
  this.loader.addAnimation({
    shape: {
      type: 'CAPSULE',
      radius: 0.4,
      height: 1.0,
      capSegments: 8,
      radialSegments: 32,
      heightSegments: 1
    }
  });
```

##### Skysphere / skydome

```JavaScript
  this.loader.addAnimation({
    object: '_embedded/testUvMap.png',
    shape: { type: 'SKYSPHERE' },
  });
```

#### Material overrides

Materials have default settings or settings that come from the 3D Model. Material settings can be overridden during loading of demo if needed.

Material documentation for what properties exist: https://threejs.org/docs/#api/en/materials/Material

```JavaScript
// Show static 3D object
this.loader.addAnimation({
   "start": start, "duration":end
  ,"object":"duck.obj"
  ,"position":[{"x":0,"y":0,"z":-10}]
  // Change 3D Object's materials properties
  ,"material":{
    "dithering":true,
    "transparent:":false,
  }
  ,"shader":{
    // extend generated material shader
    "fragmentShaderPrefix":`
      uniform float time;
    `,
    "fragmentShaderSuffix":`
      vec4 color = gl_FragColor;
      color.gb = vec2((sin(time)+1.0)/2.0, 0.0);
      gl_FragColor = color;
    `
  }
});
```

You can also put material override's fragmentShaderPrefix or vertexShaderPrefix to a hotreloadable file previous, example:

funkyColor.fs file:
```c
uniform float time;

void funkyColors() {
  vec4 color = gl_FragColor;
  color.gb = vec2((sin(time)+1.0)/2.0, 0.0);
  gl_FragColor = color;
}
```

```JavaScript
// Show static 3D object
this.loader.addAnimation({
   "start": start, "duration":end
  ,"object":"duck.obj"
  ,"position":[{"x":0,"y":0,"z":-10}]
  // Change 3D Object's materials properties
  ,"material":{
    "dithering":true,
    "transparent:":false,
  }
  ,"shader":{
    "name": "funkyColor.fs"
    "fragmentShaderSuffix":`
      funkyColors();
    `
  }
});
```


##### Generated material's default shaders

Three.js generates shaders for material dynamically. This chapter documents Three.js version 0.163.0 material shaders to gain better understanding how to extend them.

ShaderChunks, or what is being included can be found here: https://github.com/mrdoob/three.js/tree/f75fb41bb09d0abb9d440e83cde3c256ef292e4e/src/renderers/shaders/ShaderChunk

Material vertex shader example:

```c
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <envmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
// this is shader.vertexShaderPrefix injection point
void main() {
#include <uv_vertex>
#include <color_vertex>
#include <morphinstance_vertex>
#include <morphcolor_vertex>
#include <batching_vertex>
#if defined ( USE_ENVMAP ) || defined ( USE_SKINNING )
#include <beginnormal_vertex>
#include <morphnormal_vertex>
#include <skinbase_vertex>
#include <skinnormal_vertex>
#include <defaultnormal_vertex>
#endif
#include <begin_vertex>
#include <morphtarget_vertex>
#include <skinning_vertex>
#include <project_vertex>
#include <logdepthbuf_vertex>
#include <clipping_planes_vertex>
#include <worldpos_vertex>
#include <envmap_vertex>
#include <fog_vertex>
// this is shader.vertexShaderSuffix injection point
}
```

Material fragment shader example:

```c
uniform vec3 diffuse;
uniform float opacity;
#ifndef FLAT_SHADED
varying vec3 vNormal;
#endif
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_pars_fragment>
#include <fog_pars_fragment>
#include <specularmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
// this is shader.fragmentShaderPrefix injection point
void main() {
vec4 diffuseColor = vec4( diffuse, opacity );
#include <clipping_planes_fragment>
#include <logdepthbuf_fragment>
#include <map_fragment>
#include <color_fragment>
#include <alphamap_fragment>
#include <alphatest_fragment>
#include <alphahash_fragment>
#include <specularmap_fragment>
ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
#ifdef USE_LIGHTMAP
vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );
reflectedLight.indirectDiffuse += lightMapTexel.rgb * lightMapIntensity * RECIPROCAL_PI;
#else
reflectedLight.indirectDiffuse += vec3( 1.0 );
#endif
#include <aomap_fragment>
reflectedLight.indirectDiffuse *= diffuseColor.rgb;
vec3 outgoingLight = reflectedLight.indirectDiffuse;
#include <envmap_fragment>
#include <opaque_fragment>
#include <tonemapping_fragment>
#include <colorspace_fragment>
#include <fog_fragment>
#include <premultiplied_alpha_fragment>
#include <dithering_fragment>
// this is shader.fragmentShaderSuffix injection point
}
```

#### Setup camera
Look at origo (0,0,0) from z:10:
```JavaScript
this.loader.addAnimation({
     "start": 0, "duration": 30, "camera": "cam1"
     //where camera is located
     ,"position":[
        {"x":0,"y":0,"z":10}
     ]
     //where camera is looking at
     ,"target":[
        {"x":0,"y":0,"z":0}
     ]
     //camera's up vector
     ,"up":[
        {"x":0,"y":1,"z":0}
     ]
     //camera's perspective setup
     ,"perspective":[
        {"fov":45,"aspect":16/9,"near":1,"far":1000}
     ]
});
```

#### Setup lights

```JavaScript
this.loader.addAnimation({
  "start": start, "duration": duration, "layer": layer,
  "light": {
    "type": "Ambient",
    // animate intensity
    "properties": { "intensity":  ()=>Math.sin(getSceneTimeFromStart())+1.0 },
  },
  "color":[{"r":1.0,"g":1.0,"b":1.0}]
});
```

```JavaScript
this.loader.addAnimation({
  "start": start, "duration": duration, "layer": layer,
  "light": {
    "type": "Directional",
    "properties": { "intensity": 1.0 },
    "castShadow": true, // cast shadows
    // configure shadow properties
    "shadowProperties": {
      "bias": 0.001,
      "radius": 1.0,
      "normalBias": 0.0
    } 
  },
  "color":[{"r":1.0,"g":0.0,"b":0.0}], // red light
  "position":[{"x":2.0,"y":1.0,"z":0.0}], // Directional light that is directioned from position to xyz 0,0,0 
});
```

```JavaScript
this.loader.addAnimation({
  light: {
      type: 'Spot',
      properties: {
        intensity: 2.0,
        distance:0,
        decay:0,
        angle:Math.PI/12
      },
      castShadow: false,
      texture: 'jmlfist.png', // add an optional custom texture to spot light
  },
  position: [{ x: 5, y: 0, z: 0.0 }]
});
```

#### FBO / render to texture example

```JavaScript
this.loader.addAnimation ({"start": start, "duration": end ,"layer": layer, "fbo":{"name":"testFbo2","action":"begin"}});

// ... put here animations that will be rendered to texture ...

this.loader.addAnimation ({"start": start, "duration": end ,"layer": layer, "fbo":{"name":"testFbo2","action":"unbind"}});

// Display the rendered texture
this.loader.addAnimation({
  "start": start, "duration": end,"layer": layer,
  "image": ["testFbo2.color.fbo"]
});
```

#### Mouse cursor movement capture

Mouse cursor may be used for debugging or other purposes. 
To make more complex event handling, add event listeners to the page/HTML canvas and use them for controlling activities: https://developer.mozilla.org/en-US/docs/Web/Events

```JavaScript
let cursorPosition = {x:0,y:0};
this.loader.addAnimation({
  image: 'mouseCursor.png',
  cursor:{onmouseover:(animation)=>{
    console.log(`Mouse position: x: ${animation.cursor.position.x}, y: ${animation.cursor.position.y}`);
    cursorPosition = animation.cursor.position;
  }},
  position:[{x:()=>cursorPosition.x,y:()=>cursorPosition.y}]
});
```

#### Custom JavaScript functions
##### Simple example
Definition in the init method:

```JavaScript
    this.loader.addAnimation({
         "start": 10, "end": 58
        ,"initFunction":(animation)=>{initFunction(animation)}
        ,"runFunction":(animation)=>{drawFunction(animation)}
    });
```

#### Scenes

Concept of scenes can be used to group animations together, scenes can be played then once or multiple times
When scenes are rendered
By default all animations are inside scene named 'main'

```JavaScript
// here's example of putting
this.loader.setScene('fist');

this.loader.addAnimation({
     "start": 0, "duration": 60
    ,"image": "jml_fist.png"
    ,"scale": [
          {"x":1, "y":1}
         ,{"start":2, "duration":1, "x":1, "y":-1}
         ,{"duration":1, "x":-1, "y":-1}
         ,{"duration":1, "x":1, "y":1}
    ]
    ,"color": {
      // Get
      "a": ()=>getSceneVariable().color[0].a
    }
});

// put scene back to 'main' show that any rendering can be displayed
this.loader.setScene('main');
function changeScene(v)  {
  if (v == 1) {
    return  {
      "color":[{"a":()=>0.5+(Math.sin(getSceneTimeFromStart())+1.0)/2.0*0.5}]
    };
  } else {
    return  {
      "color":[{"a":1.0}]
    };
  }
}

// Render 'fist' scene, in this scene the alpha of the jml_fist.png animation fluctuates (according to changeScene function)
this.loader.addAnimation({"start": start, "duration": duration, "layer": layer, "scene":{"name":"fist", "fbo":{"name":"fbo1"}, "variable":()=>changeScene(1)}});
// Draw fist screen FBO to left
this.loader.addAnimation({
  "start": start, "duration": end,"layer": layer,
  "image": ["fbo1.color.fbo"],
  "scale":[{"uniform2d":0.5}],
  "position":[{"x":-0.25,"y":0.0}]
});

// Render 'fist' scene, in this scene the alpha of the jml_fist.png is stable 1.0
this.loader.addAnimation({"duration": duration, "layer": layer, "scene":{"name":"fist", "fbo":{"name":"fbo2"}, "variable":()=>changeScene(2)}});
// Draw fist screen FBO to right
this.loader.addAnimation({
  "start": start, "duration": end,"layer": layer,
  "image": ["fbo2.color.fbo"],
  "scale":[{"uniform2d":0.5}],
  "position":[{"x":0.25,"y":0.0}]
});
```

#### Splitting demo project's JavaScript files

You can split your JavaScript files using `includeFile` function which loads JavaScript asynchronously.

Demo.js content:

```JavaScript
includeFile('file.js'); // asynchronously load file outside init function

Demo.prototype.init = function()
{
  this.someNewFunction();
}
```

file.js content:

```JavaScript
Demo.prototype.someNewFunction = function() {
  alert('here we go');
}
```

#### Global variables

Use `DemoEngine.state` for variables that are shared between animations, functions and JavaScript files. It works like `window`, but it can't conflict with browser or engine variables. The engine clears it when the demo is reloaded or changed.

```JavaScript
DemoEngine.state.beat = 60 / 120; // instead of window.beat = 60 / 120;

Demo.prototype.init = function () {
  this.loader.addAnimation({
    image: 'image.png',
    duration: 8 * DemoEngine.state.beat
  });
};
```

## Exporting animations

### Adding new animations
- Select animated object
- Select animation you wish to add in **Dope Sheet->Action Editor**
- Name animation, if it has some nonsensical default name (just press the name in **Action Editor**
- Press button **Push Down** in **Action Editor** - animation is now added to active armature as **NLA track**
- Export .glb/.gltf and remember to include animations (they are included by default)

### Modifying existing animations
- Import .glb/.gltf
- Select animated object
- Open Nonlinear Animation and select animation you wish to edit
- Press TAB - animation is now active
- Do your changes
- Press TAB again in Nonlinear Animation - no need to push
- Export .glb/.gltf and remember to include animations (they are included by default)

### Additional notes
- It's good idea to have LocRotScale keyframe for all bones, even if they don't have movement. Not having keyframe data can lead to weird behavior, if file has multiple animations.

## Gamma correction
- Use the nice tool from [Mercury](http://mercury.sexy/calibration02.png)
