const Jimp = require('jimp');
const path = require('path');

const REQUEST_TIMEOUT_MS = 10000;
const MAX_NAME_RETRIES = 3;
const ID_PATTERN = /^\d+$/;
const URL_PATTERN = /roblox\.com\/catalog\/(\d+)/;

function extractClothingId(raw) {
  raw = raw.trim();
  const urlMatch = raw.match(URL_PATTERN);
  if (urlMatch) return urlMatch[1];
  if (ID_PATTERN.test(raw)) return raw;
  return null;
}

async function fetchWithTimeout(url, opts = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...opts, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchAssetXml(clothingId) {
  const url = `https://assetdelivery.roblox.com/v1/asset/?id=${encodeURIComponent(clothingId)}`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) throw new Error(`Failed to fetch asset (status ${res.status})`);
  return await res.text();
}

function extractNewId(xml) {
  const match = xml.match(/<url>.*?\?id=(\d+)<\/url>/);
  if (!match) throw new Error('Could not find an image reference inside that asset.');
  return match[1];
}

async function fetchImageBuffer(imageId) {
  const url = `https://assetdelivery.roblox.com/v1/asset/?id=${encodeURIComponent(imageId)}`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) throw new Error(`Failed to fetch image (status ${res.status})`);
  const arrayBuffer = await res.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

async function fetchItemName(itemId) {
  const url = `https://economy.roblox.com/v2/assets/${encodeURIComponent(itemId)}/details`;
  for (let attempt = 0; attempt < MAX_NAME_RETRIES; attempt++) {
    try {
      const res = await fetchWithTimeout(url);
      if (res.ok) {
        const data = await res.json();
        return data.Name || 'Unknown';
      }
    } catch (e) {
      // network hiccup — fall through to retry backoff below
    }
    await new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1)));
  }
  return 'Unknown';
}

exports.handler = async (event) => {
  const idOrUrl = event.queryStringParameters && event.queryStringParameters.id;
  if (!idOrUrl) {
    return {
      statusCode: 400,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Missing "id" query parameter.' }),
    };
  }

  const clothingId = extractClothingId(idOrUrl);
  if (!clothingId) {
    return {
      statusCode: 400,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: "That doesn't look like a valid clothing ID or catalog URL." }),
    };
  }

  try {
    const xml = await fetchAssetXml(clothingId);
    const newId = extractNewId(xml);
    const imageBuffer = await fetchImageBuffer(newId);
    const itemName = await fetchItemName(newId);

    let image = await Jimp.read(imageBuffer);

    const templatePath = path.join(__dirname, 'assets', 'template.png');
    try {
      let template = await Jimp.read(templatePath);
      if (template.bitmap.width !== image.bitmap.width || template.bitmap.height !== image.bitmap.height) {
        template = template.clone().resize(image.bitmap.width, image.bitmap.height);
      }
      image = image.composite(template, 0, 0);
    } catch (e) {
      console.warn('template.png missing or unreadable, sending image without overlay:', e.message);
    }

    const outBuffer = await image.getBufferAsync(Jimp.MIME_PNG);

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: itemName,
        id: clothingId,
        image: outBuffer.toString('base64'),
      }),
    };
  } catch (err) {
    return {
      statusCode: 502,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: err.message || 'Something went wrong fetching that item.' }),
    };
  }
};
