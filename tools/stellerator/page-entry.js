'use strict';

// The page's side of the 6502.ts backend: the WebGL video driver that comes with 6502.ts, which
// provides the screen effects (TV signal filter, phosphor glow, scanlines, gamma, quasi-integer
// scaling).
// The driver draws into an off-screen canvas; public/index.html copies that onto the visible
// canvas after each draw, so the visible canvas keeps one 2D context for both emulator backends.
//
// Exposes window.StelleratorVideo. Build: `npm run build:stellerator` (tools/stellerator/build.js).

const Video = require('6502.ts/lib/web/driver/Video').default;
const {Event} = require('microevent.ts');

// Effects apply when the driver is created, so a change builds a fresh driver.
const create = (config) => {
  const canvas = document.createElement('canvas');
  const newFrame = new Event();
  const endpoint = {
    width: 160,
    height: 220,
    getWidth() {
      return this.width;
    },
    getHeight() {
      return this.height;
    },
    newFrame,
  };
  const video = new Video(canvas, config);
  // The driver fits the picture into a 4:3 box inside its canvas; public/index.html already sizes the canvas to the picture's
  // proportions (the 2600's 160 color clocks, the 7800's 320 pixels at half a clock, by the lines the frame has), so the picture fills
  // it, the same as without effects. (With the 4:3 box, the 7800's 320x240 frame was drawn shorter, with black bars above and below.)
  video._createVertexCoordinateBuffer = function() {
    if (!this._gl) return;
    const gl = this._gl;
    this._vertexCoordinateBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this._vertexCoordinateBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([1, 1, -1, 1, 1, -1, -1, -1]), gl.STATIC_DRAW);
  };
  video.init();
  video.bind(endpoint);
  let closed = false;

  return {
    canvas,
    // pixels: an ArrayBuffer of width * height RGBA pixels.
    push(width, height, pixels) {
      if (closed) return;
      if (width !== endpoint.width || height !== endpoint.height) {
        endpoint.width = width;
        endpoint.height = height;
        video.unbind();
        video.bind(endpoint);
      }
      const data = new ImageData(new Uint8ClampedArray(pixels), width, height);
      newFrame.dispatch({get: () => data, adopt() {}, release() {}, dispose() {}});
    },
    // Size in CSS pixels; the driver multiplies by the device pixel ratio.
    resize(width, height) {
      if (!closed) video.resize(width, height);
    },
    close() {
      closed = true;
      video.close();
    },
  };
};

window.StelleratorVideo = {create};
