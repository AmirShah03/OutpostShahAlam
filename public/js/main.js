const API_URL = window.location.origin;
const MAX_CART_QUANTITY = 100;
let currentUser = null;
let token = null;
let cart = [];
let products = [];
let currentPage = 1;
const limit = 12;
let isLoading = false;
let currentCategory = '';
let selectedCartItems = new Set();
let customerOrders = [];
let pendingRegistration = null;

// A customer must save a delivery address in the profile before checkout.
function hasProfileAddress(user = currentUser) {
    return !!(user && String(user.address || '').trim());
}

// Browser history for in-page sections (catalog / orders / profile / cart)
let activePage = null;
let historyReady = false;
const PAGE_IDS = ['catalog', 'cart', 'orders', 'profile'];

// Size selection state
let selectedProductId = null;
let selectedSize = null;
let selectedSizeData = null;
let selectedQuantity = 1;
let buyNowMode = false;

// Banner state
let bannerImages = [];
let currentBannerIndex = 0;
let bannerInterval = null;

document.addEventListener('DOMContentLoaded', () => {
    const storedToken = localStorage.getItem('token');
    const storedUser = localStorage.getItem('user');

    if (storedToken && storedUser) {
        token = storedToken;
        currentUser = JSON.parse(storedUser);
    }

    updateUIForLoggedInUser();
    loadBanners();
    loadCategoryBanners();
    loadProducts();
    loadCart();
    setupEventListeners();
    setupPageTabs();
    initPageHistory();

    const profileNotice = sessionStorage.getItem('profileNotice');
    if (profileNotice) {
        sessionStorage.removeItem('profileNotice');
        showNotification(profileNotice, 'error');
    }
    if (currentUser && !hasProfileAddress() && activePage !== 'profile') {
        switchPage('profile');
    }
    if (currentUser && !hasProfileAddress()) openProfileAddressEditor();
});

function setupEventListeners() {
    const loginForm = document.getElementById('loginForm');
    const registerForm = document.getElementById('registerForm');
    const loginModal = document.getElementById('loginModal');

    if (loginForm) loginForm.addEventListener('submit', handleLogin);
    if (registerForm) registerForm.addEventListener('submit', handleRegister);
    if (loginModal) {
        loginModal.addEventListener('click', (e) => {
            if (e.target === e.currentTarget) closeModal();
        });
    }
    const orderDetailModal = document.getElementById('orderDetailModal');
    if (orderDetailModal) {
        orderDetailModal.addEventListener('click', (e) => {
            if (e.target === e.currentTarget) closeOrderDetailModal();
        });
    }
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { closeModal(); closeSizeModal(); closeOrderDetailModal(); }
    });
}

// ===== PAGE TABS =====
function setupPageTabs() {
    document.querySelectorAll('#loggedInNavLinks .nav-link').forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            switchPage(item.dataset.page);
        });
    });
}

function pageFromUrl() {
    const hash = (window.location.hash || '').replace(/^#page=/, '');
    return PAGE_IDS.includes(hash) ? hash : 'catalog';
}

// Keep the browser back/forward buttons working for in-page sections
function initPageHistory() {
    let page = pageFromUrl();
    if (!currentUser && page !== 'catalog') page = 'catalog';

    window.history.replaceState({ page }, '',
        window.location.pathname + window.location.search + (page === 'catalog' ? '' : `#page=${page}`));

    if (page !== activePage) switchPage(page, { updateHistory: false });
    historyReady = true;

    window.addEventListener('popstate', (event) => {
        const target = event.state && PAGE_IDS.includes(event.state.page)
            ? event.state.page
            : pageFromUrl();
        switchPage(target, { updateHistory: false });
    });
}

function switchPage(page, { updateHistory = true } = {}) {
    if (!PAGE_IDS.includes(page)) page = 'catalog';

    if (updateHistory && historyReady && page !== activePage) {
        window.history.pushState({ page }, '',
            window.location.pathname + window.location.search + (page === 'catalog' ? '' : `#page=${page}`));
    }
    activePage = page;

    const catalogSection = document.getElementById('catalogSection');
    const loggedInPages = document.getElementById('loggedInView');

    if (page === 'catalog') {
        if (catalogSection) catalogSection.style.display = 'block';
        if (loggedInPages) loggedInPages.querySelectorAll('.page-content').forEach(p => p.style.display = 'none');
    } else {
        if (catalogSection) catalogSection.style.display = 'none';
        if (loggedInPages) {
            loggedInPages.querySelectorAll('.page-content').forEach(p => p.style.display = 'none');
            const pageMap = { cart: 'pageCart', orders: 'pageOrders', profile: 'pageProfile' };
            const pageEl = document.getElementById(pageMap[page]);
            if (pageEl) pageEl.style.display = 'block';
        }
    }

    // Update active state in nav links
    document.querySelectorAll('#loggedInNavLinks .nav-link').forEach(a => a.classList.remove('active'));
    const activeItem = document.querySelector(`#loggedInNavLinks .nav-link[data-page="${page}"]`);
    if (activeItem) activeItem.classList.add('active');

    // Collapse mobile navbar after clicking
    const navCollapse = document.getElementById('mainNavContent');
    if (navCollapse && navCollapse.classList.contains('show')) {
        const toggleBtn = document.querySelector('.navbar-toggler');
        if (toggleBtn) toggleBtn.click();
    }

    // Load data on tab switch
    if (page === 'cart') renderCart();
    if (page === 'orders') loadOrders();
    if (page === 'profile') loadProfile();
    if (page === 'catalog') loadProducts(true, true);
}

// ===== BANNER CAROUSEL =====
async function loadBanners() {
    try {
        const resp = await fetch(`${API_URL}/api/upload/banner`);
        if (!resp.ok) return;
        const data = await resp.json();
        const candidates = (data.images && data.images.length > 0)
            ? data.images
            : (data.url ? [data.url] : []);
        if (candidates.length === 0) return;

        // Only count slides that actually load, so the dots always match
        // the number of visible banners (a bad URL still sits in the config).
        const checked = await Promise.all(candidates.map(url => new Promise(resolve => {
            const probe = new Image();
            let done = false;
            const finish = ok => { if (!done) { done = true; resolve(ok ? url : null); } };
            probe.onload = () => finish(true);
            probe.onerror = () => finish(false);
            setTimeout(() => finish(false), 5000); // don't let a hung URL block the carousel
            probe.src = url;
        })));

        const valid = checked.filter(Boolean);
        if (valid.length === 0) return;
        bannerImages = valid;
        startBannerCarousel();
    } catch (e) {}
}

function startBannerCarousel() {
    const img = document.getElementById('heroBannerImg');
    const dots = document.getElementById('bannerDots');
    if (!img || bannerImages.length === 0) return;

    img.style.display = 'block';
    img.src = bannerImages[0];
    currentBannerIndex = 0;

    // Create dots
    dots.innerHTML = '';
    bannerImages.forEach((_, i) => {
        const dot = document.createElement('button');
        dot.className = 'banner-dot' + (i === 0 ? ' active' : '');
        dot.onclick = () => goToBanner(i);
        dots.appendChild(dot);
    });

    if (bannerInterval) clearInterval(bannerInterval);
    if (bannerImages.length > 1) {
        bannerInterval = setInterval(() => {
            const next = (currentBannerIndex + 1) % bannerImages.length;
            goToBanner(next);
        }, 5000);
    }
}

// ===== CATEGORY BANNERS =====
async function loadCategoryBanners() {
    const grid = document.getElementById('categoryGrid');
    if (!grid) return;

    const categories = [
        { key: 'Uniform', label: 'Uniforms' },
        { key: 'Accessories', label: 'Accessories' },
        { key: 'Boots', label: 'Boots' },
        { key: 'Tshirt', label: 'T-Shirts' }
    ];

    try {
        const resp = await fetch(`${API_URL}/api/upload/banners/category`);
        const data = await resp.json();
        const catImages = data.categories || {};

        const cards = categories.map(cat => {
            const images = catImages[cat.key] || [];
            const imgUrl = images.length > 0 ? images[0] : null;
            if (!imgUrl) return '';
            return `<div class="category-card" onclick="filterByCategory('${cat.key}');document.getElementById('catalogSection').scrollIntoView({behavior:'smooth'})">
                <img src="${imgUrl}" alt="${cat.label}" loading="lazy">
                <div class="category-label">
                    <span>${cat.label}</span>
                    <i class="fas fa-arrow-right"></i>
                </div>
            </div>`;
        }).filter(Boolean).join('');

        grid.innerHTML = cards || `<div style="grid-column:1/-1;text-align:center;padding:32px;color:var(--gray-400);font-size:14px;">Upload category images from the staff banner manager to see them here.</div>`;
    } catch (e) {
        grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:32px;color:var(--gray-400);font-size:14px;">Upload category images from the staff banner manager to see them here.</div>`;
    }
}

function goToBanner(index) {
    if (index < 0 || index >= bannerImages.length) return;
    const img = document.getElementById('heroBannerImg');
    const dots = document.querySelectorAll('.banner-dot');
    if (!img) return;
    currentBannerIndex = index;
    img.style.opacity = '0';
    setTimeout(() => {
        img.src = bannerImages[index];
        img.style.opacity = '1';
    }, 300);
    dots.forEach((d, i) => d.classList.toggle('active', i === index));
}

// ===== VIEW SWITCHING =====
function updateUIForLoggedInUser() {
    const staffNavLink = document.getElementById('staffNavLink');
    const guestView = document.getElementById('guestView');
    const loggedInView = document.getElementById('loggedInView');
    const loggedInNavLinks = document.getElementById('loggedInNavLinks');
    const navCartLink = document.getElementById('navCartLink');
    const authBtn = document.getElementById('authToggleBtn');
    const authBtnText = document.getElementById('authBtnText');
    const authBtnIcon = document.getElementById('authBtnIcon');

    if (currentUser) {
        if (currentUser.role === 'staff' || currentUser.role === 'manager') {
            if (staffNavLink) staffNavLink.style.display = 'inline-flex';
            window.location.href = '/staff/dashboard.html';
            return;
        }

        if (authBtnText) authBtnText.textContent = 'Log Out';
        if (authBtnIcon) authBtnIcon.className = 'fas fa-sign-out-alt me-1';

        if (guestView) guestView.style.display = 'none';
        if (loggedInView) loggedInView.style.display = 'block';
        if (loggedInNavLinks) loggedInNavLinks.style.display = 'flex';
        if (navCartLink) navCartLink.style.display = 'inline-flex';

        // Show all nav links (they may have been hidden for guests)
        document.querySelectorAll('#loggedInNavLinks .nav-link').forEach(link => {
            link.style.display = '';
        });

        // Collapse mobile navbar
        const navCollapse = document.getElementById('mainNavContent');
        if (navCollapse) navCollapse.classList.remove('show');

        switchPage('catalog');

    } else {
        if (authBtnText) authBtnText.textContent = 'Sign In';
        if (authBtnIcon) authBtnIcon.className = 'fas fa-sign-in-alt me-1';

        if (staffNavLink) staffNavLink.style.display = 'none';
        if (navCartLink) navCartLink.style.display = 'none';

        if (guestView) guestView.style.display = 'block';
        if (loggedInView) loggedInView.style.display = 'none';
        if (loggedInNavLinks) loggedInNavLinks.style.display = 'flex';

        // Only show Catalog tab for guests
        document.querySelectorAll('#loggedInNavLinks .nav-link').forEach(link => {
            const page = link.dataset.page;
            link.style.display = (page === 'catalog') ? '' : 'none';
        });

        switchPage('catalog');
    }
}

// ===== PRODUCTS =====
async function loadProducts(reset = true, silent = false) {
    if (reset) {
        currentPage = 1;
        if (!silent) {
            const grid = document.getElementById('productGrid');
            if (grid) {
                grid.innerHTML = `<div class="loading-spinner" style="grid-column:1/-1;"><i class="fas fa-spinner fa-spin"></i><p>Loading products...</p></div>`;
            }
        }
    }
    isLoading = true;

    const searchEl = document.getElementById('sidebarSearch');
    const sortEl = document.getElementById('sidebarSort');
    const search = searchEl ? searchEl.value.trim() : '';
    const sort = sortEl ? sortEl.value : 'created_at_desc';

    let url = `${API_URL}/api/products?page=${currentPage}&limit=${limit}`;
    if (search) url += `&search=${encodeURIComponent(search)}`;
    if (currentCategory) url += `&category=${encodeURIComponent(currentCategory)}`;
    if (sort) {
        if (sort === 'created_at_desc') { url += `&sortBy=created_at&order=desc`; }
        else { const [sortBy, order] = sort.split('_'); url += `&sortBy=${sortBy}&order=${order}`; }
    }

    try {
        const response = await fetch(url);
        const data = await response.json();
        const items = data.items || [];

        if (reset) { products = items; } else { products = [...products, ...items]; }

        renderProducts(products);

        const countEl = document.getElementById('catalogCount');
        if (countEl && data.pagination) {
            countEl.textContent = `${data.pagination.total} product${data.pagination.total !== 1 ? 's' : ''}`;
        }

        const loadMoreBtn = document.getElementById('loadMoreBtn');
        if (data.pagination && currentPage < data.pagination.totalPages) {
            if (loadMoreBtn) loadMoreBtn.style.display = 'inline-block';
        } else {
            if (loadMoreBtn) loadMoreBtn.style.display = 'none';
        }
    } catch (error) {
        const grid = document.getElementById('productGrid');
        if (grid) {
            grid.innerHTML = `<div class="loading-spinner" style="grid-column:1/-1;"><i class="fas fa-exclamation-circle" style="color:var(--red-light);"></i><p>Failed to load products</p><button class="btn-primary" onclick="loadProducts()" style="margin-top:8px;">Retry</button></div>`;
        }
    } finally { isLoading = false; }
}

function renderProducts(productList) {
    const grid = document.getElementById('productGrid');

    if (!productList || productList.length === 0) {
        if (grid) grid.innerHTML = `<div class="loading-spinner" style="grid-column:1/-1;"><i class="fas fa-box-open" style="color:var(--gray-300);font-size:48px;"></i><p>No products found</p></div>`;
        return;
    }

    const cardsHtml = productList.map(product => {
        let totalStock = parseInt(product.stock_quantity, 10) || 0;
        if (totalStock <= 0 && product.sizes && product.sizes.length > 0) {
            totalStock = product.sizes.reduce((sum, s) => sum + (parseInt(s.stock_quantity, 10) || 0), 0);
        }
        const inStock = totalStock > 0;

        const availableSizes = (product.sizes || [])
            .filter(s => (parseInt(s.stock_quantity, 10) || 0) > 0)
            .map(s => s.size);
        const sizeHint = availableSizes.length > 0
            ? `Sizes ${availableSizes[0]}${availableSizes.length > 1 ? ` – ${availableSizes[availableSizes.length - 1]}` : ''}`
            : '';

        const isNew = product.created_at &&
            (Date.now() - new Date(product.created_at).getTime()) < 14 * 24 * 60 * 60 * 1000;
        const category = product.category ? escapeHtml(product.category) : '';

        return `<div class="product-card${inStock ? '' : ' is-sold-out'}">
            <div class="product-image">
                <div class="product-image-frame">
                    ${product.image_url ? `<img src="${product.image_url}" alt="${escapeHtml(product.name)}" loading="lazy">` : `<i class="fas fa-tshirt"></i>`}
                </div>
                <div class="product-badges">
                    ${category ? `<span class="product-tag">${category}</span>` : ''}
                    ${isNew ? '<span class="product-tag new">New</span>' : ''}
                </div>
                ${!inStock ? '<div class="sold-out-overlay"><span>Sold Out</span></div>' : ''}
                <div class="product-actions">
                    <button class="add-to-cart-btn" onclick="openSizeModal('${product.id}')" ${!inStock ? 'disabled' : ''} aria-label="Add ${escapeHtml(product.name)} to cart" title="Add to Cart">
                        ${inStock ? '<i class="fas fa-shopping-bag"></i>' : '<i class="fas fa-times"></i>'}
                    </button>
                    ${inStock ? `<button class="btn-buy-now" onclick="buyNow('${product.id}')">Buy Now</button>` : ''}
                </div>
            </div>
            <div class="product-info">
                ${category ? `<div class="product-category">${category}</div>` : ''}
                <h3 class="product-name">${escapeHtml(product.name)}</h3>
                <p class="product-description">${escapeHtml(product.description || 'No description')}</p>
                ${sizeHint ? `<div class="product-sizes"><i class="fas fa-ruler"></i>${escapeHtml(sizeHint)}</div>` : ''}
                <div class="product-meta">
                    <span class="product-price">RM ${parseFloat(product.price).toFixed(2)}</span>
                    <span class="product-stock ${!inStock ? 'out-of-stock' : ''}"><i class="stock-dot"></i>${inStock ? 'In Stock' : 'Out of Stock'}</span>
                </div>
            </div>
        </div>`;
    }).join('');

    if (grid) grid.innerHTML = cardsHtml;
}

function loadMoreProducts() {
    if (isLoading) return;
    currentPage++;
    loadProducts(false);
}

function filterProducts() { loadProducts(); }
function searchProducts() { clearTimeout(window.searchTimeout); window.searchTimeout = setTimeout(() => { loadProducts(); }, 400); }

function resetCatalogFilters() {
    const searchEl = document.getElementById('sidebarSearch');
    const sortEl = document.getElementById('sidebarSort');
    if (searchEl) searchEl.value = '';
    if (sortEl) sortEl.value = 'created_at_desc';
    filterByCategory('');
}

function filterByCategory(category) {
    currentCategory = category;
    document.querySelectorAll('.sidebar-category-btn').forEach(btn => btn.classList.remove('active'));

    const idMap = { '': 'catAll', 'Uniform': 'catUniform', 'Accessories': 'catAccessories', 'Boots': 'catBoots', 'Tshirt': 'catTshirt' };
    const activeBtn = document.getElementById(idMap[category] || 'catAll');
    if (activeBtn) activeBtn.classList.add('active');

    const titleEl = document.getElementById('catalogTitle');
    if (titleEl) {
        const names = { '': 'All Products', 'Uniform': 'Uniforms', 'Accessories': 'Accessories', 'Boots': 'Boots', 'Tshirt': 'T-Shirts' };
        titleEl.textContent = names[category] || 'All Products';
    }
    loadProducts();
}

// ===== SIZE SELECTION MODAL =====
async function openSizeModal(productId) {
    if (!token) {
        showNotification('Please sign in first to add items to cart', 'error');
        showLoginModal();
        return;
    }

    try {
        const resp = await fetch(`${API_URL}/api/products/${productId}`);
        const product = await resp.json();
        if (!resp.ok) { showNotification('Product not found', 'error'); return; }

        selectedProductId = productId;
        selectedSize = null;
        selectedSizeData = null;
        selectedQuantity = 1;

        document.getElementById('sizeModalTitle').textContent = product.name;
        document.getElementById('sizeModalDesc').textContent = 'Choose a size and quantity:';
        document.getElementById('sizeQtyPicker').style.display = 'none';
        document.getElementById('sizeQuantity').value = '1';
        document.getElementById('sizeQtyHint').textContent = '';
        document.getElementById('confirmAddToCart').disabled = true;

        const container = document.getElementById('sizeOptions');
        let sizes = product.sizes && product.sizes.length > 0 ? [...product.sizes] : [{ size: 'One Size', stock_quantity: product.stock_quantity || 0, price_adjustment: 0 }];
        const sizeOrder = { 'XS': 1, 'S': 2, 'M': 3, 'L': 4, 'XL': 5, 'XXL': 6 };
        sizes.sort((a, b) => (sizeOrder[a.size] || 99) - (sizeOrder[b.size] || 99));

        container.innerHTML = sizes.map(s => {
            const stock = parseInt(s.stock_quantity, 10) || 0;
            const price = parseFloat(product.price) + parseFloat(s.price_adjustment || 0);
            const oos = stock <= 0;
            return `<div class="size-option ${oos ? 'out-of-stock' : ''}" data-size="${s.size}" data-stock="${stock}" data-price="${price}" onclick="${oos ? '' : "selectSize(this, '" + s.size + "', " + stock + ", " + price + ")"}">
                <div><div class="size-name">${s.size}</div><div class="size-stock">${oos ? 'Out of Stock' : stock + ' available'}</div></div>
                <div class="size-price">RM ${price.toFixed(2)}</div>
            </div>`;
        }).join('');

        document.getElementById('sizeModal').classList.add('active');
    } catch (e) {
        showNotification('Failed to load product details', 'error');
    }
}

function getModalMaxQuantity() {
    if (!selectedSizeData) return 0;
    const existing = cart.find(i => i.id === selectedProductId && i.size === selectedSize);
    const existingQty = existing ? (parseInt(existing.quantity, 10) || 0) : 0;
    const cartTotal = cart.reduce((sum, i) => sum + (parseInt(i.quantity, 10) || 0), 0);
    return Math.max(0, Math.min(selectedSizeData.stock - existingQty, MAX_CART_QUANTITY - cartTotal));
}

function updateModalQuantity(value) {
    const max = getModalMaxQuantity();
    let qty = parseInt(value, 10);
    if (isNaN(qty) || qty < 1) qty = 1;
    if (qty > max) qty = Math.max(max, 1);

    selectedQuantity = qty;
    const input = document.getElementById('sizeQuantity');
    if (input) {
        input.value = qty;
        input.max = Math.max(max, 1);
    }

    const hint = document.getElementById('sizeQtyHint');
    const btn = document.getElementById('confirmAddToCart');
    if (hint) {
        hint.textContent = max > 0
            ? `Max ${max} · RM ${(selectedSizeData.price * qty).toFixed(2)}`
            : 'No stock available';
    }
    if (btn) btn.disabled = max <= 0;
}

function changeModalQuantity(change) {
    updateModalQuantity(selectedQuantity + change);
}

function selectSize(el, size, stock, price) {
    document.querySelectorAll('.size-option').forEach(o => o.classList.remove('selected'));
    el.classList.add('selected');
    selectedSize = size;
    selectedSizeData = { size, stock, price };
    selectedQuantity = 1;

    document.getElementById('sizeQtyPicker').style.display = 'block';
    updateModalQuantity(1);
}

function closeSizeModal() {
    document.getElementById('sizeModal').classList.remove('active');
    selectedProductId = null;
    selectedSize = null;
    selectedSizeData = null;
    selectedQuantity = 1;
    buyNowMode = false;
    const picker = document.getElementById('sizeQtyPicker');
    if (picker) picker.style.display = 'none';
}

async function buyNow(productId) {
    if (!token) {
        showNotification('Please sign in first', 'error');
        showLoginModal();
        return;
    }
    if (!(await requireCheckoutAddress())) return;
    buyNowMode = true;
    document.getElementById('confirmAddToCart').innerHTML = '<i class="fas fa-bolt"></i> Buy Now';
    await openSizeModal(productId);
}

async function confirmAddToCart() {
    if (!selectedProductId || !selectedSize) {
        showNotification('Please select a size first', 'error');
        return;
    }

    const maxQty = getModalMaxQuantity();
    if (selectedQuantity > maxQty || maxQty <= 0) {
        showNotification(`Only ${Math.max(maxQty, 0)} available for size ${selectedSize}`, 'error');
        return;
    }

    const btn = document.getElementById('confirmAddToCart');
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Adding...';

    try {
        const response = await fetch(`${API_URL}/api/cart/add`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ productId: selectedProductId, quantity: selectedQuantity, size: selectedSize })
        });
        const data = await response.json();
        if (response.ok) {
            await loadCart();
            if (buyNowMode) {
                closeSizeModal();
                showNotification('Redirecting to checkout...');
                const newId = data.item.id;
                const idx = cart.findIndex(i => i.cart_item_id === newId);
                sessionStorage.setItem('checkoutItems', JSON.stringify(idx >= 0 ? [idx] : cart.map((_, i) => i)));
                setTimeout(() => { window.location.href = '/checkout.html'; }, 500);
                return;
            }
            showNotification(`Added ${selectedQuantity} item${selectedQuantity > 1 ? 's' : ''} to cart!`);
            closeSizeModal();
        } else if (response.status === 400) {
            showNotification(data.message || 'Could not add to cart. Please check stock availability.', 'error');
        } else if (response.status === 404) {
            showNotification('Product not found. It may have been removed.', 'error');
        } else {
            showNotification(data.message || 'Failed to add to cart', 'error');
        }
    } catch (error) {
        showNotification('Connection error. Please try again.', 'error');
    } finally {
        btn.disabled = false;
        btn.innerHTML = buyNowMode ? '<i class="fas fa-bolt"></i> Buy Now' : '<i class="fas fa-cart-plus"></i> Add to Cart';
        buyNowMode = false;
    }
}

async function goToCheckout() {
    if (!(await requireCheckoutAddress())) return;
    const allIds = cart.map((_, i) => i);
    sessionStorage.setItem('checkoutItems', JSON.stringify(allIds));
    window.location.href = '/checkout.html';
}

// ===== CART =====
async function loadCart() {
    selectedCartItems = new Set();
    if (!token) {
        const savedCart = localStorage.getItem('cart');
        try { cart = savedCart ? JSON.parse(savedCart) : []; } catch (e) { cart = []; }
        updateCartUI();
        return;
    }
    try {
        const response = await fetch(`${API_URL}/api/cart`, { headers: { 'Authorization': `Bearer ${token}` } });
        const data = await response.json();
        if (response.ok && data.items) {
            cart = data.items.map(item => ({
                id: item.product_id,
                cart_item_id: item.id,
                name: item.product ? item.product.name : 'Product',
                image_url: item.product ? item.product.image_url : null,
                price: item.product ? parseFloat(item.product.price) : 0,
                quantity: item.quantity,
                size: item.size || null,
                available_stock: item.available_stock
            }));
            localStorage.setItem('cart', JSON.stringify(cart));
        } else {
            const savedCart = localStorage.getItem('cart');
            try { cart = savedCart ? JSON.parse(savedCart) : []; } catch (e) { cart = []; }
        }
    } catch (error) {
        const savedCart = localStorage.getItem('cart');
        try { cart = savedCart ? JSON.parse(savedCart) : []; } catch (e) { cart = []; }
    }
    updateCartUI();
    renderCart();
}

function updateCartUI() {
    const count = cart.reduce((sum, item) => sum + item.quantity, 0);
    const el = document.getElementById('navCartCount');
    if (!el) return;
    if (!token) {
        el.style.display = 'none';
    } else {
        el.textContent = count;
        el.style.display = count > 0 ? 'inline' : 'none';
    }
}

function renderCart() {
    const container = document.getElementById('cartContent');
    if (!container) return;

    if (selectedCartItems.size === 0 && cart.length > 0) {
        cart.forEach((_, i) => selectedCartItems.add(i));
    }

    const hasSelected = selectedCartItems.size > 0;
    const selectedSubtotal = cart.reduce((sum, _, i) => selectedCartItems.has(i) ? sum + (cart[i].price * cart[i].quantity) : sum, 0);
    const allSelected = cart.length > 0 && selectedCartItems.size === cart.length;
    const deliveryFee = hasSelected ? 10.00 : 0.00;
    const total = selectedSubtotal + deliveryFee;

    if (cart.length === 0) {
        container.innerHTML = `<div class="empty-cart-page">
            <i class="fas fa-shopping-bag"></i>
            <h3>Your cart is empty</h3>
            <p>Discover our collection and add items to your cart.</p>
            <button class="btn-primary" onclick="switchPage('catalog')">Start Shopping</button>
        </div>`;
        return;
    }

    let html = `<div class="cart-layout"><div class="cart-items-wrapper">`;

    html += `<div class="cart-select-all">
        <input type="checkbox" ${allSelected ? 'checked' : ''} onchange="toggleSelectAll(this.checked)">
        <span>Select All (${cart.length} items)</span>
        <span class="cart-selected-count">${selectedCartItems.size} selected</span>
    </div>`;

    cart.forEach((item, index) => {
        const itemSubtotal = item.price * item.quantity;
        const checked = selectedCartItems.has(index) ? 'checked' : '';
        html += `<div class="cart-item-card">
            <input type="checkbox" class="cart-select-checkbox" ${checked} onchange="toggleCartItem(${index}, this.checked)">
            <div class="item-image">
                ${item.image_url ? `<img src="${item.image_url}" alt="${escapeHtml(item.name)}">` : `<i class="fas fa-tshirt" style="font-size:32px;color:var(--gray-300);"></i>`}
            </div>
            <div class="item-details">
                <h4>${escapeHtml(item.name)}</h4>
                <p class="item-price">RM ${item.price.toFixed(2)} ${item.size ? '· Size: ' + item.size : ''}</p>
            </div>
            <div class="item-quantity">
                <button class="qty-btn" onclick="updateCartQuantity(${index}, -1)">-</button>
                <span style="font-weight:800;font-size:15px;min-width:20px;text-align:center;">${item.quantity}</span>
                <button class="qty-btn" onclick="updateCartQuantity(${index}, 1)" title="Maximum ${Math.min(MAX_CART_QUANTITY, item.available_stock !== undefined ? item.available_stock : MAX_CART_QUANTITY)}">+</button>
                ${item.available_stock !== undefined ? `<span style="font-size:10px;color:var(--gray-400);display:block;text-align:center;">${item.available_stock} in stock</span>` : ''}
            </div>
            <div class="item-subtotal">RM ${itemSubtotal.toFixed(2)}</div>
            <button class="btn-remove-item" onclick="removeItemFromCart(${index})"><i class="fas fa-trash-alt"></i></button>
        </div>`;
    });

    html += `</div><div class="cart-summary-box">
        <h3>Summary</h3>
        <div class="summary-row">
            <span>Subtotal (${selectedCartItems.size} items)</span><b>RM ${selectedSubtotal.toFixed(2)}</b>
        </div>
        <div class="summary-row">
            <span>Delivery Charge</span><b>RM ${deliveryFee.toFixed(2)}</b>
        </div>
        <div class="summary-total">
            <span>Total<span class="sub-label">Incl. delivery</span></span>
            <span>RM ${total.toFixed(2)}</span>
        </div>
        <button class="btn-primary full-width btn-large" onclick="proceedToCheckout()" style="border:none;cursor:pointer;" ${!hasSelected ? 'disabled' : ''}>
            Proceed to Checkout <i class="fas fa-arrow-right"></i>
        </button>
        <div style="text-align:center;margin-top:14px;">
            <a href="#" onclick="switchPage('catalog');return false;" style="color:var(--gray-500);text-decoration:none;font-size:13px;font-weight:700;letter-spacing:0.5px;">
                <i class="fas fa-arrow-left"></i> Continue Shopping
            </a>
        </div>
    </div></div>`;

    container.innerHTML = html;
}

function toggleSelectAll(checked) {
    if (checked) {
        cart.forEach((_, i) => selectedCartItems.add(i));
    } else {
        selectedCartItems.clear();
    }
    renderCart();
}

function toggleCartItem(index, checked) {
    if (checked) {
        selectedCartItems.add(index);
    } else {
        selectedCartItems.delete(index);
    }
    renderCart();
}

async function proceedToCheckout() {
    if (selectedCartItems.size === 0) {
        showNotification('Please select items to checkout', 'error');
        return;
    }
    if (!(await requireCheckoutAddress())) return;
    const selected = Array.from(selectedCartItems);
    sessionStorage.setItem('checkoutItems', JSON.stringify(selected));
    window.location.href = '/checkout.html';
}

async function updateCartQuantity(index, change) {
    if (!cart[index]) return;

    const item = cart[index];
    const newQty = parseInt(item.quantity, 10) + change;

    if (newQty <= 0) { await removeItemFromCart(index); return; }

    if (newQty > MAX_CART_QUANTITY) {
        showNotification(`Maximum ${MAX_CART_QUANTITY} items allowed in cart`, 'error');
        return;
    }

    const cartTotal = cart.reduce((sum, i) => sum + (parseInt(i.quantity, 10) || 0), 0);
    if (cartTotal + change > MAX_CART_QUANTITY) {
        showNotification(`Maximum ${MAX_CART_QUANTITY} items allowed in cart`, 'error');
        return;
    }

    if (item.available_stock !== undefined && item.available_stock !== null && newQty > item.available_stock) {
        showNotification(`Only ${item.available_stock} available${item.size ? ` for size ${item.size}` : ''}`, 'error');
        return;
    }

    const oldQty = item.quantity;
    item.quantity = newQty;
    localStorage.setItem('cart', JSON.stringify(cart));
    updateCartUI();
    renderCart();

    if (token && item.cart_item_id) {
        try {
            const response = await fetch(`${API_URL}/api/cart/item/${item.cart_item_id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({ quantity: newQty })
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                item.quantity = oldQty;
                localStorage.setItem('cart', JSON.stringify(cart));
                updateCartUI();
                renderCart();
                showNotification(data.message || 'Failed to update quantity', 'error');
            }
        } catch (e) {
            item.quantity = oldQty;
            localStorage.setItem('cart', JSON.stringify(cart));
            updateCartUI();
            renderCart();
            showNotification('Failed to update quantity', 'error');
        }
    }
}

async function removeItemFromCart(index) {
    if (!cart[index]) return;
    const item = cart[index];
    cart.splice(index, 1);

    // Rebuild selectedCartItems to shift indices
    const newSelected = new Set();
    selectedCartItems.forEach(i => {
        if (i < index) newSelected.add(i);
        else if (i > index) newSelected.add(i - 1);
    });
    selectedCartItems = newSelected;

    localStorage.setItem('cart', JSON.stringify(cart));
    updateCartUI();
    renderCart();

    if (token && item.cart_item_id) {
        try {
            await fetch(`${API_URL}/api/cart/item/${item.cart_item_id}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` }
            });
        } catch (e) {}
    }
}

// ===== ORDERS =====
async function loadOrders() {
    const container = document.getElementById('ordersContent');
    if (!container) return;
    container.innerHTML = `<div class="loading-spinner"><i class="fas fa-spinner fa-spin"></i><p>Loading orders...</p></div>`;

    try {
        const params = new URLSearchParams();
        const orderIdInput = document.getElementById('customerOrderIdFilter');
        const dateInput = document.getElementById('customerOrderDateFilter');
        const orderId = orderIdInput ? orderIdInput.value.trim() : '';
        const orderDate = dateInput ? dateInput.value : '';
        if (orderId) params.append('orderId', orderId);
        if (orderDate) {
            // Send the browser's local day boundaries so filtering matches the displayed date.
            params.append('dateStart', new Date(`${orderDate}T00:00:00`).toISOString());
            params.append('dateEnd', new Date(`${orderDate}T23:59:59.999`).toISOString());
        }

        const query = params.toString();
        const response = await fetch(`${API_URL}/api/orders${query ? `?${query}` : ''}`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await response.json();
        const orders = data.orders || [];
        customerOrders = orders;

        if (orders.length === 0) {
            const hasFilters = !!(orderId || orderDate);
            container.innerHTML = `<div class="empty-cart-page">
                <i class="fas fa-box-open"></i>
                <h3>${hasFilters ? 'No matching orders' : 'No orders yet'}</h3>
                <p>${hasFilters
                    ? 'No orders match the selected Order ID or date. Try clearing the filters.'
                    : 'Your order history will appear here once you place your first order.'}</p>
                <button class="btn-primary" onclick="${hasFilters ? 'clearCustomerOrderFilters()' : "switchPage('catalog')"}">${hasFilters ? 'Clear Filters' : 'Start Shopping'}</button>
            </div>`;
            return;
        }

        container.innerHTML = orders.map(order => {
            const items = order.items || [];
            const itemHtml = items.map(item => {
                const imgUrl = item.image_url || (item.product ? item.product.image_url : null);
                return `<div class="order-item-row">
                <div class="order-item-img">${imgUrl ? `<img src="${imgUrl}" alt="${escapeHtml(item.product_name)}">` : `<i class="fas fa-tshirt"></i>`}</div>
                <div class="order-item-details">
                    <div class="oi-name">${escapeHtml(item.product_name)}</div>
                    <div class="oi-meta">Qty: ${item.quantity} ${item.size ? '· Size: ' + item.size : ''}</div>
                </div>
                <div class="order-item-price">RM ${parseFloat(item.subtotal).toFixed(2)}</div>
            </div>`;
            }).join('');

            const created = new Date(order.created_at);
            const shipment = order.shipment;
            let shipmentHtml = '';
            if (shipment) {
                const trackNum = shipment.tracking_number || '-';
                const carrier = shipment.carrier || '-';
                const estDelivery = shipment.estimated_delivery
                    ? new Date(shipment.estimated_delivery).toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' })
                    : '-';
                const deliveryTime = shipment.expected_delivery_time || '';
                shipmentHtml = `<div class="order-shipment-info">
                    <i class="fas fa-truck"></i>
                    <div class="ship-detail">
                        <div class="ship-label">Shipment No</div>
                        <div class="ship-value">${escapeHtml(trackNum)}</div>
                    </div>
                    <div class="ship-detail">
                        <div class="ship-label">Expected Delivery</div>
                        <div class="ship-value">${estDelivery}${deliveryTime ? ' by ' + deliveryTime : ''}</div>
                    </div>
                </div>`;
            }

            let cancelReqHtml = '';
            const cr = order.pendingCancellationRequest || order.cancellationRequest;
            if (cr) {
                const crStatus = cr.status;
                const crReason = cr.reason || '';
                const crStaffNotes = cr.staff_notes || '';
                if (crStatus === 'approved') {
                    cancelReqHtml = `<div class="order-cancel-info approved">
                        <i class="fas fa-check-circle"></i>
                        <div><strong>Cancellation Approved</strong>${crStaffNotes ? `<br><span style="font-size:0.85em;color:var(--gray-500);">Staff notes: ${escapeHtml(crStaffNotes)}</span>` : ''}</div>
                    </div>`;
                } else if (crStatus === 'rejected') {
                    cancelReqHtml = `<div class="order-cancel-info rejected">
                        <i class="fas fa-times-circle"></i>
                        <div><strong>Cancellation Rejected</strong><br><span style="font-size:0.85em;">${escapeHtml(crReason)}</span>${crStaffNotes ? `<br><span style="font-size:0.85em;color:var(--gray-500);">Staff notes: ${escapeHtml(crStaffNotes)}</span>` : ''}</div>
                    </div>`;
                } else {
                    cancelReqHtml = `<div class="order-cancel-info pending">
                        <i class="fas fa-clock"></i>
                        <div><strong>Cancellation Requested</strong><br><span style="font-size:0.85em;">${escapeHtml(crReason)}</span></div>
                    </div>`;
                }
            }

            return `<div class="order-card">
                <div class="order-card-header">
                    <div>
                        <div class="order-number">${escapeHtml(order.order_number)}</div>
                        <div class="order-date">${created.toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' })}</div>
                    </div>
                    <div class="order-header-actions">
                        <span class="order-status ${order.status}">${order.status.replace(/_/g, ' ')}</span>
                        <button class="order-detail-btn" onclick="showOrderDetail('${order.id}')"><i class="fas fa-eye me-1"></i>Details</button>
                    </div>
                </div>
                <div class="order-card-body">${itemHtml}</div>
                ${shipmentHtml}
                ${cancelReqHtml}
                <div class="order-card-footer">
                    <span class="order-total-label">Total Amount</span>
                    <span class="order-total-amount">RM ${parseFloat(order.total_amount).toFixed(2)}</span>
                </div>
                ${['pending', 'pending_verification', 'processing'].includes(order.status) && !cr ? `
                <div style="padding:8px 20px;border-top:1px solid var(--gray-100);text-align:right;">
                    <a class="order-cancel-btn" onclick="openCancelModal('${order.id}')"><i class="fas fa-times me-1"></i>Request Cancellation</a>
                </div>` : ''}
            </div>`;
        }).join('');

    } catch (error) {
        customerOrders = [];
        container.innerHTML = `<div class="empty-cart-page"><i class="fas fa-exclamation-circle" style="color:var(--red-light);"></i><h3>Failed to load orders</h3><p>Please try again later.</p></div>`;
    }
}

function clearCustomerOrderFilters() {
    const orderIdInput = document.getElementById('customerOrderIdFilter');
    const dateInput = document.getElementById('customerOrderDateFilter');
    if (orderIdInput) orderIdInput.value = '';
    if (dateInput) dateInput.value = '';
    loadOrders();
}

function showOrderDetail(orderId) {
    const order = customerOrders.find(o => o.id === orderId);
    if (!order) return;

    const created = new Date(order.created_at);
    const createdValid = !Number.isNaN(created.getTime());
    const setValue = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.textContent = value;
    };

    setValue('orderDetailNumber', order.order_number || order.id);
    setValue('orderDetailDate', createdValid ? created.toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' }) : '–');
    setValue('orderDetailTime', createdValid ? created.toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit' }) : '–');
    const formatStatus = value => String(value || 'pending').replace(/_/g, ' ');
    setValue('orderDetailAmount', `RM ${parseFloat(order.total_amount).toFixed(2)}`);
    setValue('orderDetailPaymentStatus', formatStatus(order.payment_status));
    setValue('orderDetailDeliveryStatus', formatStatus((order.shipment && order.shipment.status) || order.status));

    const modal = document.getElementById('orderDetailModal');
    if (modal) {
        modal.classList.add('active');
        document.body.style.overflow = 'hidden';
    }
}

function closeOrderDetailModal() {
    const modal = document.getElementById('orderDetailModal');
    if (modal) { modal.classList.remove('active'); document.body.style.overflow = ''; }
}

// ===== PROFILE =====
async function loadProfile() {
    if (!token) return;
    try {
        const resp = await fetch(`${API_URL}/api/profile`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const user = await resp.json();
        if (resp.ok) {
            document.getElementById('pFullName').textContent = user.full_name || '-';
            document.getElementById('pEmail').textContent = user.email || '-';
            document.getElementById('pPhone').textContent = user.phone_number || '-';
            document.getElementById('pAddress').textContent = user.address || '-';
            document.getElementById('profileName').textContent = user.full_name || 'User';
            document.getElementById('profileEmail').textContent = user.email || '';

            document.getElementById('editFullName').value = user.full_name || '';
            document.getElementById('editPhone').value = user.phone_number || '';
            document.getElementById('editAddress').value = user.address || '';
        }
    } catch (e) {}

    // Load loyalty points
    try {
        const resp = await fetch(`${API_URL}/api/loyalty`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await resp.json();
        if (resp.ok) {
            document.getElementById('loyaltyBalance').textContent = data.balance || 0;
            document.getElementById('loyaltyEarned').textContent = data.total_earned || 0;
            document.getElementById('loyaltyUsed').textContent = data.total_used || 0;
        }
    } catch (e) {}
}

let isEditingProfile = false;

function toggleEditProfile() {
    isEditingProfile = !isEditingProfile;
    document.getElementById('profileViewMode').style.display = isEditingProfile ? 'none' : 'block';
    document.getElementById('profileEditMode').style.display = isEditingProfile ? 'block' : 'none';
    const btn = document.getElementById('toggleEditProfile');
    btn.innerHTML = isEditingProfile ? 'Cancel' : '<i class="fas fa-pen me-1"></i>Edit';
    btn.className = 'btn btn-sm rounded-pill ms-auto';
    btn.classList.add(isEditingProfile ? 'btn-outline-secondary' : 'btn-outline-red');
}

function openProfileAddressEditor() {
    if (!isEditingProfile) toggleEditProfile();
    const addressInput = document.getElementById('editAddress');
    if (addressInput) {
        addressInput.required = true;
        addressInput.focus();
    }
}

// Re-read the profile so a stale localStorage value cannot bypass the address gate.
async function requireCheckoutAddress() {
    if (!token) {
        showNotification('Please sign in first', 'error');
        showLoginModal();
        return false;
    }

    try {
        const resp = await fetch(`${API_URL}/api/profile`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (resp.ok) {
            const user = await resp.json();
            currentUser.address = user.address;
            localStorage.setItem('user', JSON.stringify(currentUser));
        }
    } catch (e) {}

    if (hasProfileAddress()) return true;

    showNotification('Please add your delivery address in your profile before checkout', 'error');
    switchPage('profile');
    openProfileAddressEditor();
    return false;
}

async function saveProfile() {
    const full_name = document.getElementById('editFullName').value.trim();
    const phone_number = document.getElementById('editPhone').value.trim();
    const address = document.getElementById('editAddress').value.trim();

    if (!full_name) { showNotification('Name is required', 'error'); return; }
    if (!address) { showNotification('Address is required before you can checkout', 'error'); return; }

    try {
        const resp = await fetch(`${API_URL}/api/profile`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ full_name, phone_number, address })
        });
        const data = await resp.json();
        if (resp.ok) {
            showNotification('Profile updated successfully!');
            currentUser.full_name = data.user.full_name;
            currentUser.phone_number = data.user.phone_number;
            currentUser.address = data.user.address;
            localStorage.setItem('user', JSON.stringify(currentUser));
            toggleEditProfile();
            document.getElementById('pFullName').textContent = data.user.full_name || '-';
            document.getElementById('pPhone').textContent = data.user.phone_number || '-';
            document.getElementById('pAddress').textContent = data.user.address || '-';
            document.getElementById('profileName').textContent = data.user.full_name || 'User';
            document.getElementById('userNameDisplay').textContent = data.user.full_name;
            document.getElementById('editFullName').value = data.user.full_name || '';
            document.getElementById('editPhone').value = data.user.phone_number || '';
            document.getElementById('editAddress').value = data.user.address || '';
            const avatar = document.getElementById('userAvatarInitial');
            if (avatar) avatar.textContent = (data.user.full_name || 'U')[0].toUpperCase();
        } else {
            showNotification(data.message || 'Failed to update profile', 'error');
        }
    } catch (e) {
        showNotification('Failed to update profile', 'error');
    }
}

// ===== DELETE PROFILE =====
function confirmDeleteProfile() {
    document.getElementById('deletePassword').value = '';
    document.getElementById('deleteProfileModal').classList.add('active');
    document.body.style.overflow = 'hidden';
}

function closeDeleteProfileModal() {
    document.getElementById('deleteProfileModal').classList.remove('active');
    document.body.style.overflow = '';
}

async function deleteProfile() {
    const password = document.getElementById('deletePassword').value;
    if (!password) { showNotification('Please enter your password', 'error'); return; }

    const btn = document.getElementById('confirmDeleteBtn');
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin me-1"></i> Deleting...';

    try {
        const resp = await fetch(`${API_URL}/api/profile`, {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ password })
        });
        const data = await resp.json();
        if (resp.ok) {
            closeDeleteProfileModal();
            localStorage.removeItem('token');
            localStorage.removeItem('user');
            sessionStorage.clear();
            showNotification('Account deleted. Redirecting...');
            setTimeout(() => { window.location.href = '/'; }, 1500);
        } else {
            showNotification(data.message || 'Failed to delete account', 'error');
            btn.disabled = false;
            btn.innerHTML = '<i class="fas fa-trash-alt me-1"></i> Permanently Delete My Account';
        }
    } catch (e) {
        showNotification('Connection error. Please try again.', 'error');
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-trash-alt me-1"></i> Permanently Delete My Account';
    }
}

// ===== AUTH =====
function showLoginModal() {
    const modal = document.getElementById('loginModal');
    if (modal) { modal.classList.add('active'); document.body.style.overflow = 'hidden'; }
}

function closeModal() {
    const modal = document.getElementById('loginModal');
    if (modal) { modal.classList.remove('active'); document.body.style.overflow = ''; }
}

function switchAuthTab(tab) {
    const loginForm = document.getElementById('loginForm');
    const registerForm = document.getElementById('registerForm');
    const tabs = document.querySelectorAll('.tab-btn');
    tabs.forEach(t => t.classList.remove('active'));
    if (tab === 'login') {
        if (loginForm) loginForm.style.display = 'block';
        if (registerForm) registerForm.style.display = 'none';
        if (tabs[0]) tabs[0].classList.add('active');
    } else {
        if (loginForm) loginForm.style.display = 'none';
        if (registerForm) registerForm.style.display = 'block';
        if (tabs[1]) tabs[1].classList.add('active');
    }
}

async function handleLogin(e) {
    e.preventDefault();
    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value;
    if (!email || !password) { showNotification('Please fill in all fields', 'error'); return; }
    try {
        const response = await fetch(`${API_URL}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });
        const data = await response.json();
        if (response.ok) {
            token = data.token;
            currentUser = data.user;
            localStorage.setItem('token', token);
            localStorage.setItem('user', JSON.stringify(currentUser));
            showNotification('Welcome back, ' + currentUser.full_name + '!');
            closeModal();
            document.getElementById('loginEmail').value = '';
            document.getElementById('loginPassword').value = '';
            updateUIForLoggedInUser();
            await loadCart();
            loadProducts();
            if (!hasProfileAddress()) {
                switchPage('profile');
                openProfileAddressEditor();
                showNotification('Please add your delivery address before checkout', 'error');
            }
        } else {
            showNotification(data.message || 'Login failed', 'error');
        }
    } catch (error) {
        showNotification('Login failed. Please try again.', 'error');
    }
}

async function handleRegister(e) {
    e.preventDefault();
    const full_name = document.getElementById('registerName').value.trim();
    const email = document.getElementById('registerEmail').value.trim();
    const phone_number = document.getElementById('registerPhone').value.trim();
    const password = document.getElementById('registerPassword').value;
    if (!full_name || !email || !password) { showNotification('Please fill in all required fields', 'error'); return; }
    if (password.length < 6) { showNotification('Password must be at least 6 characters', 'error'); return; }
    try {
        const response = await fetch(`${API_URL}/api/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ full_name, email, phone_number, password })
        });
        const data = await response.json();
        if (response.ok) {
            document.getElementById('registerForm').reset();
            pendingRegistration = data;
            showRegisterSuccess();
        } else {
            showNotification(data.message || 'Registration failed', 'error');
        }
    } catch (error) {
        showNotification('Registration failed. Please try again.', 'error');
    }
}

function logout() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    localStorage.removeItem('cart');
    token = null;
    currentUser = null;
    cart = [];
    selectedCartItems = new Set();
    currentCategory = '';
    if (bannerInterval) clearInterval(bannerInterval);
    updateUIForLoggedInUser();
    showNotification('Logged out successfully');
    loadProducts();
}

// ===== REGISTRATION SUCCESS =====
function showRegisterSuccess() {
    closeModal();
    const modal = document.getElementById('registerSuccessModal');
    if (modal) { modal.classList.add('active'); document.body.style.overflow = 'hidden'; }
}
function closeRegisterSuccess() {
    const modal = document.getElementById('registerSuccessModal');
    if (modal) { modal.classList.remove('active'); document.body.style.overflow = ''; }
}

// Newly registered customers are signed in and sent straight to their profile
// to save the required delivery address before they can check out.
function completeRegistration() {
    if (!pendingRegistration) {
        closeRegisterSuccess();
        switchAuthTab('login');
        showLoginModal();
        return;
    }

    token = pendingRegistration.token;
    currentUser = pendingRegistration.user;
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(currentUser));
    pendingRegistration = null;

    closeRegisterSuccess();
    updateUIForLoggedInUser();
    switchPage('profile');
    openProfileAddressEditor();
    showNotification('Please save your delivery address before checkout', 'error');
}

// ===== CANCELLATION =====
let cancelOrderId = null;
function openCancelModal(orderId) {
    cancelOrderId = orderId;
    document.getElementById('cancelReason').value = '';
    const modal = document.getElementById('cancelModal');
    if (modal) { modal.classList.add('active'); document.body.style.overflow = 'hidden'; }
}
function closeCancelModal() {
    cancelOrderId = null;
    const modal = document.getElementById('cancelModal');
    if (modal) { modal.classList.remove('active'); document.body.style.overflow = ''; }
}
async function submitCancellation() {
    const reason = document.getElementById('cancelReason').value.trim();
    if (!reason) { showNotification('Please provide a reason for cancellation', 'error'); return; }
    if (!cancelOrderId) return;
    const btn = document.getElementById('submitCancelBtn');
    btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Submitting...';
    try {
        const response = await fetch(`${API_URL}/api/cancellation`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ orderId: cancelOrderId, reason })
        });
        const data = await response.json();
        if (response.ok) {
            showNotification('Cancellation request submitted successfully');
            closeCancelModal();
            loadOrders();
        } else {
            showNotification(data.message || 'Failed to submit cancellation', 'error');
        }
    } catch (error) {
        showNotification('Failed to submit cancellation', 'error');
    }
    btn.disabled = false; btn.innerHTML = 'Submit Request <i class="fas fa-paper-plane ms-1"></i>';
}

// ===== NOTIFICATION =====
let notificationTimeout = null;
function showNotification(message, type = 'success') {
    const notification = document.getElementById('notification');
    const messageEl = document.getElementById('notificationMessage');
    if (!notification || !messageEl) return;
    if (notificationTimeout) clearTimeout(notificationTimeout);
    messageEl.textContent = message;
    notification.className = 'notification';
    if (type === 'error') notification.classList.add('error');
    notification.classList.add('show');
    notificationTimeout = setTimeout(() => { notification.classList.remove('show'); }, 3000);
}

function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Expose globals
window.loadProducts = loadProducts;
window.loadMoreProducts = loadMoreProducts;
window.filterProducts = filterProducts;
window.searchProducts = searchProducts;
window.filterByCategory = filterByCategory;
window.resetCatalogFilters = resetCatalogFilters;
window.openSizeModal = openSizeModal;
window.selectSize = selectSize;
window.updateModalQuantity = updateModalQuantity;
window.changeModalQuantity = changeModalQuantity;
window.closeSizeModal = closeSizeModal;
window.confirmAddToCart = confirmAddToCart;
window.showLoginModal = showLoginModal;
window.closeModal = closeModal;
window.switchTab = switchAuthTab;
window.switchAuthTab = switchAuthTab;
window.handleLogin = handleLogin;
window.handleRegister = handleRegister;
window.logout = logout;
window.updateCartQuantity = updateCartQuantity;
window.removeItemFromCart = removeItemFromCart;
window.switchPage = switchPage;
window.loadCategoryBanners = loadCategoryBanners;
window.loadOrders = loadOrders;
window.loadProfile = loadProfile;
window.toggleEditProfile = toggleEditProfile;
window.saveProfile = saveProfile;
window.confirmDeleteProfile = confirmDeleteProfile;
window.closeDeleteProfileModal = closeDeleteProfileModal;
window.deleteProfile = deleteProfile;
window.showNotification = showNotification;
window.showRegisterSuccess = showRegisterSuccess;
window.closeRegisterSuccess = closeRegisterSuccess;
window.completeRegistration = completeRegistration;
window.openCancelModal = openCancelModal;
window.closeCancelModal = closeCancelModal;
window.submitCancellation = submitCancellation;
window.toggleSelectAll = toggleSelectAll;
window.toggleCartItem = toggleCartItem;
window.proceedToCheckout = proceedToCheckout;
window.buyNow = buyNow;
window.goToCheckout = goToCheckout;
