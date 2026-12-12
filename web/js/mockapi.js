// ============================================================
// BACKEND (mock-api.js) — MAIN + Admin Integration
// ============================================================
const MOCK_DB_KEY = "wallet_mock_db_v1";
const DEFAULT_PANEL_PREFS = {
  "home-banner": true, "home-balance": true, "home-quick-actions": true,
  "home-profile-summary": true, "home-recent-transactions": true,
};

function loadDb() {
  try {
    const raw = localStorage.getItem(MOCK_DB_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { users: [], wallets: {}, transactions: {}, sessions: {} };
}
function saveDb(db) { localStorage.setItem(MOCK_DB_KEY, JSON.stringify(db)); }
function mockHash(pw) {
  let h = 0;
  for (let i = 0; i < pw.length; i++) { h = (h << 5) - h + pw.charCodeAt(i); h |= 0; }
  return "m" + Math.abs(h).toString(36);
}
function newId(p) { return `${p}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`; }
function newToken() { return `sess_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`; }
function round2(n) { return Math.round((Number(n) + Number.EPSILON) * 100) / 100; }

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_RE = /^[0-9+\-\s]{7,20}$/;

function seedDemoUser(db) {
  // Demo user
  if (!db.users.some(u => u.mobile === "0171234567")) {
    const userId = "u_demo";
    db.users.push({
      id: userId, name: "Alya Hassan", mobile: "0171234567",
      email: "alya@example.com", passwordHash: mockHash("demo1234"),
      bankName: "Maybank", bankAccountNumber: "4821",
      role: "user", status: "active",
      panelPrefs: { ...DEFAULT_PANEL_PREFS }, createdAt: Date.now(),
    });
    db.wallets[userId] = { balance: 1250.00, currency: "MYR" };
    const now = Date.now();
    db.transactions[userId] = [
      { id: newId("tx"), type: "credit", amount: 500.00, note: "Freelance — invoice #1042", createdAt: now - 864e5 * 2, balanceAfter: 1750, byAdminId: null },
      { id: newId("tx"), type: "debit",  amount: 200.00, note: "Groceries — Village Grocer", createdAt: now - 864e5,     balanceAfter: 1550, byAdminId: null },
      { id: newId("tx"), type: "debit",  amount: 300.00, note: "Utilities — TNB",             createdAt: now - 36e5 * 4,  balanceAfter: 1250, byAdminId: null },
    ];
  }

  // Admin user (pin-style password for compatibility)
  if (!db.users.some(u => u.mobile === "0100000000")) {
    const adminId = "u_admin";
    db.users.push({
      id: adminId, name: "System Admin", mobile: "0100000000",
      email: "admin@wallet.local", passwordHash: mockHash("admin123"),
      bankName: "", bankAccountNumber: "",
      role: "admin", status: "active",
      panelPrefs: { ...DEFAULT_PANEL_PREFS }, createdAt: Date.now(),
    });
    db.wallets[adminId] = { balance: 0, currency: "MYR" };
    db.transactions[adminId] = [];
  }

  // Extra sample users for admin demo
  if (!db.users.some(u => u.mobile === "0112345678")) {
    const u1 = "u_1001";
    db.users.push({
      id: u1, name: "Amirah", mobile: "0112345678",
      email: "amirah@example.com", passwordHash: mockHash("1111"),
      bankName: "", bankAccountNumber: "",
      role: "user", status: "active",
      panelPrefs: { ...DEFAULT_PANEL_PREFS }, createdAt: Date.now() - 864e5 * 5,
    });
    db.wallets[u1] = { balance: 250.00, currency: "MYR" };
    db.transactions[u1] = [
      { id: newId("tx"), type: "credit", amount: 50.00, note: "Top-up permulaan", createdAt: Date.now() - 864e5 * 2, balanceAfter: 250, byAdminId: "u_admin" },
    ];
  }
  if (!db.users.some(u => u.mobile === "0123456789")) {
    const u2 = "u_1002";
    db.users.push({
      id: u2, name: "Bakar", mobile: "0123456789",
      email: "bakar@example.com", passwordHash: mockHash("2222"),
      bankName: "", bankAccountNumber: "",
      role: "user", status: "active",
      panelPrefs: { ...DEFAULT_PANEL_PREFS }, createdAt: Date.now() - 864e5 * 4,
    });
    db.wallets[u2] = { balance: 80.50, currency: "MYR" };
    db.transactions[u2] = [
      { id: newId("tx"), type: "debit", amount: 20.00, note: "Pelarasan pentadbiran", createdAt: Date.now() - 36e5, balanceAfter: 80.50, byAdminId: "u_admin" },
    ];
  }
  if (!db.users.some(u => u.mobile === "0135556666")) {
    const u3 = "u_1003";
    db.users.push({
      id: u3, name: "Cindy", mobile: "0135556666",
      email: "cindy@example.com", passwordHash: mockHash("3333"),
      bankName: "", bankAccountNumber: "",
      role: "user", status: "frozen",
      panelPrefs: { ...DEFAULT_PANEL_PREFS }, createdAt: Date.now() - 864e5 * 3,
    });
    db.wallets[u3] = { balance: 0, currency: "MYR" };
    db.transactions[u3] = [];
  }

  return db;
}
(function ensureSeed(){ let db = loadDb(); db = seedDemoUser(db); saveDb(db); })();

function requireAuth(token) {
  if (!token) throw new Error("Not authenticated");
  const db = loadDb();
  if (!db.sessions[token]) throw new Error("Session expired");
  return db.sessions[token].userId;
}

function requireAdmin(token) {
  const userId = requireAuth(token);
  const db = loadDb();
  const user = db.users.find(u => u.id === userId);
  if (!user || user.role !== "admin") throw new Error("Admin access required");
  if (user.status !== "active") throw new Error("Admin account frozen");
  return userId;
}

function publicUser(u) {
  const { passwordHash, ...safe } = u;
  return safe;
}

const backendApi = {
  // ========== USER ==========
  async register({ name, mobile, email, password }) {
    const n = (name || "").trim();
    const m = (mobile || "").trim();
    const e = (email || "").trim().toLowerCase();
    if (!n || !m || !e) throw new Error("All fields are required");
    if (!EMAIL_RE.test(e)) throw new Error("Invalid email format");
    if (!MOBILE_RE.test(m)) throw new Error("Invalid mobile number");
    if (!password || password.length < 8) throw new Error("Password must be at least 8 characters");
    const db = loadDb();
    if (db.users.some(u => u.mobile === m || u.email === e)) throw new Error("Mobile or email already registered");
    const userId = newId("u");
    const user = {
      id: userId, name: n, mobile: m, email: e, passwordHash: mockHash(password),
      bankName: "", bankAccountNumber: "",
      role: "user", status: "active",
      panelPrefs: { ...DEFAULT_PANEL_PREFS }, createdAt: Date.now(),
    };
    db.users.push(user);
    db.wallets[userId] = { balance: 0, currency: "MYR" };
    db.transactions[userId] = [];
    const token = newToken();
    db.sessions[token] = { userId, createdAt: Date.now() };
    saveDb(db);
    return { token, userId, user: publicUser(user) };
  },

  async login({ identity, password }) {
    const db = loadDb();
    const ident = (identity || "").trim();
    const user = db.users.find(u => u.mobile === ident || u.email.toLowerCase() === ident.toLowerCase());
    if (!user || user.passwordHash !== mockHash(password || "")) throw new Error("Invalid mobile/email or password");
    if (user.status === "frozen") throw new Error("Account is frozen");
    const token = newToken();
    db.sessions[token] = { userId: user.id, createdAt: Date.now() };
    saveDb(db);
    return { token, userId: user.id, user: publicUser(user) };
  },

  async logout(token) {
    if (!token) return;
    const db = loadDb();
    delete db.sessions[token];
    saveDb(db);
  },

  async getMe(token) {
    const userId = requireAuth(token);
    const db = loadDb();
    const user = db.users.find(u => u.id === userId);
    if (!user) throw new Error("User not found");
    return publicUser(user);
  },

  async updateProfile(token, { name, email, bankName, bankAccountNumber, mobile, password, newPassword }) {
    const userId = requireAuth(token);
    const db = loadDb();
    const idx = db.users.findIndex(u => u.id === userId);
    if (idx < 0) throw new Error("User not found");
    const user = db.users[idx];
    if (name !== undefined) user.name = name.trim();
    if (email !== undefined) {
      const e = email.trim().toLowerCase();
      if (e) {
        if (!EMAIL_RE.test(e)) throw new Error("Invalid email format");
        if (db.users.some(u => u.id !== userId && u.email.toLowerCase() === e)) throw new Error("Email already in use");
      }
      user.email = e;
    }
    if (bankName !== undefined) user.bankName = bankName.trim();
    if (bankAccountNumber !== undefined) user.bankAccountNumber = String(bankAccountNumber).replace(/\D/g, "");
    if (mobile !== undefined) {
      const m = (mobile || "").trim();
      if (m) {
        if (!MOBILE_RE.test(m)) throw new Error("Invalid mobile number");
        if (db.users.some(u => u.id !== userId && u.mobile === m)) throw new Error("Mobile already in use");
      }
      user.mobile = m;
    }
    if (newPassword !== undefined) {
      if (user.passwordHash !== mockHash(password || "")) throw new Error("Current password is incorrect");
      if (!newPassword || String(newPassword).length < 8) throw new Error("Password must be at least 8 characters");
      user.passwordHash = mockHash(String(newPassword));
    }
    db.users[idx] = user;
    saveDb(db);
    return publicUser(user);
  },

  async getWallet(token) {
    const userId = requireAuth(token);
    const db = loadDb();
    return db.wallets[userId] || { balance: 0, currency: "MYR" };
  },

  async getTransactions(token, { limit } = {}) {
    const userId = requireAuth(token);
    const db = loadDb();
    let list = (db.transactions[userId] || []).slice().sort((a, b) => b.createdAt - a.createdAt);
    if (limit) list = list.slice(0, limit);
    return list;
  },

  async createTransaction(token, { type, amount, note }) {
    const userId = requireAuth(token);
    const db = loadDb();
    const user = db.users.find(u => u.id === userId);
    if (user && user.status === "frozen") throw new Error("Account is frozen");
    const wallet = db.wallets[userId] || { balance: 0, currency: "MYR" };
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) throw new Error("Amount must be greater than 0");
    if (type === "debit" && wallet.balance < amt) throw new Error("Insufficient balance");
    const after = type === "credit" ? wallet.balance + amt : wallet.balance - amt;
    wallet.balance = round2(after);
    db.wallets[userId] = wallet;
    const tx = {
      id: newId("tx"), type, amount: amt, note: (note || "").trim(),
      createdAt: Date.now(), balanceAfter: wallet.balance, byAdminId: null,
    };
    if (!db.transactions[userId]) db.transactions[userId] = [];
    db.transactions[userId].push(tx);
    saveDb(db);
    return tx;
  },

  async getPanelPrefs(token) {
    const userId = requireAuth(token);
    const db = loadDb();
    const user = db.users.find(u => u.id === userId);
    return user?.panelPrefs || { ...DEFAULT_PANEL_PREFS };
  },

  async setPanelPrefs(token, prefs) {
    const userId = requireAuth(token);
    const db = loadDb();
    const idx = db.users.findIndex(u => u.id === userId);
    if (idx < 0) throw new Error("User not found");
    db.users[idx].panelPrefs = { ...DEFAULT_PANEL_PREFS, ...prefs };
    saveDb(db);
    return db.users[idx].panelPrefs;
  },

  async resetDemo() {
    localStorage.removeItem(MOCK_DB_KEY);
    let db = loadDb();
    db = seedDemoUser(db);
    saveDb(db);
  },

  // ========== ADMIN ==========
  async adminGetAllUsers(token) {
    requireAdmin(token);
    const db = loadDb();
    return db.users.map(u => {
      const wallet = db.wallets[u.id] || { balance: 0 };
      return { ...publicUser(u), balance: wallet.balance };
    });
  },

  async adminGetAllTransactions(token) {
    requireAdmin(token);
    const db = loadDb();
    const list = [];
    for (const [userId, txs] of Object.entries(db.transactions || {})) {
      const user = db.users.find(u => u.id === userId) || {};
      for (const t of txs) {
        const admin = t.byAdminId ? db.users.find(u => u.id === t.byAdminId) : null;
        list.push({
          ...t,
          userId,
          userName: user.name || "(tiada)",
          userMobile: user.mobile || "-",
          byAdminName: admin ? admin.name : "-",
        });
      }
    }
    return list.sort((a, b) => b.createdAt - a.createdAt);
  },

  async adminCredit(token, userId, amount, note) {
    const adminId = requireAdmin(token);
    const db = loadDb();
    const user = db.users.find(u => u.id === userId);
    if (!user) throw new Error("User not found");
    if (user.role === "admin") throw new Error("Cannot credit admin account");
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) throw new Error("Amount must be greater than 0");
    const wallet = db.wallets[userId] || { balance: 0, currency: "MYR" };
    wallet.balance = round2(wallet.balance + amt);
    db.wallets[userId] = wallet;
    const tx = {
      id: newId("tx"), type: "credit", amount: amt,
      note: (note || "").trim() || "Tambah baki oleh admin",
      createdAt: Date.now(), balanceAfter: wallet.balance, byAdminId: adminId,
    };
    if (!db.transactions[userId]) db.transactions[userId] = [];
    db.transactions[userId].push(tx);
    saveDb(db);
    return { user: { ...publicUser(user), balance: wallet.balance }, balance: wallet.balance, tx };
  },

  async adminDebit(token, userId, amount, note) {
    const adminId = requireAdmin(token);
    const db = loadDb();
    const user = db.users.find(u => u.id === userId);
    if (!user) throw new Error("User not found");
    if (user.role === "admin") throw new Error("Cannot debit admin account");
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) throw new Error("Amount must be greater than 0");
    const wallet = db.wallets[userId] || { balance: 0, currency: "MYR" };
    if (round2(wallet.balance) < round2(amt)) throw new Error("Insufficient balance");
    wallet.balance = round2(wallet.balance - amt);
    db.wallets[userId] = wallet;
    const tx = {
      id: newId("tx"), type: "debit", amount: amt,
      note: (note || "").trim() || "Kurang baki oleh admin",
      createdAt: Date.now(), balanceAfter: wallet.balance, byAdminId: adminId,
    };
    if (!db.transactions[userId]) db.transactions[userId] = [];
    db.transactions[userId].push(tx);
    saveDb(db);
    return { user: { ...publicUser(user), balance: wallet.balance }, balance: wallet.balance, tx };
  },

  async adminSetUserStatus(token, userId, status) {
    const adminId = requireAdmin(token);
    const db = loadDb();
    const user = db.users.find(u => u.id === userId);
    if (!user) throw new Error("User not found");
    if (!["active", "frozen"].includes(status)) throw new Error("Status must be active or frozen");
    if (user.role === "admin") throw new Error("Cannot change admin status");
    if (user.id === adminId) throw new Error("Cannot change own status");
    user.status = status;
    saveDb(db);
    return publicUser(user);
  },

  async adminSetUserProfile(token, userId, patch) {
    requireAdmin(token);
    const db = loadDb();
    const idx = db.users.findIndex(u => u.id === userId);
    if (idx < 0) throw new Error("User not found");
    const user = db.users[idx];
    patch = patch || {};
    if (patch.name !== undefined) {
      const name = String(patch.name).trim();
      if (!name) throw new Error("Name cannot be empty");
      user.name = name;
    }
    if (patch.mobile !== undefined) {
      const mobile = String(patch.mobile).trim();
      if (!MOBILE_RE.test(mobile)) throw new Error("Invalid mobile number");
      if (db.users.some(u => u.mobile === mobile && u.id !== userId)) throw new Error("Mobile already in use");
      user.mobile = mobile;
    }
    if (patch.email !== undefined) {
      const e = String(patch.email).trim().toLowerCase();
      if (e && !EMAIL_RE.test(e)) throw new Error("Invalid email format");
      if (e && db.users.some(u => u.email.toLowerCase() === e && u.id !== userId)) throw new Error("Email already in use");
      user.email = e;
    }
    if (patch.password !== undefined && String(patch.password).trim() !== "") {
      const pw = String(patch.password).trim();
      if (pw.length < 4) throw new Error("Password too short");
      user.passwordHash = mockHash(pw);
    }
    db.users[idx] = user;
    saveDb(db);
    return publicUser(user);
  },

  async adminGetUserTransactions(token, userId) {
    requireAdmin(token);
    const db = loadDb();
    const user = db.users.find(u => u.id === userId);
    if (!user) throw new Error("User not found");
    const list = (db.transactions[userId] || [])
      .slice()
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(t => {
        const admin = t.byAdminId ? db.users.find(u => u.id === t.byAdminId) : null;
        return { ...t, byAdminName: admin ? admin.name : "-" };
      });
    return list;
  },
};
