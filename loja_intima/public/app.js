const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const money = value => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value) || 0);
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

let store = {};
let products = [];
let activeCategory = 'todos';
let cart = loadCart();
let toastTimer;

function loadCart() {
  try {
    const saved = JSON.parse(localStorage.getItem('loja_intima_cart') || '[]');
    return Array.isArray(saved) ? saved.filter(item => item && typeof item.id === 'string').map(item => ({ id: item.id, quantity: Math.max(1, Math.min(20, Number(item.quantity) || 1)) })) : [];
  } catch { return []; }
}
function saveCart() { localStorage.setItem('loja_intima_cart', JSON.stringify(cart)); }
function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2300);
}
function formatPhoneForWhatsApp(phone) { return `55${String(phone || '').replace(/\D/g, '')}`; }
function productImage(product, extraClass = '') {
  if (product.imageUrl) return `<img src="${escapeHtml(product.imageUrl)}" alt="${escapeHtml(product.name)}" loading="lazy">`;
  return `<span class="image-placeholder ${extraClass}" aria-hidden="true">♡</span>`;
}
function syncStoreInfo() {
  const name = store.name || 'Sua Loja';
  document.title = `${name} | Moda íntima`;
  $('#brandName').textContent = name;
  $('#footerBrandName').textContent = name;
  $('#footerStoreName').textContent = name;
  $('#heroTagline').textContent = store.tagline || 'Conforto, beleza e cuidado em cada detalhe.';
  $('#ownerName').textContent = store.owner || 'Responsável pela loja';
  $('#storeAddress').textContent = store.address || 'Endereço a informar';
  $('#deliveryInfo').textContent = store.deliveryInfo || 'Consulte as opções de entrega com a loja.';
  $('#whatsappLink').href = `https://wa.me/${formatPhoneForWhatsApp(store.phone)}`;
  $('#year').textContent = new Date().getFullYear();
}
function renderCategories() {
  const categories = [...new Set(products.map(product => product.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  $('#categoryFilters').innerHTML = `<button class="filter-chip ${activeCategory === 'todos' ? 'active' : ''}" data-category="todos">Todos</button>` + categories.map(category => `<button class="filter-chip ${activeCategory === category ? 'active' : ''}" data-category="${escapeHtml(category)}">${escapeHtml(category)}</button>`).join('');
}
function renderProducts() {
  const search = $('#searchProducts').value.trim().toLocaleLowerCase('pt-BR');
  const shown = products.filter(product => (activeCategory === 'todos' || product.category === activeCategory) && `${product.name} ${product.description} ${product.category}`.toLocaleLowerCase('pt-BR').includes(search));
  const grid = $('#productGrid');
  if (!products.length) {
    grid.innerHTML = `<div class="empty-products"><span>♡</span><h3>Estamos preparando a vitrine</h3><p>Os produtos cadastrados pela loja aparecerão aqui.</p></div>`;
    return;
  }
  if (!shown.length) {
    grid.innerHTML = `<div class="empty-products"><span>⌕</span><h3>Nenhum produto encontrado</h3><p>Tente outra busca ou categoria.</p></div>`;
    return;
  }
  grid.innerHTML = shown.map((product, index) => `
    <article class="product-card">
      <div class="product-image ${product.imageUrl ? 'has-photo' : ''}">
        ${productImage(product)}
        <span class="product-category">${escapeHtml(product.category || 'Produto')}</span>
      </div>
      <div class="product-info">
        <h3>${escapeHtml(product.name)}</h3>
        <p>${escapeHtml(product.description || 'Consulte detalhes e disponibilidade com a loja.')}</p>
        <div class="product-buy-row"><span class="product-price">${money(product.price)}</span><button class="add-button" data-add="${escapeHtml(product.id)}" type="button">Adicionar +</button></div>
      </div>
    </article>`).join('');
}
function getCartDetails() {
  return cart.map(item => {
    const product = products.find(entry => entry.id === item.id);
    return product ? { ...item, product } : null;
  }).filter(Boolean);
}
function cartTotal() { return getCartDetails().reduce((sum, item) => sum + item.product.price * item.quantity, 0); }
function updateCartCount() {
  const count = cart.reduce((sum, item) => sum + item.quantity, 0);
  $('#cartCount').textContent = count;
}
function renderCart() {
  const details = getCartDetails();
  cart = details.map(item => ({ id: item.id, quantity: item.quantity }));
  saveCart();
  updateCartCount();
  const content = $('#cartContent');
  $('#cartSummary').hidden = details.length === 0;
  if (!details.length) {
    content.innerHTML = `<div class="cart-empty"><span>♡</span><h3>Sua sacola está vazia</h3><p>Adicione seus produtos favoritos para continuar.</p></div>`;
  } else {
    content.innerHTML = details.map(item => `
      <div class="cart-item">
        <div class="cart-thumb">${item.product.imageUrl ? `<img src="${escapeHtml(item.product.imageUrl)}" alt="">` : '♡'}</div>
        <div><h3>${escapeHtml(item.product.name)}</h3><small>${money(item.product.price)} cada</small>
          <div class="quantity-control"><button type="button" data-qty="-1" data-id="${escapeHtml(item.id)}" aria-label="Diminuir">−</button><span>${item.quantity}</span><button type="button" data-qty="1" data-id="${escapeHtml(item.id)}" aria-label="Aumentar">+</button><button type="button" data-remove="${escapeHtml(item.id)}" class="remove-item" aria-label="Remover item">×</button></div>
        </div><strong class="cart-item-price">${money(item.product.price * item.quantity)}</strong>
      </div>`).join('');
  }
  $('#cartTotal').textContent = money(cartTotal());
  $('#checkoutTotal').textContent = money(cartTotal());
}
function openCart() {
  renderCart();
  $('#cartDrawer').classList.add('open');
  $('#cartDrawer').setAttribute('aria-hidden', 'false');
  $('#cartBackdrop').hidden = false;
  document.body.style.overflow = 'hidden';
}
function closeCart() {
  $('#cartDrawer').classList.remove('open');
  $('#cartDrawer').setAttribute('aria-hidden', 'true');
  $('#cartBackdrop').hidden = true;
  document.body.style.overflow = '';
}
function addToCart(id) {
  const product = products.find(item => item.id === id);
  if (!product) return;
  const existing = cart.find(item => item.id === id);
  if (existing) existing.quantity = Math.min(20, existing.quantity + 1);
  else cart.push({ id, quantity: 1 });
  saveCart();
  renderCart();
  showToast(`${product.name} adicionado à sacola.`);
}

$('#productGrid').addEventListener('click', event => {
  const button = event.target.closest('[data-add]');
  if (button) addToCart(button.dataset.add);
});
$('#categoryFilters').addEventListener('click', event => {
  const button = event.target.closest('[data-category]');
  if (!button) return;
  activeCategory = button.dataset.category;
  renderCategories();
  renderProducts();
});
$('#searchProducts').addEventListener('input', renderProducts);
$('#cartContent').addEventListener('click', event => {
  const quantityButton = event.target.closest('[data-qty]');
  const removeButton = event.target.closest('[data-remove]');
  if (quantityButton) {
    const item = cart.find(entry => entry.id === quantityButton.dataset.id);
    if (item) {
      item.quantity += Number(quantityButton.dataset.qty);
      if (item.quantity <= 0) cart = cart.filter(entry => entry.id !== item.id);
      else item.quantity = Math.min(20, item.quantity);
      saveCart(); renderCart();
    }
  }
  if (removeButton) {
    cart = cart.filter(entry => entry.id !== removeButton.dataset.remove);
    saveCart(); renderCart();
  }
});
$('#openCart').addEventListener('click', openCart);
$('#closeCart').addEventListener('click', closeCart);
$('#cartBackdrop').addEventListener('click', closeCart);
$('#continueCheckout').addEventListener('click', () => {
  if (!cart.length) return;
  $('#cartContent').hidden = true;
  $('#cartSummary').hidden = true;
  $('#checkoutForm').hidden = false;
  $('#checkoutTotal').textContent = money(cartTotal());
});
$('#backToCart').addEventListener('click', () => {
  $('#checkoutForm').hidden = true;
  $('#cartContent').hidden = false;
  renderCart();
});
$('#checkoutForm').addEventListener('submit', async event => {
  event.preventDefault();
  const submit = $('#sendOrder');
  const formData = new FormData(event.currentTarget);
  const details = getCartDetails();
  if (!details.length) return showToast('Adicione produtos antes de finalizar.');
  submit.disabled = true;
  submit.textContent = 'Enviando pedido...';
  try {
    const response = await fetch('/api/orders', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer: { name: formData.get('name'), phone: formData.get('phone'), address: formData.get('address'), payment: formData.get('payment'), notes: formData.get('notes') },
        items: details.map(item => ({ id: item.id, quantity: item.quantity }))
      })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Não foi possível enviar o pedido.');
    const order = result.order;
    const summary = `Olá! Enviei o pedido ${order.id} pelo site ${store.name || 'Sua Loja'}. Total dos produtos: ${money(order.total)}. Pode me confirmar os detalhes?`;
    $('#successOrderNumber').textContent = order.id;
    $('#successWhatsApp').href = `https://wa.me/${formatPhoneForWhatsApp(store.phone)}?text=${encodeURIComponent(summary)}`;
    cart = []; saveCart(); updateCartCount();
    $('#checkoutForm').hidden = true;
    $('#orderSuccess').hidden = false;
  } catch (error) {
    showToast(error.message);
  } finally {
    submit.disabled = false;
    submit.innerHTML = 'Enviar pedido <span>→</span>';
  }
});
$('#finishOrder').addEventListener('click', () => {
  closeCart();
  $('#orderSuccess').hidden = true;
  $('#cartContent').hidden = false;
  $('#checkoutForm').reset();
  $('#checkoutForm').hidden = true;
  $('#cartSummary').hidden = true;
});
document.addEventListener('keydown', event => { if (event.key === 'Escape') closeCart(); });

async function init() {
  try {
    const response = await fetch('/api/store');
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Erro ao carregar a loja.');
    store = data.store || {};
    products = Array.isArray(data.products) ? data.products : [];
    syncStoreInfo();
    renderCategories();
    renderProducts();
    renderCart();
  } catch (error) {
    $('#productGrid').innerHTML = `<div class="empty-products"><h3>Não foi possível carregar a loja</h3><p>${escapeHtml(error.message)}</p></div>`;
  }
}
init();
