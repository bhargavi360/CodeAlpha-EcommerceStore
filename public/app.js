const $ = selector => document.querySelector(selector);
const money = value => `$${Number(value).toFixed(2)}`;
const escapeHTML = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const state = { products: [], visibleProducts: [], category: 'All', cart: readCart(), user: null, authMode: 'login', toastTimer: null };
function readCart() {
  try {
    const saved = JSON.parse(localStorage.getItem('goodkind-cart') || '[]');
    return Array.isArray(saved) ? saved.filter(row => Number.isInteger(row.id) && Number.isInteger(row.quantity) && row.quantity > 0) : [];
  } catch { return []; }
}
function saveCart() { localStorage.setItem('goodkind-cart', JSON.stringify(state.cart)); renderCart(); }
async function api(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'Something went wrong. Please try again.');
  return body;
}
function toast(message) {
  const el = $('#toast'); el.textContent = message; el.classList.add('show');
  clearTimeout(state.toastTimer); state.toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}
function openOverlay() { $('#overlay').classList.add('open'); document.body.style.overflow = 'hidden'; }
function closeOverlay() {
  $('#overlay').classList.remove('open'); $('#cart-drawer').classList.remove('open'); $('#cart-drawer').setAttribute('aria-hidden', 'true');
  document.querySelectorAll('.modal').forEach(modal => { modal.classList.remove('open'); modal.setAttribute('aria-hidden', 'true'); });
  document.body.style.overflow = '';
}
function openModal(id) { closeOverlay(); openOverlay(); const modal = $(`#${id}`); modal.classList.add('open'); modal.setAttribute('aria-hidden', 'false'); }
function openCart() { closeOverlay(); openOverlay(); $('#cart-drawer').classList.add('open'); $('#cart-drawer').setAttribute('aria-hidden', 'false'); }

async function loadProducts() {
  const query = new URLSearchParams();
  if (state.category !== 'All') query.set('category', state.category);
  if ($('#search').value.trim()) query.set('q', $('#search').value.trim());
  if ($('#sort').value !== 'featured') query.set('sort', $('#sort').value);
  try {
    state.visibleProducts = await api(`/api/products?${query}`);
    if (!query.toString()) state.products = state.visibleProducts;
    renderProducts();
  } catch { $('#product-grid').innerHTML = '<p class="no-results">We could not load the collection. Please refresh to try again.</p>'; }
}
function renderProducts() {
  const grid = $('#product-grid');
  if (!state.visibleProducts.length) { grid.innerHTML = '<p class="no-results">Nothing here just yet. Try another search.</p>'; return; }
  grid.innerHTML = state.visibleProducts.map(product => `<article class="product-card" data-product="${product.id}" tabindex="0" aria-label="View ${escapeHTML(product.name)}">
    <div class="product-image"><img src="${escapeHTML(product.image)}" alt="${escapeHTML(product.name)}" loading="lazy">${product.badge ? `<span class="product-badge">${escapeHTML(product.badge)}</span>` : ''}<button class="quick-add" data-add="${product.id}">Add to bag <span>＋</span></button></div>
    <div class="product-info"><div class="product-info-top"><h3 class="product-name">${escapeHTML(product.name)}</h3><span class="product-price">${money(product.price)}</span></div><p class="product-category">${escapeHTML(product.category)}</p></div>
  </article>`).join('');
}
function addToCart(id) {
  const product = state.products.find(item => item.id === Number(id));
  const existing = state.cart.find(row => row.id === Number(id));
  if (existing) existing.quantity = Math.min(20, existing.quantity + 1);
  else state.cart.push({ id: Number(id), quantity: 1 });
  saveCart(); toast(`${product?.name || 'Good thing'} added to your bag.`);
}
function renderCart() {
  const items = state.cart.map(row => ({ ...row, product: state.products.find(product => product.id === row.id) })).filter(row => row.product);
  const count = items.reduce((sum, row) => sum + row.quantity, 0);
  const subtotal = items.reduce((sum, row) => sum + row.product.price * row.quantity, 0);
  $('#cart-count').textContent = count; $('#drawer-count').textContent = count ? `(${count})` : '';
  $('#subtotal').textContent = money(subtotal);
  $('#cart-items').innerHTML = items.length ? items.map(({ product, quantity }) => `<div class="cart-row"><img src="${escapeHTML(product.image)}" alt="${escapeHTML(product.name)}"><div><h3>${escapeHTML(product.name)}</h3><p>${money(product.price)}</p><div class="quantity-controls"><button data-quantity="${product.id}" data-change="-1" aria-label="Decrease quantity">−</button><span>${quantity}</span><button data-quantity="${product.id}" data-change="1" aria-label="Increase quantity">+</button></div><button class="remove-item" data-remove="${product.id}">Remove</button></div><span class="cart-row-price">${money(product.price * quantity)}</span></div>`).join('') : '<div class="empty-cart">Your bag is waiting for a good thing.</div>';
  const remaining = Math.max(0, 100 - subtotal);
  $('#shipping-message').textContent = remaining ? `${money(remaining)} away from complimentary shipping.` : 'Lovely! Your order ships on us.';
  $('#shipping-progress').style.width = `${Math.min(100, subtotal / 100 * 100)}%`;
  $('#checkout-button').disabled = !items.length;
}
async function showProduct(id) {
  try {
    const product = await api(`/api/products/${id}`);
    $('#product-detail').innerHTML = `<div class="product-detail-layout"><img src="${escapeHTML(product.image)}" alt="${escapeHTML(product.name)}"><div class="product-detail-copy"><p class="eyebrow">${escapeHTML(product.category)}${product.badge ? ` · ${escapeHTML(product.badge)}` : ''}</p><h2>${escapeHTML(product.name)}</h2><div class="detail-price">${money(product.price)}</div><p>${escapeHTML(product.description)}</p><div class="stock-note">${product.stock > 0 ? `In stock · ${product.stock} ready to ship` : 'Currently out of stock'}</div><button class="button button-dark" data-add-detail="${product.id}" ${product.stock < 1 ? 'disabled' : ''}>Add to bag <span>↗</span></button></div></div>`;
    openModal('product-modal');
  } catch (error) { toast(error.message); }
}
function showAuth(mode = 'login') {
  state.authMode = mode;
  const isRegister = mode === 'register';
  $('#auth-content').innerHTML = `<p class="eyebrow">${isRegister ? 'A good place to start' : 'Welcome back'}</p><h2>${isRegister ? 'Join the good list.' : 'Come on in.'}</h2><p class="intro">${isRegister ? 'Create an account to make checkout a little easier and keep track of your orders.' : 'Sign in to view your account and order history.'}</p><form id="auth-form">${isRegister ? '<label class="form-field"><span>Your name</span><input name="name" autocomplete="name" required minlength="2" maxlength="80"></label>' : ''}<label class="form-field"><span>Email address</span><input type="email" name="email" autocomplete="email" required></label><label class="form-field"><span>Password</span><input type="password" name="password" autocomplete="${isRegister ? 'new-password' : 'current-password'}" required minlength="8"></label><button class="button button-dark">${isRegister ? 'Create account' : 'Sign in'} <span>↗</span></button><p class="form-message" id="auth-error"></p></form><p class="form-switch">${isRegister ? 'Already have an account?' : 'New around here?'} <button id="auth-switch">${isRegister ? 'Sign in' : 'Create an account'}</button></p>`;
  openModal('auth-modal');
}
function showCheckout() {
  if (!state.cart.length) return;
  if (!state.user) { showAuth('login'); toast('Sign in or create an account to check out.'); return; }
  const total = state.cart.reduce((sum, row) => { const product = state.products.find(item => item.id === row.id); return sum + (product ? product.price * row.quantity : 0); }, 0);
  $('#checkout-content').innerHTML = `<p class="eyebrow">Just one more thing</p><h2>Delivery details</h2><p class="intro">Hi ${escapeHTML(state.user.name.split(' ')[0])}, where should we send your good things?</p><div class="checkout-summary">${state.cart.map(row => { const p = state.products.find(item => item.id === row.id); return p ? `<div class="checkout-summary-row"><span>${escapeHTML(p.name)} × ${row.quantity}</span><span>${money(p.price * row.quantity)}</span></div>` : ''; }).join('')}<div class="checkout-summary-row checkout-summary-total"><span>Total</span><span>${money(total)}</span></div></div><form id="checkout-form"><label class="form-field"><span>Name on delivery</span><input name="customerName" value="${escapeHTML(state.user.name)}" required minlength="2" maxlength="100" autocomplete="name"></label><label class="form-field"><span>Delivery address</span><textarea name="address" required minlength="8" maxlength="300" autocomplete="street-address" placeholder="Street, city, postal code"></textarea></label><button class="button button-dark">Place order · ${money(total)} <span>↗</span></button><p class="form-message" id="checkout-error"></p></form>`;
  openModal('checkout-modal');
}
async function showOrders() {
  if (!state.user) { showAuth('login'); toast('Sign in to see your orders.'); return; }
  try {
    const orders = await api('/api/orders');
    $('#orders-content').innerHTML = `<p class="eyebrow">The good things you found</p><h2>Your orders</h2>${orders.length ? orders.map(order => `<div class="order-card"><div class="order-card-top"><strong>Order #${order.id}</strong><strong>${money(order.total)}</strong></div><p>${new Date(`${order.created_at.replace(' ', 'T')}Z`).toLocaleDateString()} · ${order.items.map(item => `${escapeHTML(item.name)} × ${item.quantity}`).join(', ')}</p></div>`).join('') : '<p class="intro">No orders yet. Your next favorite is waiting in the shop.</p>'}<button class="text-button" id="sign-out">Sign out</button>`;
    openModal('orders-modal');
  } catch (error) { toast(error.message); }
}

document.addEventListener('click', async event => {
  const target = event.target;
  if (target.closest('[data-close]') || target.id === 'overlay') closeOverlay();
  if (target.closest('#cart-button')) openCart();
  if (target.closest('#account-button')) state.user ? showOrders() : showAuth('login');
  if (target.closest('#orders-button')) showOrders();
  if (target.closest('#checkout-button')) showCheckout();
  if (target.closest('#menu-button')) $('.main-nav').classList.toggle('open');
  if (target.closest('.main-nav a')) $('.main-nav').classList.remove('open');
  const categoryLink = target.closest('[data-category-link]');
  if (categoryLink) { state.category = categoryLink.dataset.categoryLink; document.querySelectorAll('.tab').forEach(tab => tab.classList.toggle('active', tab.dataset.category === state.category)); loadProducts(); }
  const tab = target.closest('.tab');
  if (tab) { state.category = tab.dataset.category; document.querySelectorAll('.tab').forEach(item => item.classList.toggle('active', item === tab)); loadProducts(); }
  const add = target.closest('[data-add]');
  if (add) { event.stopPropagation(); addToCart(Number(add.dataset.add)); }
  const detailAdd = target.closest('[data-add-detail]');
  if (detailAdd) { addToCart(Number(detailAdd.dataset.addDetail)); closeOverlay(); }
  const card = target.closest('.product-card');
  if (card && !target.closest('button')) showProduct(Number(card.dataset.product));
  const change = target.closest('[data-quantity]');
  if (change) {
    const row = state.cart.find(item => item.id === Number(change.dataset.quantity));
    if (row) row.quantity += Number(change.dataset.change);
    state.cart = state.cart.filter(item => item.quantity > 0 && item.quantity <= 20); saveCart();
  }
  const remove = target.closest('[data-remove]');
  if (remove) { state.cart = state.cart.filter(item => item.id !== Number(remove.dataset.remove)); saveCart(); }
  if (target.closest('#auth-switch')) showAuth(state.authMode === 'login' ? 'register' : 'login');
  if (target.closest('#sign-out')) {
    try { await api('/api/logout', { method: 'POST' }); state.user = null; closeOverlay(); toast('You’re all signed out.'); }
    catch (error) { toast(error.message); }
  }
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') closeOverlay();
  if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('.product-card')) { event.preventDefault(); showProduct(Number(event.target.dataset.product)); }
});
document.addEventListener('submit', async event => {
  if (event.target.id === 'auth-form') {
    event.preventDefault(); const form = new FormData(event.target); const isRegister = state.authMode === 'register';
    try {
      const data = await api(`/api/${isRegister ? 'register' : 'login'}`, { method: 'POST', body: JSON.stringify(Object.fromEntries(form)) });
      state.user = data.user; closeOverlay(); toast(`Good to have you here, ${state.user.name.split(' ')[0]}.`);
      if (state.cart.length) showCheckout();
    } catch (error) { $('#auth-error').textContent = error.message; }
  }
  if (event.target.id === 'checkout-form') {
    event.preventDefault(); const form = new FormData(event.target);
    try {
      const data = await api('/api/orders', { method: 'POST', body: JSON.stringify({ ...Object.fromEntries(form), items: state.cart.map(row => ({ productId: row.id, quantity: row.quantity })) }) });
      state.cart = []; saveCart(); await loadProducts(); closeOverlay(); toast(`Order #${data.order.id} is in. Thank you!`);
    } catch (error) { $('#checkout-error').textContent = error.message; }
  }
  if (event.target.id === 'newsletter-form') { event.preventDefault(); event.target.reset(); toast('Thanks for stopping by. Stay tuned for good things.'); }
});
$('#search').addEventListener('input', () => { clearTimeout(state.searchTimer); state.searchTimer = setTimeout(loadProducts, 220); });
$('#sort').addEventListener('change', loadProducts);
$('#view-all').addEventListener('click', () => {
  state.category = 'All'; $('#search').value = ''; $('#sort').value = 'featured';
  document.querySelectorAll('.tab').forEach(tab => tab.classList.toggle('active', tab.dataset.category === 'All')); loadProducts();
});
$('#year').textContent = new Date().getFullYear();
(async function init() {
  const [, current] = await Promise.allSettled([loadProducts(), api('/api/me').then(data => { state.user = data.user; })]);
  if (current.status === 'rejected') state.user = null;
  renderCart();
})();
