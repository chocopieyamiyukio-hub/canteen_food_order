const products = [
  {
    id: "chicken-rice-bowl",
    name: "Chicken Rice Bowl",
    category: "Meals",
    price: 3.5,
    available: true,
    featured: true,
    image: "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=900&q=80",
    description: "Seasoned chicken, steamed rice, crunchy greens, sweet corn, and light canteen sauce for a filling lunch break.",
    sizes: ["Regular", "Large", "Extra Chicken"]
  },
  {
    id: "cheese-burger",
    name: "Cheese Burger",
    category: "Meals",
    price: 2.8,
    available: true,
    featured: true,
    image: "https://images.unsplash.com/photo-1550547660-d9450f859349?auto=format&fit=crop&w=900&q=80",
    description: "Soft bun, grilled patty, melted cheese, lettuce, and tomato with a mild house sauce.",
    sizes: ["Single", "Double", "Combo"]
  },
  {
    id: "crispy-noodles",
    name: "Crispy Noodles",
    category: "Meals",
    price: 2.4,
    available: true,
    featured: true,
    image: "https://images.unsplash.com/photo-1604909052743-94e838986d24?auto=format&fit=crop&w=900&q=80",
    description: "Quick wok-style noodles with vegetables, egg, and a savory canteen seasoning.",
    sizes: ["Regular", "Large"]
  },
  {
    id: "orange-juice",
    name: "Fresh Orange Juice",
    category: "Drinks",
    price: 1.2,
    available: true,
    featured: true,
    image: "https://images.unsplash.com/photo-1497534446932-c925b458314e?auto=format&fit=crop&w=900&q=80",
    description: "Fresh, chilled orange juice prepared for a bright break between classes.",
    sizes: ["Small", "Regular", "Large"]
  },
  {
    id: "toasted-sandwich",
    name: "Toasted Sandwich",
    category: "Snacks",
    price: 2.1,
    available: true,
    featured: false,
    image: "https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=900&q=80",
    description: "Crisp toasted bread with cheese, egg, and vegetables for a fast snack.",
    sizes: ["Half", "Full"]
  },
  {
    id: "mini-samosas",
    name: "Mini Samosas",
    category: "Snacks",
    price: 1.5,
    available: true,
    featured: false,
    image: "https://images.unsplash.com/photo-1599490659213-e2b9527bd087?auto=format&fit=crop&w=900&q=80",
    description: "Crispy mini samosas served warm with a small dipping sauce.",
    sizes: ["3 Pieces", "6 Pieces"]
  },
  {
    id: "iced-lemon-tea",
    name: "Iced Lemon Tea",
    category: "Drinks",
    price: 1,
    available: true,
    featured: false,
    image: "https://images.unsplash.com/photo-1544145945-f90425340c7e?auto=format&fit=crop&w=900&q=80",
    description: "Cool lemon tea with a clean citrus finish, ready for pickup.",
    sizes: ["Regular", "Large"]
  },
  {
    id: "chocolate-muffin",
    name: "Chocolate Muffin",
    category: "Snacks",
    price: 1.3,
    available: false,
    featured: false,
    image: "https://images.unsplash.com/photo-1565958011703-44f9829ba187?auto=format&fit=crop&w=900&q=80",
    description: "Soft chocolate muffin. This item is currently sold out.",
    sizes: ["Single", "Box of 4"]
  }
];

const CART_KEY = "campusCanteenCart";

const formatCurrency = (amount) => `$${amount.toFixed(2)}`;

const getProduct = (id) => products.find((product) => product.id === id);

const getCart = () => {
  try {
    return JSON.parse(localStorage.getItem(CART_KEY)) || [];
  } catch {
    return [];
  }
};

const saveCart = (cart) => {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
  updateCartCount();
};

const getCartTotal = () => getCart().reduce((total, item) => {
  const product = getProduct(item.id);
  return product ? total + product.price * item.quantity : total;
}, 0);

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#039;"
}[character]));

const showToast = (message) => {
  let toast = document.querySelector(".toast");

  if (!toast) {
    toast = document.createElement("div");
    toast.className = "toast";
    toast.setAttribute("role", "status");
    document.body.appendChild(toast);
  }

  toast.textContent = message;
  toast.classList.add("is-visible");
  window.clearTimeout(showToast.timeoutId);
  showToast.timeoutId = window.setTimeout(() => toast.classList.remove("is-visible"), 2200);
};

const updateCartCount = () => {
  const itemCount = getCart().reduce((total, item) => total + item.quantity, 0);
  document.querySelectorAll('a[href="cart.html"]').forEach((link) => {
    link.textContent = itemCount ? `Cart (${itemCount})` : "Cart";
  });
};

const addToCart = (id, quantity = 1, size = "Regular") => {
  const product = getProduct(id);

  if (!product || !product.available) {
    showToast("This item is currently unavailable.");
    return;
  }

  const cart = getCart();
  const cartItem = cart.find((item) => item.id === id && item.size === size);

  if (cartItem) {
    cartItem.quantity += quantity;
  } else {
    cart.push({ id, size, quantity });
  }

  saveCart(cart);
  showToast(`${product.name} added to cart.`);
};

const productCardTemplate = (product) => {
  const badgeClass = product.available ? "badge--available" : "badge--soldout";
  const badgeText = product.available ? "Available" : "Sold Out";
  const action = product.available
    ? `<button class="button" type="button" data-add-product="${product.id}">Add to Cart</button>`
    : `<a class="button button--ghost" href="product-details.html?id=${product.id}">Details</a>`;

  return `
    <article class="product-card">
      <a class="product-card__media" href="product-details.html?id=${product.id}">
        <img src="${product.image}" alt="${escapeHtml(product.name)}">
      </a>
      <div class="product-card__body">
        <h3 class="product-card__title"><a href="product-details.html?id=${product.id}">${escapeHtml(product.name)}</a></h3>
        <p class="product-card__text">${escapeHtml(product.category)}</p>
        <span class="badge ${badgeClass}">${badgeText}</span>
        <div class="product-card__meta">
          <span class="price">${formatCurrency(product.price)}</span>
          ${action}
        </div>
      </div>
    </article>
  `;
};

const renderProductCards = (container, productList) => {
  if (!container) return;

  if (!productList.length) {
    container.innerHTML = `<div class="empty-state"><h2>No items found</h2><p>Try another search or filter.</p></div>`;
    return;
  }

  container.innerHTML = productList.map(productCardTemplate).join("");
};

const initNavigation = () => {
  const navToggle = document.querySelector(".nav-toggle");
  const navMenu = document.querySelector("#primary-navigation");

  if (!navToggle || !navMenu) return;

  navToggle.addEventListener("click", () => {
    const isOpen = navMenu.classList.toggle("is-open");
    navToggle.setAttribute("aria-expanded", String(isOpen));
  });
};

const initProductsPage = () => {
  const productGrid = document.querySelector("#product-grid");
  const searchInput = document.querySelector("#product-search");
  const filterButtons = document.querySelectorAll("[data-filter]");
  let activeFilter = "all";

  if (!productGrid) return;

  const applyFilters = () => {
    const searchTerm = searchInput?.value.trim().toLowerCase() || "";
    const filteredProducts = products.filter((product) => {
      const matchesSearch = product.name.toLowerCase().includes(searchTerm) || product.category.toLowerCase().includes(searchTerm);
      const matchesFilter =
        activeFilter === "all" ||
        product.category === activeFilter ||
        (activeFilter === "under-2" && product.price < 2) ||
        (activeFilter === "available" && product.available);

      return matchesSearch && matchesFilter;
    });

    renderProductCards(productGrid, filteredProducts);
  };

  searchInput?.addEventListener("input", applyFilters);
  filterButtons.forEach((button) => {
    button.addEventListener("click", () => {
      activeFilter = button.dataset.filter || "all";
      applyFilters();
    });
  });

  applyFilters();
};

const initFeaturedProducts = () => {
  const featuredGrid = document.querySelector("#featured-products");
  renderProductCards(featuredGrid, products.filter((product) => product.featured));
};

const initProductDetails = () => {
  const details = document.querySelector("[data-product-details]");
  if (!details) return;

  const params = new URLSearchParams(window.location.search);
  const product = getProduct(params.get("id")) || products[0];
  const image = details.querySelector("[data-details-image]");
  const status = details.querySelector("[data-details-status]");
  const name = details.querySelector("[data-details-name]");
  const price = details.querySelector("[data-details-price]");
  const description = details.querySelector("[data-details-description]");
  const sizes = details.querySelector("[data-details-sizes]");
  const addButton = details.querySelector("[data-add-current-product]");

  document.title = `${product.name} | Campus Canteen`;
  image.src = product.image;
  image.alt = product.name;
  status.textContent = product.available ? "Available now" : "Sold out";
  status.className = `badge ${product.available ? "badge--available" : "badge--soldout"}`;
  name.textContent = product.name;
  price.textContent = formatCurrency(product.price);
  description.textContent = product.description;
  sizes.innerHTML = product.sizes.map((size, index) => (
    `<button class="option-chip ${index === 0 ? "is-selected" : ""}" type="button">${escapeHtml(size)}</button>`
  )).join("");

  if (!product.available) {
    addButton.disabled = true;
    addButton.textContent = "Sold Out";
  }

  addButton.addEventListener("click", () => {
    const quantity = Number(details.querySelector("#quantity")?.value || 1);
    const selectedSize = details.querySelector("[data-details-sizes] .is-selected")?.textContent || product.sizes[0];
    addToCart(product.id, quantity, selectedSize);
  });
};

const renderCart = () => {
  const cartBody = document.querySelector("#cart-items");
  const cartTotal = document.querySelector("#cart-total");
  const emptyState = document.querySelector("#cart-empty");
  const tableWrap = document.querySelector(".table-wrap");
  const checkoutLink = document.querySelector("#checkout-link");

  if (!cartBody) return;

  const cart = getCart();
  const hasItems = cart.length > 0;

  emptyState.hidden = hasItems;
  tableWrap.hidden = !hasItems;
  checkoutLink.setAttribute("aria-disabled", String(!hasItems));
  checkoutLink.href = hasItems ? "checkout.html" : "#cart-empty";

  cartBody.innerHTML = cart.map((item) => {
    const product = getProduct(item.id);
    if (!product) return "";

    return `
      <tr>
        <td><div class="cart-item"><img src="${product.image}" alt="${escapeHtml(product.name)}"><strong>${escapeHtml(product.name)}</strong><span>${escapeHtml(item.size)}</span></div></td>
        <td>${formatCurrency(product.price)}</td>
        <td>
          <div class="quantity-control">
            <button type="button" data-cart-decrease="${item.id}" data-cart-size="${escapeHtml(item.size)}" aria-label="Decrease ${escapeHtml(product.name)} quantity">-</button>
            <input type="number" min="1" value="${item.quantity}" data-cart-input="${item.id}" data-cart-size="${escapeHtml(item.size)}" aria-label="${escapeHtml(product.name)} quantity">
            <button type="button" data-cart-increase="${item.id}" data-cart-size="${escapeHtml(item.size)}" aria-label="Increase ${escapeHtml(product.name)} quantity">+</button>
          </div>
        </td>
        <td>${formatCurrency(product.price * item.quantity)}</td>
        <td><button class="button button--danger" type="button" data-cart-remove="${item.id}" data-cart-size="${escapeHtml(item.size)}">Remove</button></td>
      </tr>
    `;
  }).join("");

  cartTotal.textContent = `Cart Total: ${formatCurrency(getCartTotal())}`;
};

const updateCartItem = (id, size, nextQuantity) => {
  const cart = getCart()
    .map((item) => item.id === id && item.size === size ? { ...item, quantity: Math.max(1, nextQuantity) } : item)
    .filter((item) => item.quantity > 0);

  saveCart(cart);
  renderCart();
  renderCheckoutSummary();
};

const removeCartItem = (id, size) => {
  saveCart(getCart().filter((item) => !(item.id === id && item.size === size)));
  renderCart();
  renderCheckoutSummary();
};

const renderCheckoutSummary = () => {
  const summary = document.querySelector("#checkout-summary");
  const checkoutTotal = document.querySelector("#checkout-total");
  if (!summary) return;

  const cart = getCart();

  if (!cart.length) {
    summary.innerHTML = `<li><span>No items selected</span><strong>$0.00</strong></li>`;
    checkoutTotal.textContent = "$0.00";
    return;
  }

  summary.innerHTML = cart.map((item) => {
    const product = getProduct(item.id);
    if (!product) return "";
    return `<li><span>${escapeHtml(product.name)} (${escapeHtml(item.size)}) x${item.quantity}</span><strong>${formatCurrency(product.price * item.quantity)}</strong></li>`;
  }).join("") + `<li><span>Service Fee</span><strong>$0.00</strong></li>`;

  checkoutTotal.textContent = formatCurrency(getCartTotal());
};

const initCheckoutForm = () => {
  const checkoutForm = document.querySelector("#checkout-form");
  if (!checkoutForm) return;

  checkoutForm.addEventListener("submit", (event) => {
    event.preventDefault();

    if (!getCart().length) {
      showToast("Your cart is empty.");
      return;
    }

    localStorage.removeItem(CART_KEY);
    updateCartCount();
    renderCheckoutSummary();
    checkoutForm.reset();
    showToast("Order placed successfully.");
  });
};

const initGlobalClicks = () => {
  document.addEventListener("click", (event) => {
    const addButton = event.target.closest("[data-add-product]");
    const chip = event.target.closest(".filter-chip, .option-chip");
    const decrease = event.target.closest("[data-decrease]");
    const increase = event.target.closest("[data-increase]");
    const cartDecrease = event.target.closest("[data-cart-decrease]");
    const cartIncrease = event.target.closest("[data-cart-increase]");
    const cartRemove = event.target.closest("[data-cart-remove]");

    if (addButton) {
      addToCart(addButton.dataset.addProduct);
    }

    if (chip) {
      const group = chip.closest("[data-choice-group]");
      group?.querySelectorAll(".is-selected").forEach((item) => item.classList.remove("is-selected"));
      chip.classList.add("is-selected");
    }

    if (decrease || increase) {
      const control = event.target.closest("[data-quantity]");
      const input = control?.querySelector("input");
      if (!input) return;
      const direction = increase ? 1 : -1;
      input.value = Math.max(Number(input.min || 1), Number(input.value) + direction);
    }

    if (cartDecrease || cartIncrease) {
      const button = cartDecrease || cartIncrease;
      const id = button.dataset.cartDecrease || button.dataset.cartIncrease;
      const size = button.dataset.cartSize;
      const currentItem = getCart().find((item) => item.id === id && item.size === size);
      if (!currentItem) return;
      updateCartItem(id, size, currentItem.quantity + (cartIncrease ? 1 : -1));
    }

    if (cartRemove) {
      removeCartItem(cartRemove.dataset.cartRemove, cartRemove.dataset.cartSize);
    }
  });

  document.addEventListener("change", (event) => {
    const input = event.target.closest("[data-cart-input]");
    if (!input) return;
    updateCartItem(input.dataset.cartInput, input.dataset.cartSize, Number(input.value));
  });
};

initNavigation();
initGlobalClicks();
initFeaturedProducts();
initProductsPage();
initProductDetails();
renderCart();
renderCheckoutSummary();
initCheckoutForm();
updateCartCount();
