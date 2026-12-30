const API_URL = window.location.origin;
let currentUser = null;
let token = null;
let cart = [];
let loyaltyBalance = 0;
let loyaltyUsed = 0;
let subtotal = 0;
let tax = 0;
let deliveryFee = 10.00;
let totalAmount = 0;
let appliedLoyaltyDiscount = 0;

const LOYALTY_VALUE = 0.10;   // 1 point = RM0.10
const MAX_CLAIM_PERCENT = 0.20; // up to 20% of the checkout total
const POINTS_PER_RM10 = 1;

// Same cap as the backend: 20% of the final checkout price, capped at subtotal
function maxClaimablePoints() {
    const rawTotal = subtotal + deliveryFee + tax;
    return Math.floor(Math.min(rawTotal * MAX_CLAIM_PERCENT, subtotal) / LOYALTY_VALUE);
}

const CARD_ERROR_MESSAGE = 'Invalid card details. Please check your entry.';

function setFieldError(errorId, inputId, message) {
    const errorEl = document.getElementById(errorId);
    const inputEl = document.getElementById(inputId);
    if (errorEl) {
        errorEl.textContent = message;
        errorEl.classList.add('show');
    }
    if (inputEl) inputEl.classList.add('invalid');
}

function clearFieldError(errorId, inputId) {
    const errorEl = document.getElementById(errorId);
    const inputEl = document.getElementById(inputId);
    if (errorEl) {
        errorEl.textContent = '';
        errorEl.classList.remove('show');
    }
    if (inputEl) inputEl.classList.remove('invalid');
}

// E1 - bank account number: numeric only, never more than 10 digits
function validateBankAccount(value, errorId, inputId) {
    const account = String(value || '').trim();
    clearFieldError(errorId, inputId);

    if (!account) {
        setFieldError(errorId, inputId, 'Please enter your bank account number.');
        return false;
    }
    if (!/^\d+$/.test(account)) {
        setFieldError(errorId, inputId, 'Bank account number must be numeric only.');
        return false;
    }
    if (account.length > 10) {
        setFieldError(errorId, inputId, 'Bank account number must not exceed 10 digits.');
        return false;
    }
    return true;
}

// Strip spaces so "4242 4242 4242 4242" is treated as a 16-digit card
function formatCardNumber() {
    const input = document.getElementById('cardNumber');
    if (!input) return;
    const digits = input.value.replace(/\D/g, '').slice(0, 16);
    input.value = digits.replace(/(.{4})/g, '$1 ').trim();
    input.classList.remove('invalid');
}

// E3 - client-side card checks before the order is submitted
function validateCardDetails() {
    const numberEl = document.getElementById('cardNumber');
    const expiryEl = document.getElementById('cardExpiry');
    const cvvEl = document.getElementById('cardCvv');

    const number = numberEl.value.replace(/\s/g, '');
    const expiry = expiryEl.value.trim();
    const cvv = cvvEl.value.trim();
    const isAmex = /^3[47]/.test(number);
    const expectedLength = isAmex ? 15 : 16;
    const expectedCvv = isAmex ? 4 : 3;

    let valid = true;
    [numberEl, expiryEl, cvvEl].forEach(el => el.classList.remove('invalid'));

    if (!/^\d+$/.test(number) || number.length !== expectedLength) {
        numberEl.classList.add('invalid');
        valid = false;
    }

    const match = expiry.match(/^(\d{2})\/(\d{2})$/);
    if (!match) {
        expiryEl.classList.add('invalid');
        valid = false;
    } else {
        const month = parseInt(match[1], 10);
        const year = 2000 + parseInt(match[2], 10);
        const now = new Date();
        if (month < 1 || month > 12 ||
            year < now.getFullYear() ||
            (year === now.getFullYear() && month < now.getMonth() + 1)) {
            expiryEl.classList.add('invalid');
            valid = false;
        }
    }

    if (!new RegExp(`^\\d{${expectedCvv}}$`).test(cvv)) {
        cvvEl.classList.add('invalid');
        valid = false;
    }

    if (!valid) showNotification(CARD_ERROR_MESSAGE, 'error');
    return valid;
}

async function authenticateBank(bank, accountNumber) {
    try {
        const response = await fetch(`${API_URL}/api/payment/authenticate-bank`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ bank, account_number: accountNumber })
        });
        const data = await response.json();
        return {
            ok: response.ok,
            code: data.code || '',
            message: data.message || ''
        };
    } catch (error) {
        return { ok: false, code: 'NETWORK_ERROR', message: 'Unable to reach the bank. Please try again.' };
    }
}

function openBankAuthModal(message) {
    const modal = document.getElementById('bankAuthModal');
    // Force a fresh entry: clear both the bank selection and the account number
    document.getElementById('bankAuthSelect').value = '';
    document.getElementById('bankAuthAccount').value = '';
    clearFieldError('bankAuthError', 'bankAuthAccount');
    document.getElementById('bankAuthMessage').textContent =
        message || 'The bank could not verify your details. Please re-select your bank and re-enter your account number.';
    modal.classList.add('active');
}

function closeBankAuthModal() {
    document.getElementById('bankAuthModal').classList.remove('active');
}

async function retryBankAuth() {
    const bank = document.getElementById('bankAuthSelect').value;
    const account = document.getElementById('bankAuthAccount').value.trim();
    const btn = document.getElementById('bankAuthRetryBtn');

    if (!bank) {
        showNotification('Please re-select your bank', 'error');
        return;
    }
    if (!validateBankAccount(account, 'bankAuthError', 'bankAuthAccount')) return;

    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Verifying...';

    const auth = await authenticateBank(bank, account);
    btn.disabled = false;
    btn.innerHTML = '<i class="fas fa-redo me-1"></i> Re-enter &amp; Try Again';

    if (!auth.ok) {
        if (auth.code === 'ACCOUNT_TOO_LONG' || auth.code === 'INVALID_ACCOUNT_NUMBER') {
            setFieldError('bankAuthError', 'bankAuthAccount', auth.message);
        } else {
            document.getElementById('bankAuthMessage').textContent =
                'Invalid Bank Credentials. Please re-select your bank and re-enter your account number.';
        }
        return;
    }

    closeBankAuthModal();
    const name = document.getElementById('checkoutName').value.trim();
    const phone = document.getElementById('checkoutPhone').value.trim();
    const address = document.getElementById('checkoutAddress').value.trim();
    await submitOrder('fpx', name, phone, address);
}

document.addEventListener('DOMContentLoaded', async () => {
    const storedToken = localStorage.getItem('token');
    const storedUser = localStorage.getItem('user');

    if (!storedToken || !storedUser) {
        window.location.href = '/';
        return;
    }

    token = storedToken;
    currentUser = JSON.parse(storedUser);

    await loadCheckoutProfile();
});

async function loadCheckoutProfile() {
    try {
        const response = await fetch(`${API_URL}/api/profile`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (response.ok) {
            const user = await response.json();
            currentUser = { ...currentUser, ...user };
            localStorage.setItem('user', JSON.stringify(currentUser));
        }
    } catch (e) {}

    document.getElementById('checkoutName').value = currentUser.full_name || '';
    document.getElementById('checkoutPhone').value = currentUser.phone_number || '';
    document.getElementById('checkoutAddress').value = currentUser.address || '';

    if (!String(currentUser.address || '').trim()) {
        sessionStorage.setItem('profileNotice', 'Please add your delivery address in your profile before checkout.');
        window.location.href = '/#page=profile';
        return;
    }

    loadCartAndLoyalty();
}

function selectPayment(method) {
    document.querySelectorAll('.payment-option').forEach(o => o.classList.remove('selected'));
    document.querySelector(`.payment-option input[value="${method}"]`).closest('.payment-option').classList.add('selected');
    document.querySelector(`.payment-option input[value="${method}"]`).checked = true;

    document.getElementById('cardPayment').style.display = method === 'card' ? 'block' : 'none';
    document.getElementById('fpxPayment').style.display = method === 'fpx' ? 'block' : 'none';
}

async function loadCartAndLoyalty() {
    try {
        const selectedIndices = JSON.parse(sessionStorage.getItem('checkoutItems') || '[]');

        const response = await fetch(`${API_URL}/api/cart`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await response.json();

        if (response.ok && data.items && data.items.length > 0) {
            let items = data.items.map((item, index) => ({
                id: item.product_id,
                cart_item_id: item.id,
                name: item.product ? item.product.name : 'Product',
                price: parseFloat(item.product ? item.product.price : 0),
                quantity: item.quantity,
                size: item.size || null,
                index: index
            }));

            // If specific items were selected for checkout
            if (selectedIndices.length > 0) {
                cart = items.filter((_, i) => selectedIndices.includes(i));
            } else {
                cart = items;
            }
        } else {
            showNotification('Your cart is empty', 'error');
            setTimeout(() => { window.location.href = '/'; }, 1500);
            return;
        }

        // Load loyalty points
        try {
            const lpResp = await fetch(`${API_URL}/api/loyalty`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const lpData = await lpResp.json();
            if (lpResp.ok) {
                loyaltyBalance = lpData.balance || 0;
                const loyaltySection = document.getElementById('loyaltySection');
                loyaltySection.style.display = 'block';
                document.getElementById('checkoutLoyaltyBalance').textContent = loyaltyBalance;
                document.getElementById('loyaltyBalanceValue').textContent = (loyaltyBalance * LOYALTY_VALUE).toFixed(2);
            }
        } catch (e) {}

        renderOrderSummary();
    } catch (error) {
        showNotification('Failed to load cart', 'error');
    }
}

function renderOrderSummary() {
    const container = document.getElementById('checkoutItems');
    subtotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
    deliveryFee = cart.length > 0 ? 10.00 : 0.00;
    tax = subtotal * 0.06;
    const rawTotal = subtotal + deliveryFee + tax;
    const maxLoyaltyPoints = maxClaimablePoints();

    let html = '';
    cart.forEach(item => {
        html += `<div class="checkout-item">
            <span class="item-label">${escapeHtml(item.name)} × ${item.quantity}${item.size ? ' (' + item.size + ')' : ''}</span>
            <span class="item-value">RM ${(item.price * item.quantity).toFixed(2)}</span>
        </div>`;
    });

    container.innerHTML = html;
    document.getElementById('checkoutSubtotal').textContent = `RM ${subtotal.toFixed(2)}`;
    document.getElementById('checkoutDelivery').textContent = `RM ${deliveryFee.toFixed(2)}`;
    document.getElementById('checkoutTax').textContent = `RM ${tax.toFixed(2)}`;

    const maxUsable = Math.min(loyaltyBalance, maxLoyaltyPoints);
    document.getElementById('loyaltyMaxPointsDisplay').textContent = maxUsable;
    document.getElementById('loyaltyMaxValue').textContent = (maxUsable * LOYALTY_VALUE).toFixed(2);
    document.getElementById('loyaltyPointsInput').max = maxUsable;
    document.getElementById('loyaltyPointsInput').placeholder = loyaltyBalance > 0 ? `Max ${maxUsable}` : 'No points';

    // Reward note: earn points only when no discount is claimed
    const earnEl = document.getElementById('loyaltyEarnInfo');
    if (earnEl) {
        const pointsEarned = Math.floor(rawTotal / 10) * POINTS_PER_RM10;
        earnEl.textContent = loyaltyUsed > 0
            ? 'No points earned on this order when you claim a discount.'
            : `You'll earn ${pointsEarned} point${pointsEarned === 1 ? '' : 's'} after approval (1 point per RM10).`;
    }

    const finalTotal = rawTotal - appliedLoyaltyDiscount;
    totalAmount = finalTotal;
    const totalEl = document.getElementById('checkoutTotal');

    if (appliedLoyaltyDiscount > 0) {
        document.getElementById('loyaltyDiscountRow').style.display = 'flex';
        document.getElementById('checkoutLoyaltyDiscount').textContent = `-RM ${appliedLoyaltyDiscount.toFixed(2)}`;
        totalEl.innerHTML = `<span style="text-decoration:line-through;color:var(--gray-400);font-weight:400;margin-right:8px;">RM ${rawTotal.toFixed(2)}</span> RM ${finalTotal.toFixed(2)}`;
    } else {
        totalEl.textContent = `RM ${finalTotal.toFixed(2)}`;
    }
}

function previewLoyaltyDiscount() {
    const input = document.getElementById('loyaltyPointsInput');
    const points = parseInt(input.value, 10) || 0;
    const previewEl = document.getElementById('loyaltyPreviewDiscount');
    const previewAmt = document.getElementById('loyaltyPreviewAmount');
    if (points > 0) {
        const validPoints = Math.min(points, loyaltyBalance, maxClaimablePoints());
        if (validPoints > 0) {
            previewAmt.textContent = (validPoints * LOYALTY_VALUE).toFixed(2);
            previewEl.style.display = 'block';
            return;
        }
    }
    previewEl.style.display = 'none';
}

function applyLoyaltyPoints() {
    const input = document.getElementById('loyaltyPointsInput');
    const points = parseInt(input.value, 10) || 0;

    if (points <= 0) {
        showNotification('Enter a valid number of points', 'error');
        return;
    }

    const pointsToUse = Math.min(points, loyaltyBalance, maxClaimablePoints());

    if (pointsToUse <= 0) {
        showNotification('Cannot apply loyalty points for this amount', 'error');
        return;
    }

    loyaltyUsed = pointsToUse;
    appliedLoyaltyDiscount = pointsToUse * LOYALTY_VALUE;

    document.getElementById('loyaltyAppliedInfo').style.display = 'block';
    document.getElementById('loyaltyAppliedText').textContent = `${pointsToUse} pts applied (-RM ${appliedLoyaltyDiscount.toFixed(2)})`;
    document.getElementById('loyaltyPointsInput').disabled = true;
    document.querySelector('.checkout-loyalty .apply-btn').style.display = 'none';

    renderOrderSummary();
    showNotification(`Loyalty discount of RM ${appliedLoyaltyDiscount.toFixed(2)} applied!`);
}

function removeLoyaltyPoints() {
    loyaltyUsed = 0;
    appliedLoyaltyDiscount = 0;

    document.getElementById('loyaltyAppliedInfo').style.display = 'none';
    document.getElementById('loyaltyPointsInput').disabled = false;
    document.getElementById('loyaltyPointsInput').value = '0';
    document.querySelector('.checkout-loyalty .apply-btn').style.display = 'inline-block';

    renderOrderSummary();
}

async function placeOrder() {
    const name = document.getElementById('checkoutName').value.trim();
    const phone = document.getElementById('checkoutPhone').value.trim();
    const address = document.getElementById('checkoutAddress').value.trim();
    const paymentMethodRadio = document.querySelector('input[name="paymentMethod"]:checked');
    const paymentMethod = paymentMethodRadio ? paymentMethodRadio.value : 'card';

    if (!name || !phone || !address) {
        showNotification('Please fill in all shipping details', 'error');
        return;
    }

    if (paymentMethod === 'card') {
        if (!validateCardDetails()) return;
    }

    if (paymentMethod === 'fpx') {
        const bank = document.getElementById('fpxSelect').value;
        const account = document.getElementById('fpxAccountNumber').value.trim();

        if (!bank) {
            showNotification('Please select a bank for FPX', 'error');
            return;
        }
        // Always validate the length locally before any submission/re-submission
        if (!validateBankAccount(account, 'fpxAccountError', 'fpxAccountNumber')) return;

        const auth = await authenticateBank(bank, account);
        if (!auth.ok) {
            if (auth.code === 'BANK_AUTH_FAILED') {
                openBankAuthModal(auth.message);
            } else if (auth.code === 'ACCOUNT_TOO_LONG' || auth.code === 'INVALID_ACCOUNT_NUMBER') {
                setFieldError('fpxAccountError', 'fpxAccountNumber', auth.message);
            } else {
                showNotification(auth.message || 'Bank authentication failed', 'error');
            }
            return;
        }
    }

    await submitOrder(paymentMethod, name, phone, address);
}

async function submitOrder(paymentMethod, name, phone, address) {
    const btn = document.getElementById('placeOrderBtn');
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Processing...';

    const cartItemIds = cart.map(item => item.cart_item_id);

    try {
        const response = await fetch(`${API_URL}/api/orders`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                shipping_address: address,
                phone_number: phone,
                payment_method: paymentMethod,
                use_loyalty_points: loyaltyUsed,
                cart_item_ids: cartItemIds,
                notes: `Payment: ${paymentMethod === 'fpx' ? 'Online Banking (FPX)' : 'Card'}`
            })
        });

        const data = await response.json();

        if (response.ok) {
            sessionStorage.removeItem('checkoutItems');
            showNotification('Order placed successfully!');
            btn.innerHTML = '<i class="fas fa-check-circle"></i> Order Confirmed!';
            setTimeout(() => { window.location.href = '/'; }, 2000);
        } else {
            showNotification(data.message || 'Failed to place order', 'error');
            btn.disabled = false;
            btn.innerHTML = '<i class="fas fa-lock"></i> Place Order Now';
        }
    } catch (error) {
        showNotification('Failed to place order', 'error');
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-lock"></i> Place Order Now';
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
    window.notificationTimeout = setTimeout(() => { notification.classList.remove('show') }, 3000);
}

function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

window.selectPayment = selectPayment;
window.placeOrder = placeOrder;
window.applyLoyaltyPoints = applyLoyaltyPoints;
window.removeLoyaltyPoints = removeLoyaltyPoints;
window.formatCardNumber = formatCardNumber;
window.clearFieldError = clearFieldError;
window.closeBankAuthModal = closeBankAuthModal;
window.retryBankAuth = retryBankAuth;