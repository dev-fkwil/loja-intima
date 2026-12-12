'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const LEGACY_UPLOAD_DIR = path.join(PUBLIC, 'uploads');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const ADMIN_FILE = path.join(DATA_DIR, 'admin.json');
const PORT = Number(process.env.PORT || 3000);
const SESSION_COOKIE = 'loja_admin_session';
const sessions = new Map();
const loginAttempts = new Map();

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
fs.mkdirSync(LEGACY_UPLOAD_DIR, { recursive: true });
// Migra fotos da versão local antiga para a pasta persistente, sem sobrescrever arquivos.
for (const name of fs.readdirSync(LEGACY_UPLOAD_DIR)) {
  if (name === '.gitkeep') continue;
  const source = path.join(LEGACY_UPLOAD_DIR, name);
  const destination = path.join(UPLOAD_DIR, name);
  if (fs.statSync(source).isFile() && !fs.existsSync(destination)) fs.copyFileSync(source, destination);
}

const initialDb = {
  store: {
    name: 'Sua Loja',
    tagline: 'Conforto, beleza e cuidado em cada detalhe.',
    owner: 'Grete Soares Valério',
    phone: '17 988381891',
    address: 'Giuseppe Zuliane, 445 - Harmonia',
    deliveryInfo: 'Consulte as opções e os valores de entrega pelo WhatsApp.'
  },
  products: [],
  orders: []
};

if (!fs.existsSync(DB_FILE)) fs.writeFileSync(DB_FILE, JSON.stringify(initialDb, null, 2));
if (!fs.existsSync(ADMIN_FILE)) {
  const password = process.env.ADMIN_PASSWORD || (process.env.NODE_ENV === 'production' ? '' : 'admin123');
  if (!password) throw new Error('Defina ADMIN_PASSWORD nas variáveis da hospedagem antes de iniciar em produção.');
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  fs.writeFileSync(ADMIN_FILE, JSON.stringify({ salt, hash }, null, 2));
}

function readDb() {
  try {
    const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    return {
      store: { ...initialDb.store, ...(parsed.store || {}) },
      products: Array.isArray(parsed.products) ? parsed.products : [],
      orders: Array.isArray(parsed.orders) ? parsed.orders : []
    };
  } catch (error) {
    console.error('Falha ao ler data/db.json:', error.message);
    return structuredClone(initialDb);
  }
}

function saveDb(db) {
  const temp = `${DB_FILE}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(db, null, 2));
  fs.renameSync(temp, DB_FILE);
}

function sendJson(res, status, payload, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders
  });
  res.end(JSON.stringify(payload));
}

function readBody(req, limit = 4 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let body = '';
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('O arquivo enviado é muito grande.'), { status: 413 }));
        req.destroy();
        return;
      }
      body += chunk;
    });
    req.on('end', () => {
      if (!body) return resolve({});
      try { resolve(JSON.parse(body)); }
      catch { reject(Object.assign(new Error('Dados inválidos.'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

function cookieValue(req, name) {
  const cookieHeader = req.headers.cookie || '';
  for (const part of cookieHeader.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

function requireAdmin(req, res) {
  const sid = cookieValue(req, SESSION_COOKIE);
  if (!sid || !sessions.has(sid)) {
    sendJson(res, 401, { error: 'Faça login para continuar.' });
    return false;
  }
  sessions.get(sid).lastSeen = Date.now();
  return true;
}

function cleanText(value, max = 500) {
  return String(value ?? '').trim().slice(0, max);
}

function asMoney(value, field) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > 10000000) {
    throw Object.assign(new Error(`Valor inválido em ${field}.`), { status: 400 });
  }
  return Math.round(number * 100) / 100;
}

function passwordMatches(password) {
  const saved = JSON.parse(fs.readFileSync(ADMIN_FILE, 'utf8'));
  const candidate = crypto.scryptSync(password, saved.salt, 64);
  const expected = Buffer.from(saved.hash, 'hex');
  return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
}

function savePassword(password) {
  if (password.length < 8) throw Object.assign(new Error('A nova senha precisa ter pelo menos 8 caracteres.'), { status: 400 });
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  fs.writeFileSync(ADMIN_FILE, JSON.stringify({ salt, hash }, null, 2));
  sessions.clear();
}

function imageExtension(mime) {
  return ({ 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' })[mime] || null;
}

function saveImage(dataUrl) {
  if (!dataUrl) return '';
  const match = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) throw Object.assign(new Error('Envie uma imagem JPG, PNG, WEBP ou GIF válida.'), { status: 400 });
  const ext = imageExtension(match[1]);
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > 2 * 1024 * 1024) throw Object.assign(new Error('A imagem deve ter no máximo 2 MB.'), { status: 400 });
  const filename = `${crypto.randomUUID()}${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, filename), buffer);
  return `/uploads/${filename}`;
}

function safeProductInput(body, previous = null) {
  const name = cleanText(body.name, 100);
  if (!name) throw Object.assign(new Error('Informe o nome do produto.'), { status: 400 });
  const imageUrl = body.imageData ? saveImage(body.imageData) : cleanText(body.imageUrl || previous?.imageUrl || '', 500);
  return {
    id: previous?.id || crypto.randomUUID(),
    name,
    category: cleanText(body.category, 60) || 'Sem categoria',
    description: cleanText(body.description, 600),
    price: asMoney(body.price, 'preço'),
    cost: asMoney(body.cost || 0, 'custo'),
    imageUrl,
    active: body.active !== false,
    createdAt: previous?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

function dashboardData(db) {
  const validOrders = db.orders.filter(order => order.status !== 'cancelado');
  const revenue = validOrders.reduce((sum, order) => sum + order.total, 0);
  const costs = validOrders.reduce((sum, order) => sum + order.items.reduce((sub, item) => sub + item.unitCost * item.quantity, 0), 0);
  return {
    store: db.store,
    products: db.products.filter(product => product.active !== false),
    orders: [...db.orders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)),
    stats: {
      orders: db.orders.length,
      openOrders: db.orders.filter(order => ['novo', 'confirmado'].includes(order.status)).length,
      revenue: Math.round(revenue * 100) / 100,
      costs: Math.round(costs * 100) / 100,
      profit: Math.round((revenue - costs) * 100) / 100,
      products: db.products.filter(product => product.active !== false).length
    }
  };
}

async function handleApi(req, res, url) {
  const method = req.method;
  const pathname = url.pathname;

  if (method === 'GET' && pathname === '/api/store') {
    const db = readDb();
    return sendJson(res, 200, { store: db.store, products: db.products.filter(product => product.active !== false) });
  }

  if (method === 'POST' && pathname === '/api/orders') {
    const body = await readBody(req);
    const db = readDb();
    const customer = {
      name: cleanText(body.customer?.name, 100),
      phone: cleanText(body.customer?.phone, 30),
      address: cleanText(body.customer?.address, 250),
      payment: cleanText(body.customer?.payment, 80),
      notes: cleanText(body.customer?.notes, 600)
    };
    if (!customer.name || !customer.phone || !customer.address) {
      return sendJson(res, 400, { error: 'Preencha nome, telefone e endereço.' });
    }
    if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 30) {
      return sendJson(res, 400, { error: 'O carrinho está vazio ou contém itens demais.' });
    }
    const orderItems = [];
    for (const requested of body.items) {
      const product = db.products.find(item => item.id === requested.id && item.active !== false);
      const quantity = Math.max(1, Math.min(20, Math.floor(Number(requested.quantity) || 1)));
      if (!product) return sendJson(res, 400, { error: 'Um dos produtos não está mais disponível. Atualize a loja.' });
      orderItems.push({ productId: product.id, name: product.name, quantity, unitPrice: product.price, unitCost: product.cost || 0 });
    }
    const total = Math.round(orderItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0) * 100) / 100;
    const order = {
      id: `PED-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      customer,
      items: orderItems,
      total,
      status: 'novo',
      createdAt: new Date().toISOString()
    };
    db.orders.push(order);
    saveDb(db);
    return sendJson(res, 201, { order: { id: order.id, total: order.total, createdAt: order.createdAt } });
  }

  if (method === 'POST' && pathname === '/api/admin/login') {
    const body = await readBody(req, 32 * 1024);
    const password = String(body.password || '');
    const ip = req.socket.remoteAddress || 'unknown';
    const attempt = loginAttempts.get(ip) || { count: 0, startedAt: Date.now() };
    if (Date.now() - attempt.startedAt > 10 * 60 * 1000) { attempt.count = 0; attempt.startedAt = Date.now(); }
    if (attempt.count >= 8) return sendJson(res, 429, { error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' });
    if (password.length > 200 || !passwordMatches(password)) {
      attempt.count += 1;
      loginAttempts.set(ip, attempt);
      return sendJson(res, 401, { error: 'Senha incorreta.' });
    }
    loginAttempts.delete(ip);
    const sid = crypto.randomBytes(32).toString('hex');
    sessions.set(sid, { lastSeen: Date.now() });
    const secureFlag = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    return sendJson(res, 200, { ok: true }, {
      'Set-Cookie': `${SESSION_COOKIE}=${sid}; HttpOnly; SameSite=Lax; Path=/; Max-Age=43200${secureFlag}`
    });
  }

  if (method === 'POST' && pathname === '/api/admin/logout') {
    const sid = cookieValue(req, SESSION_COOKIE);
    if (sid) sessions.delete(sid);
    const secureFlag = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    return sendJson(res, 200, { ok: true }, {
      'Set-Cookie': `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secureFlag}`
    });
  }

  if (pathname.startsWith('/api/admin/')) {
    if (!requireAdmin(req, res)) return;

    if (method === 'GET' && pathname === '/api/admin/dashboard') {
      return sendJson(res, 200, dashboardData(readDb()));
    }

    if (method === 'POST' && pathname === '/api/admin/products') {
      const body = await readBody(req);
      const db = readDb();
      const product = safeProductInput(body);
      db.products.unshift(product);
      saveDb(db);
      return sendJson(res, 201, { product });
    }

    const productMatch = pathname.match(/^\/api\/admin\/products\/([a-f0-9-]+)$/i);
    if (productMatch && method === 'PUT') {
      const body = await readBody(req);
      const db = readDb();
      const index = db.products.findIndex(product => product.id === productMatch[1]);
      if (index < 0) return sendJson(res, 404, { error: 'Produto não encontrado.' });
      db.products[index] = safeProductInput(body, db.products[index]);
      saveDb(db);
      return sendJson(res, 200, { product: db.products[index] });
    }
    if (productMatch && method === 'DELETE') {
      const db = readDb();
      const product = db.products.find(item => item.id === productMatch[1]);
      if (!product) return sendJson(res, 404, { error: 'Produto não encontrado.' });
      product.active = false;
      saveDb(db);
      return sendJson(res, 200, { ok: true });
    }

    if (method === 'PUT' && pathname === '/api/admin/store') {
      const body = await readBody(req, 64 * 1024);
      const db = readDb();
      db.store = {
        name: cleanText(body.name, 80) || 'Sua Loja',
        tagline: cleanText(body.tagline, 160),
        owner: cleanText(body.owner, 100),
        phone: cleanText(body.phone, 30),
        address: cleanText(body.address, 250),
        deliveryInfo: cleanText(body.deliveryInfo, 300)
      };
      saveDb(db);
      return sendJson(res, 200, { store: db.store });
    }

    const orderMatch = pathname.match(/^\/api\/admin\/orders\/([^/]+)$/);
    if (orderMatch && method === 'PUT') {
      const body = await readBody(req, 32 * 1024);
      const allowed = ['novo', 'confirmado', 'enviado', 'concluido', 'cancelado'];
      if (!allowed.includes(body.status)) return sendJson(res, 400, { error: 'Status inválido.' });
      const db = readDb();
      const order = db.orders.find(item => item.id === decodeURIComponent(orderMatch[1]));
      if (!order) return sendJson(res, 404, { error: 'Pedido não encontrado.' });
      order.status = body.status;
      order.updatedAt = new Date().toISOString();
      saveDb(db);
      return sendJson(res, 200, { order });
    }

    if (method === 'PUT' && pathname === '/api/admin/password') {
      const body = await readBody(req, 32 * 1024);
      if (!passwordMatches(String(body.currentPassword || ''))) return sendJson(res, 400, { error: 'A senha atual não confere.' });
      savePassword(String(body.newPassword || ''));
      const secureFlag = process.env.NODE_ENV === 'production' ? '; Secure' : '';
      return sendJson(res, 200, { ok: true, message: 'Senha alterada. Entre novamente.' }, {
        'Set-Cookie': `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secureFlag}`
      });
    }

    return sendJson(res, 404, { error: 'Rota administrativa não encontrada.' });
  }

  return sendJson(res, 404, { error: 'Rota não encontrada.' });
}

const mimeTypes = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon'
};

function serveStatic(req, res, url) {
  let requestPath = decodeURIComponent(url.pathname);
  if (requestPath === '/') requestPath = '/index.html';
  if (requestPath === '/admin' || requestPath === '/admin/') requestPath = '/admin.html';
  let filePath;
  if (requestPath.startsWith('/uploads/')) {
    const relativeUploadPath = requestPath.slice('/uploads/'.length);
    filePath = path.resolve(UPLOAD_DIR, relativeUploadPath);
    if (!filePath.startsWith(UPLOAD_DIR + path.sep)) {
      res.writeHead(403); return res.end('Acesso negado.');
    }
  } else {
    filePath = path.resolve(PUBLIC, `.${requestPath}`);
    if (!filePath.startsWith(PUBLIC + path.sep) && filePath !== path.join(PUBLIC, 'index.html')) {
      res.writeHead(403); return res.end('Acesso negado.');
    }
  }
  fs.readFile(filePath, (error, data) => {
    if (error) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Página não encontrada.'); }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': mimeTypes[ext] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin'
    });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname.startsWith('/api/')) await handleApi(req, res, url);
    else if (['GET', 'HEAD'].includes(req.method)) serveStatic(req, res, url);
    else sendJson(res, 405, { error: 'Método não permitido.' });
  } catch (error) {
    console.error(error);
    if (!res.headersSent) sendJson(res, error.status || 500, { error: error.message || 'Erro interno do servidor.' });
  }
});

setInterval(() => {
  const cutoff = Date.now() - 12 * 60 * 60 * 1000;
  for (const [sid, session] of sessions) if (session.lastSeen < cutoff) sessions.delete(sid);
}, 30 * 60 * 1000).unref();

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\nLoja online em: http://localhost:${PORT}`);
  console.log(`Painel admin:  http://localhost:${PORT}/admin`);
  console.log('Entre no painel usando a senha definida na primeira inicialização.\n');
});
