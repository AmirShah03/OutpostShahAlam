const API_URL = window.location.origin;
let currentUser = null;
let token = null;
let cart = [];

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
    document.getElementById('loginForm').addEventListener('submit', handleLogin);
    document.getElementById('registerForm').addEventListener('submit', handleRegister);
    document.getElementById('loginModal').addEventListener('click', (e) => {
        if (e.target === e.currentTarget) closeModal();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeModal();
    });
}

async function loadCart() {
    if (!token) {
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
                name: item.product.name,
                price: parseFloat(item.product.price),
                quantity: item.quantity
            }));
            localStorage.setItem('cart', JSON.stringify(cart));
            updateCartUI();
            renderCart();
        }
    } catch (error) {
        console.error('Error loading cart:', error);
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
    const total = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
    
    if (cart.length === 0) {
        container.innerHTML = `
            <div class="empty-cart-page">
                <i class="fas fa-shopping-bag"></i>
                <p>Your cart is empty</p>
                <a href="/" class="btn-primary">Start Shopping</a>
            </div>
        `;
        return;
    }
    
    let html = '';
    cart.forEach((item, index) => {
        html += `
            <div class="cart-item-row">
                <div class="item-image"><i class="fas fa-tshirt"></i></div>
                <div class="item-details">
                    <h4>${escapeHtml(item.name)}</h4>
                    <p>RM ${item.price.toFixed(2)}</p>
                </div>
                <div class="item-quantity">
                    <button onclick="updateCartQuantity(${index}, -1)">-</button>
                    <span>${item.quantity}</span>
                    <button onclick="updateCartQuantity(${index}, 1)">+</button>
                </div>
                <div class="item-price">RM ${(item.price * item.quantity).toFixed(2)}</div>
            </div>
        `;
    });
    
    html += `
        <div class="cart-total-row">
            <span class="total-label">Total</span>
            <span class="total-amount">RM ${total.toFixed(2)}</span>
        </div>
        <div style="text-align:center;margin-top:16px;">
            <a href="/checkout.html" class="btn-primary" style="background:#0984e3;color:white;border:none;padding:14px 48px;border-radius:8px;cursor:pointer;font-weight:600;font-size:16px;text-decoration:none;display:inline-block;">
                Proceed to Checkout <i class="fas fa-arrow-right"></i>
            </a>
        </div>
    `;
    
    container.innerHTML = html;
}

function updateCartQuantity(index, change) {
    if (cart[index].quantity + change <= 0) {
        cart.splice(index, 1);
    } else {
        cart[index].quantity += change;
    }
    localStorage.setItem('cart', JSON.stringify(cart));
    updateCartUI();
    renderCart();
    if (token) {
        syncCartWithServer();
    }
}

async function syncCartWithServer() {
    await loadCart();
}

// AUTH FUNCTIONS (same as main.js)
function showLoginModal() {
    document.getElementById('loginModal').classList.add('active');
    document.body.style.overflow = 'hidden';
}

function closeModal() {
    document.getElementById('loginModal').classList.remove('active');
    document.body.style.overflow = '';
}

function switchTab(tab) {
    const loginForm = document.getElementById('loginForm');
    const registerForm = document.getElementById('registerForm');
    const tabs = document.querySelectorAll('.tab-btn');
    tabs.forEach(t => t.classList.remove('active'));
    if (tab === 'login') {
        loginForm.style.display = 'block';
        registerForm.style.display = 'none';
        tabs[0].classList.add('active');
    } else {
        loginForm.style.display = 'none';
        registerForm.style.display = 'block';
        tabs[1].classList.add('active');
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
            document.getElementById('loginEmail').value = '';
            document.getElementById('loginPassword').value = '';
            if (currentUser.role === 'staff' || currentUser.role === 'manager') {
                setTimeout(() => { window.location.href = '/staff/dashboard.html'; }, 1500);
            } else {
                window.location.reload();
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
    updateUIForLoggedInUser();
    showNotification('Logged out successfully');
    window.location.href = '/';
}

function updateUIForLoggedInUser() {
    const loginBtn = document.getElementById('loginBtn');
    const logoutBtn = document.getElementById('logoutBtn');
    const userNameDisplay = document.getElementById('userNameDisplay');
    if (currentUser) {
        loginBtn.style.display = 'none';
        logoutBtn.style.display = 'block';
        userNameDisplay.textContent = currentUser.full_name;
    } else {
        loginBtn.style.display = 'flex';
        logoutBtn.style.display = 'none';
        userNameDisplay.textContent = 'Sign In';
    }
}

function showNotification(message, type = 'success') {
    const notification = document.getElementById('notification');
    const messageEl = document.getElementById('notificationMessage');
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
window.showLoginModal = showLoginModal;
window.closeModal = closeModal;
window.switchTab = switchTab;
window.handleLogin = handleLogin;
window.handleRegister = handleRegister;
window.logout = logout;
window.showNotification = showNotification;