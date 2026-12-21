// Load the same language data while Tesseract starts its selected WASM engine.
const languageUrl = new URL("./eng.traineddata.gz", self.location.href).href;
const fetchAsset = self.fetch.bind(self);
let prefetchedLanguage = fetchAsset(languageUrl).catch(() => null);

self.fetch = async (resource, options) => {
  if (resource === languageUrl && prefetchedLanguage) {
    const pending = prefetchedLanguage;
    prefetchedLanguage = null;
    const response = await pending;
    if (response?.ok) return response;
  }
  return fetchAsset(resource, options);
};

self.importScripts("./worker.min.js");
