const BOUNDARY = '----odin-test-boundary';

/**
 * Vitest's jsdom environment swaps in jsdom's `FormData` and `File`, which Node's `fetch` can't
 * send (and Vitest's own conversion loses the file's bytes under jsdom 31), so a multipart
 * upload such as the avatar would fail before reaching MSW. This wraps `fetch` to encode a
 * `FormData` body as a multipart string itself. Text only: test files hold ASCII stand-ins for
 * image bytes. A handler reads it with `request.text()`: Node's `request.formData()` can't build
 * the file parts either, since it creates them with the global (jsdom) `File`.
 */
export function sendFormDataAsMultipartText(): void {
  const baseFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    if (!(init?.body instanceof FormData)) return baseFetch(input, init);
    const headers = new Headers(init.headers);
    headers.set('Content-Type', `multipart/form-data; boundary=${BOUNDARY}`);
    return baseFetch(input, { ...init, headers, body: await encode(init.body) });
  };
}

async function encode(form: FormData): Promise<string> {
  const parts = await Promise.all(
    [...form.entries()].map(async ([name, value]) => {
      const head =
        typeof value === 'string'
          ? `Content-Disposition: form-data; name="${name}"`
          : `Content-Disposition: form-data; name="${name}"; filename="${value.name}"\r\n` +
            `Content-Type: ${value.type || 'application/octet-stream'}`;
      const content = typeof value === 'string' ? value : await value.text();
      return `--${BOUNDARY}\r\n${head}\r\n\r\n${content}\r\n`;
    }),
  );
  return `${parts.join('')}--${BOUNDARY}--\r\n`;
}
