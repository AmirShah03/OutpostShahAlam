const API_URL = window.location.origin;
let token = null;
let currentUser = null;
let activeReportData = null;
let activeReportId = null;
let chartInstances = {};

document.addEventListener('DOMContentLoaded', () => {
    token = localStorage.getItem('token');
    currentUser = JSON.parse(localStorage.getItem('user') || 'null');
    if (!token || !currentUser || !['staff', 'manager'].includes(currentUser.role)) {
        window.location.href = '/';
        return;
    }
    toggleDateInputs();
    loadSavedReports();
});

function logout() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.location.href = '/';
}

function toggleDateInputs() {
    const range = document.getElementById('reportDateRange').value;
    document.getElementById('monthYearGroup').style.display = range === 'monthly' ? 'flex' : 'none';
    document.getElementById('dateRangeGroup').style.display = range !== 'monthly' ? 'flex' : 'none';
    if (range === 'daily') {
        const today = new Date().toISOString().slice(0, 10);
        document.getElementById('reportStartDate').value = today;
        document.getElementById('reportEndDate').value = today;
    }
}

// ===== GENERATE REPORT =====
async function generateReport() {
    const type = document.getElementById('reportType').value;
    const dateRange = document.getElementById('reportDateRange').value;
    const month = parseInt(document.getElementById('reportMonth').value);
    const year = parseInt(document.getElementById('reportYear').value);
    const startDate = document.getElementById('reportStartDate').value;
    const endDate = document.getElementById('reportEndDate').value;
    const title = document.getElementById('reportTitle').value.trim();

    const body = { type, dateRange, title: title || undefined };
    if (dateRange === 'monthly') {
        body.month = month;
        body.year = year;
    } else {
        body.startDate = startDate;
        body.endDate = endDate;
    }

    try {
        const response = await fetch(`${API_URL}/api/reports/generate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify(body)
        });
        const result = await response.json();
        if (response.ok) {
            activeReportData = result.data;
            activeReportId = result.report.id;
            displayReport(result.report, result.data);
            showNotification('Report generated!');
            loadSavedReports();
        } else {
            showNotification(result.message || 'Failed to generate', 'error');
        }
    } catch (error) {
        showNotification('Failed to generate report', 'error');
    }
}

// ===== DISPLAY REPORT =====
function displayReport(report, data) {
    document.getElementById('activeReport').style.display = 'block';
    document.getElementById('activeReportTitle').textContent = report.title;

    destroyCharts();
    renderKPIs(data);
    renderCharts(report.type, data);
    renderDataTable(report.type, data);
}

function destroyCharts() {
    Object.values(chartInstances).forEach(c => { try { c.destroy(); } catch(e) {} });
    chartInstances = {};
}

function renderKPIs(data) {
    const container = document.getElementById('kpiCards');
    if (!data.summary) { container.innerHTML = ''; return; }
    const s = data.summary;

    const cards = [];

    if (s.total_orders !== undefined) {
        cards.push({ icon: 'blue', label: 'Total Orders', value: s.total_orders, iconClass: 'fa-shopping-cart' });
    }
    if (s.total_revenue !== undefined) {
        cards.push({ icon: 'green', label: 'Total Revenue', value: `RM ${s.total_revenue.toFixed(2)}`, iconClass: 'fa-dollar-sign' });
    }
    if (s.total_items_sold !== undefined) {
        cards.push({ icon: 'orange', label: 'Items Sold', value: s.total_items_sold, iconClass: 'fa-box' });
    }
    if (s.average_order_value !== undefined) {
        cards.push({ icon: 'red', label: 'Avg Order Value', value: `RM ${s.average_order_value.toFixed(2)}`, iconClass: 'fa-chart-line' });
    }
    if (s.total_products !== undefined) {
        cards.push({ icon: 'blue', label: 'Total Products', value: s.total_products, iconClass: 'fa-cube' });
    }
    if (s.total_stock !== undefined) {
        cards.push({ icon: 'green', label: 'Total Stock', value: s.total_stock, iconClass: 'fa-warehouse' });
    }
    if (s.low_stock_count !== undefined) {
        cards.push({ icon: 'orange', label: 'Low Stock Items', value: s.low_stock_count, iconClass: 'fa-exclamation-triangle' });
    }
    if (s.total_orders !== undefined && s.total_revenue !== undefined) {
        // already covered
    }

    container.innerHTML = cards.map(c => `
        <div class="kpi-card">
            <div class="kpi-icon ${c.icon}"><i class="fas ${c.iconClass}"></i></div>
            <div>
                <div class="kpi-value">${c.value}</div>
                <div class="kpi-label">${c.label}</div>
            </div>
        </div>
    `).join('');
}

function renderCharts(type, data) {
    const container = document.getElementById('chartsArea');
    const charts = [];

    if (type === 'sales') {
        if (data.revenue_trend && data.revenue_trend.length > 0) {
            charts.push({ id: 'chartTrend', title: 'Revenue Trend', width: '1fr' });
        }
        if (data.top_products && data.top_products.length > 0) {
            charts.push({ id: 'chartTopProducts', title: 'Top Products', width: '1fr' });
        }
    } else if (type === 'inventory') {
        if (data.category_breakdown && data.category_breakdown.length > 0) {
            charts.push({ id: 'chartCategory', title: 'Stock by Category', width: '1fr' });
        }
        if (data.low_stock_items && data.low_stock_items.length > 0) {
            charts.push({ id: 'chartLowStock', title: 'Low Stock Items', width: '1fr' });
        }
    } else if (type === 'orders') {
        if (data.status_breakdown && data.status_breakdown.length > 0) {
            charts.push({ id: 'chartStatus', title: 'Order Status Breakdown', width: '1fr' });
        }
        if (data.payment_breakdown && data.payment_breakdown.length > 0) {
            charts.push({ id: 'chartPayment', title: 'Payment Methods', width: '1fr' });
        }
    }

    if (charts.length === 0) {
        container.innerHTML = '<p style="color:#999;text-align:center;padding:20px;">No chart data available</p>';
        return;
    }

    container.innerHTML = charts.map(c => `
        <div class="chart-box">
            <h4>${c.title}</h4>
            <canvas id="${c.id}"></canvas>
        </div>
    `).join('');

    // Render after DOM update
    setTimeout(() => {
        charts.forEach(c => {
            const canvas = document.getElementById(c.id);
            if (!canvas) return;
            if (type === 'sales') {
                if (c.id === 'chartTrend') drawRevenueTrend(canvas, data.revenue_trend);
                if (c.id === 'chartTopProducts') drawTopProducts(canvas, data.top_products);
            } else if (type === 'inventory') {
                if (c.id === 'chartCategory') drawCategoryPie(canvas, data.category_breakdown);
                if (c.id === 'chartLowStock') drawLowStock(canvas, data.low_stock_items);
            } else if (type === 'orders') {
                if (c.id === 'chartStatus') drawStatusBar(canvas, data.status_breakdown);
                if (c.id === 'chartPayment') drawPaymentPie(canvas, data.payment_breakdown);
            }
        });
    }, 50);
}

function drawRevenueTrend(canvas, data) {
    const labels = data.map(d => d.date.slice(5));
    const values = data.map(d => d.revenue);
    chartInstances.chartTrend = new Chart(canvas, {
        type: 'line',
        data: { labels, datasets: [{ label: 'Revenue (RM)', data: values, borderColor: '#d32f2f', backgroundColor: 'rgba(211,47,47,0.08)', fill: true, tension: 0.3, pointRadius: 3 }] },
        options: { responsive: true, maintainAspectRatio: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { callback: v => 'RM ' + v } } } }
    });
}

function drawTopProducts(canvas, data) {
    const labels = data.map(d => d.name);
    const values = data.map(d => d.quantity);
    const colors = ['#d32f2f','#e17055','#fdcb6e','#00b894','#6c5ce7','#0984e3','#00cec9','#fd79a8','#636e72','#2d3436'];
    chartInstances.chartTopProducts = new Chart(canvas, {
        type: 'bar',
        data: { labels, datasets: [{ label: 'Sold', data: values, backgroundColor: colors.slice(0, labels.length) }] },
        options: { responsive: true, maintainAspectRatio: true, indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true } } }
    });
}

function drawCategoryPie(canvas, data) {
    const labels = data.map(d => d.name);
    const values = data.map(d => d.stock);
    const colors = ['#d32f2f','#0984e3','#00b894','#fdcb6e','#6c5ce7','#e17055'];
    chartInstances.chartCategory = new Chart(canvas, {
        type: 'pie',
        data: { labels, datasets: [{ data: values, backgroundColor: colors.slice(0, labels.length) }] },
        options: { responsive: true, maintainAspectRatio: true, plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, padding: 12, font: { size: 11 } } } } }
    });
}

function drawLowStock(canvas, data) {
    const labels = data.map(d => d.name);
    const values = data.map(d => d.stock);
    chartInstances.chartLowStock = new Chart(canvas, {
        type: 'bar',
        data: { labels, datasets: [{ label: 'Stock', data: values, backgroundColor: values.map(v => v <= 2 ? '#e17055' : '#fdcb6e') }] },
        options: { responsive: true, maintainAspectRatio: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } }
    });
}

function drawStatusBar(canvas, data) {
    const labels = data.map(d => d.status.replace(/_/g, ' '));
    const counts = data.map(d => d.count);
    chartInstances.chartStatus = new Chart(canvas, {
        type: 'bar',
        data: { labels, datasets: [{ label: 'Orders', data: counts, backgroundColor: '#d32f2f' }] },
        options: { responsive: true, maintainAspectRatio: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } }
    });
}

function drawPaymentPie(canvas, data) {
    const labels = data.map(d => d.method);
    const values = data.map(d => d.count);
    const colors = ['#00b894','#0984e3','#fdcb6e','#6c5ce7'];
    chartInstances.chartPayment = new Chart(canvas, {
        type: 'doughnut',
        data: { labels, datasets: [{ data: values, backgroundColor: colors.slice(0, labels.length) }] },
        options: { responsive: true, maintainAspectRatio: true, plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, padding: 12, font: { size: 11 } } } } }
    });
}

// ===== DATA TABLE =====
function renderDataTable(type, data) {
    const container = document.getElementById('dataTable');
    let html = '';

    if (type === 'sales' && data.orders && data.orders.length > 0) {
        html = `<table>
            <thead><tr><th>Order #</th><th>Total</th><th>Payment</th><th>Status</th><th>Date</th></tr></thead>
            <tbody>${data.orders.map(o => `<tr>
                <td>#${o.order_number}</td>
                <td>RM ${parseFloat(o.total_amount).toFixed(2)}</td>
                <td>${o.payment_method || '-'}</td>
                <td><span class="status-badge status-${o.status}">${o.status.replace(/_/g,' ').toUpperCase()}</span></td>
                <td>${new Date(o.created_at).toLocaleDateString('en-MY', { day:'numeric', month:'short', year:'numeric' })}</td>
            </tr>`).join('')}</tbody>
        </table>`;
    } else if (type === 'inventory' && data.low_stock_items && data.low_stock_items.length > 0) {
        html = `<table>
            <thead><tr><th>Product</th><th>Category</th><th>Stock</th><th>Sizes</th></tr></thead>
            <tbody>${data.low_stock_items.map(item => `<tr>
                <td class="product-name-cell">${escapeHtml(item.name)}</td>
                <td>${item.category || '-'}</td>
                <td><span style="color:${item.stock <= 2 ? '#e17055' : '#fdcb6e'};font-weight:600;">${item.stock}</span></td>
                <td>${item.sizes ? item.sizes.map(s => `${s.size}: ${s.stock}`).join(', ') : '-'}</td>
            </tr>`).join('')}</tbody>
        </table>`;
    } else if (type === 'orders' && data.orders && data.orders.length > 0) {
        html = `<table>
            <thead><tr><th>Order #</th><th>Total</th><th>Status</th><th>Payment</th><th>Pay Status</th><th>Date</th></tr></thead>
            <tbody>${data.orders.map(o => `<tr>
                <td>#${o.order_number}</td>
                <td>RM ${parseFloat(o.total_amount).toFixed(2)}</td>
                <td><span class="status-badge status-${o.status}">${o.status.replace(/_/g,' ').toUpperCase()}</span></td>
                <td>${o.payment_method || '-'}</td>
                <td>${o.payment_status || '-'}</td>
                <td>${new Date(o.created_at).toLocaleDateString('en-MY', { day:'numeric', month:'short', year:'numeric' })}</td>
            </tr>`).join('')}</tbody>
        </table>`;
    } else if (type === 'inventory' && data.category_breakdown && data.category_breakdown.length > 0) {
        html = `<table>
            <thead><tr><th>Category</th><th>Products</th><th>Total Stock</th></tr></thead>
            <tbody>${data.category_breakdown.map(c => `<tr>
                <td><strong>${c.name}</strong></td>
                <td>${c.count}</td>
                <td>${c.stock}</td>
            </tr>`).join('')}</tbody>
        </table>`;
    } else {
        html = '<p style="color:#999;text-align:center;padding:20px;">No detailed data available</p>';
    }

    container.innerHTML = html;
}

// ===== EXPORT =====
async function exportCSV() {
    if (!activeReportId) { showNotification('Generate a report first', 'error'); return; }
    window.open(`${API_URL}/api/reports/${activeReportId}/export?format=csv&token=${token}`, '_blank');
}

function printReport() {
    if (!activeReportData) { showNotification('Generate a report first', 'error'); return; }
    const w = window.open('', '_blank');
    const s = activeReportData.summary || {};
    let html = `<!DOCTYPE html><html><head><title>Report</title>
        <style>body{font-family:Arial,sans-serif;padding:40px;color:#333;}
        h1{font-size:22px;margin-bottom:4px;}
        .meta{color:#888;font-size:13px;margin-bottom:24px;}
        .kpis{display:flex;gap:20px;margin-bottom:24px;}
        .kpi{border:1px solid #ddd;border-radius:8px;padding:16px 24px;text-align:center;flex:1;}
        .kpi .v{font-size:24px;font-weight:700;color:#d32f2f;}
        .kpi .l{font-size:12px;color:#888;margin-top:4px;}
        table{width:100%;border-collapse:collapse;font-size:13px;}
        th{background:#f5f5f5;padding:10px 14px;text-align:left;border-bottom:2px solid #ddd;}
        td{padding:8px 14px;border-bottom:1px solid #eee;}
        @media print{body{padding:20px;}}
        </style></head><body>
        <h1>${document.getElementById('activeReportTitle').textContent}</h1>
        <div class="meta">Generated ${new Date().toLocaleString()}</div>
        <div class="kpis">`;
    for (const [k, v] of Object.entries(s)) {
        const label = k.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
        html += `<div class="kpi"><div class="v">${typeof v === 'number' && k.includes('revenue') ? 'RM ' + v.toFixed(2) : v}</div><div class="l">${label}</div></div>`;
    }
    html += `</div>`;
    html += document.getElementById('dataTable').innerHTML;
    html += `</body></html>`;
    w.document.write(html);
    w.document.close();
    setTimeout(() => { w.print(); }, 500);
}

// ===== SAVED REPORTS =====
async function loadSavedReports() {
    try {
        const response = await fetch(`${API_URL}/api/reports`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await response.json();
        let reports = data.reports || [];
        const search = (document.getElementById('savedSearch').value || '').toLowerCase();
        const typeFilter = document.getElementById('savedTypeFilter').value;

        if (search) reports = reports.filter(r => r.title.toLowerCase().includes(search));
        if (typeFilter) reports = reports.filter(r => r.type === typeFilter);

        const container = document.getElementById('savedReportsList');
        if (reports.length === 0) {
            container.innerHTML = '<div class="empty-state" style="padding:40px 20px;"><i class="fas fa-inbox"></i><p>No saved reports</p></div>';
            return;
        }

        container.innerHTML = reports.map(r => {
            const typeIcon = r.type === 'sales' ? 'fa-chart-line' : r.type === 'inventory' ? 'fa-warehouse' : 'fa-list-ul';
            const typeLabel = r.type === 'sales' ? 'Sales' : r.type === 'inventory' ? 'Inventory' : 'Orders';
            return `<div class="saved-report-card">
                <div>
                    <div class="r-title"><i class="fas ${typeIcon}" style="color:var(--red);width:20px;"></i> ${escapeHtml(r.title)}</div>
                    <div class="r-meta">
                        <span><i class="far fa-calendar-alt"></i> ${new Date(r.created_at).toLocaleDateString('en-MY', { day:'numeric', month:'short', year:'numeric' })}</span>
                        <span><i class="fas fa-tag"></i> ${typeLabel}</span>
                        <span><i class="far fa-user"></i> ${r.generatedBy?.full_name || 'Staff'}</span>
                    </div>
                </div>
                <div class="r-actions">
                    <button class="btn btn-sm" onclick="loadSavedReport('${r.id}')" title="View" style="background:#f0f0f0;border:none;padding:6px 10px;border-radius:6px;cursor:pointer;font-size:13px;"><i class="fas fa-eye"></i></button>
                    <button class="btn btn-sm" onclick="openEditReport('${r.id}','${escapeHtml(r.title)}','${escapeHtml(r.notes || '')}')" title="Edit" style="background:#f0f0f0;border:none;padding:6px 10px;border-radius:6px;cursor:pointer;font-size:13px;"><i class="fas fa-edit"></i></button>
                    <button class="btn btn-sm" onclick="exportSavedCSV('${r.id}')" title="Export CSV" style="background:#f0f0f0;border:none;padding:6px 10px;border-radius:6px;cursor:pointer;font-size:13px;"><i class="fas fa-file-csv"></i></button>
                    <button class="btn btn-sm" onclick="deleteReport('${r.id}')" title="Delete" style="background:#f0f0f0;border:none;padding:6px 10px;border-radius:6px;cursor:pointer;font-size:13px;color:#e17055;"><i class="fas fa-trash"></i></button>
                </div>
            </div>`;
        }).join('');
    } catch (error) {
        console.error('Error loading saved reports:', error);
    }
}

async function loadSavedReport(id) {
    try {
        const response = await fetch(`${API_URL}/api/reports/${id}`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const report = await response.json();
        if (response.ok && report.data) {
            activeReportData = report.data;
            activeReportId = report.id;
            displayReport(report, report.data);
            document.getElementById('activeReport').scrollIntoView({ behavior: 'smooth' });
        } else {
            showNotification('Report has no data', 'error');
        }
    } catch (error) {
        showNotification('Failed to load report', 'error');
    }
}

function openEditReport(id, title, notes) {
    document.getElementById('editReportId').value = id;
    document.getElementById('editReportTitle').value = title;
    document.getElementById('editReportNotes').value = notes;
    document.getElementById('editNotesModal').classList.add('active');
}

async function saveReportEdit() {
    const id = document.getElementById('editReportId').value;
    const title = document.getElementById('editReportTitle').value.trim();
    const notes = document.getElementById('editReportNotes').value.trim();
    if (!title) { showNotification('Title is required', 'error'); return; }
    try {
        const response = await fetch(`${API_URL}/api/reports/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ title, notes })
        });
        if (response.ok) {
            showNotification('Report updated!');
            closeModal('editNotesModal');
            loadSavedReports();
        } else {
            const d = await response.json();
            showNotification(d.message || 'Failed to update', 'error');
        }
    } catch (error) {
        showNotification('Failed to update', 'error');
    }
}

async function exportSavedCSV(id) {
    window.open(`${API_URL}/api/reports/${id}/export?format=csv&token=${token}`, '_blank');
}

async function deleteReport(id) {
    if (!confirm('Delete this saved report?')) return;
    try {
        const response = await fetch(`${API_URL}/api/reports/${id}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (response.ok) {
            showNotification('Report deleted');
            if (activeReportId === id) {
                activeReportData = null;
                activeReportId = null;
                document.getElementById('activeReport').style.display = 'none';
            }
            loadSavedReports();
        } else {
            showNotification('Failed to delete', 'error');
        }
    } catch (error) {
        showNotification('Failed to delete', 'error');
    }
}

function closeModal(id) {
    document.getElementById(id).classList.remove('active');
}

function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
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
