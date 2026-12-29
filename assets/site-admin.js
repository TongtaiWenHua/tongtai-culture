/* 通泰文化 · 宣传站管理与统计
 *  - 访问统计：页面浏览 / 渠道点击，上报到共用后端
 *  - 管理入口：口令直接登录（skipBio）；本机指纹受 WebAuthn rpId 须与页面同域限制，跨域/备用域名下不强制，失败自动回退口令
 *  - 文案覆盖：登录后页面内可改文字，保存到后端下发的文案覆盖字典，访客刷新即见
 * 说明：本脚本只做前端交互，鉴权与数据落库均在后端完成。
 */
(function () {
  "use strict";

  var API = "https://tongtai-app.pages.dev";
  var LS_TOKEN = "tt_admin_token";
  var LS_INSTALL = "tt_install_id";

  var token = localStorage.getItem(LS_TOKEN) || "";
  var admin = !!token;
  var saveTimer = null;
  var copyReady = null;

  /* ---------- 工具 ---------- */
  function installId() {
    var id = localStorage.getItem(LS_INSTALL);
    if (!id) {
      id = "tt_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      localStorage.setItem(LS_INSTALL, id);
    }
    return id;
  }

  function api(path, body, method) {
    var opt = { method: method || (body ? "POST" : "GET"), headers: {} };
    if (token) opt.headers["Authorization"] = "Bearer " + token;
    if (body) { opt.headers["Content-Type"] = "application/json"; opt.body = JSON.stringify(body); }
    return fetch(API + path, opt).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error(j.message || ("HTTP " + r.status));
        return j;
      });
    });
  }

  /* 启动时校验本地残留 token 是否仍然有效；过期则清除并退出管理态 */
  function verifyToken() {
    if (!token) return Promise.resolve(false);
    return api("/api/admin/content").then(function () {
      return true;
    }).catch(function () {
      localStorage.removeItem(LS_TOKEN);
      token = ""; admin = false;
      return false;
    });
  }

  function logoutLocal() {
    localStorage.removeItem(LS_TOKEN);
    token = ""; admin = false;
    document.body.classList.remove("tt-admin");
    document.querySelectorAll("[contenteditable]").forEach(function (el) {
      el.removeAttribute("contenteditable");
      el.classList.remove("tt-editable");
    });
  }

  function toast(msg) {
    var el = document.getElementById("toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "toast"; el.className = "toast"; document.body.appendChild(el);
    }
    el.textContent = msg; el.classList.add("on");
    clearTimeout(el._h);
    el._h = setTimeout(function () { el.classList.remove("on"); }, 2400);
  }

  function pageName() {
    var m = location.pathname.match(/([a-z]+)\.html/);
    return m ? m[1] : "index";
  }

  /* ---------- 统计上报 ---------- */
  function report(kind, target) {
    try {
      api("/api/stat/calc", { installId: installId(), kind: kind, target: target || "", country: "", source: "culture" }).catch(function () {});
    } catch (e) { /* 上报失败不影响浏览 */ }
  }

  function trackPage() { report("site_page_" + pageName()); }

  /* ---------- 后端文案覆盖字典 ---------- */
  function loadCopy() {
    copyReady = fetch(API + "/api/culture/copy").then(function (r) { return r.json(); }).then(function (j) {
      if (j && j.copy) {
        window.TT_COPY = j.copy;
        if (window.ttRelang) window.ttRelang();
      }
    }).catch(function () {});
    return copyReady;
  }

  /* ---------- WebAuthn 指纹辅助 ---------- */
  function b64ToBuf(s) {
    s = String(s || "").replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    var bin = atob(s), u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u.buffer;
  }
  function bufToB64(buf) {
    var bytes = new Uint8Array(buf), s = "";
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function bioLogin(info) {
    var pk = info.mode === "setup"
      ? navigator.credentials.create({
        publicKey: {
          challenge: b64ToBuf(info.challenge),
          rp: { id: info.host, name: "通泰文化 管理端" },
          user: { id: b64ToBuf(bufToB64(new TextEncoder().encode("tongtai-admin"))), name: "admin", displayName: "通泰文化 管理员" },
          pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
          authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "preferred" },
          timeout: 30000, attestation: "none"
        }
      })
      : navigator.credentials.get({
        publicKey: {
          challenge: b64ToBuf(info.challenge),
          rpId: info.host,
          userVerification: "required",
          timeout: 30000,
          allowCredentials: info.credId ? [{ type: "public-key", id: b64ToBuf(info.credId) }] : []
        }
      });
    return pk.then(function (cred) {
      if (!cred) throw new Error("未完成指纹验证");
      var cd = bufToB64(cred.response.clientDataJSON);
      var body = { pid: info.pid, id: bufToB64(cred.rawId), clientDataJSON: cd, device: navigator.platform || "" };
      if (info.mode === "setup") return api("/api/admin/webauthn/register", body);
      body.authenticatorData = bufToB64(cred.response.authenticatorData);
      return api("/api/admin/webauthn/verify", body);
    }).then(function (j) {
      if (j && j.token) { token = j.token; localStorage.setItem(LS_TOKEN, token); admin = true; }
    });
  }

  /* ---------- 管理面板 / 登录框 ---------- */
  function buildShell() {
    var fab = document.createElement("button");
    fab.className = "tt-fab"; fab.type = "button"; fab.textContent = "管理";
    fab.setAttribute("aria-label", "管理入口");
    document.body.appendChild(fab);

    var mask = document.createElement("div");
    mask.className = "tt-mask"; mask.hidden = true;
    mask.innerHTML =
      '<div class="tt-card" role="dialog" aria-modal="true">' +
      '<button type="button" class="tt-close" data-act="close" aria-label="关闭">×</button>' +
      '<div class="tt-brand">通泰文化 · 管理端</div>' +
      '<div class="tt-body" data-role="body"></div>' +
      '<div class="tt-msg" data-role="msg"></div>' +
      '<div class="tt-actions" data-role="actions"></div>' +
      "</div>";
    document.body.appendChild(mask);

    mask.querySelector('[data-act="close"]').addEventListener("click", closeMask);
    mask.addEventListener("click", function (e) { if (e.target === mask) closeMask(); });
    fab.addEventListener("click", function () { admin ? openPanel() : openLogin(); });
    return { fab: fab, mask: mask, body: mask.querySelector('[data-role="body"]'), msg: mask.querySelector('[data-role="msg"]'), actions: mask.querySelector('[data-role="actions"]') };
  }

  var shell = null;

  function showMsg(text) { shell.msg.textContent = text || ""; }

  // 仅关闭浮层，不退出登录、不取消页面上的可编辑状态；用户可直接点页面文字改字
  function closeMask() { if (shell) shell.mask.hidden = true; }

  function openLogin() {
    shell.mask.hidden = false;
    shell.body.innerHTML =
      '<form id="tt-login-form" class="tt-form">' +
      '<label>管理口令</label>' +
      '<input type="password" name="password" autocomplete="current-password" placeholder="请输入管理口令" required>' +
      '<button class="tt-btn" type="submit">验证口令并进入</button>' +
      "</form>";
    shell.actions.innerHTML = "";
    showMsg("");

    var form = shell.body.querySelector("#tt-login-form");

    function saveTokenAndEnter(j) {
      if (j && j.token) {
        token = j.token;
        localStorage.setItem(LS_TOKEN, token);
        admin = true;
        afterLogin();
        return true;
      }
      return false;
    }

    // 口令直接登录：后端校验口令通过后，skipBio 直接签发 token。
    // 不再把指纹作为必经步骤——WebAuthn 要求 rpId 与当前页面域名一致，
    // 而宣传站经 GitHub Pages / 自定义域名访问、接口在另一域名，跨域时系统
    // 指纹弹窗不会拉起、直接报 rpId 错误，会把用户挡在登录门外。
    function passwordLogin(pwd) {
      return api("/api/admin/login", { password: pwd, skipBio: true }).then(function (j) {
        if (saveTokenAndEnter(j)) return;
        return bioFallback(pwd, j);
      });
    }

    // 仅当后端返回指纹挑战、且 rpId 与当前页面同域（或为其可注册后缀）时才尝试；
    // 任何指纹失败/取消/不兼容都自动回退到口令登录，绝不卡住进入。
    function bioFallback(pwd, info) {
      function fallback() {
        return api("/api/admin/login", { password: pwd, skipBio: true }).then(function (j) {
          if (!saveTokenAndEnter(j)) throw new Error("登录失败");
        });
      }
      var host = info && info.host;
      var loc = String(location.hostname || "").toLowerCase();
      var rpOk = !!host && (host === loc || loc.endsWith("." + String(host).toLowerCase()));
      if (!window.PublicKeyCredential || !rpOk) {
        return fallback().catch(function (err) {
          showMsg((err && err.message) || "口令不正确，或无法连接服务");
        });
      }
      showMsg("请在系统弹窗中按提示验证指纹 / 面容…");
      return bioLogin(info).then(function () { afterLogin(); }).catch(function () {
        showMsg("指纹不可用，已改用口令登录…");
        return fallback().catch(function (err) {
          showMsg((err && err.message) || "口令不正确");
        });
      });
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var pwd = form.password.value;
      if (!pwd) { showMsg("请输入管理口令"); return; }
      showMsg("正在验证…");
      passwordLogin(pwd).catch(function (err) {
        showMsg((err && err.message) || "口令不正确，或无法连接服务");
      });
    });
  }

  function afterLogin() {
    bindEditable();
    openPanel();
    toast("已进入管理模式，可直接修改页面文字");
  }

  function openPanel() {
    shell.mask.hidden = false;
    shell.body.innerHTML =
      '<div class="tt-panel-tabs">' +
      '<button type="button" data-tab="edit" class="on">文案编辑</button>' +
      '<button type="button" data-tab="stats">访问统计</button>' +
      "</div>" +
      '<div data-pane="edit" class="tt-pane"><p class="tt-hint">点下方「完成，去页面改字」关闭本窗，再直接点击网页上的文字即可修改；改动自动保存，访客刷新后可见。</p><div id="tt-copy-view"></div></div>' +
      '<div data-pane="stats" class="tt-pane" hidden><div id="tt-stats">加载中…</div></div>';
    shell.actions.innerHTML =
      '<button class="tt-btn done" type="button" data-act="done">完成，去页面改字</button>' +
      '<button class="tt-btn ghost" type="button" data-act="logout">退出登录</button>' +
      '<button class="tt-btn mini" type="button" data-act="resetbio">解绑本机指纹</button>';
    showMsg("");

    shell.body.querySelector(".tt-panel-tabs").addEventListener("click", function (e) {
      var b = e.target.closest("button[data-tab]"); if (!b) return;
      shell.body.querySelectorAll(".tt-panel-tabs button").forEach(function (x) { x.classList.toggle("on", x === b); });
      shell.body.querySelectorAll(".tt-pane").forEach(function (p) { p.hidden = p.dataset.pane !== b.dataset.tab; });
      if (b.dataset.tab === "stats") loadStats();
    });

    shell.actions.querySelector('[data-act="done"]').addEventListener("click", function () {
      closeMask();
      toast("现在可直接点页面文字修改，自动保存；点右下角「管理」可重开本窗");
    });
    shell.actions.querySelector('[data-act="logout"]').addEventListener("click", function () {
      logoutLocal();
      shell.mask.hidden = true; toast("已退出管理模式");
    });
    shell.actions.querySelector('[data-act="resetbio"]').addEventListener("click", function () {
      api("/api/admin/webauthn/reset", {}).then(function () { toast("已解绑本机指纹"); }).catch(function (err) { showMsg(err.message); });
    });

    renderCopyView();
    loadStats();
  }

  /* ---------- 文案编辑 ---------- */
  function currentDict() {
    var lang = window.ttGetLang ? window.ttGetLang() : "zh-Hans";
    window.TT_COPY[lang] = window.TT_COPY[lang] || {};
    return { lang: lang, dict: window.TT_COPY[lang] };
  }

  function bindEditable() {
    document.body.classList.add("tt-admin");
    document.querySelectorAll("[data-i18n]").forEach(function (el) {
      el.setAttribute("contenteditable", "true");
      el.classList.add("tt-editable");
      el.addEventListener("compositionstart", function () { el._ttComposing = true; });
      el.addEventListener("compositionend", function () {
        el._ttComposing = false;
        scheduleSave();
      });
      el.addEventListener("input", function (e) {
        // 中文/日文输入法组词、选字、标点提交期间不触发保存，避免打断输入
        if (e && (e.isComposing || e.keyCode === 229)) return;
        if (el._ttComposing) return;
        scheduleSave();
      });
      el.addEventListener("blur", scheduleSave);
    });
  }

  function collectCopy() {
    var { lang, dict } = currentDict();
    document.querySelectorAll("[data-i18n]").forEach(function (el) {
      var k = el.getAttribute("data-i18n");
      var v = el.textContent;
      if (v != null && v !== "") dict[k] = v;
    });
    return window.TT_COPY;
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      var afterReady = copyReady ? copyReady : Promise.resolve();
      afterReady.then(function () {
        var copy = collectCopy();
        return api("/api/admin/culture-copy", { copy: copy });
      }).then(function () {
        showMsg("已保存");
        toast("已保存");
        // 保存后不再调用 ttRelang 整页重绘：它会用 textContent 重建正在编辑的元素，
        // 使光标跳回行首并打断中文输入法组词/标点。当前 DOM 即最新内容，刷新后由后端字典应用。
      }).catch(function (err) {
        var msg = (err && err.message) || "保存失败";
        if (/401|过期|登录/i.test(msg)) {
          logoutLocal();
          showMsg("登录已过期，请重新进入管理模式");
          toast("登录已过期，请重新登录");
        } else {
          showMsg("保存失败：" + msg);
          toast("保存失败：" + msg);
        }
      });
    }, 500);
  }

  function renderCopyView() {
    var { lang, dict } = currentDict();
    var keys = Object.keys(dict);
    var box = document.getElementById("tt-copy-view");
    if (!box) return;
    box.innerHTML = keys.length
      ? '<div class="tt-hint">当前语言：' + lang + "，已覆盖 " + keys.length + " 条文案。</div>"
      : '<div class="tt-hint">当前语言暂无后台覆盖文案，直接在页面上修改即可。</div>';
  }

  function loadStats() {
    var box = document.getElementById("tt-stats");
    if (!box) return;
    api("/api/admin/stats").then(function (r) {
      var site = (r.byKind || []).filter(function (x) { return String(x[0]).indexOf("site_") === 0; });
      var html = "";
      if (site.length) {
        html += "<table class='tt-table'><thead><tr><th>来源</th><th>次数</th></tr></thead><tbody>";
        site.forEach(function (x) { html += "<tr><td>" + x[0] + "</td><td>" + x[1] + "</td></tr>"; });
        html += "</tbody></table>";
      } else {
        html = "<div class='tt-hint'>暂无宣传站访问记录。</div>";
      }
      var days = (r.days || []).slice(-7);
      if (days.length) {
        html += "<div class='tt-hint mt8'>近 7 天总访问：</div><div class='tt-days'>" +
          days.map(function (d) { return "<span>" + d.label + " · " + d.n + "</span>"; }).join("") + "</div>";
      }
      box.innerHTML = html;
    }).catch(function (err) { box.textContent = "统计加载失败：" + err.message; });
  }

  /* ---------- 启动 ---------- */
  function init() {
    shell = buildShell();
    loadCopy();
    trackPage();

    /* Esc 关闭浮层（不退出登录） */
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && shell && !shell.mask.hidden) closeMask();
    });

    /* 渠道点击上报 */
    document.addEventListener("click", function (e) {
      var ch = e.target.closest("[data-channel]");
      if (ch) report("site_contact_" + ch.getAttribute("data-channel"));
    });

    /* 先校验本地残留 token 是否仍有效，有效才进入可编辑态 */
    verifyToken().then(function (ok) {
      if (ok) bindEditable();
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
