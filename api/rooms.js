const READER = "https://r.jina.ai/";
const TARGET = "https://dichvu321.com/live/";

const num = (s) => {
  const n = Number(String(s).replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? n : null;
};

const parse = (md) => {
  const from = md.indexOf("Danh sách");
  const to = md.indexOf("Updated ");
  const body = md.slice(from < 0 ? 0 : from, to < 0 ? md.length : to);
  const re = /\*\*(\d{2}):(\d{2})\*\*([^\n]*)\n+(@[^\n]+)\n+([^\n]+)\n+([^\n]+)\n+🪙\s*\*\*([\d.,]+)\*\*\s*Xu\s*\*\*([\d.,]+)\s*\/\s*([\d.,]+)\*\*\s*·\s*Ratio\s*\*\*([\d.,]+)\*\*\s*👥\s*\*\*([\d.,]+)\*\*(?:[^\n]*\n+\[[^\]]+\]\((https?:\/\/[^)]+)\))?/g;
  const rooms = [];
  let m;
  while ((m = re.exec(body))) {
    const region = m[6].trim();
    const rawStatus = m[3].trim();
    const username = m[4].trim();
    
    // Bersihkan username dari sensor bintang
    const cleanUser = username.replace(/[*]/g, "").replace(/^@/, "");
    
    // Gunakan link pencarian TikTok atau profil jika link sumber 404 / rusak
    const searchUrl = `https://www.tiktok.com/search/live?q=${encodeURIComponent(cleanUser)}`;
    const validUrl = m[12] && !m[12].includes("chvumxh.net") && !m[12].includes("*") ? m[12] : searchUrl;

    rooms.push({
      username,
      type: /TÚI/i.test(m[5]) ? "bag" : /RƯƠNG/i.test(m[5]) ? "chest" : m[5].trim(),
      country: (region.match(/^([A-Z]{2})\b/) || [])[1] || null,
      tier: (region.match(/([A-Z]\d+)\s*$/) || [])[1] || null,
      coins: num(m[7]),
      winners: num(m[8]),
      slots: num(m[9]),
      ratio: num(m[10]),
      viewers: num(m[11]),
      openInSec: Number(m[1]) * 60 + Number(m[2]),
      status: /NỔ NGAY/i.test(rawStatus) ? "Segera Buka" : rawStatus || null,
      liveUrl: validUrl,
    });
  }
  const updatedAt = (md.match(/Updated (\d{2}:\d{2}:\d{2})/) || [])[1] || null;
  return { updatedAt, count: rooms.length, rooms };
};

let cache = { exp: 0, data: null };

async function getLiveRooms({ limit, minRatio, type, country, timeout = 10000 } = {}) {
  if (cache.data && cache.exp > Date.now()) {
    return applyFilters(cache.data, { limit, minRatio, type, country });
  }

  let out = { updatedAt: null, count: 0, rooms: [] };
  for (let i = 0; i < 2; i++) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeout);
    try {
      const headers = {
        accept: "text/plain",
        "x-timeout": String(Math.max(5, Math.floor(timeout / 1000))),
        "x-no-cache": "true",
      };
      if (process.env.JINA_API_KEY) {
        headers.authorization = `Bearer ${process.env.JINA_API_KEY}`;
      }
      const res = await fetch(READER + TARGET, { headers, signal: ac.signal });
      if (!res.ok) throw new Error(`Reader HTTP ${res.status}`);
      out = parse(await res.text());
      if (out.count > 0) break;
    } finally {
      clearTimeout(timer);
    }
    await new Promise((r) => setTimeout(r, 1500));
  }

  const payload = { source: TARGET, updatedAt: out.updatedAt, count: out.rooms.length, rooms: out.rooms };
  if (out.count > 0) {
    cache = { exp: Date.now() + 5000, data: payload };
  }
  return applyFilters(payload, { limit, minRatio, type, country });
}

function applyFilters(payload, { limit, minRatio, type, country }) {
  let rooms = payload.rooms;
  if (type) rooms = rooms.filter((r) => r.type === type);
  if (country) rooms = rooms.filter((r) => r.country === String(country).toUpperCase());
  if (minRatio != null) rooms = rooms.filter((r) => (r.ratio ?? 0) >= minRatio);
  if (limit) rooms = rooms.slice(0, limit);
  return { ...payload, count: rooms.length, rooms };
}

export const config = { maxDuration: 30 };

const toNum = (v) => {
  if (v == null || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method tidak diizinkan" });
  }
  const q = req.query || {};
  const limit = toNum(q.limit);
  try {
    const data = await getLiveRooms({
      limit: limit && limit > 0 ? Math.min(limit, 500) : undefined,
      minRatio: toNum(q.minRatio),
      type: typeof q.type === "string" && q.type ? q.type : undefined,
      country: typeof q.country === "string" && q.country ? q.country : undefined,
    });
    res.setHeader("Cache-Control", "public, s-maxage=5, stale-while-revalidate=10");
    return res.status(200).json(data);
  } catch (err) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(502).json({
      error: err && err.name === "AbortError" ? "Sumber data tidak merespons tepat waktu" : "Gagal mengambil data dari sumber",
    });
  }
  }
