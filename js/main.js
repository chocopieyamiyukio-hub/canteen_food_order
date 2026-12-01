/* UTYCC Canteen: shared, dependency-free ordering experience */
const CART_KEY = 'utyccCanteenCart';
const SHOP_KEY = 'utyccSelectedShop';
const ORDER_KEY = 'utyccCanteenOrders';
const MENU_KEY = 'utyccCanteenMenuChanges';
const OWNER_KEY = 'utyccCanteenOwner';
const NOTIFICATION_KEY = 'utyccCanteenNotifications';
const ORDER_SEQUENCE_KEY = 'utyccCanteenOrderSequence';
const OWNER_SETTINGS_KEY = 'utyccCanteenOwnerSettings';
const OWNER_CREDENTIALS_KEY = 'utyccCanteenOwnerCredentials';
const DEFAULT_OWNER_CREDENTIALS = {
  rice: { name: 'riceowner', password: 'rice1234' },
  noodles: { name: 'noodlesowner', password: 'noodles1234' },
  drinks: { name: 'drinksowner', password: 'drinks1234' }
};
const ORDER_STATUSES = ['Pending', 'Accepted', 'Preparing', 'Ready for Pickup', 'Completed', 'Cancelled'];
const PAYMENT_PROOF_DB_NAME = 'utyccCanteenPaymentProofs';
const PAYMENT_PROOF_STORE = 'screenshots';
const PAYMENT_PROOF_DB_VERSION = 1;
const paymentProofObjectUrls = new Set();
let paymentProofDbPromise = null;

function openPaymentProofDB() {
  if (paymentProofDbPromise) return paymentProofDbPromise;
  paymentProofDbPromise = new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error('This browser does not support IndexedDB.'));
      return;
    }
    const request = window.indexedDB.open(PAYMENT_PROOF_DB_NAME, PAYMENT_PROOF_DB_VERSION);
    request.onupgradeneeded = event => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(PAYMENT_PROOF_STORE)) {
        db.createObjectStore(PAYMENT_PROOF_STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open payment proof storage.'));
  });
  return paymentProofDbPromise;
}

function putPaymentProof(id, blob, name = '') {
  return openPaymentProofDB().then(db => new Promise((resolve, reject) => {
    const transaction = db.transaction(PAYMENT_PROOF_STORE, 'readwrite');
    transaction.objectStore(PAYMENT_PROOF_STORE).put({
      id: String(id),
      blob,
      name: String(name || ''),
      savedAt: new Date().toISOString()
    });
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('Could not save payment screenshot.'));
    transaction.onabort = () => reject(transaction.error || new Error('Could not save payment screenshot.'));
  }));
}

function getPaymentProof(id) {
  return openPaymentProofDB().then(db => new Promise((resolve, reject) => {
    const transaction = db.transaction(PAYMENT_PROOF_STORE, 'readonly');
    const request = transaction.objectStore(PAYMENT_PROOF_STORE).get(String(id));
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error || new Error('Could not read payment screenshot.'));
  }));
}

function deletePaymentProof(id) {
  return openPaymentProofDB().then(db => new Promise((resolve, reject) => {
    const transaction = db.transaction(PAYMENT_PROOF_STORE, 'readwrite');
    transaction.objectStore(PAYMENT_PROOF_STORE).delete(String(id));
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('Could not delete payment screenshot.'));
  }));
}

function dataUrlToBlob(dataUrl) {
  try {
    const parts = String(dataUrl || '').split(',');
    if (parts.length !== 2) return null;
    const header = parts[0];
    const mimeMatch = header.match(/^data:([^;]+);base64$/i);
    if (!mimeMatch) return null;
    const binary = atob(parts[1]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mimeMatch[1] || 'image/jpeg' });
  } catch {
    return null;
  }
}

function isPaymentDataUrl(value) {
  return /^data:image\//i.test(String(value || ''));
}

async function migrateLegacyPaymentScreenshots() {
  let raw = null;
  try {
    raw = localStorage.getItem(ORDER_KEY);
  } catch {
    return;
  }
  if (!raw) return;

  let orders;
  try {
    orders = JSON.parse(raw);
  } catch {
    return;
  }
  if (!Array.isArray(orders)) return;

  let changed = false;
  for (const order of orders) {
    if (!order || !isPaymentDataUrl(order.paymentScreenshot)) continue;
    const id = String(order.id || '').trim();
    if (!id) continue;
    const blob = dataUrlToBlob(order.paymentScreenshot);
    if (!blob) continue;
    try {
      await putPaymentProof(id, blob, order.paymentScreenshotName || 'Payment screenshot');
      order.paymentScreenshot = '';
      order.paymentScreenshotId = id;
      changed = true;
    } catch (error) {
      console.error('Could not migrate payment screenshot:', error);
    }
  }

  if (!changed) return;

  try {
    // The large Base64 screenshots have now been moved out of localStorage.
    // Only the small screenshot reference remains in each order.
    localStorage.setItem(ORDER_KEY, JSON.stringify(orders.map(normalizeOrder)));
  } catch (error) {
    console.error('Could not finish payment screenshot migration:', error);
  }
}

async function readFileAsPaymentBlob(file, options = {}) {
  if (!file || !String(file.type || '').startsWith('image/')) return null;
  const maxDimension = Number(options.maxDimension) || 1200;
  const quality = Number(options.quality) || 0.72;

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error || new Error('Could not read the payment screenshot.'));
    reader.onload = () => {
      const original = String(reader.result || '');
      if (!original) {
        reject(new Error('Could not read the payment screenshot.'));
        return;
      }
      const img = new Image();
      img.onload = () => {
        try {
          const sourceWidth = img.naturalWidth || img.width;
          const sourceHeight = img.naturalHeight || img.height;
          const scale = Math.min(1, maxDimension / Math.max(sourceWidth, sourceHeight));
          const width = Math.max(1, Math.round(sourceWidth * scale));
          const height = Math.max(1, Math.round(sourceHeight * scale));
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx || typeof canvas.toBlob !== 'function') {
            resolve(file);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          canvas.toBlob(blob => resolve(blob || file), 'image/jpeg', quality);
        } catch (error) {
          reject(error);
        }
      };
      img.onerror = () => reject(new Error('The selected payment screenshot is not a readable image.'));
      img.src = original;
    };
    reader.readAsDataURL(file);
  });
}

async function hydrateOwnerPaymentScreenshots() {
  const nodes = Array.from(document.querySelectorAll('[data-payment-screenshot-id]'));
  if (!nodes.length) return;

  for (const node of nodes) {
    const id = node.getAttribute('data-payment-screenshot-id');
    if (!id) continue;
    try {
      const proof = await getPaymentProof(id);
      if (!proof?.blob) {
        node.innerHTML = '<small>Screenshot unavailable</small>';
        continue;
      }
      const url = URL.createObjectURL(proof.blob);
      paymentProofObjectUrls.add(url);
      const link = node.querySelector('.owner-payment-screenshot-link');
      const image = node.querySelector('.owner-payment-screenshot');
      if (link) link.href = url;
      if (image) image.src = url;
    } catch (error) {
      console.error('Could not load payment screenshot:', error);
      node.innerHTML = '<small>Could not load screenshot</small>';
    }
  }
}

window.addEventListener('beforeunload', () => {
  paymentProofObjectUrls.forEach(url => URL.revokeObjectURL(url));
  paymentProofObjectUrls.clear();
});
const STATUS_META = {
  Pending: { icon: '🟡', className: 'status--pending' },
  Accepted: { icon: '🟢', className: 'status--accepted' },
  Preparing: { icon: '🟠', className: 'status--preparing' },
  'Ready for Pickup': { icon: '🔵', className: 'status--ready' },
  Completed: { icon: '✅', className: 'status--completed' },
  Cancelled: { icon: '🔴', className: 'status--cancelled' }
};
let shopSearchQuery = '';
let productSearchQuery = '';
// Payment QR files are shop-specific. Only kpay-rice.jpg exists in the supplied project.
// Add kpay-noodles.jpg and kpay-drinks.jpg when those shops' real QR images are available.
const shops = [
  { id: 'rice', name: 'မေတ္တာရိပ်', description: 'Build a fresh Myanmar rice meal your way.', category: 'rice', image: 'bellou.jpg', prep: '10–15 min', location: 'Ground floor', special: { title: 'Today\'s Special', item: 'Duck Egg Curry', note: 'A rich Myanmar-style duck egg curry, freshly prepared for pickup.' }, paymentInfo: { shopName: 'မေတ္တာရိပ်', phoneNumber: '09123456789', accountName: 'Daw Hla', qrImage: 'kpay-rice.jpg', instructions: 'Send the exact amount to the KPay number below and upload the payment screenshot after transfer for quick verification.' } },
  { id: 'noodles', name: 'သီရိ', description: 'UTYCC favourites: wok-fried noodles and soup bowls.', category: 'noodles', image: 'StirFriedNoodles.jpg', prep: '5–10 min', location: 'Ground floor', special: { title: 'Today\'s Special', item: 'Stir-Fried Noodles', note: 'Fresh wok-fried noodles with vegetables and a savoury sauce.' }, paymentInfo: { shopName: 'သီရိ', phoneNumber: '09987654321', accountName: 'သီရိ', qrImage: 'kpay-noodles.png', instructions: 'Send the exact amount to the KPay number below and upload the payment screenshot after transfer for quick verification.' } },
  { id: 'drinks', name: 'မေမေ့လက်ရာ', description: 'Cold drinks, yogurt blends, coffee, and quick snacks.', category: 'drinks', image: 'StrawberryYogurt.jpg', prep: '3–5 min', location: 'Ground floor', special: { title: 'Today\'s Special', item: 'Strawberry Yogurt', note: 'A cool, creamy strawberry yogurt blend for a refreshing class break.' }, paymentInfo: { shopName: 'မေမေ့လက်ရာ', phoneNumber: '09456789012', accountName: 'မေမေ့လက်ရာ', qrImage: 'kpay-drinks.png', instructions: 'Send the exact amount to the KPay number below and upload the payment screenshot after transfer for quick verification.' } }
];

const INITIAL_OWNER_SETTINGS = {
  rice: { description: 'Build a fresh Myanmar rice meal your way.', kpayPhone: '09123456789', kpayAccountName: 'Daw Hla' },
  noodles: { description: 'UTYCC favourites: wok-fried noodles and soup bowls.', kpayPhone: '09987654321', kpayAccountName: 'သီရိ' },
  drinks: { description: 'Cold drinks, yogurt blends, coffee, and quick snacks.', kpayPhone: '09456789012', kpayAccountName: 'မေမေ့လက်ရာ' }
};
function defaultOwnerSettings(shopId) {
  const initial = INITIAL_OWNER_SETTINGS[shopId] || {};
  return {
    open: true,
    description: initial.description || '',
    shopPhone: '',
    kpayEnabled: true,
    kpayPhone: initial.kpayPhone || '',
    kpayAccountName: initial.kpayAccountName || '',
    waveEnabled: true,
    wavePhone: '',
    cashEnabled: true,
    pickupStart: '07:00',
    pickupEnd: '18:00',
    pickupInstructions: 'Please arrive at your selected pickup time.'
  };
}
function getAllOwnerSettings() {
  try {
    const value = JSON.parse(localStorage.getItem(OWNER_SETTINGS_KEY) || '{}');
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}
function getOwnerSettings(shopId) {
  const all = getAllOwnerSettings();
  return { ...defaultOwnerSettings(shopId), ...(all[shopId] || {}) };
}
function saveOwnerSettings(shopId, settings) {
  const all = getAllOwnerSettings();
  all[shopId] = { ...defaultOwnerSettings(shopId), ...settings };
  localStorage.setItem(OWNER_SETTINGS_KEY, JSON.stringify(all));
  applyOwnerSettings();
}
function applyOwnerSettings() {
  const all = getAllOwnerSettings();
  shops.forEach(shop => {
    const saved = all[shop.id];
    if (!saved) return;
    shop.open = saved.open !== false;
    if (typeof saved.description === 'string') shop.description = saved.description;
    shop.phone = String(saved.shopPhone || '');
    shop.paymentInfo = shop.paymentInfo || {};
    shop.paymentInfo.phoneNumber = String(saved.kpayPhone || shop.paymentInfo.phoneNumber || '');
    shop.paymentInfo.accountName = String(saved.kpayAccountName || shop.paymentInfo.accountName || '');
    shop.paymentInfo.wavePhone = String(saved.wavePhone || '');
    shop.paymentInfo.kpayEnabled = saved.kpayEnabled !== false;
    shop.paymentInfo.waveEnabled = saved.waveEnabled !== false;
    shop.paymentInfo.cashEnabled = saved.cashEnabled !== false;
    shop.paymentInfo.pickupStart = saved.pickupStart || '07:00';
    shop.paymentInfo.pickupEnd = saved.pickupEnd || '18:00';
    shop.paymentInfo.pickupInstructions = saved.pickupInstructions || '';
  });
}
function getOwnerCredentials() {
  const defaults = JSON.parse(JSON.stringify(DEFAULT_OWNER_CREDENTIALS));
  try {
    const saved = JSON.parse(localStorage.getItem(OWNER_CREDENTIALS_KEY) || '{}');
    Object.keys(defaults).forEach(shopId => {
      if (saved?.[shopId]?.name && saved?.[shopId]?.password) {
        defaults[shopId] = { name: String(saved[shopId].name), password: String(saved[shopId].password) };
      }
    });
  } catch {
    /* Use defaults. */
  }
  return defaults;
}
function saveOwnerCredential(shopId, name, password) {
  const credentials = getOwnerCredentials();
  credentials[shopId] = { name: String(name), password: String(password) };
  localStorage.setItem(OWNER_CREDENTIALS_KEY, JSON.stringify(credentials));
}
function isShopOpen(shopId) {
  return getOwnerSettings(shopId).open !== false;
}
function isPaymentEnabled(shopId, method) {
  const settings = getOwnerSettings(shopId);
  if (method === 'kpay') return settings.kpayEnabled !== false;
  if (method === 'wave') return settings.waveEnabled !== false;
  if (method === 'cash') return settings.cashEnabled !== false;
  return false;
}
function isTimeWithinWindow(time, start, end) {
  if (!time || !start || !end) return true;
  return time >= start && time <= end;
}
applyOwnerSettings();

const products = [
  { id: 'rice-bowl', shopId: 'rice', name: 'Duck Egg Curry', category: 'Rice Meals', price: 2600, image: 'bellou.jpg', description: 'Myanmar-style duck eggs gently simmered in a rich, savoury curry sauce.' },
  { id: 'pork-curry', shopId: 'rice', name: 'Fish Ball Curry', category: 'Rice Meals', price: 3000, image: 'ngarphal.jpg', description: 'Tender fish balls cooked in a fragrant curry sauce, ready for pickup.' },
  { id: 'beef-potato-curry', shopId: 'rice', name: 'Stir-Fried Water Spinach', category: 'Side Dishes', price: 1800, image: 'kanson.jpg', description: 'Fresh water spinach quickly stir-fried with garlic and savoury seasonings.' },
  { id: 'fried-noodles', shopId: 'noodles', name: 'Fried Noodles', category: 'Noodles', price: 3500, image: 'FriedNoodles.jpg', description: 'Wok-fried noodles with vegetables and a savoury UTYCC-style sauce.' },
  { id: 'mohinga', shopId: 'noodles', name: 'Mohinga', category: 'Noodles', price: 2800, image: 'Mohinga.jpg', description: 'Myanmar fish noodle soup with herbs and crispy fritters.' },
  { id: 'nan-gyi-thoke', shopId: 'noodles', name: 'Nan Gyi Thoke', category: 'Noodles', price: 2500, image: 'Nan Gyi Thoke.jpg', description: 'Rich chicken curry noodle salad with a bright, tangy finish.' },
  { id: 'strawberry-yogurt', shopId: 'drinks', name: 'Strawberry Yogurt', category: 'Drinks', price: 1500, image: 'StrawberryYogurt.jpg', description: 'Creamy yogurt blended with strawberry and ice.' },
  { id: 'coffee', shopId: 'drinks', name: 'Iced UTYCC Coffee', category: 'Drinks', price: 1400, image: 'coffee.jpg', description: 'A smooth iced coffee for long lab and study sessions.' },
  { id: 'potato-mala', shopId: 'drinks', name: 'Potato Mala', category: 'Snacks', price: 2100, image: 'PotatoMarlar.jpg', description: 'Spiced crispy potato bites for a quick break.' }
];
const riceOptions = {
  rice: [{ name: 'White Rice', price: 700 }, { name: 'Fried Rice', price: 1100 }, { name: 'Sticky Rice', price: 900 }],
  curry: [{ name: 'Chicken Curry', price: 2300 }, { name: 'Pork Curry', price: 2500 }, { name: 'Beef Curry', price: 2800 }, { name: 'Fish Curry', price: 2200 }, { name: 'Egg Curry', price: 1500 }],
  sides: [{ name: 'Fried Egg', price: 500 }, { name: 'Omelette', price: 800 }, { name: 'Fried Fish', price: 1200 }, { name: 'Fried Chicken', price: 1400 }, { name: 'Vegetables', price: 600 }, { name: 'Tofu', price: 500 }, { name: 'Potato', price: 500 }, { name: 'Soup', price: 400 }],
  extras: [{ name: 'Extra Rice', price: 400 }, { name: 'Extra Curry', price: 1000 }, { name: 'Extra Sauce', price: 200 }, { name: 'Chili', price: 0 }, { name: 'Salad', price: 400 }]
};
function applyMenuChanges() {
  try {
    const changes = JSON.parse(localStorage.getItem(MENU_KEY)) || [];
    changes.forEach(change => {
      const existing = products.find(product => product.id === change.id);
      if (existing) {
        Object.assign(existing, change);
      } else {
        products.push({ ...change });
      }
    });
  } catch {
    /* Storage may be unavailable. */
  }
}
applyMenuChanges();

function isProductActive(product) {
  return Boolean(product) && product.deleted !== true && product.active !== false;
}

function visibleProducts(shopId = null) {
  return products.filter(product => {
    if (!isProductActive(product)) return false;
    return shopId ? product.shopId === shopId : true;
  });
}

function resolveImageSrc(image) {
  const value = String(image || '').trim();
  if (!value) return '';
  if (/^(data:|https?:|blob:|\/\/)/i.test(value)) return value;
  if (value.startsWith('../') || value.startsWith('./') || value.startsWith('/')) return value;
  return location.pathname.includes('/staff/') ? `../${value}` : value;
}

function saveMenuChange(change) {
  let changes = [];
  try {
    changes = JSON.parse(localStorage.getItem(MENU_KEY)) || [];
    if (!Array.isArray(changes)) changes = [];
  } catch {
    changes = [];
  }
  const index = changes.findIndex(item => item.id === change.id);
  if (index >= 0) changes[index] = { ...changes[index], ...change };
  else changes.push({ ...change });
  localStorage.setItem(MENU_KEY, JSON.stringify(changes));
}

function makeMenuProductId(shopId) {
  const safeShop = String(shopId || 'shop').replace(/[^a-z0-9_-]/gi, '-');
  return `menu-${safeShop}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function assignRandomDailySpecials() {
  shops.forEach(shop => {
    const shopProducts = visibleProducts(shop.id);
    if (!shopProducts.length) return;
    const special = shopProducts[Math.floor(Math.random() * shopProducts.length)];
    shop.special = { title: "Today's Special", item: special.name, note: special.description };
    shop.image = special.image;
  });
}
assignRandomDailySpecials();
const money = (n) => `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Number(n) || 0)} MMK`;
const esc = (value) => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' })[c]);
const getCart = () => { try { return (JSON.parse(localStorage.getItem(CART_KEY)) || []).map((item, index) => { if (item.custom) return item.price < 50 ? { ...item, price: item.price * 1000 } : item; if (item.productId) return item; const product = getProduct(item.id); return product ? { uid: `legacy-${item.id}-${item.size || index}`, productId: item.id, shopId: product.shopId, quantity: item.quantity || 1, description: item.size ? `Portion: ${item.size}` : '' } : item; }); } catch { return []; } };
const saveCart = (cart) => { localStorage.setItem(CART_KEY, JSON.stringify(cart)); updateCartCount(); };
const getShop = (id) => shops.find(shop => shop.id === id);
const getProduct = (id) => products.find(product => product.id === id);
const itemPrice = (item) => item.price ?? getProduct(item.productId)?.price ?? 0;
const itemName = (item) => item.name ?? getProduct(item.productId)?.name ?? 'Menu item';
function getShopPaymentInfo(shopId) {
  const shop = getShop(shopId) || currentShop();
  return shop?.paymentInfo || {
    shopName: shop?.name || 'Selected shop',
    phoneNumber: '09xxxxxxxxx',
    accountName: '',
    qrImage: '',
    instructions: 'Send the exact amount through KPay and upload your screenshot for faster verification.'
  };
}
function toast(message) { let el = document.querySelector('.toast'); if (!el) { el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); document.body.append(el); } el.textContent = message; el.classList.add('is-visible'); clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.remove('is-visible'), 2500); }
function updateCartCount() {
  const count = getCart().reduce((sum, item) => sum + item.quantity, 0);
  document.querySelectorAll('[data-cart-link]').forEach(link => {
    link.innerHTML = `<span class="app-sidebar__icon" aria-hidden="true">🛒</span><span class="app-sidebar__label">Cart${count ? ` (${count})` : ''}</span>`;
    link.classList.toggle('has-items', count > 0);
  });
}
function selectShop(id) { localStorage.setItem(SHOP_KEY, id); }
function currentShop() { return getShop(localStorage.getItem(SHOP_KEY)) || shops[0]; }
function addProduct(productId, options = {}) {
  if (!isSignedIn()) {
    document.querySelector('[data-open-auth]')?.click();
    return;
  }

  const product = getProduct(productId);
  if (product && !isShopOpen(product.shopId)) {
    toast('This shop is currently closed.');
    return;
  }
  if (!isProductActive(product)) {
    toast('This menu item is currently unavailable.');
    return;
  }

  const quantity = Math.max(1, Number(options.quantity) || 1);
  const portion = String(options.portion || '').trim();
  const description = portion ? `Portion: ${portion}` : '';
  const cart = getCart();
  const existing = cart.find(item =>
    item.productId === productId &&
    String(item.description || '') === description
  );

  if (existing) {
    existing.quantity = (Number(existing.quantity) || 0) + quantity;
  } else {
    cart.push({
      uid: `product-${productId}-${portion ? portion.toLowerCase().replace(/[^a-z0-9]+/g, '-') : 'standard'}`,
      productId: product.id,
      shopId: product.shopId,
      quantity,
      description
    });
  }

  saveCart(cart);
  toast(`${product.name} added to cart.`);
}

function addCurrentProductFromDetails() {
  const productId =
    document.querySelector('[data-add-current-product]')?.dataset.productId ||
    new URLSearchParams(location.search).get('product');

  if (!productId) return;

  const quantityInput = document.querySelector('#quantity');
  const quantity = Math.max(1, Number(quantityInput?.value) || 1);
  const selectedPortion = document.querySelector('[data-details-sizes] .option-chip.is-selected');
  const portion = selectedPortion?.textContent?.trim() || '';

  addProduct(productId, { quantity, portion });
}
function renderProductCard(product) {
  const shop = getShop(product.shopId);
  const open = isShopOpen(product.shopId);
  return `<article class="product-card" data-product-link="${esc(product.id)}" tabindex="0" role="button" aria-label="View details for ${esc(product.name)}">
    <img class="product-card__media" src="${esc(resolveImageSrc(product.image))}" alt="${esc(product.name)}">
    <div class="product-card__body">
      <p class="eyebrow">${esc(shop?.name || 'Shop')} · ${open ? 'Open' : 'Closed'}</p>
      <h3 class="product-card__title">${esc(product.name)}</h3>
      <p class="product-card__text">${esc(product.description || '')}</p>
      <div class="product-card__meta">
        <span class="price">${money(product.price)}</span>
        <button class="button" type="button" data-add-product="${esc(product.id)}" ${open ? '' : 'disabled'}>${open ? 'Add' : 'Closed'}</button>
      </div>
    </div>
  </article>`;
}
function renderProductDetails() {
  const holder = document.querySelector('[data-product-details]');
  if (!holder) return;
  const params = new URLSearchParams(location.search);
  const productId = params.get('product') || params.get('id');
  const product = getProduct(productId);
  if (!product) {
    holder.innerHTML = '<div class="empty-state"><h2>Product not found</h2><p>Choose another item from the menu to view its details.</p></div>';
    return;
  }
  const shop = getShop(product.shopId);
  const name = holder.querySelector('[data-details-name]');
  const price = holder.querySelector('[data-details-price]');
  const description = holder.querySelector('[data-details-description]');
  const image = holder.querySelector('[data-details-image]');
  const status = holder.querySelector('[data-details-status]');
  const addButton = holder.querySelector('[data-add-current-product]');
  if (name) name.textContent = product.name;
  if (price) price.textContent = money(product.price);
  if (description) description.textContent = product.description;
  if (image) {
    image.src = resolveImageSrc(product.image);
    image.alt = product.name;
  }
  if (status) status.textContent = shop ? `${shop.name} · Available now` : 'Available now';
  if (addButton) addButton.dataset.productId = product.id;
  document.title = `${product.name} | UTYCC Canteen`;
}
function renderShops() {
  const grid = document.querySelector('#shopsGrid');
  if (!grid) return;
  const draw = () => {
    const q = shopSearchQuery.toLowerCase();
    const filter = document.querySelector('.filter-chip.is-selected')?.dataset.filter || 'all';
    const matching = shops.filter(s => (filter === 'all' || s.category === filter) && `${s.name} ${s.description}`.toLowerCase().includes(q));
    grid.innerHTML = matching.map(s => `<article class="shop-card"><img class="shop-card__banner" src="${esc(resolveImageSrc(s.image))}" alt="${esc(s.name)}"><div class="shop-card__body"><div class="shop-card__header"><h2 class="shop-card__title">${esc(s.name)}</h2><span class="badge ${s.open === false ? 'badge--unavailable' : 'badge--available'}">${s.open === false ? 'Closed' : 'Open'}</span></div><p class="shop-card__desc">${esc(s.description)}</p><div class="shop-special"><p class="shop-special__eyebrow">Today's special menu</p><h3 class="shop-special__title">${esc(s.special?.item || 'Chef\'s pick')}</h3><p class="shop-special__text">${esc(s.special?.note || '')}</p></div><p class="shop-card__meta">${s.location || 'Ground floor'} · ${s.prep}</p><a class="button button--full" href="shop-detail.html?shop=${s.id}" data-enter-shop="${s.id}">Enter Shop</a></div></article>`).join('') || '<div class="empty-state"><h2>No shops found</h2><p>Try a different search or filter.</p></div>';
  };
  draw();
  const searchInput = document.querySelector('#shopSearch');
  const searchButton = document.querySelector('#shopSearchButton');
  if (searchInput) searchInput.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); shopSearchQuery = searchInput.value.trim().toLowerCase(); draw(); } });
  if (searchButton) searchButton.addEventListener('click', () => { shopSearchQuery = searchInput?.value.trim().toLowerCase() || ''; draw(); });
  document.querySelectorAll('#shopFilters .filter-chip').forEach(btn => btn.addEventListener('click', () => { document.querySelectorAll('#shopFilters .filter-chip').forEach(b => b.classList.remove('is-selected')); btn.classList.add('is-selected'); draw(); }));
}
function renderProducts() {
  const grid = document.querySelector('#product-grid');
  if (!grid) return;
  const query = productSearchQuery.toLowerCase();
  const matching = visibleProducts().filter(product => `${product.name} ${product.description || ''} ${product.category || ''} ${getShop(product.shopId)?.name || ''}`.toLowerCase().includes(query));
  grid.innerHTML = matching.map(renderProductCard).join('') || '<div class="empty-state"><h2>No products found</h2><p>Try a different search term.</p></div>';
}

function getFeaturedProducts() {
  return shops.map(shop => {
    const shopProducts = visibleProducts(shop.id);
    return shopProducts[Math.floor(Math.random() * shopProducts.length)];
  }).filter(Boolean);
}

function syncShopPage() {
  const params = new URLSearchParams(location.search);
  const selected = getShop(params.get('shop')) || currentShop();
  selectShop(selected.id);
  document.querySelectorAll('[data-current-shop]').forEach(el => el.textContent = selected.name);
  document.querySelectorAll('[data-shop-switch]').forEach(el => el.value = selected.id);
  const title = document.querySelector('#shop-title');
  if (title) title.textContent = selected.name;
  const description = document.querySelector('#shop-description');
  if (description) description.textContent = selected.description;
  const menu = document.querySelector('#shop-menu');
  if (menu) {
    const specialMarkup = selected.special ? `<section class="shop-special shop-special--detail"><p class="shop-special__eyebrow">Today's special menu</p><h3 class="shop-special__title">${esc(selected.special.item)}</h3><p class="shop-special__text">${esc(selected.special.note)}</p></section>` : '';
    const shopProducts = visibleProducts(selected.id);
    menu.innerHTML = `${specialMarkup}${shopProducts.map(renderProductCard).join('') || '<div class="empty-state"><h2>Menu coming soon</h2><p>Please choose another shop.</p></div>'}`;
    document.querySelector('#rice-builder')?.toggleAttribute('hidden', selected.id !== 'rice');
  }
}
function initRiceBuilder() { const form = document.querySelector('#rice-builder'); if (!form) return; const optionMarkup = (group, label, multiple = false) => `<fieldset class="meal-step"><legend><span>${label}</span><small>${multiple ? 'Choose any' : 'Choose one'}</small></legend><div class="meal-options">${riceOptions[group].map((o, index) => `<label class="meal-option"><input type="${multiple ? 'checkbox' : 'radio'}" name="${group}" value="${o.name}" data-price="${o.price}" ${!multiple && index === 0 ? 'checked' : ''}><span>${o.name}<b>+${money(o.price)}</b></span></label>`).join('')}</div></fieldset>`; form.innerHTML = `<div class="progress-indicator" aria-label="Meal builder progress"><span class="is-active">1 Rice</span><span>2 Curry</span><span>3 Sides</span><span>4 Extras</span><span>5 Review</span></div>${optionMarkup('rice', 'Choose your rice')} ${optionMarkup('curry', 'Choose a curry')} ${optionMarkup('sides', 'Add side dishes', true)} ${optionMarkup('extras', 'Optional extras', true)}<div class="meal-summary"><div><p class="eyebrow">Your custom meal</p><h3 id="meal-name">White Rice + Chicken Curry</h3><p id="meal-details">No sides or extras yet.</p></div><div><label for="meal-quantity">Quantity</label><input id="meal-quantity" type="number" min="1" value="1"><strong id="meal-total">$0.00</strong></div><button class="button button--accent" type="submit">Add meal to cart</button></div>`; const calculate = () => { const picked = [...form.querySelectorAll('input:checked')]; const rice = picked.find(i => i.name === 'rice'); const curry = picked.find(i => i.name === 'curry'); const sides = picked.filter(i => i.name === 'sides'); const extras = picked.filter(i => i.name === 'extras'); const quantity = Math.max(1, Number(form.querySelector('#meal-quantity').value) || 1); const price = picked.reduce((sum, i) => sum + Number(i.dataset.price), 0); form.querySelector('#meal-name').textContent = `${rice?.value || 'Rice'} + ${curry?.value || 'Curry'}`; form.querySelector('#meal-details').textContent = [...sides, ...extras].map(i => i.value).join(', ') || 'No sides or extras yet.'; form.querySelector('#meal-total').textContent = money(price * quantity); return { rice: rice?.value, curry: curry?.value, sides: sides.map(i => i.value), extras: extras.map(i => i.value), price, quantity }; }; form.addEventListener('input', calculate); form.addEventListener('submit', event => { event.preventDefault(); const meal = calculate(); const cart = getCart(); cart.push({ uid: `rice-${Date.now()}`, name: `${meal.rice} + ${meal.curry}`, description: [...meal.sides, ...meal.extras].join(', ') || 'Custom rice meal', price: meal.price, quantity: meal.quantity, shopId: 'rice', custom: meal }); saveCart(cart); toast('Custom rice meal added to cart.'); }); calculate(); }
function renderCart() {
  const holder = document.querySelector('#cart-groups');
  const empty = document.querySelector('#cart-empty');
  const footer = document.querySelector('.cart-footer');
  if (!holder) return;

  if (!isSignedIn()) {
    if (empty) empty.hidden = true;
    holder.innerHTML = '';
    if (footer) footer.hidden = true;
    return;
  }

  if (footer) footer.hidden = false;
  const cart = getCart();
  if (empty) empty.hidden = cart.length > 0;

  holder.innerHTML = [...new Set(cart.map(i => i.shopId))].map(shopId => {
    const shop = getShop(shopId);
    const items = cart.filter(i => i.shopId === shopId);
    const total = items.reduce((sum, i) => sum + itemPrice(i) * i.quantity, 0);

    return `<section class="cart-group">
      <h2>${esc(shop?.name || 'Canteen order')}</h2>
      ${items.map(i => `<article class="cart-line">
        <div>
          <h3>${esc(itemName(i))}</h3>
          <p>${esc(i.description || (i.custom ? `${i.custom.sides.join(', ') || 'No sides'} · ${i.custom.extras.join(', ') || 'No extras'}` : 'Standard menu item'))}</p>
          <span>${money(itemPrice(i))} each</span>
        </div>
        <div class="quantity-control">
          <button type="button" data-cart-change="${esc(i.uid)}" data-delta="-1" aria-label="Decrease quantity">−</button>
          <input type="number" min="1" value="${Math.max(1, Number(i.quantity) || 1)}" data-cart-quantity="${esc(i.uid)}" aria-label="Quantity for ${esc(itemName(i))}">
          <button type="button" data-cart-change="${esc(i.uid)}" data-delta="1" aria-label="Increase quantity">+</button>
        </div>
        <strong>${money(itemPrice(i) * i.quantity)}</strong>
        <button class="text-button" type="button" data-cart-remove="${esc(i.uid)}">Remove</button>
      </article>`).join('')}
      <p class="shop-subtotal">Shop subtotal <strong>${money(total)}</strong></p>
    </section>`;
  }).join('');

  const total = cart.reduce((sum, i) => sum + itemPrice(i) * i.quantity, 0);
  document.querySelectorAll('[data-cart-total]').forEach(el => el.textContent = money(total));
  document.querySelector('#checkout-link')?.toggleAttribute('aria-disabled', !cart.length);
}

function getCheckoutGroups() {
  const cart = getCart();
  return [...new Set(cart.map(item => item.shopId))].map(shopId => {
    const items = cart.filter(item => item.shopId === shopId);
    const total = items.reduce((sum, item) => sum + itemPrice(item) * item.quantity, 0);
    return { shopId, shop: getShop(shopId), items, total };
  });
}
function setKPayFieldsVisibility(shopId, isKPay) {
  const uploadSection = document.querySelector(`[data-kpay-upload-section="${shopId}"]`);
  const infoPanel = document.querySelector(`[data-kpay-info="${shopId}"]`);
  if (uploadSection) uploadSection.toggleAttribute('hidden', !isKPay);
  if (infoPanel) {
    infoPanel.toggleAttribute('hidden', !isKPay);
    if (!isKPay) {
      infoPanel.innerHTML = '';
      return;
    }
    const shop = getShop(shopId);
    const paymentInfo = shop?.paymentInfo || {};
    const accountMarkup = paymentInfo.accountName ? `<div><span>Account</span><strong>${esc(paymentInfo.accountName)}</strong></div>` : '';
    const qrMarkup = paymentInfo.qrImage
      ? `<div class="payment-info-panel__qr"><img src="${esc(paymentInfo.qrImage)}" alt="KPay QR for ${esc(paymentInfo.shopName || shop?.name || 'selected shop')}" onerror="this.closest('.payment-info-panel__qr').innerHTML='<p>Shop-specific KPay QR image is not available.</p>'"></div>`
      : '<div class="payment-info-panel__qr"><p>Shop-specific KPay QR image is not configured yet.</p></div>';
    infoPanel.innerHTML = `<h3>${esc(paymentInfo.shopName || shop?.name || 'KPay payment')}</h3><div class="payment-info-panel__grid"><div><span>Phone</span><strong>${esc(paymentInfo.phoneNumber || '09xxxxxxxxx')}</strong></div>${accountMarkup}<div><span>Status</span><strong>Pending Verification</strong></div></div><p class="payment-info-panel__instructions">${esc(paymentInfo.instructions || 'Send the exact amount through KPay and upload your screenshot for faster verification.')}</p>${qrMarkup}`;
  }
}

function updatePaymentPanel(shopId, method) {
  const panel = document.querySelector(`[data-kpay-info="${shopId}"]`);
  if (!panel) return;
  if (!method || method === 'cash') {
    panel.hidden = true;
    panel.innerHTML = '';
    return;
  }
  const shop = getShop(shopId);
  const settings = getOwnerSettings(shopId);
  const paymentInfo = shop?.paymentInfo || {};
  const isKPay = method === 'kpay';
  const account = isKPay ? (settings.kpayAccountName || paymentInfo.accountName || '') : (settings.wavePhone || paymentInfo.wavePhone || '');
  const phone = isKPay ? (settings.kpayPhone || paymentInfo.phoneNumber || '') : (settings.wavePhone || paymentInfo.wavePhone || '');
  const title = isKPay ? 'KPay payment' : 'Wave Money payment';
  const qrMarkup = isKPay && paymentInfo.qrImage
    ? `<div class="payment-info-panel__qr"><img src="${esc(paymentInfo.qrImage)}" alt="KPay QR for ${esc(paymentInfo.shopName || shop?.name || 'selected shop')}"></div>`
    : '';
  panel.hidden = false;
  panel.innerHTML = `<h3>${esc(title)}</h3><div class="payment-info-panel__grid"><div><span>Phone / account</span><strong>${esc(phone || 'Not configured')}</strong></div>${account && account !== phone ? `<div><span>Account name</span><strong>${esc(account)}</strong></div>` : ''}<div><span>Status</span><strong>Ready for payment</strong></div></div><p class="payment-info-panel__instructions">${esc(isKPay ? (paymentInfo.instructions || 'Send the exact amount and upload your payment screenshot for verification.') : 'Send the exact amount to the Wave Money account shown above before pickup.')}</p>${qrMarkup}`;
}

function renderCheckout() {
  const summary = document.querySelector('#checkout-summary');
  const total = document.querySelector('#checkout-total');
  const groupsHolder = document.querySelector('#checkout-groups');
  const empty = document.querySelector('#checkout-empty');
  const placeAll = document.querySelector('#place-all-orders');
  const cart = getCart();
  const paymentValues = {};

  document.querySelectorAll('[data-shop-payment]').forEach(select => {
    paymentValues[select.dataset.shopPayment] = select.value;
  });

  const groups = getCheckoutGroups();

  if (summary) {
    summary.innerHTML = groups.length ? groups.map(group => `
      <li><span>${esc(group.shop?.name || 'Canteen order')}<small>${group.items.length} item${group.items.length === 1 ? '' : 's'}</small></span><strong>${money(group.total)}</strong></li>
    `).join('') : '<li>Your cart is empty.</li>';
  }

  if (total) {
    total.textContent = money(cart.reduce((sum, item) => sum + itemPrice(item) * item.quantity, 0));
  }

  if (!groupsHolder) return;

  if (!groups.length) {
    groupsHolder.innerHTML = '';
    if (empty) empty.hidden = false;
    if (placeAll) placeAll.hidden = true;
    return;
  }

  if (empty) empty.hidden = true;
  if (placeAll) placeAll.hidden = false;

  groupsHolder.innerHTML = groups.map(group => {
    const savedPayment = paymentValues[group.shopId];
    const paymentValue = savedPayment && isPaymentEnabled(group.shopId, savedPayment) ? savedPayment : (isPaymentEnabled(group.shopId, 'cash') ? 'cash' : isPaymentEnabled(group.shopId, 'kpay') ? 'kpay' : 'wave');
    return `
      <section class="checkout-shop-card">
        <div class="checkout-shop-card__header">
          <div><h3>${esc(group.shop?.name || 'Canteen order')}</h3><p>${group.items.length} item${group.items.length === 1 ? '' : 's'} · ${money(group.total)} · Pickup ${esc(getOwnerSettings(group.shopId).pickupStart)}–${esc(getOwnerSettings(group.shopId).pickupEnd)}</p></div>
          <strong>${money(group.total)}</strong>
        </div>

        <ul class="summary-list">
          ${group.items.map(item => `
            <li><span>${esc(itemName(item))} × ${item.quantity}<small>${esc(item.description || 'Standard menu item')}</small></span><strong>${money(itemPrice(item) * item.quantity)}</strong></li>
          `).join('')}
        </ul>

        <div class="form-grid checkout-shop-form-grid">
          <div class="form-field">
            <label class="form-label" for="payment-${group.shopId}">Payment</label>
            <select class="form-select" id="payment-${group.shopId}" data-shop-payment="${group.shopId}">
              ${isPaymentEnabled(group.shopId, 'cash') ? `<option value="cash" ${paymentValue === 'cash' ? 'selected' : ''}>Cash on pickup</option>` : ''}
              ${isPaymentEnabled(group.shopId, 'kpay') ? `<option value="kpay" ${paymentValue === 'kpay' ? 'selected' : ''}>KPay</option>` : ''}
              ${isPaymentEnabled(group.shopId, 'wave') ? `<option value="wave" ${paymentValue === 'wave' ? 'selected' : ''}>Wave Money</option>` : ''}
            </select>
          </div>

          <div class="form-field form-field--full" data-kpay-upload-section="${group.shopId}" ${paymentValue === 'kpay' ? '' : 'hidden'}>
            <label class="form-label" for="payment-screenshot-${group.shopId}">Upload payment screenshot <span class="form-help-inline">(optional)</span></label>
            <input class="form-input" id="payment-screenshot-${group.shopId}" type="file" accept="image/*" data-shop-screenshot="${group.shopId}">
            <p class="form-help">Upload a screenshot after sending the transfer so the shop can verify it quickly.</p>
          </div>
        </div>

        <div class="payment-info-panel" data-kpay-info="${group.shopId}" ${paymentValue === 'kpay' ? '' : 'hidden'}></div>
      </section>
    `;
  }).join('');

  updateCheckoutPanels();

  // The global delegated checkout handler in initEvents() handles this button.
  // Do not attach a second onclick handler here: two handlers can submit the
  // same order twice and the second call can briefly report an empty cart.
}

function updateCheckoutPanels() {
  document.querySelectorAll('[data-shop-payment]').forEach(select => {
    const shopId = select.dataset.shopPayment;
    const isKPay = select.value === 'kpay';
    setKPayFieldsVisibility(shopId, isKPay);
    updatePaymentPanel(shopId, select.value);
  });
}
function renderSharedChrome() {
  // Remove legacy per-page navigation before mounting the one shared sidebar.
  document.querySelectorAll('.shared-chrome').forEach(element => element.remove());
  document.querySelectorAll('.site-header, .mobile-header, .site-sidebar, .sidebar-overlay, #authOverlay, #authModal').forEach(element => element.remove());
  const page = location.pathname.split('/').pop() || 'index.html';
  const prefix = location.pathname.includes('/staff/') ? '../' : '';
  const nav = [
    ['index.html', 'Home', '⌂'], ['shops.html', 'Shops', '⌕'], ['products.html', 'Products', '◫']
  ];
  if (isSignedIn()) {
    nav.push(['orders.html', 'My Orders', '✓']);
    nav.push(['cart.html', 'Cart', '🛒']);
  }
  nav.push(['about.html', 'About', 'i'], ['contact.html', 'Contact', '✉']);
  const activePage = page === 'shop-detail.html' ? 'shops.html' : page === 'product-details.html' ? 'products.html' : page;
  const links = nav.map(([href, label, icon]) => `<li><a href="${prefix}${href}" class="app-sidebar__link ${href === activePage ? 'is-active' : ''}" ${href === activePage ? 'aria-current="page"' : ''}><span aria-hidden="true">${icon}</span>${label}</a></li>`).join('');
  const chrome = document.createElement('div');
  chrome.className = 'shared-chrome';
  chrome.innerHTML = `<button class="sidebar-trigger" type="button" aria-label="Open navigation" aria-expanded="false" data-sidebar-toggle>☰</button><div class="sidebar-backdrop" data-sidebar-close></div><aside class="app-sidebar" aria-label="Primary navigation"><a class="app-sidebar__brand" href="${prefix}index.html"><span>YCC</span><strong>UTYCC<br>CANTEEN</strong></a><nav><ul>${links}</ul></nav><div class="app-sidebar__bottom"><button class="app-sidebar__signin" type="button" data-open-auth><span class="app-sidebar__icon" aria-hidden="true">➜</span><span class="app-sidebar__label">Sign In</span></button>${isSignedIn() ? `<a class="app-sidebar__cart" href="${prefix}cart.html" data-cart-link><span class="app-sidebar__icon" aria-hidden="true">🛒</span><span class="app-sidebar__label">Cart</span></a>` : ''}</div></aside><div class="auth-layer" id="sharedAuth" hidden><div class="auth-layer__backdrop" data-close-auth></div><section class="auth-dialog" role="dialog" aria-modal="true" aria-labelledby="auth-title"><button class="auth-dialog__close" type="button" aria-label="Close sign in" data-close-auth>×</button><div id="loginPanel"><p class="section__eyebrow">Welcome back</p><h2 id="auth-title">Login to your account</h2><form data-auth-form="login"><label>Phone number<input type="tel" name="phone" required autocomplete="tel" placeholder="09xxxxxxxxx"></label><label>Password<input type="password" name="password" required minlength="6" autocomplete="current-password" placeholder="Your password"></label><button class="button button--accent" type="submit">Log In</button></form><p>Don’t have an account? <button class="auth-text-button" type="button" data-show-signup>Sign Up</button></p></div><div id="signupPanel" hidden><p class="section__eyebrow">Create your account</p><h2>Join UTYCC Canteen</h2><form data-auth-form="signup"><label>Full name<input type="text" name="name" required autocomplete="name" placeholder="Your full name"></label><label>Phone number<input type="tel" name="phone" required autocomplete="tel" placeholder="09xxxxxxxxx"></label><label>Password<input type="password" name="password" required minlength="6" autocomplete="new-password" placeholder="At least 6 characters"></label><button class="button button--accent" type="submit">Create Account</button></form><p>Already have an account? <button class="auth-text-button" type="button" data-show-login>Log In</button></p></div></section></div>`;
  document.body.prepend(chrome);
}
function initSharedChrome() {
  if (document.body.dataset.sharedChromeInitialized === 'true') return;
  document.body.dataset.sharedChromeInitialized = 'true';
  const layer = document.querySelector('#sharedAuth');
  const openAuth = () => { layer.hidden = false; requestAnimationFrame(() => layer.classList.add('is-open')); layer.querySelector('input')?.focus(); };
  const closeAuth = () => { layer.classList.remove('is-open'); setTimeout(() => { layer.hidden = true; }, 180); };
  const setSidebar = (open) => { document.body.classList.toggle('sidebar-open', open); document.querySelector('[data-sidebar-toggle]')?.setAttribute('aria-expanded', String(open)); };
  document.addEventListener('click', event => { if (event.target.closest('[data-open-auth]')) openAuth(); if (event.target.closest('[data-close-auth]')) closeAuth(); if (event.target.closest('[data-sidebar-toggle]')) setSidebar(true); if (event.target.closest('[data-sidebar-close]')) setSidebar(false); if (event.target.closest('[data-customer-bell]')) { const wrapper = document.querySelector('.customer-notifications'); wrapper?.classList.add('is-open'); document.querySelector('.customer-notification-popover')?.classList.add('is-open'); const customer = localStorage.getItem('utyccCanteenUser'); if (customer) saveNotifications((JSON.parse(localStorage.getItem(NOTIFICATION_KEY) || '[]')).map(n => n.customer === customer ? { ...n, read: true } : n)); renderCustomerNotifications(); } if (event.target.closest('[data-close-customer-notifications]')) { document.querySelector('.customer-notifications')?.classList.remove('is-open'); document.querySelector('.customer-notification-popover')?.classList.remove('is-open'); } if (event.target.closest('[data-show-signup]')) { document.querySelector('#loginPanel').hidden = true; document.querySelector('#signupPanel').hidden = false; document.querySelector('#signupPanel input')?.focus(); } if (event.target.closest('[data-show-login]')) { document.querySelector('#signupPanel').hidden = true; document.querySelector('#loginPanel').hidden = false; document.querySelector('#loginPanel input')?.focus(); } });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') { closeAuth(); setSidebar(false); document.querySelector('.customer-notifications')?.classList.remove('is-open'); document.querySelector('.customer-notification-popover')?.classList.remove('is-open'); } });
  layer?.querySelectorAll('[data-auth-form]').forEach(form => form.addEventListener('submit', event => { event.preventDefault(); if (!form.checkValidity()) return form.reportValidity(); const name = form.elements.name?.value.trim(); localStorage.setItem('utyccCanteenUser', name || form.elements.phone.value.trim()); syncProfileControl(); closeAuth(); toast(name ? `Welcome, ${name}!` : 'Signed in successfully.'); if (localStorage.getItem('utyccReturnToCheckout')) { localStorage.removeItem('utyccReturnToCheckout'); if (!location.pathname.endsWith('checkout.html')) location.href = 'checkout.html'; } else if (!location.pathname.endsWith('orders.html')) { location.href = 'orders.html'; } }));
}
function syncProfileControl() { const bottom = document.querySelector('.app-sidebar__bottom'); const user = localStorage.getItem('utyccCanteenUser'); if (!bottom || !user) return; bottom.innerHTML = `<div class="customer-notifications" style="position:relative"><button class="app-sidebar__signin" type="button" data-customer-bell aria-label="Order notifications">🔔 <span class="app-sidebar__label">Notifications</span><span class="owner-badge" hidden>0</span></button><div class="notification-popover customer-notification-popover"></div></div><div class="profile-control"><button class="app-sidebar__signin" type="button" data-profile-toggle><span class="app-sidebar__icon" aria-hidden="true">➜</span><span class="app-sidebar__label">${esc(user)}</span></button><div class="profile-menu" hidden><a class="profile-menu__action profile-menu__action--primary" href="orders.html">My Orders</a><button class="profile-menu__action profile-menu__action--danger" type="button" data-logout>Log Out</button></div><a class="app-sidebar__cart" href="cart.html" data-cart-link><span class="app-sidebar__icon" aria-hidden="true">🛒</span><span class="app-sidebar__label">Cart</span></a></div>`; renderCustomerNotifications(); }
function getStatusBadgeClass(status = '') {
  const normalized = String(status || '').trim().toLowerCase();
  if (['new', 'pending', 'awaiting confirmation', 'awaiting payment'].includes(normalized)) return 'badge--pending';
  if (['accepted'].includes(normalized)) return 'badge--accepted';
  if (['preparing', 'processing', 'in progress'].includes(normalized)) return 'badge--preparing';
  if (['ready', 'ready for pickup', 'ready-to-pickup', 'confirmed'].includes(normalized)) return 'badge--confirmed';
  if (['completed', 'done'].includes(normalized)) return 'badge--completed';
  if (['cancelled', 'canceled', 'rejected'].includes(normalized)) return 'badge--cancelled';
  return 'badge--pending';
}
function normalizeOrder(order) {
  const status = order.status === 'New' ? 'Pending' : (ORDER_STATUSES.includes(order.status) ? order.status : 'Pending');
  const createdAt = order.created_at || order.time || new Date().toISOString();
  const history = Array.isArray(order.status_history) && order.status_history.length
    ? order.status_history
    : [{ status: 'Pending', at: createdAt, by: 'Customer', label: 'Order Placed' }];

  let phone = String(order.phone || '').trim();

  // Recover a phone number for older orders when the registered account
  // with the same customer name is still available in localStorage.
  if (!phone) {
    try {
      const users = JSON.parse(localStorage.getItem('utyccCanteenUsers') || '[]');
      const customerName = String(order.customer || order.studentName || '').trim().toLowerCase();
      if (customerName) {
        const match = users.find(user =>
          String(user.name || '').trim().toLowerCase() === customerName &&
          String(user.phone || '').trim()
        );
        if (match) phone = String(match.phone).trim();
      }
    } catch {
      // Keep the order usable even if old user data cannot be read.
    }
  }

  return {
    ...order,
    status,
    customer: order.customer || order.studentName || 'Customer',
    studentName: order.studentName || order.customer || 'Customer',
    phone,
    created_at: createdAt,
    updated_at: order.updated_at || createdAt,
    status_history: history
  };
}
function getStatusMeta(status) { return STATUS_META[status] || STATUS_META.Pending; }
function formatStatusTime(value) { return new Date(value).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
function statusTimeline(order) {
  const current = normalizeOrder(order);
  return `<ol class="status-timeline">${ORDER_STATUSES.filter(status => status !== 'Cancelled').map(status => {
    const item = current.status_history.find(entry => entry.status === status);
    const active = current.status === status;
    const complete = Boolean(item) || ORDER_STATUSES.indexOf(current.status) > ORDER_STATUSES.indexOf(status);
    const meta = getStatusMeta(status);
    return `<li class="${active ? 'is-current' : ''} ${complete ? 'is-complete' : ''}"><span>${meta.icon}</span><div><strong>${esc(status)}</strong>${item ? `<small>${formatStatusTime(item.at)}</small>` : ''}</div></li>`;
  }).join('')}</ol>`;
}
function getCustomerNotifications(customer) { try { return (JSON.parse(localStorage.getItem(NOTIFICATION_KEY)) || []).filter(n => n.customer === customer); } catch { return []; } }
function saveNotifications(notifications) { localStorage.setItem(NOTIFICATION_KEY, JSON.stringify(notifications)); }
function renderCustomerNotifications() {
  const customer = localStorage.getItem('utyccCanteenUser');
  const bell = document.querySelector('[data-customer-bell]');
  const panel = document.querySelector('.customer-notification-popover');
  if (!bell || !customer) return;
  const notifications = getCustomerNotifications(customer).sort((a, b) => new Date(b.time) - new Date(a.time));
  const unread = notifications.filter(n => !n.read).length;
  const badge = bell.querySelector('.owner-badge');
  if (badge) { badge.hidden = !unread; badge.textContent = unread; }
  if (panel) panel.innerHTML = `<div class="notification-popup__header"><strong>Order notifications</strong><button type="button" data-close-customer-notifications aria-label="Close notifications">×</button></div>${notifications.length ? notifications.map(n => `<div class="notification-item ${n.read ? '' : 'is-unread'}"><strong>${esc(n.message)}</strong><small>${formatStatusTime(n.time)}</small></div>`).join('') : '<div class="notification-item">No notifications yet.</div>'}`;
}
function renderOrdersPage() {
  const container = document.querySelector('[data-orders-list]');
  if (!container) return;
  const orders = getOrders().map(normalizeOrder).slice().sort((a, b) => new Date(b.time || 0) - new Date(a.time || 0));
  if (!orders.length) {
    container.innerHTML = '<div class="empty-state"><h2>No orders yet</h2><p>Your recent orders will appear here after checkout.</p></div>';
    return;
  }
  container.innerHTML = orders.map(order => {
    const items = (order.items || []).map(item => `${itemName(item)} × ${item.quantity}`).join(', ') || 'No items listed';
    const statusClass = getStatusBadgeClass(order.status);
    const paymentLabel = order.paymentMethod === 'kpay' ? `KPay · ${order.paymentStatus || 'Pending Verification'}` : order.paymentMethod === 'wave' ? 'Wave Money' : 'Cash on pickup';
    const meta = getStatusMeta(order.status);
    const history = order.status_history.map(entry => `<li><time>${formatStatusTime(entry.at)}</time><span>${getStatusMeta(entry.status).icon} ${esc(entry.label || entry.status)}</span></li>`).join('');
    return `<article class="order-card"><div><h2>#${esc(order.id || 'ORD-0001')}</h2><div class="order-card__meta"><span>${esc(new Date(order.time || Date.now()).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }))}</span><span>${esc(items)}</span><span>${esc(paymentLabel)}</span></div><strong>Total: ${money(order.total || 0)}</strong><div class="status-track"><span class="badge ${statusClass}">${meta.icon} ${esc(order.status)}</span></div>${statusTimeline(order)}<details class="order-history"><summary>View status history</summary><ul>${history}</ul></details></div><span class="badge ${statusClass}">${meta.icon} ${esc(order.status)}</span></article>`;
  }).join('');
}
function getMenuChanges() {
  try {
    const changes = JSON.parse(localStorage.getItem(MENU_KEY)) || [];
    return Array.isArray(changes) ? changes : [];
  } catch {
    return [];
  }
}

function saveMenuChanges(changes) {
  localStorage.setItem(MENU_KEY, JSON.stringify(changes));
}

function getOrders() {
  try {
    return (JSON.parse(localStorage.getItem(ORDER_KEY)) || []).map(normalizeOrder);
  } catch {
    return [];
  }
}

function saveOrders(orders) {
  const safeOrders = orders.map(normalizeOrder).map(order => {
    if (isPaymentDataUrl(order.paymentScreenshot)) {
      const safe = { ...order };
      safe.paymentScreenshotId = safe.paymentScreenshotId || safe.id;
      safe.paymentScreenshot = '';
      return safe;
    }
    return order;
  });
  localStorage.setItem(ORDER_KEY, JSON.stringify(safeOrders));
}

function nextOrderStatus(status) {
  const index = ORDER_STATUSES.indexOf(status);
  return index >= 0 && index < 4 ? ORDER_STATUSES[index + 1] : '';
}

function updateOrderStatus(orderId, newStatus, owner) {
  if (!ORDER_STATUSES.includes(newStatus) || newStatus === 'Cancelled') return;
  const orders = getOrders();
  const index = orders.findIndex(order => order.id === orderId);
  if (index < 0 || orders[index].shopId !== owner.shopId) {
    toast('You can only update orders for your own shop.');
    return;
  }
  const order = orders[index];
  if (nextOrderStatus(order.status) !== newStatus) {
    toast('Please follow the order workflow in sequence.');
    return;
  }
  const now = new Date().toISOString();
  order.status = newStatus;
  order.updated_at = now;
  order.updated_by = owner.name || 'Shop owner';
  order.status_history = Array.isArray(order.status_history) ? order.status_history : [];
  order.status_history.push({ status: newStatus, at: now, by: order.updated_by });
  orders[index] = order;
  saveOrders(orders);
  const shopName = getShop(order.shopId)?.name || 'the shop';
  const message = newStatus === 'Completed'
    ? `Your order from "${shopName}" has been completed.`
    : `Your order from "${shopName}" is now ${newStatus}.`;
  saveNotifications([{ id: `notice-${Date.now()}`, customer: order.customer, orderId: order.id, shopId: order.shopId, status: newStatus, message, time: now, read: false }, ...JSON.parse(localStorage.getItem(NOTIFICATION_KEY) || '[]')]);
  window.dispatchEvent(new CustomEvent('order-status-updated', { detail: { order, message } }));
  toast(`Order ${order.id} updated to ${newStatus}.`);
}

function readFileAsDataUrl(file) {
  return new Promise(resolve => {
    if (!file) return resolve('');
    if (!String(file.type || '').startsWith('image/')) return resolve('');
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });
}

async function handleOwnerMenuSave(event, owner) {
  event.preventDefault();
  const form = event.target.closest('[data-menu-form]');
  if (!form) return;
  if (!form.checkValidity()) {
    form.reportValidity();
    return;
  }

  const data = new FormData(form);
  const name = String(data.get('name') || '').trim();
  const category = String(data.get('category') || '').trim();
  const description = String(data.get('description') || '').trim();
  const typedImage = String(data.get('image') || '').trim();
  const price = Number(data.get('price'));
  const active = form.elements.active ? form.elements.active.checked : true;
  const editingId = form.dataset.editId || '';

  if (!name || !category || !description || !Number.isFinite(price) || price < 0) {
    toast('Please enter valid menu information.');
    return;
  }

  let image = typedImage;
  const imageFile = form.elements.imageFile?.files?.[0];
  if (imageFile) {
    image = await readFileAsDataUrl(imageFile);
    if (!image) {
      toast('The selected image could not be read.');
      return;
    }
  }

  if (editingId) {
    const product = products.find(item => item.id === editingId);
    if (!product || product.shopId !== owner.shopId || product.deleted === true) {
      toast('This menu item cannot be edited from this shop.');
      return;
    }
    const updated = { ...product, name, category, description, price, active, deleted: false };
    if (image) updated.image = image;
    Object.assign(product, updated);
    saveMenuChange(updated);
    toast('Menu item updated successfully.');
  } else {
    const product = {
      id: makeMenuProductId(owner.shopId),
      shopId: owner.shopId,
      name,
      category,
      price,
      image,
      description,
      active,
      deleted: false
    };
    products.push(product);
    saveMenuChange(product);
    toast('Menu item added successfully.');
  }

  renderOwner(owner, 'menu');
}

function renderOwnerMenuForm(owner, product = null) {
  const content = document.querySelector('#owner-content');
  if (!content) return;
  const editing = Boolean(product);
  const imageValue = product?.image && !String(product.image).startsWith('data:') ? product.image : '';
  content.querySelector('[data-menu-form-container]')?.remove();
  const form = document.createElement('section');
  form.className = 'owner-panel';
  form.innerHTML = `
    <div class="owner-panel__head">
      <div>
        <h3>${editing ? 'Edit Menu Item' : 'Add Menu Item'}</h3>
        <p>${editing ? 'Update this menu item.' : `Add a new item to ${esc(getShop(owner.shopId)?.name || 'your shop')}.`}</p>
      </div>
      <button class="button button--ghost" type="button" data-menu-cancel>Cancel</button>
    </div>
    <form data-menu-form data-edit-id="${esc(product?.id || '')}">
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px;">
        <label>Product name<input name="name" required maxlength="80" value="${esc(product?.name || '')}"></label>
        <label>Price (MMK)<input name="price" type="number" min="0" step="1" required value="${Number(product?.price || 0)}"></label>
        <label>Category<input name="category" required maxlength="50" value="${esc(product?.category || '')}" placeholder="e.g. Rice Meals"></label>
        <label>Image path / URL<input name="image" value="${esc(imageValue)}" placeholder="e.g. bellou.jpg"></label>
        <label>Choose image file<input name="imageFile" type="file" accept="image/*"></label>
        <label style="grid-column:1/-1;">Description<textarea name="description" rows="4" required maxlength="250">${esc(product?.description || '')}</textarea></label>
        <label style="display:flex;align-items:center;gap:8px;grid-column:1/-1;"><input name="active" type="checkbox" ${!product || isProductActive(product) ? 'checked' : ''}> Available for customers</label>
      </div>
      <div style="display:flex;gap:10px;margin-top:18px;">
        <button class="button button--accent" type="submit">${editing ? 'Save Changes' : 'Add Menu Item'}</button>
        <button class="button button--ghost" type="button" data-menu-cancel>Cancel</button>
      </div>
    </form>
  `;
  content.prepend(form);
  form.querySelector('input[name="name"]')?.focus();
}

function toggleOwnerMenuItem(productId, owner) {
  const product = products.find(item => item.id === productId);
  if (!product || product.shopId !== owner.shopId || product.deleted === true) return;
  product.active = !isProductActive(product);
  saveMenuChange({ ...product });
  toast(`${product.name} is now ${product.active ? 'available' : 'unavailable'}.`);
  renderOwner(owner, 'menu');
}

function deleteOwnerMenuItem(productId, owner) {
  const product = products.find(item => item.id === productId);
  if (!product || product.shopId !== owner.shopId) return;
  if (!window.confirm(`Delete "${product.name}" from this shop's menu?`)) return;
  product.deleted = true;
  product.active = false;
  saveMenuChange({ id: product.id, shopId: product.shopId, deleted: true, active: false });
  toast(`${product.name} was deleted.`);
  renderOwner(owner, 'menu');
}


/* =========================================================
   LIVE STAFF ORDER SYNC
   Keeps the staff dashboard in sync with customer checkout.
   Customer checkout writes to ORDER_KEY; this listener and
   polling refresh the staff view without requiring a reload.
   ========================================================= */
function startOwnerOrderSync(owner) {
  if (window.__utyccOwnerOrderSyncStarted) return;
  window.__utyccOwnerOrderSyncStarted = true;

  let lastSnapshot = '';

  const refresh = () => {
    const currentOwner = JSON.parse(
      localStorage.getItem(OWNER_KEY) || 'null'
    );

    if (!currentOwner || currentOwner.shopId !== owner.shopId) {
      return;
    }

    const orders = getOrders().filter(
      order => order.shopId === currentOwner.shopId
    );

    const snapshot = JSON.stringify(
      orders.map(order => ({
        id: order.id,
        status: order.status,
        updated_at: order.updated_at,
        total: order.total
      }))
    );

    if (snapshot === lastSnapshot) {
      return;
    }

    lastSnapshot = snapshot;

    const activeView =
      document.querySelector(
        '[data-owner-view].is-active'
      )?.dataset.ownerView || 'dashboard';

    renderOwner(
      currentOwner,
      activeView
    );
  };

  window.addEventListener('storage', event => {
    if (event.key === ORDER_KEY) {
      refresh();
    }
  });

  window.addEventListener('new-order-created', refresh);
  window.addEventListener('order-status-updated', refresh);

  refresh();

  window.__utyccOwnerOrderSyncTimer =
    window.setInterval(refresh, 1000);
}

function initOwnerDashboard() {
  const main = document.querySelector('main');
  if (!main) return;
  const saved = JSON.parse(localStorage.getItem(OWNER_KEY) || 'null');

  const renderShell = owner => {
    localStorage.setItem(OWNER_KEY, JSON.stringify(owner));
    document.body.innerHTML = `
      <div class="owner-shell">
        <aside class="owner-sidebar">
          <h1>UTYCC Owner Hub</h1>
          <p>${esc(getShop(owner.shopId)?.name || 'Shop')}</p>
          <button class="is-active" type="button" data-owner-view="dashboard">Overview</button>
          <button type="button" data-owner-view="menu">Menu management</button>
          <button type="button" data-owner-view="orders">Orders</button>
          <button type="button" data-owner-view="notifications">Notifications</button>
          <button type="button" data-owner-view="settings">Settings</button>
          <button type="button" data-owner-logout>Log out</button>
        </aside>
        <main class="owner-main">
          <header class="owner-header">
            <div><p class="section__eyebrow">Owner dashboard</p><h2>${esc(getShop(owner.shopId)?.name || 'Shop')}</h2></div>
            <div style="position:relative"><button class="owner-bell" type="button" data-owner-bell aria-label="Notifications">🔔<span class="owner-badge" hidden>0</span></button><div class="notification-popover"></div></div>
          </header>
          <section id="owner-content"></section>
        </main>
      </div>`;
    renderOwner(owner, 'dashboard');
    startOwnerOrderSync(owner);
  };

  const ownerEvents = event => {
    const owner = JSON.parse(localStorage.getItem(OWNER_KEY) || 'null');
    if (!owner) return;
    const view = event.target.closest('[data-owner-view]');
    if (view) {
      document.querySelectorAll('[data-owner-view]').forEach(button => button.classList.toggle('is-active', button === view));
      renderOwner(owner, view.dataset.ownerView);
      return;
    }
    if (event.target.closest('[data-owner-logout]')) {
      localStorage.removeItem(OWNER_KEY);
      location.reload();
      return;
    }
    if (event.target.closest('[data-owner-bell]')) {
      document.querySelector('.notification-popover')?.classList.toggle('is-open');
      renderOwnerNotifications(owner);
      return;
    }
    const add = event.target.closest('[data-menu-add]');
    if (add) {
      renderOwnerMenuForm(owner);
      return;
    }
    if (event.target.closest('[data-menu-cancel]')) {
      renderOwner(owner, 'menu');
      return;
    }
    if (event.target.closest('[data-owner-settings-reset]')) {
      const allSettings = getAllOwnerSettings();
      delete allSettings[owner.shopId];
      localStorage.setItem(OWNER_SETTINGS_KEY, JSON.stringify(allSettings));
      const shop = getShop(owner.shopId);
      const defaults = defaultOwnerSettings(owner.shopId);
      if (shop) {
        shop.open = defaults.open;
        shop.description = defaults.description;
        shop.phone = defaults.shopPhone;
        shop.paymentInfo = shop.paymentInfo || {};
        shop.paymentInfo.phoneNumber = defaults.kpayPhone;
        shop.paymentInfo.accountName = defaults.kpayAccountName;
        shop.paymentInfo.wavePhone = defaults.wavePhone;
        shop.paymentInfo.kpayEnabled = defaults.kpayEnabled;
        shop.paymentInfo.waveEnabled = defaults.waveEnabled;
        shop.paymentInfo.cashEnabled = defaults.cashEnabled;
      }
      renderOwner(owner, 'settings');
      toast('Your shop settings were reset to the initial values.');
      return;
    }
    const edit = event.target.closest('[data-menu-edit]');
    if (edit) {
      const product = products.find(item => item.id === edit.dataset.menuEdit && item.shopId === owner.shopId && item.deleted !== true);
      if (product) renderOwnerMenuForm(owner, product);
      return;
    }
    const toggle = event.target.closest('[data-menu-toggle]');
    if (toggle) {
      toggleOwnerMenuItem(toggle.dataset.menuToggle, owner);
      return;
    }
    const del = event.target.closest('[data-menu-delete]');
    if (del) {
      deleteOwnerMenuItem(del.dataset.menuDelete, owner);
      return;
    }
    const update = event.target.closest('[data-update-order-status]');
    if (update) {
      updateOrderStatus(update.dataset.updateOrderStatus, update.dataset.nextStatus, owner);
      renderOwner(owner, 'orders');
    }
  };

  document.addEventListener('click', ownerEvents);
  document.addEventListener('submit', event => {
    const owner = JSON.parse(localStorage.getItem(OWNER_KEY) || 'null');
    if (!owner) return;
    if (event.target.closest('[data-menu-form]')) {
      handleOwnerMenuSave(event, owner);
      return;
    }
    if (event.target.closest('[data-owner-settings-form]')) {
      handleOwnerSettingsSave(event, owner);
      return;
    }
    if (event.target.closest('[data-owner-password-form]')) {
      handleOwnerPasswordSave(event, owner);
    }
  });

  if (saved) {
    renderShell(saved);
    return;
  }

  const OWNER_CREDENTIALS = getOwnerCredentials();

  document.body.insertAdjacentHTML('beforeend', `<div class="owner-gate"><form class="owner-gate__card" id="owner-login"><p class="section__eyebrow">Secure shop access</p><h2>Owner sign in</h2><p>Use the credentials assigned to your shop.</p><label>Shop<select name="shopId" required>${shops.map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}</select></label><label>Owner name<input name="name" required autocomplete="username" placeholder="Owner username"></label><label>Password<input name="password" type="password" required autocomplete="current-password" placeholder="Password"></label><p class="form-error" data-owner-login-error hidden></p><button class="button button--accent" type="submit">Open dashboard</button></form></div>`);
  document.querySelector('#owner-login')?.addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.checkValidity()) return form.reportValidity();

    const shopId = String(form.elements.shopId.value || '').trim();
    const name = String(form.elements.name.value || '').trim();
    const password = String(form.elements.password.value || '');
    const credentials = OWNER_CREDENTIALS[shopId];
    const error = form.querySelector('[data-owner-login-error]');

    if (!credentials || name !== credentials.name || password !== credentials.password) {
      if (error) {
        error.hidden = false;
        error.textContent = 'Invalid owner username or password for this shop.';
      }
      form.elements.password.value = '';
      return;
    }

    document.querySelector('.owner-gate')?.remove();
    renderShell({ shopId, name: credentials.name });
  });
}

function renderOwner(owner, view) {
  const content = document.querySelector('#owner-content');
  if (!content) return;
  const orders = getOrders().filter(order => order.shopId === owner.shopId);
  const menu = products.filter(product => product.shopId === owner.shopId && !product.deleted);

  if (view === 'dashboard') {
    content.innerHTML = `<div class="owner-grid"><article class="owner-card"><small>Menu items</small><strong>${menu.filter(isProductActive).length}</strong></article><article class="owner-card"><small>Today's orders</small><strong>${orders.length}</strong></article><article class="owner-card"><small>Pending</small><strong>${orders.filter(o => o.status === 'Pending').length}</strong></article><article class="owner-card"><small>Completed</small><strong>${orders.filter(o => o.status === 'Completed').length}</strong></article></div><section class="owner-panel"><h3>Order workflow</h3><p>Accept → Preparing → Ready for Pickup → Completed.</p></section>`;
  } else if (view === 'menu') {
    const rows = menu.map(item => `<tr><td><strong>${esc(item.name)}</strong><br><small>${esc(item.description || '')}</small></td><td>${esc(item.category || 'Other')}</td><td>${money(item.price)}</td><td><span class="badge ${isProductActive(item) ? 'status--accepted' : 'status--cancelled'}">${isProductActive(item) ? 'Available' : 'Unavailable'}</span></td><td><div style="display:flex;gap:7px;flex-wrap:wrap"><button class="button button--secondary" type="button" data-menu-edit="${esc(item.id)}">Edit</button><button class="button button--ghost" type="button" data-menu-toggle="${esc(item.id)}">${isProductActive(item) ? 'Disable' : 'Enable'}</button><button class="button" type="button" data-menu-delete="${esc(item.id)}">Delete</button></div></td></tr>`).join('');
    content.innerHTML = `<section class="owner-panel"><div class="owner-panel__head"><div><h3>Menu management</h3><p>Add, edit, enable, disable, or delete products for ${esc(getShop(owner.shopId)?.name || 'your shop')}.</p></div><button class="button button--accent" type="button" data-menu-add>+ Add Menu Item</button></div><div class="owner-table-wrap"><table class="owner-table"><thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Status</th><th>Actions</th></tr></thead><tbody>${rows || '<tr><td colspan="5">No menu items yet.</td></tr>'}</tbody></table></div></section>`;
  } else if (view === 'orders') {
    const rows = orders.map(order => {
      const next = nextOrderStatus(order.status);
      const items = (order.items || []).map(item => `${esc(itemName(item))} × ${Number(item.quantity) || 1}`).join('<br>');
      const paymentLabel = order.paymentMethod === 'kpay' ? 'KPay' : order.paymentMethod === 'wave' ? 'Wave Money' : 'Cash on pickup';
      const screenshotId = order.paymentScreenshotId || (isPaymentDataUrl(order.paymentScreenshot) ? order.id : '');
      const paymentScreenshot = order.paymentMethod === 'kpay' && screenshotId ? `
        <div class="owner-payment-proof" data-payment-screenshot-id="${esc(screenshotId)}">
          <a class="owner-payment-screenshot-link" href="#" target="_blank" rel="noopener noreferrer" title="Open payment screenshot">
            <img class="owner-payment-screenshot" src="" alt="Payment screenshot for ${esc(order.id)}" loading="lazy">
          </a>
          <small>${esc(order.paymentScreenshotName || 'Payment screenshot')} · Click image to open</small>
        </div>` : order.paymentMethod === 'kpay' ? '<br><small>No screenshot uploaded</small>' : '';
      const payment = `${paymentLabel}${paymentScreenshot}`;
      return `<tr><td><strong>${esc(order.id)}</strong><br><small>${new Date(order.created_at || order.time || Date.now()).toLocaleString()}</small></td><td><strong>${esc(order.customer || order.studentName || 'Customer')}</strong>${order.phone ? `<br><small>Phone: ${esc(order.phone)}</small>` : ''}</td><td><strong>${esc(order.pickupTime || 'Not specified')}</strong>${order.notes ? `<br><small>Note: ${esc(order.notes)}</small>` : ''}</td><td>${items || 'No items'}</td><td>${payment}</td><td><strong>${money(order.total)}</strong></td><td><span class="badge ${getStatusBadgeClass(order.status)}">${getStatusMeta(order.status).icon} ${esc(order.status)}</span></td><td>${next ? `<button class="button button--accent" type="button" data-update-order-status="${esc(order.id)}" data-next-status="${esc(next)}">${next === 'Accepted' ? 'Accept Order' : next === 'Preparing' ? 'Start Preparing' : next === 'Ready for Pickup' ? 'Ready for Pickup' : 'Complete Order'}</button>` : '—'}</td></tr>`;
    }).join('');
    content.innerHTML = `<section class="owner-panel"><div class="owner-panel__head"><h3>Incoming orders</h3><span>${orders.length} order${orders.length === 1 ? '' : 's'}</span></div><div class="owner-table-wrap"><table class="owner-table"><thead><tr><th>Order</th><th>Customer</th><th>Pickup</th><th>Items</th><th>Payment / Screenshot</th><th>Total</th><th>Status</th><th>Action</th></tr></thead><tbody>${rows || '<tr><td colspan="8">No orders yet.</td></tr>'}</tbody></table></div></section>`;
  } else if (view === 'notifications') {
    const history = [];
    orders.forEach(order => {
      const entries = Array.isArray(order.status_history) && order.status_history.length
        ? order.status_history
        : [{
            status: order.status || 'Pending',
            at: order.updated_at || order.created_at || order.time,
            by: order.updated_by || order.customer || 'Customer',
            label: order.status === 'Pending' ? 'Order Placed' : 'Status Updated'
          }];
      entries.forEach(entry => history.push({
        orderId: order.id,
        customer: order.customer || order.studentName || 'Customer',
        status: entry.status || 'Pending',
        label: entry.label || entry.status || 'Status Updated',
        at: entry.at || order.updated_at || order.created_at || order.time,
        by: entry.by || order.updated_by || 'Customer'
      }));
    });

    history.sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0));

    content.innerHTML = `
      <section class="owner-panel">
        <div class="owner-panel__head">
          <div>
            <h3>Notifications</h3>
            <p>Order activity and status updates for ${esc(getShop(owner.shopId)?.name || 'your shop')}.</p>
          </div>
          <span>${history.length} notification${history.length === 1 ? '' : 's'}</span>
        </div>
        <div class="notification-list">
          ${history.length ? history.map(item => `
            <div class="notification-item ${item.status === 'Pending' ? 'is-unread' : ''}">
              <strong>${esc(item.label)} · ${esc(item.orderId)}</strong>
              <p>${esc(item.customer)} · ${esc(item.status)}</p>
              <small>${formatStatusTime(item.at)} · Updated by ${esc(item.by)}</small>
            </div>
          `).join('') : `
            <div class="notification-item">
              No notifications yet.
            </div>
          `}
        </div>
      </section>`;
  } else {
    renderOwnerSettings(owner);
  }
  if (view === 'orders') hydrateOwnerPaymentScreenshots();
  renderOwnerNotifications(owner);
}


function renderOwnerSettings(owner) {
  const content = document.querySelector('#owner-content');
  if (!content) return;
  const shop = getShop(owner.shopId);
  const settings = getOwnerSettings(owner.shopId);
  const credentials = getOwnerCredentials()[owner.shopId] || DEFAULT_OWNER_CREDENTIALS[owner.shopId];
  content.innerHTML = `
    <section class="owner-panel owner-settings-panel">
      <div class="owner-panel__head">
        <div>
          <h3>Shop Settings</h3>
          <p>Only the signed-in ${esc(shop?.name || 'shop')} owner can change these settings.</p>
        </div>
        <span class="owner-settings-status ${settings.open ? 'is-open' : 'is-closed'}">${settings.open ? 'OPEN' : 'CLOSED'}</span>
      </div>
      <form data-owner-settings-form>
        <div class="owner-settings-grid">
          <label>Shop description
            <textarea name="description" rows="3" maxlength="300">${esc(settings.description)}</textarea>
          </label>
          <label>Shop phone
            <input name="shopPhone" type="tel" value="${esc(settings.shopPhone)}" placeholder="09xxxxxxxxx">
          </label>
          <label>Shop status
            <select name="open">
              <option value="open" ${settings.open ? 'selected' : ''}>Open — accept orders</option>
              <option value="closed" ${!settings.open ? 'selected' : ''}>Closed — stop new orders</option>
            </select>
          </label>
          <label>Pickup start
            <input name="pickupStart" type="time" value="${esc(settings.pickupStart)}" required>
          </label>
          <label>Pickup end
            <input name="pickupEnd" type="time" value="${esc(settings.pickupEnd)}" required>
          </label>
          <label class="owner-settings-full">Pickup instructions
            <textarea name="pickupInstructions" rows="2" maxlength="250">${esc(settings.pickupInstructions)}</textarea>
          </label>
        </div>

        <h4 class="owner-settings-subtitle">Payment methods</h4>
        <div class="owner-settings-grid">
          <label class="owner-check"><input type="checkbox" name="cashEnabled" ${settings.cashEnabled ? 'checked' : ''}> Cash on pickup</label>
          <label class="owner-check"><input type="checkbox" name="kpayEnabled" ${settings.kpayEnabled ? 'checked' : ''}> KPay</label>
          <label class="owner-check"><input type="checkbox" name="waveEnabled" ${settings.waveEnabled ? 'checked' : ''}> Wave Money</label>
          <label>KPay phone/account number
            <input name="kpayPhone" type="tel" value="${esc(settings.kpayPhone)}" placeholder="09xxxxxxxxx">
          </label>
          <label>KPay account name
            <input name="kpayAccountName" value="${esc(settings.kpayAccountName)}" placeholder="Account name">
          </label>
          <label>Wave Money phone/account
            <input name="wavePhone" type="tel" value="${esc(settings.wavePhone)}" placeholder="09xxxxxxxxx">
          </label>
        </div>

        <div class="owner-settings-actions">
          <button class="button button--accent" type="submit">Save Shop Settings</button>
          <button class="button button--ghost" type="button" data-owner-settings-reset>Reset Defaults</button>
        </div>
      </form>
    </section>

    <section class="owner-panel owner-settings-panel">
      <div class="owner-panel__head">
        <div>
          <h3>Change Owner Password</h3>
          <p>Username: <strong>${esc(credentials.name)}</strong></p>
        </div>
      </div>
      <form data-owner-password-form>
        <div class="owner-settings-grid">
          <label>Current password
            <input name="currentPassword" type="password" required autocomplete="current-password">
          </label>
          <label>New password
            <input name="newPassword" type="password" required minlength="6" autocomplete="new-password">
          </label>
          <label>Confirm new password
            <input name="confirmPassword" type="password" required minlength="6" autocomplete="new-password">
          </label>
        </div>
        <p class="form-error" data-owner-settings-error hidden></p>
        <div class="owner-settings-actions">
          <button class="button button--accent" type="submit">Change Password</button>
        </div>
      </form>
    </section>`;
}

function handleOwnerSettingsSave(event, owner) {
  event.preventDefault();
  const form = event.target.closest('[data-owner-settings-form]');
  if (!form || !owner?.shopId) return;
  if (!form.checkValidity()) return form.reportValidity();
  const data = new FormData(form);
  const start = String(data.get('pickupStart') || '07:00');
  const end = String(data.get('pickupEnd') || '18:00');
  if (start > end) {
    toast('Pickup start time must be earlier than pickup end time.');
    return;
  }
  const settings = {
    open: data.get('open') === 'open',
    description: String(data.get('description') || '').trim(),
    shopPhone: String(data.get('shopPhone') || '').trim(),
    kpayEnabled: data.get('kpayEnabled') === 'on',
    kpayPhone: String(data.get('kpayPhone') || '').trim(),
    kpayAccountName: String(data.get('kpayAccountName') || '').trim(),
    waveEnabled: data.get('waveEnabled') === 'on',
    wavePhone: String(data.get('wavePhone') || '').trim(),
    cashEnabled: data.get('cashEnabled') === 'on',
    pickupStart: start,
    pickupEnd: end,
    pickupInstructions: String(data.get('pickupInstructions') || '').trim()
  };
  if (!settings.kpayEnabled && !settings.waveEnabled && !settings.cashEnabled) {
    toast('Enable at least one payment method.');
    return;
  }
  saveOwnerSettings(owner.shopId, settings);
  renderOwner(owner, 'settings');
  toast('Shop settings saved successfully.');
}

function handleOwnerPasswordSave(event, owner) {
  event.preventDefault();
  const form = event.target.closest('[data-owner-password-form]');
  if (!form || !owner?.shopId) return;
  if (!form.checkValidity()) return form.reportValidity();
  const current = String(form.elements.currentPassword.value || '');
  const next = String(form.elements.newPassword.value || '');
  const confirm = String(form.elements.confirmPassword.value || '');
  const credentials = getOwnerCredentials()[owner.shopId];
  const error = form.querySelector('[data-owner-settings-error]');
  const fail = message => { if (error) { error.hidden = false; error.textContent = message; } };
  if (!credentials || current !== credentials.password) return fail('Current password is incorrect.');
  if (next.length < 6) return fail('New password must be at least 6 characters.');
  if (next !== confirm) return fail('New password and confirmation do not match.');
  saveOwnerCredential(owner.shopId, credentials.name, next);
  form.reset();
  if (error) error.hidden = true;
  toast('Owner password changed successfully.');
}

function renderOwnerNotifications(owner) {
  const notifications = getOrders().filter(order => order.shopId === owner.shopId && order.status === 'Pending');
  const badge = document.querySelector('.owner-badge');
  if (badge) { badge.hidden = !notifications.length; badge.textContent = notifications.length; }
  const panel = document.querySelector('.notification-popover');
  if (panel) panel.innerHTML = notifications.length ? notifications.map(order => `<div class="notification-item is-unread"><strong>New order ${esc(order.id)}</strong><p>${esc(order.customer || order.studentName || 'Customer')} · ${money(order.total)}</p><small>${formatStatusTime(order.created_at || order.time)}</small></div>`).join('') : '<div class="notification-item">No pending orders.</div>';
}
function isSignedIn() { return Boolean(localStorage.getItem('utyccCanteenUser')); }

async function submitAllOrders() {
  const button = document.querySelector('#place-all-orders');
  // The checkout button has a delegated click handler. Keep this guard before
  // reading the cart so a second handler/event cannot report a false
  // "Your cart is empty" after the first submission has cleared the cart.
  if (button?.disabled) return;

  const cart = getCart();

  if (!cart.length) {
    toast('Your cart is empty.');
    return;
  }

  if (!isSignedIn()) {
    document.querySelector('[data-open-auth]')?.click();
    localStorage.setItem('utyccReturnToCheckout', 'true');
    return;
  }

  const customerName = document.querySelector('#customer-name')?.value.trim() || '';
  const customerPhone = document.querySelector('#customer-phone')?.value.trim() || '';
  const pickupTime = document.querySelector('#pickup-time')?.value || '';
  const notes = document.querySelector('#checkout-notes')?.value.trim() || '';

  if (!customerName) {
    toast('Please enter your name.');
    document.querySelector('#customer-name')?.focus();
    return;
  }

  if (!customerPhone) {
    toast('Please enter your phone number.');
    document.querySelector('#customer-phone')?.focus();
    return;
  }

  if (!pickupTime) {
    toast('Please select one pickup time for your whole order.');
    document.querySelector('#pickup-time')?.focus();
    return;
  }

  const groups = getCheckoutGroups();
  if (!groups.length) {
    toast('Your cart is empty.');
    return;
  }

  for (const group of groups) {
    if (!isShopOpen(group.shopId)) {
      toast(`${group.shop?.name || 'This shop'} is currently closed.`);
      return;
    }
    const settings = getOwnerSettings(group.shopId);
    if (!isTimeWithinWindow(pickupTime, settings.pickupStart, settings.pickupEnd)) {
      toast(`${group.shop?.name || 'This shop'} accepts pickup from ${settings.pickupStart} to ${settings.pickupEnd}.`);
      document.querySelector('#pickup-time')?.focus();
      return;
    }
  }

  const paymentChoices = groups.map(group => ({
    group,
    paymentMethod: document.querySelector(`[data-shop-payment="${group.shopId}"]`)?.value || 'cash',
    screenshotInput: document.querySelector(`[data-shop-screenshot="${group.shopId}"]`)
  }));

  // Validate everything before writing anything to localStorage.
  for (const entry of paymentChoices) {
    if (!['cash', 'kpay', 'wave'].includes(entry.paymentMethod) || !isPaymentEnabled(entry.group.shopId, entry.paymentMethod)) {
      toast(`Please choose a payment method for ${entry.group.shop?.name || 'this shop'}.`);
      return;
    }
  }

  if (button) {
    button.disabled = true;
    button.dataset.originalText = button.textContent;
    button.textContent = 'Placing Orders…';
  }

  let ordersCommitted = false;

  try {
    const loggedInCustomer = localStorage.getItem('utyccCanteenUser') || customerName;
    const now = new Date().toISOString();
    const existingOrders = getOrders();
    let sequence = getNextOrderSequence(existingOrders);
    const newOrders = [];

    for (const entry of paymentChoices) {
      const { group, paymentMethod, screenshotInput } = entry;
      const shopId = group.shopId;
      const shop = group.shop;
      const shopName = shop?.name || 'Selected shop';
      const paymentInfo = getShopPaymentInfo(shopId);
      let paymentProofId = '';
      let paymentProofName = '';

      const orderId = `ORD${sequence}`;
      if (paymentMethod === 'kpay' && screenshotInput?.files?.[0]) {
        const file = screenshotInput.files[0];
        const blob = await readFileAsPaymentBlob(file);
        if (!blob) {
          throw new Error(`The payment screenshot for ${shopName} could not be read.`);
        }
        paymentProofId = orderId;
        paymentProofName = file.name || 'Payment screenshot';
        await putPaymentProof(paymentProofId, blob, paymentProofName);
      }
      sequence += 1;

      newOrders.push({
        id: orderId,
        shopId,
        shopName,
        customer: customerName,
        studentName: customerName,
        phone: customerPhone,
        pickupTime,
        items: group.items.map(item => ({
          ...item,
          quantity: Number(item.quantity) || 1,
          price: itemPrice(item),
          name: itemName(item)
        })),
        notes,
        total: group.total,
        paymentMethod,
        paymentStatus: paymentMethod === 'kpay' ? 'Pending Verification' : 'Not required',
        paymentPhoneNumber: paymentMethod === 'kpay' ? paymentInfo.phoneNumber : '',
        paymentAccountName: paymentMethod === 'kpay' ? (paymentInfo.accountName || '') : '',
        paymentQrImage: paymentMethod === 'kpay' ? (paymentInfo.qrImage || '') : '',
        paymentInstructions: paymentMethod === 'kpay' ? paymentInfo.instructions : '',
        paymentScreenshot: '',
        paymentScreenshotId: paymentMethod === 'kpay' ? paymentProofId : '',
        paymentScreenshotName: paymentMethod === 'kpay' ? paymentProofName : '',
        paymentTime: paymentMethod === 'kpay' ? now : '',
        status: 'Pending',
        time: now,
        created_at: now,
        updated_at: now,
        updated_by: customerName || loggedInCustomer,
        status_history: [{
          status: 'Pending',
          at: now,
          by: customerName || loggedInCustomer,
          label: 'Order Placed'
        }]
      });
    }

    saveOrders([...existingOrders, ...newOrders]);
    ordersCommitted = true;
    localStorage.setItem(ORDER_SEQUENCE_KEY, String(sequence - 1));
    saveCart([]);
    renderCart();
    renderCheckout();

    newOrders.forEach(order => {
      window.dispatchEvent(new CustomEvent('new-order-created', { detail: order }));
    });

    toast(`${newOrders.length} shop order${newOrders.length === 1 ? '' : 's'} placed successfully.`);

    setTimeout(() => {
      location.href = 'orders.html';
    }, 700);
  } catch (error) {
    console.error('Place All Orders failed:', error);
    // If an order could not be saved after its screenshot was stored, remove
    // those temporary payment proofs so failed attempts do not accumulate.
    if (!ordersCommitted) {
      const proofIds = newOrders.map(order => order.paymentScreenshotId).filter(Boolean);
      await Promise.all(proofIds.map(id => deletePaymentProof(id).catch(() => {})));
    }
    toast(error?.message || 'Could not place the orders. Please try again.');
  } finally {
    const currentButton = document.querySelector('#place-all-orders');
    if (currentButton && currentButton.disabled) {
      currentButton.disabled = false;
      currentButton.textContent = currentButton.dataset.originalText || 'Place All Orders';
      delete currentButton.dataset.originalText;
    }
  }
}

function getNextOrderSequence(existingOrders = []) {
  let saved = Number(localStorage.getItem(ORDER_SEQUENCE_KEY)) || 0;
  const legacyMax = existingOrders.reduce((max, order) => {
    const match = String(order?.id || '').match(/^ORD(?:-)?(\d{1,})$/i);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  return Math.max(saved, legacyMax) + 1;
}

function prefillCheckoutCustomer() {
  const nameInput = document.querySelector('#customer-name');
  const phoneInput = document.querySelector('#customer-phone');
  if (!nameInput && !phoneInput) return;

  try {
    const current = JSON.parse(localStorage.getItem('utyccCurrentUser') || 'null');
    const savedName = current?.name || localStorage.getItem('utyccCanteenUser') || '';
    const savedPhone = current?.phone || localStorage.getItem('utyccCanteenPhone') || localStorage.getItem('utyccCanteenUserPhone') || '';
    if (nameInput && !nameInput.value) nameInput.value = savedName;
    if (phoneInput && !phoneInput.value) phoneInput.value = savedPhone;
  } catch {
    const savedName = localStorage.getItem('utyccCanteenUser') || '';
    const savedPhone = localStorage.getItem('utyccCanteenPhone') || localStorage.getItem('utyccCanteenUserPhone') || '';
    if (nameInput && !nameInput.value) nameInput.value = savedName;
    if (phoneInput && !phoneInput.value) phoneInput.value = savedPhone;
  }
}

function initEvents() {
  document.addEventListener('click', event => {
    const enter = event.target.closest('[data-enter-shop]');
    if (enter) selectShop(enter.dataset.enterShop);
    const add = event.target.closest('[data-add-product]');
    if (add) {
      event.stopPropagation();
      addProduct(add.dataset.addProduct);
    }
    const currentProductAdd = event.target.closest('[data-add-current-product]');
    if (currentProductAdd) {
      event.stopPropagation();
      addCurrentProductFromDetails();
    }

    const choice = event.target.closest('[data-details-sizes] .option-chip');
    if (choice) {
      const group = choice.closest('[data-details-sizes]');
      group?.querySelectorAll('.option-chip').forEach(button => button.classList.remove('is-selected'));
      choice.classList.add('is-selected');
    }

    const increase = event.target.closest('[data-increase]');
    if (increase) {
      const input = document.querySelector('#quantity');
      if (input) input.value = Math.max(1, Number(input.value) || 1) + 1;
    }

    const decrease = event.target.closest('[data-decrease]');
    if (decrease) {
      const input = document.querySelector('#quantity');
      if (input) input.value = Math.max(1, (Number(input.value) || 1) - 1);
    }
    const productCard = event.target.closest('[data-product-link]');
    if (productCard && !event.target.closest('[data-add-product]') && !event.target.closest('[data-add-current-product]')) {
      event.preventDefault();
      location.href = `product-details.html?product=${productCard.dataset.productLink}`;
    }
    const change = event.target.closest('[data-cart-change]');
    if (change) {
      event.preventDefault();
      if (!isSignedIn()) {
        document.querySelector('[data-open-auth]')?.click();
        return;
      }
      const cart = getCart();
      const item = cart.find(i => i.uid === change.dataset.cartChange);
      if (item) {
        item.quantity = Math.max(0, (Number(item.quantity) || 1) + Number(change.dataset.delta || 0));
        saveCart(cart.filter(i => i.quantity > 0));
        renderCart();
        renderCheckout();
      }
    }

    const placeAll = event.target.closest('#place-all-orders');
    if (placeAll) {
      event.preventDefault();
      submitAllOrders();
    }
    const remove = event.target.closest('[data-cart-remove]');
    if (remove) {
      if (!isSignedIn()) {
        document.querySelector('[data-open-auth]')?.click();
        return;
        }
      saveCart(getCart().filter(i => i.uid !== remove.dataset.cartRemove));
      renderCart();
      renderCheckout();
    }
    const checkout = event.target.closest('#checkout-link');
    if (checkout && !isSignedIn()) {
      event.preventDefault();
      document.querySelector('[data-open-auth]')?.click();
      localStorage.setItem('utyccReturnToCheckout', 'true');
      return;
    }

    const cartLink = event.target.closest('a[href$="cart.html"]');
    if (cartLink && !isSignedIn()) {
      event.preventDefault();
      document.querySelector('[data-open-auth]')?.click();
      return;
    }
  });
  document.addEventListener('change', event => {
    if (event.target.matches('[data-cart-quantity]')) {
      if (!isSignedIn()) {
        document.querySelector('[data-open-auth]')?.click();
        return;
      }
      const uid = event.target.dataset.cartQuantity;
      const quantity = Math.max(1, Number(event.target.value) || 1);
      const cart = getCart();
      const item = cart.find(i => i.uid === uid);
      if (item) {
        item.quantity = quantity;
        saveCart(cart);
        renderCart();
        renderCheckout();
      }
      return;
    }

    if (event.target.matches('[data-shop-payment]')) {
      const shopId = event.target.dataset.shopPayment;
      const isKPay = event.target.value === 'kpay';
      setKPayFieldsVisibility(shopId, isKPay);
      updatePaymentPanel(shopId, event.target.value);
    }
  });
  document.querySelector('#shop-switcher')?.addEventListener('change', e => {
    selectShop(e.target.value);
    location.href = `shop-detail.html?shop=${e.target.value}`;
  });
}
function initOrderRealtime() {
  let notificationCount = getCustomerNotifications(localStorage.getItem('utyccCanteenUser')).length;
  const refresh = (showNewMessage = false) => {
    renderOrdersPage(); renderCustomerNotifications();
    const notices = getCustomerNotifications(localStorage.getItem('utyccCanteenUser'));
    if (showNewMessage && notices.length > notificationCount) toast(notices[0].message);
    notificationCount = notices.length;
  };
  window.addEventListener('storage', event => { if ([ORDER_KEY, NOTIFICATION_KEY].includes(event.key)) refresh(event.key === NOTIFICATION_KEY); });
  window.addEventListener('order-status-updated', () => refresh(true));
  setInterval(() => refresh(false), 5000);
}
document.addEventListener('DOMContentLoaded', async () => { await migrateLegacyPaymentScreenshots(); if (location.pathname.includes('/staff/')) return initOwnerDashboard(); if ((location.pathname.endsWith('orders.html') || location.pathname.endsWith('cart.html') || location.pathname.endsWith('checkout.html')) && !isSignedIn()) { location.href = 'index.html'; return; } renderSharedChrome(); initSharedChrome(); syncProfileControl(); updateCartCount(); renderShops(); syncShopPage(); renderProductDetails(); renderOrdersPage(); renderCustomerNotifications(); initOrderRealtime(); const featured = document.querySelector('#featured-products'); if (featured) featured.innerHTML = getFeaturedProducts().map(renderProductCard).join(''); renderProducts(); const productSearchInput = document.querySelector('#productSearch'); const productSearchButton = document.querySelector('#productSearchButton'); if (productSearchInput) { productSearchInput.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); productSearchQuery = productSearchInput.value.trim().toLowerCase(); renderProducts(); } }); } if (productSearchButton) { productSearchButton.addEventListener('click', () => { productSearchQuery = productSearchInput?.value.trim().toLowerCase() || ''; renderProducts(); }); } initRiceBuilder(); renderCart(); renderCheckout(); prefillCheckoutCustomer(); initEvents(); document.addEventListener('click', event => { if (event.target.closest('[data-profile-toggle]')) { const menu = document.querySelector('.profile-menu'); if (menu) menu.hidden = !menu.hidden; }  if (event.target.closest('[data-logout]')) { localStorage.removeItem('utyccCanteenUser'); location.href = 'index.html'; } }); });
