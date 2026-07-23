const API_URL = window.location.origin;
let token = null;
let currentUser = null;

document.addEventListener('DOMContentLoaded', () => {
    token = localStorage.getItem('token');
    currentUser = JSON.parse(localStorage.getItem('user') || 'null');
    if (!token || !currentUser || !['staff', 'manager'].includes(currentUser.role)) {
        window.location.href = '/';
        return;
    }
    loadReports();
});

function logout() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.location.href = '/';
}

async function generateReport() {
    const month = parseInt(document.getElementById('reportMonth').value);
    const year = parseInt(document.getElementById('reportYear').value);
    
    try {
        const response = await fetch(`${API_URL}/api/reports/generate`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ month, year })
        });
        const data = await response.json();
        if (response.ok) {
            showNotification('Report generated!');
            displayReport(data.data);
            loadReports();
        } else {
            showNotification(data.message || 'Failed to generate', 'error');
        }
    } catch (error) {
        showNotification('Failed to generate report', 'error');
    }
}

function displayReport(data) {
    const container = document.getElementById('reportResult');
    container.innerHTML = `
        <div class="report-summary">
            <div class="item">
                <div class="value">${data.summary.total_orders}</div>
                <div class="label">Total Orders</div>
            </div>
            <div class="item">
                <div class="value">RM ${data.summary.total_revenue.toFixed(2)}</div>
                <div class="label">Revenue</div>
            </div>
            <div class="item">
                <div class="value">${data.summary.total_items_sold}</div>
                <div class="label">Items Sold</div>
            </div>
            <div class="item">
                <div class="value">RM ${data.summary.average_order_value.toFixed(2)}</div>
                <div class="label">Average Order</div>
            </div>
        </div>
        <h4 style="margin:16px 0 8px;">Top Products</h4>
        ${Object.entries(data.product_sales || {}).slice(0, 5).map(([name, info]) => `
            <div style="display:flex;justify-content:space-between;padding:6px 12px;background:#f8f9fa;border-radius:6px;margin-bottom:4px;">
                <span>${name}</span>
                <span>${info.quantity} sold • RM ${info.revenue.toFixed(2)}</span>
            </div>
        `).join('') || '<p style="color:#888;">No product data</p>'}
    `;
}

async function loadReports() {
    try {
        const response = await fetch(`${API_URL}/api/reports`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await response.json();
        const reports = data.reports || [];
        const container = document.getElementById('reportsList');
        
        if (reports.length === 0) {
            container.innerHTML = '<p class="empty-message">No saved reports</p>';
            return;
        }
        
        container.innerHTML = reports.map(r => `
            <div class="report-item">
                <span>${r.title}</span>
                <span style="color:#888;font-size:13px;">${new Date(r.created_at).toLocaleDateString()}</span>
            </div>
        `).join('');
        
    } catch (error) {
        console.error('Error loading reports:', error);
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