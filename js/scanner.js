// Camera barcode scanner. Safari has no built-in barcode reader, so frames
// are decoded with zxing-wasm (vendor/zxing), loaded only when first needed.

const FORMATS = ['EAN13', 'EAN8', 'UPCA', 'UPCE'];
const FRAME_INTERVAL_MS = 120;

let zxing = null;

function loadZxing() {
  if (zxing) return zxing;
  zxing = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'vendor/zxing/zxing-reader.js';
    script.onload = async () => {
      try {
        const wasmUrl = new URL('vendor/zxing/zxing_reader.wasm', document.baseURI).href;
        await window.ZXingWASM.prepareZXingModule({
          overrides: { locateFile: (path, prefix) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) },
          fireImmediately: true,
        });
        resolve(window.ZXingWASM);
      } catch (err) {
        reject(err);
      }
    };
    script.onerror = () => reject(new Error('Could not load the barcode reader.'));
    document.head.append(script);
  });
  zxing.catch(() => { zxing = null; });
  return zxing;
}

// Decode one image (ImageData or Blob). Returns the barcode digits or null.
export async function decodeImage(image) {
  const z = await loadZxing();
  const results = await z.readBarcodes(image, { formats: FORMATS, tryHarder: true, maxNumberOfSymbols: 1 });
  return results.find((r) => r.isValid && r.text)?.text ?? null;
}

export function cameraErrorMessage(err) {
  switch (err?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Camera access was not allowed. To allow it, go to Settings, Safari, Camera. Or type the barcode number below.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'No camera was found. Type the barcode number below instead.';
    case 'NotReadableError':
      return 'The camera is in use by another app. Close it and try again, or type the barcode number below.';
    default:
      return 'The camera could not be started. Type the barcode number below instead.';
  }
}

// Start the camera in the given <video> and call onCode(digits) once a
// barcode is read. Returns a function that stops the camera.
export async function startScanner(video, onCode) {
  if (!navigator.mediaDevices?.getUserMedia) {
    const err = new Error('No camera API');
    err.name = 'NotFoundError';
    throw err;
  }
  const [stream] = await Promise.all([
    navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
    }),
    loadZxing(),
  ]);

  let stopped = false;
  let timer = null;
  const stop = () => {
    stopped = true;
    clearTimeout(timer);
    for (const track of stream.getTracks()) track.stop();
    video.srcObject = null;
  };

  video.setAttribute('playsinline', '');
  video.muted = true;
  video.srcObject = stream;
  await video.play().catch(() => {});

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  const tick = async () => {
    if (stopped) return;
    const w = video.videoWidth;
    const h = video.videoHeight;
    if (w && h) {
      // Read the middle band of the frame, where the guide box is.
      const bandH = Math.round(h * 0.6);
      canvas.width = w;
      canvas.height = bandH;
      ctx.drawImage(video, 0, Math.round((h - bandH) / 2), w, bandH, 0, 0, w, bandH);
      try {
        const code = await decodeImage(ctx.getImageData(0, 0, w, bandH));
        if (code && !stopped) {
          stop();
          onCode(code);
          return;
        }
      } catch {
        // A frame that cannot be decoded is simply skipped.
      }
    }
    timer = setTimeout(tick, FRAME_INTERVAL_MS);
  };
  tick();
  return stop;
}
