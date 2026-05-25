import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.join(__dirname, 'public');
const env = {
  ...loadEnv(path.join(__dirname, '.env')),
  ...process.env,
};

const config = {
  host: env.HOST || '127.0.0.1',
  port: Number(env.PORT || '3000'),
  requestTimeoutMs: Number(env.REQUEST_TIMEOUT_MS || '600000'),
  bodyLimitBytes: Number(env.BODY_LIMIT_BYTES || `${50 * 1024 * 1024}`),
  providers: {
    openai: {
      label: 'OpenAI',
      apiKey: env.OPENAI_API_KEY || '',
      model: env.OPENAI_MODEL || 'gpt-4.1-mini',
      maxOutputTokens: Number(env.OPENAI_MAX_OUTPUT_TOKENS || '16000'),
    },
    claude: {
      label: 'Claude',
      apiKey: env.ANTHROPIC_API_KEY || '',
      model: env.ANTHROPIC_MODEL || 'claude-3-7-sonnet-latest',
      maxOutputTokens: Number(env.ANTHROPIC_MAX_OUTPUT_TOKENS || '8192'),
    },
    gemini: {
      label: 'Gemini',
      apiKey: env.GEMINI_API_KEY || '',
      model: env.GEMINI_MODEL || 'gemini-2.5-flash',
      maxOutputTokens: Number(env.GEMINI_MAX_OUTPUT_TOKENS || '16384'),
    },
  },
};

const server = createServer(async (request, response) => {
  try {
    if (request.method === 'GET' && request.url === '/api/config') {
      return sendJson(response, 200, {
        providers: Object.fromEntries(
          Object.entries(config.providers).map(([id, provider]) => [
            id,
            {
              label: provider.label,
              model: provider.model,
              enabled: Boolean(provider.apiKey),
            },
          ]),
        ),
      });
    }

    if (request.method === 'POST' && request.url === '/api/ocr') {
      const body = await readJsonBody(request);
      const result = await runOcr(body);
      return sendJson(response, 200, result);
    }

    if (request.method === 'GET') {
      await serveStaticFile(request.url || '/', response);
      return;
    }

    sendJson(response, 404, { error: 'Not found' });
  } catch (error) {
    const status = error.statusCode || 500;
    sendJson(response, status, {
      error: error.message || 'Unexpected error',
    });
  }
});

if (env.NO_LISTEN !== '1') {
  server.listen(config.port, config.host, () => {
    console.log(`Natural AI OCR is running on http://${config.host}:${config.port}`);
  });
}

server.requestTimeout = config.requestTimeoutMs;
server.headersTimeout = Math.max(config.requestTimeoutMs + 5000, 65000);
server.keepAliveTimeout = 65000;

async function serveStaticFile(urlPath, response) {
  const requestPath = urlPath === '/' ? '/index.html' : urlPath;
  const safePath = path.normalize(requestPath).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(publicDir, safePath);
  let content;

  try {
    content = await readFile(filePath);
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw createHttpError(404, 'Not found');
    }
    throw error;
  }

  response.writeHead(200, { 'Content-Type': getContentType(filePath) });
  response.end(content);
}

async function runOcr(body) {
  const providerId = String(body.provider || '').trim();
  const fileName = String(body.fileName || '').trim();
  const mimeType = normalizeMimeType(String(body.mimeType || '').trim(), fileName);
  const base64 = String(body.base64 || '').trim();

  if (!providerId || !config.providers[providerId]) {
    throw createHttpError(400, 'Unknown provider');
  }
  if (!fileName || !base64) {
    throw createHttpError(400, 'File data is missing');
  }
  if (!isSupportedMimeType(mimeType)) {
    throw createHttpError(400, 'Unsupported file type');
  }

  const provider = config.providers[providerId];
  if (!provider.apiKey) {
    throw createHttpError(
      400,
      `${provider.label} API key is not configured in .env`,
    );
  }

  const prompt =
    'You are an OCR engine. Extract all readable text from the provided file completely. ' +
    'Do not omit, summarize, shorten, or skip repeated sections. ' +
    'Preserve the reading order, paragraphs, tables, and line breaks as much as possible. ' +
    'If the file is long, continue until the full text is exhausted. ' +
    'Return only the extracted text.';

  if (providerId === 'openai') {
    return requestOpenAi({
      apiKey: provider.apiKey,
      model: provider.model,
      maxOutputTokens: provider.maxOutputTokens,
      prompt,
      fileName,
      mimeType,
      base64,
    });
  }
  if (providerId === 'claude') {
    return requestClaude({
      apiKey: provider.apiKey,
      model: provider.model,
      maxOutputTokens: provider.maxOutputTokens,
      prompt,
      fileName,
      mimeType,
      base64,
    });
  }
  return requestGemini({
    apiKey: provider.apiKey,
    model: provider.model,
    maxOutputTokens: provider.maxOutputTokens,
    prompt,
    mimeType,
    base64,
  });
}

async function requestOpenAi({ apiKey, model, maxOutputTokens, prompt, fileName, mimeType, base64 }) {
  const content = [
    { type: 'input_text', text: prompt },
  ];

  if (mimeType === 'application/pdf') {
    content.push({
      type: 'input_file',
      filename: fileName,
      file_data: `data:${mimeType};base64,${base64}`,
    });
  } else {
    content.push({
      type: 'input_image',
      image_url: `data:${mimeType};base64,${base64}`,
      detail: 'high',
    });
  }

  const apiResponse = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    signal: AbortSignal.timeout(config.requestTimeoutMs),
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      max_output_tokens: maxOutputTokens,
      input: [
        {
          role: 'user',
          content,
        },
      ],
    }),
  });

  const payload = await readApiResponse(apiResponse);
  return {
    provider: 'openai',
    model,
    text: extractOpenAiText(payload),
  };
}

async function requestClaude({ apiKey, model, maxOutputTokens, prompt, fileName, mimeType, base64 }) {
  const content = [];

  if (mimeType === 'application/pdf') {
    content.push({
      type: 'document',
      source: {
        type: 'base64',
        media_type: mimeType,
        data: base64,
      },
      title: fileName,
    });
  } else {
    content.push({
      type: 'image',
      source: {
        type: 'base64',
        media_type: mimeType,
        data: base64,
      },
    });
  }

  content.push({
    type: 'text',
    text: prompt,
  });

  const apiResponse = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    signal: AbortSignal.timeout(config.requestTimeoutMs),
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: maxOutputTokens,
      messages: [
        {
          role: 'user',
          content,
        },
      ],
    }),
  });

  const payload = await readApiResponse(apiResponse);
  return {
    provider: 'claude',
    model,
    text: extractClaudeText(payload),
  };
}

async function requestGemini({ apiKey, model, maxOutputTokens, prompt, mimeType, base64 }) {
  const endpoint =
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const apiResponse = await fetch(endpoint, {
    method: 'POST',
    signal: AbortSignal.timeout(config.requestTimeoutMs),
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            {
              inline_data: {
                mime_type: mimeType,
                data: base64,
              },
            },
            {
              text: prompt,
            },
          ],
        },
      ],
      generationConfig: {
        maxOutputTokens: maxOutputTokens,
      },
    }),
  });

  const payload = await readApiResponse(apiResponse);
  return {
    provider: 'gemini',
    model,
    text: extractGeminiText(payload),
  };
}

function extractOpenAiText(payload) {
  if (typeof payload.output_text === 'string' && payload.output_text.trim()) {
    return payload.output_text.trim();
  }

  const texts = [];
  for (const item of payload.output || []) {
    for (const content of item.content || []) {
      if (content.type === 'output_text' && content.text) {
        texts.push(content.text);
      }
    }
  }
  return texts.join('\n').trim();
}

function extractClaudeText(payload) {
  return (payload.content || [])
    .filter((item) => item.type === 'text' && item.text)
    .map((item) => item.text)
    .join('\n')
    .trim();
}

function extractGeminiText(payload) {
  return (payload.candidates || [])
    .flatMap((candidate) => candidate.content?.parts || [])
    .filter((part) => typeof part.text === 'string')
    .map((part) => part.text)
    .join('\n')
    .trim();
}

async function readApiResponse(apiResponse) {
  const payload = await apiResponse.json().catch(() => ({}));
  if (!apiResponse.ok) {
    const message =
      payload.error?.message ||
      payload.error?.details ||
      payload.message ||
      'Upstream API request failed';
    throw createHttpError(apiResponse.status, String(message));
  }
  return payload;
}

async function readJsonBody(request) {
  const chunks = [];
  let size = 0;

  for await (const chunk of request) {
    size += chunk.length;
    if (size > config.bodyLimitBytes) {
      throw createHttpError(413, 'Request body is too large');
    }
    chunks.push(chunk);
  }

  if (chunks.length === 0) {
    throw createHttpError(400, 'Request body is empty');
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw createHttpError(400, 'Invalid JSON body');
  }
}

function normalizeMimeType(mimeType, fileName) {
  if (mimeType) {
    return mimeType;
  }

  const lowerName = fileName.toLowerCase();
  if (lowerName.endsWith('.pdf')) {
    return 'application/pdf';
  }
  if (lowerName.endsWith('.png')) {
    return 'image/png';
  }
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) {
    return 'image/jpeg';
  }
  if (lowerName.endsWith('.webp')) {
    return 'image/webp';
  }
  if (lowerName.endsWith('.gif')) {
    return 'image/gif';
  }
  return mimeType;
}

function isSupportedMimeType(mimeType) {
  return new Set([
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
  ]).has(mimeType);
}

function getContentType(filePath) {
  if (filePath.endsWith('.html')) {
    return 'text/html; charset=utf-8';
  }
  if (filePath.endsWith('.css')) {
    return 'text/css; charset=utf-8';
  }
  if (filePath.endsWith('.js')) {
    return 'application/javascript; charset=utf-8';
  }
  return 'application/octet-stream';
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
  });
  response.end(JSON.stringify(payload));
}

function createHttpError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function loadEnv(filePath) {
  try {
    const source = readFileSync(filePath, 'utf8');
    return parseEnv(source);
  } catch {
    return {};
  }
}

function parseEnv(source) {
  const result = {};
  for (const rawLine of source.split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }

    const separator = line.indexOf('=');
    if (separator === -1) {
      continue;
    }

    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith('\'') && value.endsWith('\''))
    ) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}
