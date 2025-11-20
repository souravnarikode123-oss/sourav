const STORAGE_KEY = "expense-tracker:data";
const DEFAULT_CATEGORIES = ["fuel", "food", "travel", "shopping", "utilities", "health", "other"];
const CHART_COLORS = ["#2563eb", "#10b981", "#f97316", "#6366f1", "#ec4899", "#22d3ee", "#94a3b8"];

const state = {
  expenses: [],
  filtered: [],
  sort: { key: "date", direction: "desc" },
  filters: { category: "all", dateStart: null, dateEnd: null, search: "" },
  charts: { weekly: null, category: null, daily: null }
};

const form = document.getElementById("expense-form");
const tableBody = document.querySelector("#expenses-table tbody");
const searchInput = document.getElementById("search-input");
const filterCategory = document.getElementById("filter-category");
const filterRange = document.getElementById("filter-range");
const applyFilterBtn = document.getElementById("apply-filter-btn");
const resetFilterBtn = document.getElementById("reset-filter-btn");
const clearDataBtn = document.getElementById("clear-data-btn");
const toastTemplate = document.getElementById("toast-template");
const toastStack = document.querySelector(".toast-stack");

const summaryEls = {
  totalMonth: document.getElementById("total-month"),
  avgDaily: document.getElementById("avg-daily"),
  topCategory: document.getElementById("top-category"),
  lastWeek: document.getElementById("last-week")
};

const chartEls = {
  weekly: document.getElementById("weekly-chart"),
  category: document.getElementById("category-chart"),
  daily: document.getElementById("daily-chart")
};

document.addEventListener("DOMContentLoaded", () => {
  state.expenses = loadExpenses();
  setDefaultDate();
  attachEventListeners();
  refreshUI();
});

function setDefaultDate() {
  const dateInput = form.elements["date"];
  if (dateInput) {
    dateInput.value = new Date().toISOString().split("T")[0];
  }
}

function attachEventListeners() {
  form.addEventListener("submit", handleAddExpense);
  searchInput.addEventListener("input", (e) => {
    state.filters.search = e.target.value.trim().toLowerCase();
    refreshUI();
  });
  filterCategory.addEventListener("change", (e) => {
    state.filters.category = e.target.value;
    refreshUI();
  });
  applyFilterBtn.addEventListener("click", () => {
    const [start, end] = filterRange.value.split("to").map((part) => part?.trim());
    let dateStart = parseDate(start);
    let dateEnd = parseDate(end);
    if ((start && !dateStart) || (end && !dateEnd)) {
      showToast("Use YYYY-MM-DD for date filters");
      return;
    }
    if (dateStart && dateEnd && dateStart > dateEnd) {
      [dateStart, dateEnd] = [dateEnd, dateStart];
    }
    state.filters.dateStart = dateStart;
    state.filters.dateEnd = dateEnd;
    refreshUI();
  });
  resetFilterBtn.addEventListener("click", () => {
    filterRange.value = "";
    filterCategory.value = "all";
    state.filters = { category: "all", dateStart: null, dateEnd: null, search: "" };
    searchInput.value = "";
    refreshUI();
  });
  clearDataBtn.addEventListener("click", () => {
    if (confirm("This will delete all expenses. Continue?")) {
      state.expenses = [];
      saveExpenses(state.expenses);
      showToast("All data cleared");
      refreshUI();
    }
  });
  document.querySelectorAll("#expenses-table th[data-sort]").forEach((th) => {
    th.addEventListener("click", () => handleSort(th.dataset.sort));
  });
}

function handleAddExpense(e) {
  e.preventDefault();
  const formData = new FormData(form);
  const date = formData.get("date");
  const amount = Number(formData.get("amount"));
  const category = formData.get("category");
  const notes = formData.get("notes").trim();

  if (!date || Number.isNaN(amount) || amount <= 0) {
    showToast("Enter a valid date and amount");
    return;
  }
  if (!DEFAULT_CATEGORIES.includes(category)) {
    showToast("Missing category");
    return;
  }

  const expense = {
    id: typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `id-${Date.now()}-${Math.random()}`,
    date,
    amount,
    category,
    notes,
    createdAt: Date.now()
  };

  state.expenses.push(expense);
  saveExpenses(state.expenses);
  form.reset();
  setDefaultDate();
  showToast("Expense added");
  refreshUI();
}

function handleDeleteExpense(id) {
  state.expenses = state.expenses.filter((expense) => expense.id !== id);
  saveExpenses(state.expenses);
  showToast("Expense removed");
  refreshUI();
}

function handleSort(key) {
  const { sort } = state;
  if (sort.key === key) {
    sort.direction = sort.direction === "asc" ? "desc" : "asc";
  } else {
    sort.key = key;
    sort.direction = key === "amount" ? "desc" : "asc";
  }
  refreshUI();
}

function refreshUI() {
  state.filtered = filterExpenses(state.expenses);
  renderTable();
  updateSummaries();
  updateCharts();
}

function filterExpenses(expenses) {
  const { category, dateStart, dateEnd, search } = state.filters;
  return expenses
    .filter((expense) => {
      if (category !== "all" && expense.category !== category) return false;
      const dateObj = new Date(expense.date);
      if (dateStart && dateObj < dateStart) return false;
      if (dateEnd && dateObj > dateEnd) return false;
      const noteText = (expense.notes || "").toLowerCase();
      if (search && !noteText.includes(search)) return false;
      return true;
    })
    .sort((a, b) => {
      const { key, direction } = state.sort;
      const dir = direction === "asc" ? 1 : -1;
      if (key === "amount") return (a.amount - b.amount) * dir;
      if (key === "category") return a.category.localeCompare(b.category) * dir;
      return (new Date(a.date) - new Date(b.date)) * dir;
    });
}

function renderTable() {
  tableBody.innerHTML = "";
  if (!state.filtered.length) {
    tableBody.innerHTML = `<tr><td colspan="5" class="empty-state">No expenses yet. Add one above.</td></tr>`;
    return;
  }

  state.filtered.forEach((expense) => {
    const row = document.createElement("tr");
    row.innerHTML = `
      <td>${formatDate(expense.date)}</td>
      <td>${capitalize(expense.category)}</td>
      <td class="numeric">₹${expense.amount.toFixed(2)}</td>
      <td>${expense.notes || "—"}</td>
      <td><button class="ghost-btn" data-id="${expense.id}">Delete</button></td>
    `;
    row.querySelector("button").addEventListener("click", () => handleDeleteExpense(expense.id));
    tableBody.appendChild(row);
  });
}

function updateSummaries() {
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthExpenses = state.expenses.filter(
    (exp) => new Date(exp.date) >= startOfMonth && new Date(exp.date) <= now
  );
  const totalMonth = sumAmounts(monthExpenses);
  const avgDaily = monthExpenses.length
    ? totalMonth / uniqueDays(monthExpenses)
    : 0;
  const lastWeekDate = addDays(now, -6);
  const lastWeekTotal = sumAmounts(
    state.expenses.filter((exp) => new Date(exp.date) >= lastWeekDate && new Date(exp.date) <= now)
  );
  const topCategory = monthExpenses.length ? topCategoryName(monthExpenses) : "—";

  summaryEls.totalMonth.textContent = formatCurrency(totalMonth);
  summaryEls.avgDaily.textContent = formatCurrency(avgDaily);
  summaryEls.lastWeek.textContent = formatCurrency(lastWeekTotal);
  summaryEls.topCategory.textContent = topCategory;
}

function updateCharts() {
  renderWeeklyChart();
  renderCategoryChart();
  renderDailyChart();
}

function renderWeeklyChart() {
  const weeks = getLastWeeksTotals(state.expenses, 4);
  const data = {
    labels: weeks.map((w) => `Week ${w.week}`),
    datasets: [
      {
        label: "Weekly Spend",
        data: weeks.map((w) => w.total),
        backgroundColor: "rgba(37,99,235,0.7)",
        borderRadius: 10,
        barThickness: 30
      }
    ]
  };
  const config = {
    type: "bar",
    data,
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        y: {
          beginAtZero: true,
          ticks: {
            callback: (value) => `₹${value}`
          }
        }
      }
    }
  };
  mountChart("weekly", config);
}

function renderCategoryChart() {
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthExpenses = state.expenses.filter(
    (exp) => new Date(exp.date) >= startOfMonth && new Date(exp.date) <= now
  );
  const grouped = groupByCategory(monthExpenses);
  const labels = Object.keys(grouped).map(capitalize);
  const totals = Object.values(grouped);
  const hasData = labels.length > 0;
  const colors = hasData
    ? labels.map((_, idx) => CHART_COLORS[idx % CHART_COLORS.length])
    : ["#cbd5f5"];
  const config = {
    type: "doughnut",
    data: {
      labels: hasData ? labels : ["No data"],
      datasets: [
        {
          data: hasData ? totals : [0],
          backgroundColor: colors
        }
      ]
    },
    options: {
      plugins: {
        legend: {
          position: "bottom"
        }
      }
    }
  };
  mountChart("category", config);
}

function renderDailyChart() {
  const days = getCurrentWeekDailyTotals(state.expenses);
  const data = {
    labels: days.map((d) => d.label),
    datasets: [
      {
        label: "Daily Spend",
        data: days.map((d) => d.total),
        fill: false,
        borderColor: "#2563eb",
        backgroundColor: "#93c5fd",
        tension: 0.3,
        pointRadius: 5,
        pointBackgroundColor: "#1d4ed8"
      }
    ]
  };
  const config = {
    type: "line",
    data,
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        y: {
          beginAtZero: true,
          ticks: {
            callback: (value) => `₹${value}`
          }
        }
      }
    }
  };
  mountChart("daily", config);
}

function mountChart(key, config) {
  if (!chartEls[key]) return;
  if (state.charts[key]) {
    state.charts[key].destroy();
  }
  state.charts[key] = new Chart(chartEls[key], config);
}

// Utilities
function loadExpenses() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed;
    return [];
  } catch {
    return [];
  }
}

function saveExpenses(expenses) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(expenses));
}

function parseDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDate(value) {
  return new Date(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric"
  });
}

function formatCurrency(amount) {
  return `₹${amount.toFixed(2)}`;
}

function sumAmounts(expenses) {
  return expenses.reduce((sum, exp) => sum + Number(exp.amount || 0), 0);
}

function uniqueDays(expenses) {
  const days = new Set(expenses.map((exp) => exp.date));
  return Math.max(days.size, 1);
}

function topCategoryName(expenses) {
  const grouped = groupByCategory(expenses);
  const [maxCategory] = Object.entries(grouped).sort((a, b) => b[1] - a[1])[0];
  return capitalize(maxCategory);
}

function getLastWeeksTotals(expenses, weeksCount = 4) {
  const now = new Date();
  return Array.from({ length: weeksCount })
    .map((_, index) => {
      const start = startOfWeek(addWeeks(now, -index));
      const end = addDays(start, 6);
      const total = sumAmounts(
        expenses.filter((exp) => {
          const d = new Date(exp.date);
          return d >= start && d <= end;
        })
      );
      return { week: formatWeekLabel(start, end), total };
    })
    .reverse();
}

function getCurrentWeekDailyTotals(expenses) {
  const start = startOfWeek(new Date());
  return Array.from({ length: 7 }).map((_, index) => {
    const day = addDays(start, index);
    const total = sumAmounts(
      expenses.filter((exp) => {
        const d = new Date(exp.date);
        return d.toDateString() === day.toDateString();
      })
    );
    return {
      label: day.toLocaleDateString(undefined, { weekday: "short" }),
      total
    };
  });
}

function startOfWeek(date) {
  const d = new Date(date);
  const day = d.getDay(); // Sunday = 0
  const diff = d.getDate() - day + (day === 0 ? -6 : 1); // Monday start
  d.setDate(diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function addWeeks(date, weeks) {
  const d = new Date(date);
  d.setDate(d.getDate() + weeks * 7);
  return d;
}

function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  d.setHours(0, 0, 0, 0);
  return d;
}

function formatWeekLabel(start, end) {
  const startLabel = start.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric"
  });
  const endLabel = end.toLocaleDateString(undefined, {
    month: start.getMonth() === end.getMonth() ? undefined : "short",
    day: "numeric"
  });
  return `${startLabel} - ${endLabel}`;
}

function groupByCategory(expenses) {
  return expenses.reduce((groups, expense) => {
    groups[expense.category] = (groups[expense.category] || 0) + Number(expense.amount);
    return groups;
  }, {});
}

function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function showToast(message) {
  const node = toastTemplate.content.firstElementChild.cloneNode(true);
  node.querySelector(".message").textContent = message;
  const closeBtn = node.querySelector(".toast-close");
  const remove = () => node.remove();
  closeBtn.addEventListener("click", remove);
  setTimeout(remove, 3500);
  toastStack.append(node);
}

