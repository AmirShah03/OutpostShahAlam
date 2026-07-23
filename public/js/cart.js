const API_URL = window.location.origin;
let currentUser = null;
let token = null;
let cart = [];
let selectedCartItems = new Set();

document.addEventListener('DOMContentLoaded', () => {
    const storedToken = localStorage.getItem('token');
    const storedUser = localStorage.getItem('user');
    if (storedToken && storedUser) {
        token = storedToken;
        currentUser = JSON.parse(storedUser);
        updateUIForLoggedInUser();
    }
    loadCart();
    setupEventListeners();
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
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeModal();
    });
}

async function loadCart() {
    selectedCartItems = new Set();
    if (!token) {
        const savedCart = localStorage.getItem('cart');
        try { cart = savedCart ? JSON.parse(savedCart) : []; } catch (e) { cart = []; }
        updateCartUI();
        renderCart();
        return;
    }
    try {
        const response = await fetch(`${API_URL}/api/cart`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await response.json();
        if (response.ok && data.items) {
            cart = data.items.map(item => ({
                id: item.product_id,
                cart_item_id: item.id,
                name: item.product ? item.product.name : 'Product',
                image_url: item.product ? item.product.image_url : null,
                price: item.product ? parseFloat(item.product.price) : 0,
                quantity: item.quantity
            }));
            localStorage.setItem('cart', JSON.stringify(cart));
            updateCartUI();
            renderCart();
        } else {
            const savedCart = localStorage.getItem('cart');
            try { cart = savedCart ? JSON.parse(savedCart) : []; } catch (e) { cart = []; }
            renderCart();
        }
    } catch (error) {
        console.error('Error loading cart:', error);
        const savedCart = localStorage.getItem('cart');
        try { cart = savedCart ? JSON.parse(savedCart) : []; } catch (e) { cart = []; }
        renderCart();
    }
}

function updateCartUI() {
    const count = cart.reduce((sum, item) => sum + item.quantity, 0);
    const badge = document.getElementById('navCartCount');
    if (badge) {
        badge.textContent = count;
        badge.style.display = count > 0 ? 'inline' : 'none';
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
        container.innerHTML = `
            <div class="empty-cart-page" style="text-align:center;padding:48px 20px;">
                <i class="fas fa-shopping-bag" style="font-size:64px;color:#b2bec3;margin-bottom:16px;"></i>
                <h3 style="margin-bottom:8px;color:#2d3436;">Your cart is empty</h3>
                <p style="color:#636e72;margin-bottom:24px;">Discover our collection and add items to your cart.</p>
                <a href="/" class="btn-primary">Start Shopping</a>
            </div>
        `;
        return;
    }

    let html = `
        <div style="display:grid;grid-template-columns: 2fr 1fr;gap:32px;align-items:start;">
            <div class="cart-items-wrapper">
    `;

    html += `<div class="cart-select-all">
        <input type="checkbox" ${allSelected ? 'checked' : ''} onchange="toggleSelectAll(this.checked)">
        <span>Select All (${cart.length} items)</span>
        <span class="cart-selected-count">${selectedCartItems.size} selected</span>
    </div>`;

    cart.forEach((item, index) => {
        const itemSubtotal = item.price * item.quantity;
        const checked = selectedCartItems.has(index) ? 'checked' : '';
        html += `
            <div class="cart-item-card" style="display:flex;align-items:center;background:white;padding:16px 20px;border-radius:12px;box-shadow:0 2px 8px rgba(0,0,0,0.06);margin-bottom:12px;">
                <input type="checkbox" class="cart-select-checkbox" ${checked} onchange="toggleCartItem(${index}, this.checked)">
                <div class="item-image" style="width:72px;height:72px;border-radius:8px;overflow:hidden;background:#f1f2f6;display:flex;align-items:center;justify-content:center;margin-right:16px;flex-shrink:0;">
                    ${item.image_url ? `<img src="${item.image_url}" alt="${escapeHtml(item.name)}" style="width:100%;height:100%;object-fit:cover;">` : `<i class="fas fa-tshirt" style="font-size:32px;color:#b2bec3;"></i>`}
                </div>
                <div class="item-details" style="flex:1;">
                    <h4 style="margin:0 0 2px 0;font-size:15px;color:#2d3436;">${escapeHtml(item.name)}</h4>
                    <p style="margin:0;color:#0984e3;font-weight:600;font-size:14px;">RM ${item.price.toFixed(2)}</p>
                </div>
                <div class="item-quantity" style="display:flex;align-items:center;gap:8px;margin:0 16px;">
                    <button onclick="updateCartQuantity(${index}, -1)" style="width:30px;height:30px;border:1px solid #dfe6e9;background:white;border-radius:50%;cursor:pointer;font-weight:700;font-size:15px;display:flex;align-items:center;justify-content:center;color:#636e72;">-</button>
                    <span style="font-weight:700;font-size:15px;min-width:20px;text-align:center;">${item.quantity}</span>
                    <button onclick="updateCartQuantity(${index}, 1)" style="width:30px;height:30px;border:1px solid #dfe6e9;background:white;border-radius:50%;cursor:pointer;font-weight:700;font-size:15px;display:flex;align-items:center;justify-content:center;color:#636e72;">+</button>
                </div>
                <div class="item-subtotal" style="font-weight:600;font-size:15px;color:#2d3436;min-width:80px;text-align:right;margin-right:16px;">
                    RM ${itemSubtotal.toFixed(2)}
                </div>
                <button onclick="removeItemFromCart(${index})" title="Remove item" style="background:none;border:none;color:#e17055;cursor:pointer;font-size:16px;padding:6px;border-radius:50%;">
                    <i class="fas fa-trash-alt"></i>
                </button>
            </div>
        `;
    });

    html += `
            </div>
            <div class="cart-summary-box" style="background:white;padding:24px;border-radius:12px;box-shadow:0 2px 8px rgba(0,0,0,0.06);position:sticky;top:20px;border:1px solid #f1f2f6;">
                <h3 style="margin:0 0 16px 0;font-size:16px;color:#2d3436;padding-bottom:12px;border-bottom:1px solid #f1f2f6;">Summary</h3>
                
                <div style="display:flex;justify-content:space-between;margin-bottom:12px;color:#636e72;">
                    <span>Subtotal (${selectedCartItems.size} items)</span>
                    <span style="font-weight:600;color:#2d3436;">RM ${selectedSubtotal.toFixed(2)}</span>
                </div>
                <div style="display:flex;justify-content:space-between;margin-bottom:16px;color:#636e72;">
                    <span>Delivery Charge</span>
                    <span style="font-weight:600;color:#2d3436;">RM ${deliveryFee.toFixed(2)}</span>
                </div>
                
                <div style="display:flex;justify-content:space-between;padding-top:16px;border-top:2px dashed #dfe6e9;margin-bottom:24px;font-size:18px;font-weight:800;color:#d32f2f;">
                    <span>Total</span>
                    <span>RM ${total.toFixed(2)}</span>
                </div>

                <button class="btn-primary full-width btn-large" onclick="proceedToCheckout()" style="border:none;cursor:pointer;" ${!hasSelected ? 'disabled' : ''}>
                    Proceed to Checkout <i class="fas fa-arrow-right"></i>
                </button>

                <div style="text-align:center;margin-top:16px;">
                    <a href="/" style="color:#636e72;text-decoration:none;font-size:14px;font-weight:500;">
                        <i class="fas fa-arrow-left" style="margin-right:4px;"></i> Continue Shopping
                    </a>
                </div>
            </div>
        </div>
    `;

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

function proceedToCheckout() {
    if (selectedCartItems.size === 0) {
        showNotification('Please select items to checkout', 'error');
        return;
    }
    const selected = Array.from(selectedCartItems);
    sessionStorage.setItem('checkoutItems', JSON.stringify(selected));
    window.location.href = '/checkout.html';
}

async function updateCartQuantity(index, change) {
    if (!cart[index]) return;
    
    const newQty = cart[index].quantity + change;
    const item = cart[index];

    if (newQty <= 0) {
        await removeItemFromCart(index);
        return;
    }

    cart[index].quantity = newQty;
    localStorage.setItem('cart', JSON.stringify(cart));
    updateCartUI();
    renderCart();

    if (token && item.cart_item_id) {
        try {
            await fetch(`${API_URL}/api/cart/items/${item.cart_item_id}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ quantity: newQty })
            });
        } catch (e) { console.error('Error updating cart item API:', e); }
    }
}

async function removeItemFromCart(index) {
    if (!cart[index]) return;
    const item = cart[index];
    cart.splice(index, 1);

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
            await fetch(`${API_URL}/api/cart/items/${item.cart_item_id}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` }
            });
        } catch (e) { console.error('Error deleting cart item API:', e); }
    }
}

// AUTH MODAL LOGIC
function showLoginModal() {
    const modal = document.getElementById('loginModal');
    if (modal) {
        modal.classList.add('active');
        document.body.style.overflow = 'hidden';
    }
}

function closeModal() {
    const modal = document.getElementById('loginModal');
    if (modal) {
        modal.classList.remove('active');
        document.body.style.overflow = '';
    }
}

function switchTab(tab) {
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
    if (!email || !password) {
        showNotification('Please fill in all fields', 'error');
        return;
    }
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
            showNotification('Welcome back, ' + currentUser.full_name + '! 🎉');
            closeModal();
            await loadCart();
            updateUIForLoggedInUser();
            if (currentUser.role === 'staff' || currentUser.role === 'manager') {
                setTimeout(() => { window.location.href = '/staff/dashboard.html'; }, 1500);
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
    const address = document.getElementById('registerAddress').value.trim();
    const password = document.getElementById('registerPassword').value;
    if (!full_name || !email || !password) {
        showNotification('Please fill in all required fields', 'error');
        return;
    }
    if (password.length < 6) {
        showNotification('Password must be at least 6 characters', 'error');
        return;
    }
    try {
        const response = await fetch(`${API_URL}/api/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ full_name, email, phone_number, address, password })
        });
        const data = await response.json();
        if (response.ok) {
            showNotification('Registration successful! Please login. 🎉');
            switchTab('login');
            document.getElementById('loginEmail').value = email;
            document.getElementById('registerForm').reset();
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
    token = null;
    currentUser = null;
    cart = [];
    selectedCartItems = new Set();
    updateUIForLoggedInUser();
    showNotification('Logged out successfully');
    window.location.href = '/';
}

function updateUIForLoggedInUser() {
    const loginBtn = document.getElementById('loginBtn');
    const logoutBtn = document.getElementById('logoutBtn');
    const userNameDisplay = document.getElementById('userNameDisplay');
    const staffNavLink = document.getElementById('staffNavLink');
    if (currentUser) {
        if (loginBtn) loginBtn.style.display = 'none';
        if (logoutBtn) logoutBtn.style.display = 'block';
        if (userNameDisplay) userNameDisplay.textContent = currentUser.full_name;
        if (staffNavLink && ['staff', 'manager'].includes(currentUser.role)) {
            staffNavLink.style.display = 'inline-flex';
        }
    } else {
        if (loginBtn) loginBtn.style.display = 'flex';
        if (logoutBtn) logoutBtn.style.display = 'none';
        if (userNameDisplay) userNameDisplay.textContent = 'Sign In';
        if (staffNavLink) staffNavLink.style.display = 'none';
    }
}

function showNotification(message, type = 'success') {
    const notification = document.getElementById('notification');
    const messageEl = document.getElementById('notificationMessage');
    if (!notification || !messageEl) return;
    if (window.notificationTimeout) clearTimeout(window.notificationTimeout);
    messageEl.textContent = message;
    notification.className = 'notification';
    if (type === 'error') notification.classList.add('error');
    notification.classList.add('show');
    window.notificationTimeout = setTimeout(() => { notification.classList.remove('show'); }, 3000);
}

function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

window.updateCartQuantity = updateCartQuantity;
window.removeItemFromCart = removeItemFromCart;
window.showLoginModal = showLoginModal;
window.closeModal = closeModal;
window.switchTab = switchTab;
window.handleLogin = handleLogin;
window.handleRegister = handleRegister;
window.logout = logout;
window.showNotification = showNotification;
window.toggleSelectAll = toggleSelectAll;
window.toggleCartItem = toggleCartItem;
window.proceedToCheckout = proceedToCheckout;
