// ============================================
// DASHBOARD.JS - Complete Fixed Version
// ============================================

const API_URL = window.location.origin;
let token = null;
let currentUser = null;
let revenueChart = null;
let orderStatusChart = null;

document.addEventListener('DOMContentLoaded', function() {
    token = localStorage.getItem('token');
    currentUser = JSON.parse(localStorage.getItem('user') || 'null');
    
    if (!token || !currentUser || !['staff', 'manager'].includes(currentUser.role)) {
        window.location.href = '/';
        return;
    }
    
    document.getElementById('staffName').textContent = currentUser.full_name || 'Staff';
    loadDashboardStats();
    loadRecentOrders();
    initCharts();
});

function logout() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.location.href = '/';
}

// ============================================
// LOAD DASHBOARD STATS
// ============================================
async function loadDashboardStats() {
    try {
        console.log('📊 Loading dashboard stats...');
        
        const ordersRes = await fetch(`${API_URL}/api/orders`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        
        let orders = [];
        let totalRevenue = 0;
        let pendingOrders = 0;
        let outForDelivery = 0;
        
        if (ordersRes.ok) {
            const ordersData = await ordersRes.json();
            orders = ordersData.orders || [];
            orders.forEach(order => {
                totalRevenue += parseFloat(order.total_amount || 0);
                if (order.status === 'pending' || order.status === 'pending_verification') pendingOrders++;
                if (order.status === 'out_for_delivery') outForDelivery++;
            });
        }
        
        document.getElementById('totalOrders').textContent = orders.length || 0;
        document.getElementById('totalRevenue').textContent = totalRevenue > 0 ? `RM ${totalRevenue.toFixed(2)}` : 'RM 0.00';
        document.getElementById('pendingOrders').textContent = pendingOrders;
        document.getElementById('outForDelivery').textContent = outForDelivery;
        
        // Get Products with stock from sizes
        try {
            const productsRes = await fetch(`${API_URL}/api/products`);
            if (productsRes.ok) {
                const productsData = await productsRes.json();
                const products = productsData.items || [];
                document.getElementById('totalProducts').textContent = products.length;
                
                let lowStock = 0;
                products.forEach(p => {
                    let totalStock = 0;
                    if (p.sizes && p.sizes.length > 0) {
                        p.sizes.forEach(s => {
                            totalStock += parseInt(s.stock_quantity) || 0;
                        });
                    }
                    if (totalStock < 10 && totalStock > 0) lowStock++;
                });
                document.getElementById('lowStock').textContent = lowStock;
            }
        } catch (e) {
            document.getElementById('totalProducts').textContent = '0';
            document.getElementById('lowStock').textContent = '0';
        }
        
        const customers = new Set(orders.map(o => o.user_id));
        document.getElementById('totalCustomers').textContent = customers.size || 0;
        
        try {
            const cancelRes = await fetch(`${API_URL}/api/cancellation/requests?status=pending`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (cancelRes.ok) {
                const cancelData = await cancelRes.json();
                document.getElementById('pendingCancellations').textContent = (cancelData.requests || []).length;
            }
        } catch (e) {
            document.getElementById('pendingCancellations').textContent = '0';
        }
        
        updateCharts(orders);
        
    } catch (error) {
        console.error('Error loading stats:', error);
        document.getElementById('totalOrders').textContent = '0';
        document.getElementById('totalRevenue').textContent = 'RM 0.00';
        document.getElementById('totalCustomers').textContent = '0';
        document.getElementById('totalProducts').textContent = '0';
        document.getElementById('pendingOrders').textContent = '0';
        document.getElementById('pendingCancellations').textContent = '0';
        document.getElementById('outForDelivery').textContent = '0';
        document.getElementById('lowStock').textContent = '0';
    }
}

// ============================================
// LOAD RECENT ORDERS
// ============================================
async function loadRecentOrders() {
    try {
        const response = await fetch(`${API_URL}/api/orders?limit=5`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const container = document.getElementById('recentOrders');
        
        if (!response.ok) {
            container.innerHTML = '<p class="empty-message">No recent orders</p>';
            return;
        }
        
        const data = await response.json();
        const orders = data.orders || [];
        if (orders.length === 0) {
            container.innerHTML = '<p class="empty-message">No recent orders</p>';
            return;
        }
        
        container.innerHTML = orders.map(order => `
            <div class="recent-item">
                <div>
                    <strong>#${order.order_number || 'N/A'}</strong>
                    <span style="color:#888;font-size:13px;margin-left:12px;">
                        ${order.created_at ? new Date(order.created_at).toLocaleDateString() : 'N/A'}
                    </span>
                </div>
                <div>
                    <span class="order-status ${order.status || 'pending'}">${(order.status || 'pending').toUpperCase()}</span>
                    <span style="margin-left:12px;font-weight:600;">
                        RM ${parseFloat(order.total_amount || 0).toFixed(2)}
                    </span>
                </div>
            </div>
        `).join('');
    } catch (error) {
        document.getElementById('recentOrders').innerHTML = '<p class="empty-message" style="color:#e17055;">Failed to load recent orders</p>';
    }
}

// ============================================
// CHARTS
// ============================================
function initCharts() {
    const ctx1 = document.getElementById('revenueChart').getContext('2d');
    revenueChart = new Chart(ctx1, {
        type: 'line',
        data: {
            labels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
            datasets: [{
                label: 'Revenue',
                data: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
                borderColor: '#0984e3',
                backgroundColor: 'rgba(9,132,227,0.1)',
                fill: true,
                tension: 0.4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: { y: { beginAtZero: true, ticks: { callback: function(value) { return 'RM ' + value; } } } }
        }
    });
    
    const ctx2 = document.getElementById('orderStatusChart').getContext('2d');
    orderStatusChart = new Chart(ctx2, {
        type: 'doughnut',
        data: {
            labels: ['Pending', 'Processing', 'Packed', 'Delivered', 'Cancelled'],
            datasets: [{
                data: [0, 0, 0, 0, 0],
                backgroundColor: ['#fdcb6e', '#0984e3', '#6c5ce7', '#00b894', '#e17055']
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { position: 'bottom', labels: { font: { size: 11 } } } }
        }
    });
}

function updateCharts(orders) {
    const monthlyRevenue = Array(12).fill(0);
    orders.forEach(order => {
        if (order.created_at) {
            const date = new Date(order.created_at);
            monthlyRevenue[date.getMonth()] += parseFloat(order.total_amount || 0);
        }
    });
    if (revenueChart) {
        revenueChart.data.datasets[0].data = monthlyRevenue;
        revenueChart.update();
    }
    
    const statusCounts = { pending: 0, processing: 0, packed: 0, delivered: 0, cancelled: 0 };
    orders.forEach(order => {
        const s = order.status || 'pending';
        if (s === 'pending' || s === 'pending_verification') statusCounts.pending++;
        else if (s === 'processing') statusCounts.processing++;
        else if (s === 'packed') statusCounts.packed++;
        else if (s === 'delivered') statusCounts.delivered++;
        else if (s === 'cancelled') statusCounts.cancelled++;
        else if (s === 'out_for_delivery') statusCounts.processing++;
    });
    if (orderStatusChart) {
        orderStatusChart.data.datasets[0].data = [
            statusCounts.pending, statusCounts.processing,
            statusCounts.packed, statusCounts.delivered, statusCounts.cancelled
        ];
        orderStatusChart.update();
    }
}
