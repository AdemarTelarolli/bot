const { JsonDatabase } = require("wio.db");
const statsDb = new JsonDatabase({
  databasePath: "./DataBaseJson/stats.json"
});

const DASH_TYPES = [
    { key: "ticket", label: "Ticket Geral" },
    { key: "elite", label: "Ticket Elite" },
    { key: "setpainel", label: "Setagem no Painel" },
    { key: "setagem", label: "Setagem no Discord Membros" }
];

function safeArray(v) {
    return Array.isArray(v) ? v : [];
}

function normalizeDays(raw, fallback = 30) {
    const n = Number(raw);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(1, Math.min(365, Math.floor(n)));
}

function trackStat(type) {
    const now = Date.now();
    const stats = safeArray(statsDb.get(type) || []);
    stats.push(now);
    statsDb.set(type, stats);
}

function getStats(type) {
    const stats = safeArray(statsDb.get(type) || []).filter((t) => Number.isFinite(Number(t))).map(Number);
    const now = Date.now();
    const ms24h = 24 * 60 * 60 * 1000;
    const ms7d = 7 * ms24h;
    const ms30d = 30 * ms24h;

    return {
        h24: stats.filter(t => now - t < ms24h).length,
        d7: stats.filter(t => now - t < ms7d).length,
        d30: stats.filter(t => now - t < ms30d).length,
        total: stats.length
    };
}

function getDailyCounts(type, days = 7) {
    const timestamps = safeArray(statsDb.get(type) || []).filter((t) => Number.isFinite(Number(t))).map(Number);
    const size = Math.max(1, Math.min(90, Number(days) || 7));
    const msDay = 24 * 60 * 60 * 1000;

    const now = new Date();
    const endUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
    const startUtc = endUtc - (size * msDay);

    const counts = Array(size).fill(0);
    for (const t of timestamps) {
        const ts = Number(t);
        if (!Number.isFinite(ts)) continue;
        if (ts < startUtc || ts >= endUtc) continue;
        const idx = Math.floor((ts - startUtc) / msDay);
        if (idx >= 0 && idx < size) counts[idx]++;
    }

    const labels = [];
    for (let i = 0; i < size; i++) {
        const d = new Date(startUtc + (i * msDay));
        const dd = String(d.getUTCDate()).padStart(2, "0");
        const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
        labels.push(`${dd}/${mm}`);
    }

    return { labels, counts };
}

function getDashboardStats({ days = 30 } = {}) {
    const rangeDays = normalizeDays(days, 30);
    const categories = DASH_TYPES.map(({ key, label }) => ({
        key,
        label,
        ...getStats(key),
        daily: getDailyCounts(key, Math.min(90, Math.max(7, rangeDays)))
    }));

    const totals = categories.reduce((acc, item) => {
        acc.h24 += Number(item.h24) || 0;
        acc.d7 += Number(item.d7) || 0;
        acc.d30 += Number(item.d30) || 0;
        acc.total += Number(item.total) || 0;
        return acc;
    }, { h24: 0, d7: 0, d30: 0, total: 0 });

    const size = Math.max(1, Math.min(90, Number(days) || 7));
    return {
        ok: true,
        rangeDays,
        totals,
        categories,
        chartDays: size
    };
}

function resetAllStats() {
    for (const { key } of DASH_TYPES) {
        statsDb.set(key, []);
    }
}

module.exports = {
    trackStat,
    getStats,
    getDailyCounts,
    getDashboardStats,
    resetAllStats
};
