/* The thread that does the reading. It is shut off from the network before a line of the library runs. */
'use strict';

const net = require('node:net');

const offline = () => {
  throw new Error('The picture reader has no internet');
};
net.Socket.prototype.connect = offline;
globalThis.fetch = offline;

require('tesseract.js/src/worker-script/node/index.js');
