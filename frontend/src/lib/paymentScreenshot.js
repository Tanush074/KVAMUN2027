import axios from "axios";

const CLOUD = process.env.REACT_APP_CLOUDINARY_CLOUD_NAME;
const PRESET = process.env.REACT_APP_CLOUDINARY_UPLOAD_PRESET;

export const isScreenshotUploadConfigured = Boolean(CLOUD && PRESET);

const MAX_SOURCE_BYTES = 10 * 1024 * 1024;
const MAX_DATA_URL_LENGTH = 1_900_000;
const MAX_EDGE = 1800;

const loadImage = (file) =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read this image. Please choose a JPG, PNG or WebP screenshot."));
    };
    img.src = url;
  });

const render = (img, scale, quality) => {
  const width = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
  const height = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not prepare this image. Please try another screenshot.");
  // JPEG has no transparency, so fill white for transparent PNG screenshots.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL("image/jpeg", quality);
};

export async function preparePaymentScreenshot(file) {
  if (!file) throw new Error("Please choose a payment screenshot.");
  if (!file.type || !file.type.startsWith("image/")) {
    throw new Error("Please choose an image file (JPG, PNG or WebP).");
  }
  if (file.size > MAX_SOURCE_BYTES) {
    throw new Error("Image must be under 10 MB.");
  }
  const img = await loadImage(file);
  const sourceWidth = img.naturalWidth || img.width;
  const sourceHeight = img.naturalHeight || img.height;
  if (!sourceWidth || !sourceHeight) {
    throw new Error("Could not read this image. Please choose another screenshot.");
  }

  let scale = Math.min(1, MAX_EDGE / Math.max(sourceWidth, sourceHeight));
  for (let attempt = 0; attempt < 5; attempt += 1) {
    let quality = 0.82;
    let dataUrl = render(img, scale, quality);
    while (dataUrl.length > MAX_DATA_URL_LENGTH && quality > 0.5) {
      quality -= 0.07;
      dataUrl = render(img, scale, quality);
    }
    if (dataUrl.length <= MAX_DATA_URL_LENGTH) return dataUrl;
    scale *= 0.8;
  }
  throw new Error("Could not prepare this image. Please try another screenshot.");
}

export async function uploadPaymentScreenshot(file, filename = "KVAMUN-payment-screenshot.jpg") {
  if (!isScreenshotUploadConfigured) {
    const error = new Error("Payment screenshot upload is not configured.");
    error.code = "UPLOAD_NOT_CONFIGURED";
    throw error;
  }
  const dataUrl = await preparePaymentScreenshot(file);
  const blob = await (await fetch(dataUrl)).blob();
  const form = new FormData();
  form.append("file", blob, filename);
  form.append("upload_preset", PRESET);
  let data;
  try {
    ({ data } = await axios.post(`https://api.cloudinary.com/v1_1/${CLOUD}/image/upload`, form));
  } catch {
    const error = new Error("Screenshot upload failed. Please check your connection and try again.");
    error.code = "UPLOAD_FAILED";
    throw error;
  }
  if (!data?.secure_url || !String(data.secure_url).startsWith("https://")) {
    const error = new Error("Screenshot upload failed. Please try again.");
    error.code = "UPLOAD_FAILED";
    throw error;
  }
  return data.secure_url;
}
