importScripts('cad.js');
onmessage = (e) => {
  try {
    postMessage({ model: reconstruct(e.data) });
  } catch (err) {
    postMessage({ error: err.message });
  }
};
