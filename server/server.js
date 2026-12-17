// SewaGuide web server, version 0.
// It does three things:
//   1. Serves the website (the files in /web) and the shared checklist engine.
//   2. Gives public content (services, questions, documents) through a read-only API.
//   3. Accepts optional "report a problem" messages (service id and a short comment only).
//
// It NEVER receives personal details. The website keeps those in the user's own browser.
// It uses only Node's built-in modules, so there is nothing to install.

const http = require('node:http');
const fsp = require('node:fs/promises');
const path = require('node:path');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const SECURITY_HEADERS = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; " +
    "img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

const MAX_BODY_BYTES = 2048;
const HARD_LIMIT_BYTES = 1000000;
const ID_PATTERN = /^[a-z0-9-]{1,60}$/;

function sendJson(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': MIME['.json'],
    'Cache-Control': 'no-store',
  });
  res.end(text);
}

function sendText(res, status, text) {
  res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(text);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > HARD_LIMIT_BYTES) {
        req.destroy(); // far too big: stop reading altogether
        return;
      }
      if (size <= MAX_BODY_BYTES) chunks.push(chunk); // bigger than allowed: read and throw away
    });
    req.on('end', () => {
      if (size > MAX_BODY_BYTES) reject(new Error('Too large'));
      else resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', reject);
  });
}

async function readServiceFile(contentDir, id) {
  const text = await fsp.readFile(path.join(contentDir, id + '.json'), 'utf8');
  return JSON.parse(text);
}

function createServer({ webRoot, contentDir, dataDir, engineFile, log = () => {} }) {
  const webRootResolved = path.resolve(webRoot);

  async function handleApi(req, res, pathname) {
    if (pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, { status: 'ok' });
    }

    if (pathname === '/api/services' && req.method === 'GET') {
      const names = (await fsp.readdir(contentDir)).filter((n) => n.endsWith('.json'));
      const list = [];
      for (const name of names) {
        const id = name.slice(0, -5);
        if (!ID_PATTERN.test(id)) continue;
        const service = await readServiceFile(contentDir, id);
        list.push({ id: service.id, name_en: service.name_en, name_ne: service.name_ne });
      }
      return sendJson(res, 200, list);
    }

    const serviceMatch = pathname.match(/^\/api\/services\/([a-z0-9-]{1,60})$/);
    if (serviceMatch && req.method === 'GET') {
      try {
        return sendJson(res, 200, await readServiceFile(contentDir, serviceMatch[1]));
      } catch (error) {
        return sendJson(res, 404, { error: 'Service not found' });
      }
    }

    if (pathname === '/api/report' && req.method === 'POST') {
      let report;
      try {
        report = JSON.parse(await readBody(req));
      } catch (error) {
        return sendJson(res, 400, { error: 'Invalid or too large request' });
      }

      const serviceId = report && report.serviceId;
      const comment = report && typeof report.comment === 'string' ? report.comment.trim() : '';
      if (typeof serviceId !== 'string' || !ID_PATTERN.test(serviceId)) {
        return sendJson(res, 400, { error: 'Invalid service' });
      }
      if (comment.length < 1 || comment.length > 500) {
        return sendJson(res, 400, { error: 'Comment must be 1 to 500 characters' });
      }

      await fsp.mkdir(dataDir, { recursive: true });
      const line = JSON.stringify({ time: new Date().toISOString(), serviceId, comment }) + '\n';
      await fsp.appendFile(path.join(dataDir, 'reports.jsonl'), line, 'utf8');
      return sendJson(res, 201, { ok: true });
    }

    return sendJson(res, 404, { error: 'Not found' });
  }

  async function handleStatic(req, res, pathname) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendText(res, 405, 'Method not allowed');
    }

    let filePath;
    if (pathname === '/shared/engine.js') {
      filePath = path.resolve(engineFile);
    } else {
      const requested = pathname === '/' ? '/index.html' : pathname;
      filePath = path.resolve(path.join(webRootResolved, requested));
      // Never serve anything outside the web folder.
      if (!filePath.startsWith(webRootResolved + path.sep)) {
        return sendText(res, 404, 'Not found');
      }
    }

    try {
      const data = await fsp.readFile(filePath);
      const type = MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
      res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': type, 'Cache-Control': 'no-cache' });
      res.end(req.method === 'HEAD' ? undefined : data);
    } catch (error) {
      sendText(res, 404, 'Not found');
    }
  }

  return http.createServer(async (req, res) => {
    // Log only the method, path and status. No IP address, no request body.
    let pathname = '/';
    res.on('finish', () => log(req.method + ' ' + pathname + ' ' + res.statusCode));

    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    } catch (error) {
      return sendText(res, 400, 'Bad request');
    }

    try {
      if (pathname.startsWith('/api/')) {
        await handleApi(req, res, pathname);
      } else {
        await handleStatic(req, res, pathname);
      }
    } catch (error) {
      if (!res.headersSent) sendJson(res, 500, { error: 'Server error' });
    }
  });
}

module.exports = { createServer };

// Start the server when this file is run directly:  node server/server.js
if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || '127.0.0.1';
  const root = path.join(__dirname, '..');
  const server = createServer({
    webRoot: path.join(root, 'web'),
    contentDir: path.join(root, 'content'),
    dataDir: path.join(__dirname, 'data'),
    engineFile: path.join(root, 'src', 'core', 'engine.js'),
    log: (line) => console.log(line),
  });
  server.listen(port, host, () => {
    console.log('SewaGuide web server: http://' + host + ':' + port);
  });
}
