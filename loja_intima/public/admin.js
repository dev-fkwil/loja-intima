const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const money = value => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value) || 0);
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const statusNames = { novo: 'Novo', confirmado: 'Confirmado', enviado: 'Enviado', concluido: 'Concluído', cancelado: 'Cancelado' };

let dashboard = null;
let editingProduct = null;
let toastTimer;

function toast(message) {
  const element = $('#adminToast');
  element.textContent = message;
  element.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.classList.remove('show'), 2600);
}
async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) {
    showLogin();
    throw new Error('Sua sessão expirou. Entre novamente.');
  }
  if (!response.ok) throw new Error(data.error || 'Não foi possível concluir a operação.');
  return data;
}
function showLogin() {
  $('#adminApp').hidden = true;
  $('#loginScreen').hidden = false;
  $('#loginForm').reset();
  $('#loginError').textContent = '';
}
function showApp() {
  $('#loginScreen').hidden = true;
  $('#adminApp').hidden = false;
}
function goToSection(section) {
  $$('.admin-section').forEach(element => element.classList.toggle('active', element.id === `section-${section}`));
  $$('.side-link').forEach(element => element.classList.toggle('active', element.dataset.section === section));
  const titles = { dashboard: 'Visão geral', orders: 'Pedidos', products: 'Produtos', settings: 'Informações da loja' };
  $('#pageTitle').textContent = titles[section] || 'Painel';
  $('#sidebar').classList.remove('mobile-open');
  if (section === 'orders') renderOrders();
  if (section === 'products') renderProducts();
  if (section === 'settings' && dashboard) fillStoreForm(dashboard.store);
}
function dateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Data não disponível';
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(date);
}
function setStatusPill(status) { return `<span class="status-pill ${esc(status)}">${esc(statusNames[status] || status)}</span>`; }
function updateDashboard() {
  if (!dashboard) return;
  const stats = dashboard.stats;
  $('#statRevenue').textContent = money(stats.revenue);
  $('#statProfit').textContent = money(stats.profit);
  $('#statOpenOrders').textContent = stats.openOrders;
  $('#statProducts').textContent = stats.products;
  $('#navOrdersCount').textContent = stats.openOrders;
  $('#sidebarStoreName').textContent = dashboard.store.name || 'Sua Loja';
  renderRecentOrders();
  renderOrders();
  renderProducts();
  fillStoreForm(dashboard.store);
}
function renderRecentOrders() {
  const orders = (dashboard?.orders || []).slice(0, 5);
  if (!orders.length) {
    $('#recentOrders').innerHTML = '<div class="empty-admin-state">Nenhum pedido recebido ainda.</div>';
    return;
  }
  $('#recentOrders').innerHTML = orders.map(order => `
    <div class="recent-order"><div><strong>${esc(order.customer.name)}</strong><br><small>${esc(order.id)} · ${dateTime(order.createdAt)}</small></div><span class="recent-total">${money(order.total)}</span><div>${setStatusPill(order.status)}</div></div>`).join('');
}
function renderOrders() {
  if (!dashboard) return;
  const filter = $('#orderFilter').value;
  const orders = dashboard.orders.filter(order => filter === 'todos' || order.status === filter);
  $('#ordersSummary').textContent = `${dashboard.orders.length} pedido(s) cadastrado(s)`;
  const list = $('#ordersList');
  if (!orders.length) {
    list.innerHTML = `<div class="empty-admin-state">${dashboard.orders.length ? 'Nenhum pedido neste filtro.' : 'Os pedidos dos clientes aparecerão aqui assim que forem enviados pela loja.'}</div>`;
    return;
  }
  list.innerHTML = orders.map(order => {
    const customer = order.customer || {};
    const itemsText = (order.items || []).map(item => `<p>${Number(item.quantity)} × ${esc(item.name)} <span>(${money(item.unitPrice)})</span></p>`).join('');
    const phone = `55${String(customer.phone || '').replace(/\D/g, '')}`;
    return `<article class="order-card" data-order-card="${esc(order.id)}">
      <div class="order-main"><h3>${esc(customer.name || 'Cliente')}</h3><small>${esc(order.id)} · ${dateTime(order.createdAt)} ${setStatusPill(order.status)}</small>
        <div class="order-customer"><span>Telefone: <a href="https://wa.me/${phone}" target="_blank" rel="noopener">${esc(customer.phone || 'Não informado')} ↗</a></span><span>Endereço: ${esc(customer.address || 'Não informado')}</span><span>Pagamento: ${esc(customer.payment || 'A combinar')}</span>${customer.notes ? `<span>Observações: ${esc(customer.notes)}</span>` : ''}</div>
      </div>
      <div class="order-items">${itemsText}<div class="order-total"><span>Total</span><strong>${money(order.total)}</strong></div></div>
      <div class="order-actions"><label for="status-${esc(order.id)}">ANDAMENTO</label><select id="status-${esc(order.id)}" data-order-status="${esc(order.id)}">${Object.entries(statusNames).map(([value, label]) => `<option value="${value}" ${order.status === value ? 'selected' : ''}>${label}</option>`).join('')}</select><small>Alterar o status atualiza os indicadores do painel.</small></div>
    </article>`;
  }).join('');
}
function renderProducts() {
  if (!dashboard) return;
  const search = $('#productSearch').value.trim().toLocaleLowerCase('pt-BR');
  const products = dashboard.products.filter(product => `${product.name} ${product.category} ${product.description}`.toLocaleLowerCase('pt-BR').includes(search));
  $('#productCountLabel').textContent = `${dashboard.products.length} produto(s) cadastrado(s)`;
  if (!products.length) {
    $('#adminProductsGrid').innerHTML = `<div class="empty-admin-state">${dashboard.products.length ? 'Nenhum produto corresponde à busca.' : 'Nenhum produto cadastrado ainda. Clique em “Novo produto” para começar.'}</div>`;
    return;
  }
  $('#adminProductsGrid').innerHTML = products.map(product => `
    <article class="admin-product-card">
      <div class="admin-product-photo">${product.imageUrl ? `<img src="${esc(product.imageUrl)}" alt="${esc(product.name)}">` : '♡'}</div>
      <div class="admin-product-info"><small>${esc(product.category || 'Sem categoria')}</small><h3>${esc(product.name)}</h3><p>${esc(product.description || 'Sem descrição')}</p>
        <div class="admin-product-prices"><span>Venda <strong>${money(product.price)}</strong></span><span>Custo ${money(product.cost)}</span></div>
        <div class="product-card-actions"><button type="button" data-edit-product="${esc(product.id)}">Editar</button><button type="button" class="delete-product" data-delete-product="${esc(product.id)}">Retirar</button></div>
      </div>
    </article>`).join('');
}
function fillStoreForm(store) {
  if (!store || $('#storeForm').dataset.loaded === 'yes') return;
  const form = $('#storeForm');
  for (const field of ['name', 'tagline', 'owner', 'phone', 'address', 'deliveryInfo']) form.elements[field].value = store[field] || '';
  form.dataset.loaded = 'yes';
}
function openProductEditor(product = null) {
  editingProduct = product;
  const form = $('#productForm');
  form.reset();
  form.elements.id.value = product?.id || '';
  form.elements.name.value = product?.name || '';
  form.elements.category.value = product?.category || '';
  form.elements.price.value = product?.price ?? '';
  form.elements.cost.value = product?.cost ?? 0;
  form.elements.description.value = product?.description || '';
  $('#productFormTitle').textContent = product ? 'Editar produto' : 'Adicionar produto';
  $('#saveProductButton').textContent = product ? 'Salvar alterações' : 'Salvar produto';
  $('#currentImageName').textContent = product?.imageUrl ? 'Este produto já possui uma foto. Envie outra para substituir.' : 'Nenhuma imagem selecionada';
  $('#productFeedback').textContent = '';
  $('#productEditor').hidden = false;
  $('#productEditor').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function closeProductEditor() {
  $('#productEditor').hidden = true;
  $('#productForm').reset();
  editingProduct = null;
}
function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    reader.readAsDataURL(file);
  });
}

$('#loginForm').addEventListener('submit', async event => {
  event.preventDefault();
  const button = $('#loginButton');
  button.disabled = true;
  $('#loginError').textContent = '';
  try {
    const password = new FormData(event.currentTarget).get('password');
    await api('/api/admin/login', { method: 'POST', body: JSON.stringify({ password }) });
    showApp();
    await loadDashboard();
  } catch (error) {
    $('#loginError').textContent = error.message;
  } finally { button.disabled = false; }
});

async function loadDashboard() {
  const data = await api('/api/admin/dashboard');
  dashboard = data;
  $('#storeForm').dataset.loaded = '';
  updateDashboard();
  showApp();
}
$$('.side-link').forEach(button => button.addEventListener('click', () => goToSection(button.dataset.section)));
$$('[data-go]').forEach(button => button.addEventListener('click', () => goToSection(button.dataset.go)));
$('#mobileMenu').addEventListener('click', () => $('#sidebar').classList.toggle('mobile-open'));
$('#refreshButton').addEventListener('click', async () => { try { await loadDashboard(); toast('Dados atualizados.'); } catch (error) { toast(error.message); } });
$('#refreshOrders').addEventListener('click', async () => { try { await loadDashboard(); toast('Pedidos atualizados.'); } catch (error) { toast(error.message); } });
$('#orderFilter').addEventListener('change', renderOrders);
$('#productSearch').addEventListener('input', renderProducts);
$('#ordersList').addEventListener('change', async event => {
  const select = event.target.closest('[data-order-status]');
  if (!select) return;
  const orderId = select.dataset.orderStatus;
  select.disabled = true;
  try {
    await api(`/api/admin/orders/${encodeURIComponent(orderId)}`, { method: 'PUT', body: JSON.stringify({ status: select.value }) });
    await loadDashboard();
    toast('Status do pedido atualizado.');
  } catch (error) { toast(error.message); await loadDashboard().catch(() => {}); }
  finally { select.disabled = false; }
});
$('#newProductButton').addEventListener('click', () => openProductEditor());
$('#cancelProduct').addEventListener('click', closeProductEditor);
$('#cancelProductBottom').addEventListener('click', closeProductEditor);
$('#productForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = $('#saveProductButton');
  const file = form.elements.image.files[0];
  button.disabled = true;
  $('#productFeedback').textContent = 'Salvando...';
  try {
    const payload = {
      name: form.elements.name.value,
      category: form.elements.category.value,
      price: form.elements.price.value,
      cost: form.elements.cost.value,
      description: form.elements.description.value,
      imageUrl: editingProduct?.imageUrl || ''
    };
    if (file) {
      if (file.size > 2 * 1024 * 1024) throw new Error('A imagem deve ter no máximo 2 MB.');
      if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) throw new Error('Formato de imagem não permitido.');
      payload.imageData = await fileToDataUrl(file);
    }
    const isEdit = Boolean(editingProduct);
    const endpoint = isEdit ? `/api/admin/products/${encodeURIComponent(editingProduct.id)}` : '/api/admin/products';
    await api(endpoint, { method: isEdit ? 'PUT' : 'POST', body: JSON.stringify(payload) });
    closeProductEditor();
    await loadDashboard();
    goToSection('products');
    toast(isEdit ? 'Produto atualizado.' : 'Produto cadastrado.');
  } catch (error) { $('#productFeedback').textContent = error.message; }
  finally { button.disabled = false; }
});
$('#adminProductsGrid').addEventListener('click', async event => {
  const edit = event.target.closest('[data-edit-product]');
  const remove = event.target.closest('[data-delete-product]');
  if (edit) {
    const product = dashboard.products.find(item => item.id === edit.dataset.editProduct);
    if (product) openProductEditor(product);
  }
  if (remove) {
    const product = dashboard.products.find(item => item.id === remove.dataset.deleteProduct);
    if (!product || !confirm(`Retirar “${product.name}” da vitrine? Os pedidos antigos serão mantidos.`)) return;
    try {
      await api(`/api/admin/products/${encodeURIComponent(product.id)}`, { method: 'DELETE' });
      await loadDashboard();
      goToSection('products');
      toast('Produto retirado da vitrine.');
    } catch (error) { toast(error.message); }
  }
});
$('#storeForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  $('#storeFeedback').textContent = 'Salvando...';
  try {
    const payload = Object.fromEntries(['name', 'tagline', 'owner', 'phone', 'address', 'deliveryInfo'].map(field => [field, form.elements[field].value]));
    const result = await api('/api/admin/store', { method: 'PUT', body: JSON.stringify(payload) });
    dashboard.store = result.store;
    $('#sidebarStoreName').textContent = result.store.name;
    $('#storeFeedback').textContent = 'Informações atualizadas com sucesso.';
    toast('Informações da loja salvas.');
  } catch (error) { $('#storeFeedback').textContent = error.message; }
  finally { button.disabled = false; }
});
$('#passwordForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const feedback = $('#passwordFeedback');
  const button = form.querySelector('button[type="submit"]');
  const currentPassword = form.elements.currentPassword.value;
  const newPassword = form.elements.newPassword.value;
  if (newPassword !== form.elements.confirmPassword.value) { feedback.textContent = 'As novas senhas não são iguais.'; feedback.style.color = '#333333'; return; }
  button.disabled = true;
  feedback.textContent = 'Atualizando senha...';
  try {
    await api('/api/admin/password', { method: 'PUT', body: JSON.stringify({ currentPassword, newPassword }) });
    feedback.textContent = 'Senha alterada. Entre novamente com a nova senha.';
    feedback.style.color = 'var(--green)';
    showLogin();
    toast('Senha alterada com sucesso.');
  } catch (error) { feedback.textContent = error.message; feedback.style.color = '#333333'; }
  finally { button.disabled = false; }
});
$('#logoutButton').addEventListener('click', async () => {
  try { await api('/api/admin/logout', { method: 'POST', body: '{}' }); } catch {}
  showLogin();
});

(async function init() {
  try {
    await loadDashboard();
  } catch {
    showLogin();
  }
})();
